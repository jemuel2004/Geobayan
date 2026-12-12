import { Router } from 'express';
import { z } from 'zod';
import { pool, query, queryOne, withTransaction } from '../../db/pool.js';
import { requireRole, revokeSessions, ROLES } from '../../middleware/auth.js';
import { badRequest, notFound } from '../../utils/http-error.js';
import { parse, uuidParam } from '../../utils/validation.js';
import { audit } from '../audit/audit.service.js';
import { clearFailures, emailKeySql } from '../auth/login-guard.js';
import { assertPasswordPolicy, hashPassword, passwordSchema } from '../auth/password.js';
import { turnOff } from '../auth/two-factor.js';
import { deleteMedia } from '../media/media.service.js';
import { assertEmailAvailable } from './email.js';

export const usersRouter = Router();
usersRouter.use(requireRole('admin'));

const USER_COLUMNS = `id, email, full_name AS "fullName", role, organization, is_active AS "isActive",
  avatar_id AS "avatarId", last_login_at AS "lastLoginAt", created_at AS "createdAt",
  must_change_password AS "mustChangePassword", (totp_enabled_at IS NOT NULL) AS "twoFactorEnabled"`;

usersRouter.get('/', async (_req, res) => {
  // blockedUntil: sign-in with this email is blocked after too many wrong passwords (see auth/login-guard.ts).
  const result = await query(
    `SELECT ${USER_COLUMNS},
            (SELECT f.blocked_until FROM login_failures f
              WHERE f.email_hash = ${emailKeySql('users.email')} AND f.blocked_until > now()) AS "blockedUntil"
       FROM users ORDER BY created_at`,
  );
  res.json({ data: result.rows });
});

const createBody = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address')),
  fullName: z.string().trim().min(2).max(120),
  role: z.enum(ROLES),
  organization: z.string().trim().max(160).optional().nullable(),
  password: passwordSchema,
  /** The password is temporary: they choose their own at their first sign-in (default). */
  mustChangePassword: z.boolean().default(true),
});

usersRouter.post('/', async (req, res) => {
  const body = parse(createBody, req.body);
  await assertPasswordPolicy(body.password);
  await assertEmailAvailable(body.email, null);
  const user = await queryOne(
    `INSERT INTO users (email, full_name, role, organization, password_hash, must_change_password)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING ${USER_COLUMNS}`,
    [body.email, body.fullName, body.role, body.organization ?? null, await hashPassword(body.password), body.mustChangePassword],
  );
  await audit(req, 'user.create', 'user', user?.id as string, { email: body.email, role: body.role, temporaryPassword: body.mustChangePassword });
  res.status(201).json({ data: user });
});

const updateBody = z
  .object({
    email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address')),
    fullName: z.string().trim().min(2).max(120),
    role: z.enum(ROLES),
    organization: z.string().trim().max(160).nullable(),
    isActive: z.boolean(),
    password: passwordSchema,
    /** With a new password: it is temporary (default), so they choose their own at their next sign-in. */
    mustChangePassword: z.boolean(),
  })
  .partial();

async function countOtherActiveAdmins(excludeId: string): Promise<number> {
  const r = await queryOne<{ n: number }>(
    `SELECT count(*) AS n FROM users WHERE role = 'admin' AND is_active AND id <> $1`,
    [excludeId],
  );
  return r?.n ?? 0;
}

usersRouter.patch('/:id', async (req, res) => {
  const { id } = parse(uuidParam, req.params);
  const body = parse(updateBody, req.body);
  const existing = await queryOne<{ role: string; is_active: boolean; email: string }>('SELECT role, is_active, email FROM users WHERE id = $1', [id]);
  if (!existing) throw notFound('User not found');
  const newEmail = body.email !== undefined && body.email !== existing.email.toLowerCase() ? body.email : null;
  if (newEmail) {
    // Your own sign-in email is changed in Settings > My profile, confirmed with your password.
    if (id === req.user!.id) throw badRequest('Change your own email in Settings > My profile');
    await assertEmailAvailable(newEmail, id);
  }

  const losesAdmin = existing.role === 'admin' && ((body.role && body.role !== 'admin') || body.isActive === false);
  if (losesAdmin && (await countOtherActiveAdmins(id)) === 0) {
    throw badRequest('At least one active administrator must remain');
  }

  const sets: string[] = [];
  const params: unknown[] = [id];
  const add = (column: string, value: unknown) => {
    params.push(value);
    sets.push(`${column} = $${params.length}`);
  };
  if (newEmail) add('email', newEmail);
  if (body.fullName !== undefined) add('full_name', body.fullName);
  if (body.role !== undefined) add('role', body.role);
  if (body.organization !== undefined) add('organization', body.organization);
  if (body.isActive !== undefined) add('is_active', body.isActive);
  if (body.password !== undefined) {
    if (id === req.user!.id) throw badRequest('Change your own password in Settings > Password');
    await assertPasswordPolicy(body.password);
    add('password_hash', await hashPassword(body.password));
    add('must_change_password', body.mustChangePassword ?? true);
  }
  if (!sets.length) throw badRequest('Nothing to update');

  const user = await queryOne(`UPDATE users SET ${sets.join(', ')} WHERE id = $1 RETURNING ${USER_COLUMNS}`, params);
  // A new password or a disabled account: their other sign-ins end now. A new password also lifts a sign-in block.
  if (body.password !== undefined || body.isActive === false) await revokeSessions(id);
  const unblocked = body.password !== undefined ? (await clearFailures(newEmail ?? existing.email)).wasBlocked : false;
  const { password: _omit, email: _email, ...logged } = body;
  await audit(req, 'user.update', 'user', id, {
    ...logged,
    ...(newEmail ? { email: { from: existing.email, to: newEmail } } : {}),
    passwordReset: body.password !== undefined,
    ...(unblocked ? { unblocked: true } : {}),
  });
  res.json({ data: user });
});

/** Lifts a sign-in block (too many wrong passwords) at once. */
usersRouter.post('/:id/unblock', async (req, res) => {
  const { id } = parse(uuidParam, req.params);
  const user = await queryOne<{ email: string }>('SELECT email FROM users WHERE id = $1', [id]);
  if (!user) throw notFound('User not found');
  const { wasBlocked } = await clearFailures(user.email);
  await audit(req, 'user.unblock', 'user', id, { email: user.email, wasBlocked });
  res.json({ data: { wasBlocked } });
});

/** Signs a user out on every device (they sign in again with their password). */
usersRouter.post('/:id/sign-out', async (req, res) => {
  const { id } = parse(uuidParam, req.params);
  if (id === req.user!.id) throw badRequest('To sign out your other devices, use Settings > Password');
  const user = await queryOne<{ email: string }>('SELECT email FROM users WHERE id = $1', [id]);
  if (!user) throw notFound('User not found');
  await revokeSessions(id);
  await audit(req, 'user.sign_out', 'user', id, { email: user.email });
  res.json({ ok: true });
});

/**
 * Turns off someone's two-step sign-in (a lost or replaced phone): they sign in with their password, and set it up
 * again (at once, when Settings > Security requires it). Their other sign-ins end.
 */
usersRouter.post('/:id/reset-two-factor', async (req, res) => {
  const { id } = parse(uuidParam, req.params);
  if (id === req.user!.id) throw badRequest('Manage your own two-step sign-in in Settings > Password');
  const user = await queryOne<{ email: string; on: boolean }>('SELECT email, totp_enabled_at IS NOT NULL AS on FROM users WHERE id = $1', [id]);
  if (!user) throw notFound('User not found');
  if (!user.on) throw badRequest('Two-step sign-in is not on for this account');
  await withTransaction(async (client) => {
    await turnOff(id, client);
    await revokeSessions(id, client);
  });
  await audit(req, 'user.two_factor_reset', 'user', id, { email: user.email });
  res.json({ ok: true });
});

usersRouter.delete('/:id', async (req, res) => {
  const { id } = parse(uuidParam, req.params);
  if (id === req.user!.id) throw badRequest('You cannot delete your own account');
  const existing = await queryOne<{ role: string; email: string; avatar_id: string | null }>(
    'SELECT role, email, avatar_id FROM users WHERE id = $1',
    [id],
  );
  if (!existing) throw notFound('User not found');
  if (existing.role === 'admin' && (await countOtherActiveAdmins(id)) === 0) {
    throw badRequest('At least one active administrator must remain');
  }
  await query('DELETE FROM users WHERE id = $1', [id]);
  await deleteMedia(pool, existing.avatar_id); // the profile picture goes with the account
  await audit(req, 'user.delete', 'user', id, { email: existing.email });
  res.status(204).end();
});
