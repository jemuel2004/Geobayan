import type { CookieOptions, Request, Response } from 'express';
import { cookieSecure } from '../config/env.js';

/**
 * The sign-in, as an HttpOnly cookie: sent with every request to the API, never readable by page scripts. On HTTPS it
 * carries the `__Host-` prefix, which browsers accept only when the cookie is Secure, covers the whole site and
 * belongs to this exact host (no other subdomain can set or replace it).
 */
export const SESSION_COOKIE = cookieSecure ? '__Host-geobayan_session' : 'geobayan_session';

/**
 * Readable by the website: it only says that someone is signed in on this browser, so the pages of visitors who are
 * not signed in don't wait for an API check. It proves nothing; the API trusts SESSION_COOKIE alone.
 */
export const SIGNED_IN_COOKIE = 'geobayan_signed_in';

/**
 * First-party cookies (the website forwards /api to this API, see frontend/next.config.ts) for the whole site, sent
 * on the site's own requests and on links that open it, never on requests that other sites make (SameSite=Lax).
 */
const options = (): CookieOptions => ({ path: '/', sameSite: 'lax', secure: cookieSecure });

/** Signs this browser in for `seconds` (the session length of Settings > Security). */
export function setSessionCookies(res: Response, token: string, seconds: number): void {
  const maxAge = seconds * 1000;
  res.cookie(SESSION_COOKIE, token, { ...options(), httpOnly: true, maxAge });
  res.cookie(SIGNED_IN_COOKIE, '1', { ...options(), maxAge });
}

/** Signs this browser out. */
export function clearSessionCookies(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { ...options(), httpOnly: true });
  res.clearCookie(SIGNED_IN_COOKIE, options());
}

/** The value of one cookie of the request, or null. */
export function readCookie(req: Pick<Request, 'headers'>, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1 || part.slice(0, eq).trim() !== name) continue;
    const value = part.slice(eq + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return null;
}
