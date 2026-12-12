/**
 * Blocks sign-in after repeated wrong passwords. "Failed sign-ins before a block" in a row (Settings > Security,
 * 5 by default) block that email address for 5 minutes; the next ones for 10, then 15 minutes each time. A sign-in
 * clears the count, and so does a day without failures. While an address is blocked even the right password is
 * refused, so a guess reveals nothing.
 *
 * Kept in the database, so a restart does not lift a block. Addresses without an account are treated exactly the
 * same: the sign-in page never reveals which addresses have one. Each connection (IP address) also has its own limit
 * across all addresses (loginLimiter in middleware/rate-limit.ts).
 */
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { pool, query, queryOne, withTransaction, type Queryable } from '../../db/pool.js';
import { HttpError } from '../../utils/http-error.js';
import { getSetting } from '../settings/settings.service.js';

export const BLOCK_MINUTES = [5, 10, 15] as const;

/** The key an address is counted under: the SHA-256 of the lower-case address (the same in SQL: see emailKeySql). */
export const emailKey = (email: string) => createHash('sha256').update(email.trim().toLowerCase(), 'utf8').digest('hex');
/** emailKey in SQL, for a column holding an address. */
export const emailKeySql = (column: string) => `encode(sha256(convert_to(lower(trim(${column})), 'UTF8')), 'hex')`;

/** An attempt being checked; `number` counts the failures since the last sign-in or block, this one included. */
export interface Attempt {
  key: string;
  number: number;
  max: number;
}

export type Failure = { blocked: false; attemptsLeft: number } | { blocked: true; minutes: number; first: boolean };

export function blockedError(seconds: number): HttpError {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return new HttpError(429, `Too many failed attempts. Sign-in is blocked: try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`, {
    reason: 'login_blocked',
    retryAfter: seconds,
  });
}

/** Starts the next block and returns its length (5, 10, then 15 minutes). */
async function startBlock(client: PoolClient, key: string, blocksSoFar: number): Promise<number> {
  const minutes = BLOCK_MINUTES[Math.min(blocksSoFar, BLOCK_MINUTES.length - 1)]!;
  await client.query(
    `UPDATE login_failures SET failures = 0, blocks = $2, blocked_until = now() + make_interval(mins => $3::int), last_failed_at = now()
      WHERE email_hash = $1`,
    [key, blocksSoFar + 1, minutes],
  );
  return minutes;
}

type Row = { failures: number; blocks: number; blocked_for: number; stale: boolean };

/** Locks the address's row (created when missing) until the transaction ends. */
async function lockRow(client: PoolClient, key: string): Promise<Row> {
  await client.query('INSERT INTO login_failures (email_hash) VALUES ($1) ON CONFLICT DO NOTHING', [key]);
  const { rows } = await client.query<Row>(
    `SELECT failures, blocks,
            coalesce(greatest(0, ceil(extract(epoch FROM blocked_until - now()))), 0)::int AS blocked_for,
            last_failed_at < now() - interval '1 day' AS stale
       FROM login_failures WHERE email_hash = $1 FOR UPDATE`,
    [key],
  );
  const row = rows[0]!;
  return row.stale ? { ...row, failures: 0, blocks: 0 } : row;
}

/**
 * Counts an attempt before it is checked (so many attempts at the same moment cannot all slip through) and refuses
 * it while the address is blocked. Every attempt then ends with failAttempt, returnAttempt or clearFailures.
 */
export async function countAttempt(email: string): Promise<Attempt> {
  const key = emailKey(email);
  const max = await getSetting('security.max_login_attempts');
  const outcome = await withTransaction(async (client): Promise<{ blockedFor: number } | { number: number }> => {
    const row = await lockRow(client, key);
    if (row.blocked_for > 0) return { blockedFor: row.blocked_for };
    // Every allowed attempt is being checked at this moment (or one never finished): one more is too many.
    if (row.failures >= max) return { blockedFor: (await startBlock(client, key, row.blocks)) * 60 };
    await client.query(
      `UPDATE login_failures SET failures = $2, blocks = $3, blocked_until = NULL, last_failed_at = now() WHERE email_hash = $1`,
      [key, row.failures + 1, row.blocks],
    );
    return { number: row.failures + 1 };
  });
  // Thrown outside the transaction, so a block it started is kept.
  if ('blockedFor' in outcome) throw blockedError(outcome.blockedFor);
  return { key, number: outcome.number, max };
}

/** The password was wrong: the last allowed failure in a row starts a block. */
export async function failAttempt(attempt: Attempt): Promise<Failure> {
  if (attempt.number < attempt.max) return { blocked: false, attemptsLeft: attempt.max - attempt.number };
  return withTransaction(async (client): Promise<Failure> => {
    const row = await lockRow(client, attempt.key);
    // Another attempt at the same moment may have started the block already.
    if (row.blocked_for > 0) return { blocked: true, minutes: Math.ceil(row.blocked_for / 60), first: false };
    return { blocked: true, minutes: await startBlock(client, attempt.key, row.blocks), first: row.blocks === 0 };
  });
}

/** Not a failure after all (the password was right, but the account is disabled). */
export async function returnAttempt(attempt: Attempt): Promise<void> {
  await query('UPDATE login_failures SET failures = greatest(failures - 1, 0) WHERE email_hash = $1', [attempt.key]);
}

/** Signed in, or an administrator unblocked the account or gave it a new password. Says whether a block was lifted. */
export async function clearFailures(email: string, db: Queryable = pool): Promise<{ wasBlocked: boolean }> {
  const { rows } = await db.query<{ blocked: boolean | null }>(
    'DELETE FROM login_failures WHERE email_hash = $1 RETURNING blocked_until > now() AS blocked',
    [emailKey(email)],
  );
  return { wasBlocked: rows[0]?.blocked === true };
}

/** Addresses blocked right now (with or without an account). */
export async function blockedAddressCount(): Promise<number> {
  const row = await queryOne<{ n: number }>('SELECT count(*)::int AS n FROM login_failures WHERE blocked_until > now()');
  return row?.n ?? 0;
}
