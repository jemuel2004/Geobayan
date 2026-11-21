import { queryOne } from '../../db/pool.js';
import { conflict } from '../../utils/http-error.js';

/** Sign-in emails are unique, ignoring case. `exceptUserId`: the account being changed. */
export async function assertEmailAvailable(email: string, exceptUserId: string | null): Promise<void> {
  const taken = await queryOne(
    'SELECT 1 FROM users WHERE lower(email) = lower($1) AND ($2::uuid IS NULL OR id <> $2::uuid)',
    [email, exceptUserId],
  );
  if (taken) throw conflict('Another account already uses this email');
}
