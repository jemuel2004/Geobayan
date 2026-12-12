/**
 * Two-step sign-in: after the password, a code from an authenticator app (or a one-time recovery code). Settings >
 * Security decides who must use it; anyone can turn it on in Settings > Password.
 *
 * The app's key is stored encrypted with a key derived from JWT_SECRET: a copy of the database alone cannot make
 * codes. Changing JWT_SECRET therefore turns every app off in practice; people then sign in with a recovery code (or
 * an administrator resets their two-step sign-in in Users) and set it up again.
 */
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import QRCode from 'qrcode';
import { env } from '../../config/env.js';
import { pool, queryOne, withTransaction, type Queryable } from '../../db/pool.js';
import type { Role } from '../../middleware/auth.js';
import { badRequest } from '../../utils/http-error.js';
import { getSetting } from '../settings/settings.service.js';
import { groupKey, looksLikeRecoveryCode, matchTotp, newRecoveryCode, newTotpKey, otpauthUri, RECOVERY_CODE_COUNT, recoveryCodeHash } from './totp.js';

/** Whether Settings > Security asks this role to use two-step sign-in. */
export async function twoFactorRequired(role: Role): Promise<boolean> {
  const policy = await getSetting('security.two_factor');
  return policy === 'everyone' || (policy === 'admins' && role === 'admin');
}

// --- Encryption of the app keys ------------------------------------------------------
const SEAL_KEY = Buffer.from(hkdfSync('sha256', env.JWT_SECRET, 'geobayan', 'two-factor-key', 32));

function seal(plain: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', SEAL_KEY, iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return `v1.${Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url')}`;
}

/** Null when it cannot be read (JWT_SECRET changed since it was sealed). */
function unseal(sealed: string | null): Buffer | null {
  if (!sealed?.startsWith('v1.')) return null;
  try {
    const raw = Buffer.from(sealed.slice(3), 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', SEAL_KEY, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]);
  } catch {
    return null;
  }
}

// --- The step between password and code ----------------------------------------------
/** Between the right password and the code: long enough to open the app, short enough to be useless if copied. */
export const CHALLENGE_SECONDS = 5 * 60;
const CHALLENGE_AUDIENCE = 'geobayan:two-factor';
// A key of its own: a challenge never passes for a sign-in token, which requireAuth checks with JWT_SECRET itself.
const CHALLENGE_KEY = createHash('sha256').update(`${env.JWT_SECRET}\0two-factor-challenge`).digest();

/** Proof that the password was right, exchanged with a code for a sign-in token (POST /auth/login/code). */
export function signChallenge(userId: string): string {
  return jwt.sign({}, CHALLENGE_KEY, { subject: userId, audience: CHALLENGE_AUDIENCE, expiresIn: CHALLENGE_SECONDS });
}

/** The account a challenge is for, or null when it is invalid or has expired. */
export function readChallenge(token: string): string | null {
  try {
    const payload = jwt.verify(token, CHALLENGE_KEY, { audience: CHALLENGE_AUDIENCE }) as jwt.JwtPayload;
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

// --- Setting up ------------------------------------------------------------------------
export interface SetupKey {
  /** The key in groups of four, for typing into the app by hand. */
  key: string;
  uri: string;
  /** The QR code of `uri`, as an SVG image. */
  qrSvg: string;
}

/** A new key for this account, kept aside until a code from the app confirms it was added (confirmSetup). */
export async function startSetup(userId: string, email: string): Promise<SetupKey> {
  const key = newTotpKey();
  await pool.query('UPDATE users SET totp_pending_secret = $2 WHERE id = $1', [userId, seal(key)]);
  const issuer = (await getSetting('portal.site_name')) || 'GeoBayan';
  const uri = otpauthUri(key, issuer, email);
  const qrSvg = await QRCode.toString(uri, { type: 'svg', width: 240, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#1c1917', light: '#ffffff' } });
  return { key: groupKey(key), uri, qrSvg };
}

/** Turns two-step sign-in on once a code from the app matches the new key; returns the first recovery codes. */
export async function confirmSetup(userId: string, code: string): Promise<string[]> {
  const row = await queryOne<{ pending: string | null }>('SELECT totp_pending_secret AS pending FROM users WHERE id = $1', [userId]);
  const key = unseal(row?.pending ?? null);
  if (!key) throw badRequest('Start again: scan the new QR code with your app.');
  const step = matchTotp(key, code);
  if (step === null) throw badRequest("That code doesn't match. Use the newest code in your app, and check that your phone's time is set automatically.");
  return withTransaction(async (client) => {
    await client.query(
      `UPDATE users SET totp_secret = totp_pending_secret, totp_pending_secret = NULL, totp_enabled_at = now(), totp_last_step = $2
        WHERE id = $1`,
      [userId, step],
    );
    return replaceRecoveryCodes(userId, client);
  });
}

/** New recovery codes; the old ones stop working. Returns them in plain text, the only time they are shown. */
export async function replaceRecoveryCodes(userId: string, db: Queryable = pool): Promise<string[]> {
  const codes = Array.from({ length: RECOVERY_CODE_COUNT }, newRecoveryCode);
  const hashes = await Promise.all(codes.map((code) => recoveryCodeHash(code, userId)));
  await db.query('DELETE FROM user_recovery_codes WHERE user_id = $1', [userId]);
  await db.query('INSERT INTO user_recovery_codes (user_id, code_hash) SELECT $1, unnest($2::text[])', [userId, hashes]);
  return codes;
}

/** Turns two-step sign-in off (by its owner, or an administrator for a lost phone). */
export async function turnOff(userId: string, db: Queryable = pool): Promise<void> {
  await db.query(
    'UPDATE users SET totp_secret = NULL, totp_pending_secret = NULL, totp_enabled_at = NULL, totp_last_step = NULL WHERE id = $1',
    [userId],
  );
  await db.query('DELETE FROM user_recovery_codes WHERE user_id = $1', [userId]);
}

export interface TwoFactorStatus {
  enabled: boolean;
  enabledAt: string | null;
  recoveryCodesLeft: number;
  required: boolean;
}

export async function twoFactorStatus(userId: string, role: Role): Promise<TwoFactorStatus> {
  const row = await queryOne<{ enabledAt: string | null; left: number }>(
    `SELECT totp_enabled_at AS "enabledAt",
            (SELECT count(*) FROM user_recovery_codes c WHERE c.user_id = u.id AND c.used_at IS NULL)::int AS left
       FROM users u WHERE id = $1`,
    [userId],
  );
  return { enabled: Boolean(row?.enabledAt), enabledAt: row?.enabledAt ?? null, recoveryCodesLeft: row?.left ?? 0, required: await twoFactorRequired(role) };
}

// --- Signing in ------------------------------------------------------------------------
/**
 * Checks the code typed after the password: a code from the app (each works once) or an unused recovery code (used
 * up by this). Says which it was, or null when it is neither.
 */
export async function checkSignInCode(userId: string, code: string): Promise<'app' | 'recovery' | null> {
  if (looksLikeRecoveryCode(code)) {
    const used = await pool.query(
      'UPDATE user_recovery_codes SET used_at = now() WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL',
      [userId, await recoveryCodeHash(code, userId)],
    );
    return used.rowCount ? 'recovery' : null;
  }
  const row = await queryOne<{ secret: string | null }>('SELECT totp_secret AS secret FROM users WHERE id = $1', [userId]);
  const key = unseal(row?.secret ?? null);
  const step = key ? matchTotp(key, code) : null;
  if (step === null) return null;
  // Only a step later than the last one used: a code seen over someone's shoulder cannot be used again.
  const fresh = await pool.query('UPDATE users SET totp_last_step = $2 WHERE id = $1 AND (totp_last_step IS NULL OR totp_last_step < $2)', [userId, step]);
  return fresh.rowCount ? 'app' : null;
}

export async function recoveryCodesLeft(userId: string): Promise<number> {
  const row = await queryOne<{ n: number }>('SELECT count(*)::int AS n FROM user_recovery_codes WHERE user_id = $1 AND used_at IS NULL', [userId]);
  return row?.n ?? 0;
}
