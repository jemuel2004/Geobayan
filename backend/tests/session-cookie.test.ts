import type { Request, Response } from 'express';
import { beforeAll, describe, expect, it } from 'vitest';

// The modules read the configuration when imported: set what they need first (a backend/.env does not override it).
process.env.DATABASE_URL ??= 'postgresql://test:test@127.0.0.1:5432/test';
process.env.JWT_SECRET ??= 'unit-test-secret-not-used-anywhere-else';
process.env.CORS_ORIGINS = 'http://localhost:3000';

let readCookie: typeof import('../src/middleware/session-cookie.js').readCookie;
let SESSION_COOKIE: string;
let originCheck: typeof import('../src/middleware/origin-check.js').originCheck;

beforeAll(async () => {
  ({ readCookie, SESSION_COOKIE } = await import('../src/middleware/session-cookie.js'));
  ({ originCheck } = await import('../src/middleware/origin-check.js'));
});

describe('readCookie', () => {
  const req = (cookie?: string) => ({ headers: { cookie } }) as Pick<Request, 'headers'>;

  it('finds a cookie among others', () => {
    expect(readCookie(req('a=1; geobayan_session=abc.def.ghi; b=2'), 'geobayan_session')).toBe('abc.def.ghi');
    expect(readCookie(req('geobayan_session=x'), 'geobayan_session')).toBe('x');
  });

  it('keeps "=" inside the value and decodes it', () => {
    expect(readCookie(req('t=a=b=c'), 't')).toBe('a=b=c');
    expect(readCookie(req('t=hello%20there'), 't')).toBe('hello there');
    expect(readCookie(req('t=%E0%A4%A'), 't')).toBe('%E0%A4%A'); // broken encoding: as sent
  });

  it('does not match a cookie whose name only starts the same', () => {
    expect(readCookie(req('geobayan_session_old=1'), 'geobayan_session')).toBeNull();
    expect(readCookie(req(), 'geobayan_session')).toBeNull();
  });
});

describe('originCheck', () => {
  function request(method: string, headers: Record<string, string | undefined>): Request {
    const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
    return {
      method,
      protocol: 'http',
      headers: lower,
      get: (name: string) => lower[name.toLowerCase()],
    } as unknown as Request;
  }

  /** 'next' when the request may go on, otherwise the HTTP status of the error thrown. */
  function check(req: Request): 'next' | number {
    let passed = false;
    try {
      originCheck(req, {} as Response, () => {
        passed = true;
      });
    } catch (err) {
      return (err as { status: number }).status;
    }
    return passed ? 'next' : -1;
  }

  const cookie = () => `${SESSION_COOKIE}=token`;

  it('lets reads through from anywhere', () => {
    expect(check(request('GET', { origin: 'https://evil.example', cookie: cookie() }))).toBe('next');
    expect(check(request('HEAD', {}))).toBe('next');
  });

  it('accepts changes from the website and from the API itself', () => {
    expect(check(request('POST', { origin: 'http://localhost:3000', cookie: cookie() }))).toBe('next');
    expect(check(request('DELETE', { referer: 'http://localhost:3000/admin/users', cookie: cookie() }))).toBe('next');
    expect(check(request('PATCH', { origin: 'http://api.local:4000', host: 'api.local:4000', cookie: cookie() }))).toBe('next');
  });

  it('refuses changes from other websites', () => {
    expect(check(request('POST', { origin: 'https://evil.example', cookie: cookie() }))).toBe(403);
    expect(check(request('PUT', { origin: 'https://evil.example' }))).toBe(403);
    expect(check(request('POST', { referer: 'https://evil.example/page', cookie: cookie() }))).toBe(403);
  });

  it('refuses the cookie without an origin, but not scripts with a token', () => {
    expect(check(request('POST', { cookie: cookie() }))).toBe(403);
    expect(check(request('POST', { origin: 'null', cookie: cookie() }))).toBe(403);
    expect(check(request('POST', {}))).toBe('next');
    expect(check(request('POST', { cookie: cookie(), authorization: 'Bearer abc' }))).toBe('next');
  });
});
