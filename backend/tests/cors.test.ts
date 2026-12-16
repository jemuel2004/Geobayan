import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// The modules read the configuration when imported: set what they need first (a backend/.env does not override it).
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??= 'postgresql://test:test@127.0.0.1:5432/test';
process.env.JWT_SECRET ??= 'unit-test-secret-not-used-anywhere-else';
process.env.CORS_ORIGINS = 'http://localhost:3000';

const OURS = 'http://localhost:3000';
const ANOTHER = 'https://another-website.example';

let server: Server;
let base: string;

beforeAll(async () => {
  const { createApp } = await import('../src/app.js');
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});
afterAll(() => server.close());

/** What a browser asks before it lets a website use an address (answered without the database). */
async function ask(path: string, origin: string, method = 'GET') {
  const res = await fetch(base + path, { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': method } });
  return { origin: res.headers.get('access-control-allow-origin'), methods: res.headers.get('access-control-allow-methods'), cookies: res.headers.get('access-control-allow-credentials') };
}

describe('which websites may use the API', () => {
  it('lets every website read published data, without cookies', async () => {
    for (const path of ['/public/summary', '/public/tiles/facilities/5/26/14.pbf', '/public/statistics?level=region']) {
      for (const origin of [OURS, ANOTHER]) expect(await ask(path, origin)).toEqual({ origin: '*', methods: 'GET,HEAD', cookies: null });
    }
  });

  it('keeps everything else to our own website', async () => {
    for (const [path, method] of [['/auth/login', 'POST'], ['/auth/me', 'GET'], ['/users', 'GET'], ['/datasets', 'POST'], ['/publicity', 'GET']] as const) {
      expect((await ask(path, OURS, method)).origin).toBe(OURS);
      expect((await ask(path, ANOTHER, method)).origin).toBeNull();
    }
  });
});
