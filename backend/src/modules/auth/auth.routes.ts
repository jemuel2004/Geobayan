import { Router } from 'express';
import { z } from 'zod';
import { query, queryOne, withTransaction } from '../../db/pool.js';
import { AUTH_USER_COLUMNS, requireAuth, signToken, toAuthUser, type UserRow } from '../../middleware/auth.js';
import { loginLimiter } from '../../middleware/rate-limit.js';
import { badRequest, forbidden, unauthorized } from '../../utils/http-error.js';
import { parse } from '../../utils/validation.js';
import { audit } from '../audit/audit.service.js';
import { deleteMedia, imageUpload, storeImage } from '../media/media.service.js';
import { assertEmailAvailable } from '../users/email.js';
import { hashPassword, passwordSchema, verifyPassword } from './password.js';

export const authRouter = Router();

const loginBody = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address')),
  password: z.string().min(1, 'Password is required'),
});

authRouter.post('/login', loginLimiter, async (req, res) => {
  const body = parse(loginBody, req.body);
  const user = await queryOne<UserRow & { password_hash: string }>(
    `SELECT ${AUTH_USER_COLUMNS}, password_hash FROM users WHERE lower(email) = $1`,
    [body.email],
  );
  // Same message for unknown email and wrong password (no account enumeration).
  const valid = user ? await verifyPassword(body.password, user.password_hash) : false;
  if (!user || !valid) throw unauthorized('Incorrect email or password');
  if (!user.is_active) throw unauthorized('This account has been disabled. Contact your administrator.');

  await query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
  req.user = toAuthUser(user);
  await audit(req, 'auth.login', 'user', user.id);

  res.json({
    token: signToken({ id: user.id, role: user.role }),
    user: req.user,
  });
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

async function currentUser(id: string) {
  const row = await queryOne<UserRow>(`SELECT ${AUTH_USER_COLUMNS} FROM users WHERE id = $1`, [id]);
  return row ? toAuthUser(row) : null;
}

/**
 * Signed-in users edit their own name and office. Administrators can also change their own sign-in email,
 * confirmed with their current password; other users ask an administrator (Users page). Roles are only
 * changed on the Users page, which keeps at least one active administrator.
 */
const profileBody = z
  .object({
    fullName: z.string().trim().min(2).max(120),
    organization: z.string().trim().max(160).nullable(),
    email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address')),
    currentPassword: z.string().min(1),
  })
  .partial();

authRouter.patch('/me', requireAuth, async (req, res) => {
  const body = parse(profileBody, req.body);
  const me = req.user!;
  const newEmail = body.email !== undefined && body.email !== me.email.toLowerCase() ? body.email : null;
  if (body.fullName === undefined && body.organization === undefined && !newEmail) throw badRequest('Nothing to update');
  if (newEmail) {
    if (me.role !== 'admin') throw forbidden('Ask an administrator to change your email');
    if (!body.currentPassword) throw badRequest('Enter your current password to change your email');
    const row = await queryOne<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [me.id]);
    if (!row || !(await verifyPassword(body.currentPassword, row.password_hash))) throw badRequest('Current password is incorrect');
    await assertEmailAvailable(newEmail, me.id);
  }
  await query(
    `UPDATE users SET full_name = COALESCE($2, full_name),
                      organization = CASE WHEN $3::boolean THEN $4 ELSE organization END,
                      email = COALESCE($5, email)
      WHERE id = $1`,
    [me.id, body.fullName ?? null, body.organization !== undefined, body.organization || null, newEmail],
  );
  // Never log the password; record an email change as from -> to.
  const { currentPassword: _password, email: _email, ...details } = body;
  await audit(req, 'profile.update', 'user', me.id, newEmail ? { ...details, email: { from: me.email, to: newEmail } } : details);
  res.json({ user: await currentUser(me.id) });
});

/** Profile picture: the browser crops and resizes it (up to 1024 × 1024) before upload. */
authRouter.put('/me/avatar', requireAuth, imageUpload.single('file'), async (req, res) => {
  if (!req.file) throw badRequest('Choose an image to upload');
  const userId = req.user!.id;
  await withTransaction(async (client) => {
    const previous = await client.query<{ avatar_id: string | null }>('SELECT avatar_id FROM users WHERE id = $1 FOR UPDATE', [userId]);
    const mediaId = await storeImage(client, { purpose: 'avatar', buffer: req.file!.buffer, userId, minSide: 64 });
    await client.query('UPDATE users SET avatar_id = $2 WHERE id = $1', [userId, mediaId]);
    await deleteMedia(client, previous.rows[0]?.avatar_id);
  });
  await audit(req, 'profile.avatar', 'user', userId, { bytes: req.file.size });
  res.json({ user: await currentUser(userId) });
});

authRouter.delete('/me/avatar', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  await withTransaction(async (client) => {
    const previous = await client.query<{ avatar_id: string | null }>('SELECT avatar_id FROM users WHERE id = $1 FOR UPDATE', [userId]);
    await client.query('UPDATE users SET avatar_id = NULL WHERE id = $1', [userId]);
    await deleteMedia(client, previous.rows[0]?.avatar_id);
  });
  await audit(req, 'profile.avatar_remove', 'user', userId);
  res.json({ user: await currentUser(userId) });
});

const changePasswordBody = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
});

authRouter.post('/change-password', requireAuth, async (req, res) => {
  const body = parse(changePasswordBody, req.body);
  const row = await queryOne<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [req.user!.id]);
  if (!row || !(await verifyPassword(body.currentPassword, row.password_hash))) {
    throw badRequest('Current password is incorrect');
  }
  await query('UPDATE users SET password_hash = $2 WHERE id = $1', [req.user!.id, await hashPassword(body.newPassword)]);
  await audit(req, 'auth.change_password', 'user', req.user!.id);
  res.json({ ok: true });
});
