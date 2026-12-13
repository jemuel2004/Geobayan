import type { NextFunction, Request, Response } from 'express';
import { corsOrigins } from '../config/env.js';
import { forbidden } from '../utils/http-error.js';
import { readCookie, SESSION_COOKIE } from './session-cookie.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function originOf(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null; // "null" (sandboxed frames, file:// pages) or garbage
  }
}

/**
 * Protection against cross-site request forgery now that the sign-in is a cookie: a request that changes something
 * must come from the website (an origin in CORS_ORIGINS) or the API's own address. The cookie's SameSite=Lax already
 * keeps it out of requests that other sites make; this is the second lock.
 *
 * Browsers send the Origin header with every such request. Scripts and tools send none and sign in with a Bearer
 * token, so they pass; a request that carries the cookie without saying where it comes from does not.
 */
export function originCheck(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) return next();
  const origin = originOf(req.get('origin')) ?? originOf(req.get('referer'));
  if (!origin) {
    if (readCookie(req, SESSION_COOKIE) !== null && !req.headers.authorization) {
      throw forbidden('Request blocked: it did not say which website sent it. Reload the page and try again.');
    }
    return next();
  }
  const self = `${req.protocol}://${req.get('host')}`;
  if (origin === self || corsOrigins.includes('*') || corsOrigins.includes(origin)) return next();
  throw forbidden('Request blocked: it came from a website that is not allowed to use this API.');
}
