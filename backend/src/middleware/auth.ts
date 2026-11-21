import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { queryOne } from '../db/pool.js';
import { forbidden, unauthorized } from '../utils/http-error.js';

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

export function signToken(user: { id: string; role: Role }): string {
  return jwt.sign({ role: user.role }, env.JWT_SECRET, {
    subject: user.id,
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export interface UserRow {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  organization: string | null;
  is_active: boolean;
  avatar_id: string | null;
}

export const AUTH_USER_COLUMNS = 'id, email, full_name, role, organization, is_active, avatar_id';

export function toAuthUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    organization: row.organization,
    avatarId: row.avatar_id,
  };
}

/** Verifies the Bearer token and loads the (still active) user on every request. */
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw unauthorized();

  let subject: string | undefined;
  try {
    const payload = jwt.verify(header.slice(7), env.JWT_SECRET) as jwt.JwtPayload;
    subject = payload.sub;
  } catch {
    throw unauthorized('Your session has expired. Please sign in again.');
  }
  if (!subject || !UUID_RE.test(subject)) throw unauthorized('Invalid session token');

  const user = await queryOne<UserRow>(`SELECT ${AUTH_USER_COLUMNS} FROM users WHERE id = $1`, [subject]);
  if (!user || !user.is_active) throw unauthorized('This account is disabled or no longer exists');

  req.user = toAuthUser(user);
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
