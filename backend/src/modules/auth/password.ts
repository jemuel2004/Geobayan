import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { badRequest } from '../../utils/http-error.js';
import { getSetting } from '../settings/settings.service.js';

/** The floor for every password (also checked for ADMIN_PASSWORD at seed time); Settings > Security can ask for more. */
export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password is too long')
  .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), 'Password must contain letters and numbers');

/** The minimum length set in Settings > Security (never below the 8 of passwordSchema). */
export async function passwordMinLength(): Promise<number> {
  return Math.max(8, await getSetting('security.password_min_length'));
}

/** A new password must also be as long as Settings > Security asks. */
export async function assertPasswordPolicy(password: string): Promise<void> {
  const min = await passwordMinLength();
  if (password.length < min) throw badRequest(`Password must be at least ${min} characters`);
}

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

let dummy: Promise<string> | undefined;
/** The hash of a random password, checked when no account uses the email: the answer takes as long either way. */
export const dummyHash = () => (dummy ??= hashPassword(randomBytes(12).toString('hex')));
