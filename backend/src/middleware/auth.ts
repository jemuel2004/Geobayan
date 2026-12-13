import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { pool, query, queryOne, type Queryable } from '../db/pool.js';
import { twoFactorRequired } from '../modules/auth/two-factor.js';
import { getSetting } from '../modules/settings/settings.service.js';
import { forbidden, HttpError, unauthorized } from '../utils/http-error.js';
import { clearSessionCookies, readCookie, SESSION_COOKIE, setSessionCookies } from './session-cookie.js';

export const ROLES = ['admin', 'planner', 'viewer'] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_RANK: Record<Role, number> = { viewer: 1, planner: 2, admin: 3 };

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  organization: string | null;
  /** Profile picture (served at /api/media/:id), null when none. */
  avatarId: string | null;
  /** Signed in with a password an administrator set: only "choose your own password" works until it is changed. */
  mustChangePassword: boolean;
  /** Signs in with a code from an authenticator app after the password. */
  twoFactorEnabled: boolean;
  /** Settings > Security asks their role for two-step sign-in and it is not set up: only setting it up works. */
  mustSetUpTwoFactor: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Signs the person in on this device (at sign-in, and with a fresh session after a password change, turning on
 * two-step sign-in or "sign out other devices"), for the session length set in Settings > Security.
 *
 * Browsers get the token only inside the HttpOnly session cookie, out of reach of page scripts; they always send an
 * Origin header with these POST requests. Scripts and tools (curl, tests) send none: they also get the token in the
 * answer, to send as a Bearer header.
 */
export async function startSession(req: Request, res: Response, user: { id: string; role: Role }): Promise<{ token?: string }> {
  const seconds = (await getSetting('security.session_hours')) * 3600;
  const token = jwt.sign({ role: user.role }, env.JWT_SECRET, { subject: user.id, expiresIn: seconds });
  setSessionCookies(res, token, seconds);
  return req.get('origin') ? {} : { token };
}

const UPLOAD_SCOPE = 'upload';
export const UPLOAD_PASS_SECONDS = 10 * 60;

/**
 * A pass for large files that the website sends straight to the API instead of through its own address (forwarding
 * there may limit the size or duration of a request), where the session cookie is not sent. It works for file
 * uploads only, for 10 minutes, and like any sign-in it stops working when the person is signed out everywhere.
 */
export function signUploadPass(user: { id: string; role: Role }): string {
  return jwt.sign({ role: user.role, scope: UPLOAD_SCOPE }, env.JWT_SECRET, { subject: user.id, expiresIn: UPLOAD_PASS_SECONDS });
}

export interface UserRow {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  organization: string | null;
  is_active: boolean;
  avatar_id: string | null;
  must_change_password: boolean;
  two_factor_enabled: boolean;
}

export const AUTH_USER_COLUMNS =
  'id, email, full_name, role, organization, is_active, avatar_id, must_change_password, (totp_enabled_at IS NOT NULL) AS two_factor_enabled';

export async function toAuthUser(row: UserRow): Promise<AuthUser> {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    organization: row.organization,
    avatarId: row.avatar_id,
    mustChangePassword: row.must_change_password,
    twoFactorEnabled: row.two_factor_enabled,
    mustSetUpTwoFactor: !row.two_factor_enabled && (await twoFactorRequired(row.role)),
  };
}

/**
 * The moment from which older sign-ins stop working, in whole seconds (tokens carry their issue time in seconds).
 * Taken from this server's clock, like the tokens' issue times, so a clock difference with the database never signs
 * out the token issued right after.
 */
const revocationMoment = () => new Date(Math.floor(Date.now() / 1000) * 1000);

/**
 * Signs a user out everywhere: their sessions started until now stop working. The caller starts a new session
 * (startSession) when their own device stays signed in (password change, "sign out other devices").
 */
export async function revokeSessions(userId: string, db: Queryable = pool): Promise<void> {
  await db.query('UPDATE users SET sessions_revoked_at = $2 WHERE id = $1', [userId, revocationMoment()]);
}

/** Signs out every account but one (an administrator's emergency switch). Returns how many accounts were affected. */
export async function revokeAllSessionsExcept(userId: string): Promise<number> {
  const r = await query('UPDATE users SET sessions_revoked_at = $2 WHERE id <> $1', [userId, revocationMoment()]);
  return r.rowCount ?? 0;
}

/**
 * Verifies the sign-in and loads the (still active) user on every request: the session cookie the website sends, or
 * a Bearer token from scripts and tools (or an upload pass, for file uploads only).
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  const fromCookie = !header?.startsWith('Bearer ');
  const token = fromCookie ? readCookie(req, SESSION_COOKIE) : header!.slice(7);
  if (!token) throw unauthorized();
  // A cookie that no longer works is removed, so the website stops treating this browser as signed in.
  const reject = (message: string) => {
    if (fromCookie) clearSessionCookies(res);
    return unauthorized(message);
  };

  let payload: jwt.JwtPayload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET) as jwt.JwtPayload;
  } catch {
    throw reject('Your session has expired. Please sign in again.');
  }
  const subject = payload.sub;
  if (!subject || !UUID_RE.test(subject)) throw reject('Invalid session token');
  if (payload.scope === UPLOAD_SCOPE && (fromCookie || !req.is('multipart/form-data'))) {
    throw unauthorized('This upload pass only works for file uploads');
  }

  const user = await queryOne<UserRow & { revoked: string | null }>(
    `SELECT ${AUTH_USER_COLUMNS}, floor(extract(epoch FROM sessions_revoked_at))::bigint AS revoked FROM users WHERE id = $1`,
    [subject],
  );
  if (!user || !user.is_active) throw reject('This account is disabled or no longer exists');
  // Signed out on this device by a password change, "sign out other devices" or an administrator.
  if (user.revoked !== null && (payload.iat ?? 0) < Number(user.revoked)) throw reject('You were signed out. Please sign in again.');

  req.user = await toAuthUser(user);
  next();
}

/**
 * Guards the admin portal's API: someone signed in with a password an administrator set can do nothing there until
 * they choose their own (POST /auth/change-password). Enforced here, not only by the portal's password screen.
 */
export function requirePasswordChosen(req: Request, _res: Response, next: NextFunction): void {
  if (req.user?.mustChangePassword) {
    throw new HttpError(403, 'Choose your own password to continue: the one you signed in with is temporary.', { reason: 'password_change_required' });
  }
  next();
}

/**
 * Then, when Settings > Security asks their role for two-step sign-in, nothing works until it is set up (the
 * /auth/two-factor endpoints, which stay open).
 */
export function requireTwoFactorSetUp(req: Request, _res: Response, next: NextFunction): void {
  if (req.user?.mustSetUpTwoFactor) {
    throw new HttpError(403, 'Set up two-step sign-in to continue: your administrator requires it for your account.', { reason: 'two_factor_setup_required' });
  }
  next();
}

/** Allows the given role and every role ranked above it. */
export function requireRole(minimum: Role) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) throw unauthorized();
    if (ROLE_RANK[req.user.role] < ROLE_RANK[minimum]) throw forbidden();
    next();
  };
}
