/**
 * Time-based one-time codes (TOTP, RFC 6238), the 6-digit codes of authenticator apps (Google Authenticator,
 * Microsoft Authenticator, 1Password…): HMAC-SHA1, a new code every 30 seconds. And the one-time recovery codes
 * given out with it. Pure functions, no database or configuration.
 */
import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

export const STEP_SECONDS = 30;
export const CODE_DIGITS = 6;
/** Codes of the step before and after are accepted too: phones' clocks drift. */
const WINDOW = 1;

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** RFC 4648 base32 without padding: how authenticator apps take the key. */
export function base32Encode(bytes: Uint8Array): string {
  let out = '';
  let value = 0;
  let bits = 0;
  for (const byte of bytes) {
    value = ((value << 8) | byte) & 0xfff;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Buffer {
  const clean = text.toUpperCase().replace(/[\s=-]/g, '');
  const out: number[] = [];
  let value = 0;
  let bits = 0;
  for (const char of clean) {
    const index = BASE32.indexOf(char);
    if (index < 0) throw new Error('Invalid base32 text');
    value = ((value << 5) | index) & 0xfff;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** A new key for an authenticator app: 160 random bits, the size RFC 4226 recommends. */
export const newTotpKey = () => randomBytes(20);

/** The 30-second step a moment falls in. */
export const totpStep = (nowMs: number = Date.now()) => Math.floor(nowMs / 1000 / STEP_SECONDS);

/** The code of one step (RFC 4226 HOTP with the step as counter). */
export function totpCode(key: Uint8Array, step: number, digits: number = CODE_DIGITS): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac('sha1', key).update(counter).digest();
  const offset = hmac[hmac.length - 1]! & 0xf;
  const binary = ((hmac[offset]! & 0x7f) << 24) | (hmac[offset + 1]! << 16) | (hmac[offset + 2]! << 8) | hmac[offset + 3]!;
  return String(binary % 10 ** digits).padStart(digits, '0');
}

/** The step whose code this is (now, or one step either side), or null when it matches none. */
export function matchTotp(key: Uint8Array, code: string, nowMs: number = Date.now()): number | null {
  const typed = code.replace(/\s/g, '');
  if (!/^\d{6}$/.test(typed)) return null;
  const now = totpStep(nowMs);
  let found: number | null = null;
  // Every candidate is compared, in constant time, so the answer takes as long whichever matched.
  for (let step = now - WINDOW; step <= now + WINDOW; step++) {
    if (timingSafeEqual(Buffer.from(totpCode(key, step)), Buffer.from(typed)) && found === null) found = step;
  }
  return found;
}

/** The link an authenticator app reads from the QR code. */
export function otpauthUri(key: Uint8Array, issuer: string, account: string): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  const params = new URLSearchParams({ secret: base32Encode(key), issuer, algorithm: 'SHA1', digits: String(CODE_DIGITS), period: String(STEP_SECONDS) });
  return `otpauth://totp/${label}?${params.toString()}`;
}

/** The key as people type it into an app by hand: groups of four. */
export const groupKey = (key: Uint8Array) => base32Encode(key).replace(/(.{4})(?=.)/g, '$1 ');

// --- Recovery codes ----------------------------------------------------------------
/** No 0/O or 1/I: the codes are read off paper. 32 characters, so each random byte maps evenly. */
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const RECOVERY_CODE_COUNT = 10;

/** A recovery code such as 7KQM-X2PA (40 random bits). */
export function newRecoveryCode(): string {
  const chars = [...randomBytes(8)].map((b) => RECOVERY_ALPHABET[b & 31]).join('');
  return `${chars.slice(0, 4)}-${chars.slice(4)}`;
}

/** Recovery codes are typed with or without the dash, in any case. */
export const normalizeRecoveryCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

export const looksLikeRecoveryCode = (code: string) => normalizeRecoveryCode(code).length === 8;

/**
 * Only this hash is stored: scrypt, slow on purpose and salted with the account, so even a copy of the database cannot
 * be searched for the codes (they are short enough to type). Runs off the main thread.
 */
export function recoveryCodeHash(code: string, accountId: string): Promise<string> {
  return new Promise((resolve, reject) => {
    scrypt(normalizeRecoveryCode(code), `geobayan:recovery-code:${accountId}`, 32, { N: 16384, r: 8, p: 1 }, (err, key) => (err ? reject(err) : resolve(key.toString('hex'))));
  });
}
