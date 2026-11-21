import { Router } from 'express';
import { z } from 'zod';
import { pool, query, queryOne } from '../../db/pool.js';
import { requireRole, ROLES } from '../../middleware/auth.js';
import { badRequest, notFound } from '../../utils/http-error.js';
import { parse, uuidParam } from '../../utils/validation.js';
import { audit } from '../audit/audit.service.js';
import { hashPassword, passwordSchema } from '../auth/password.js';
import { deleteMedia } from '../media/media.service.js';
import { assertEmailAvailable } from './email.js';

export const usersRouter = Router();
usersRouter.use(requireRole('admin'));

const USER_COLUMNS = `id, email, full_name AS "fullName", role, organization, is_active AS "isActive",
  avatar_id AS "avatarId", last_login_at AS "lastLoginAt", created_at AS "createdAt"`;

usersRouter.get('/', async (_req, res) => {
  const result = await query(`SELECT ${USER_COLUMNS} FROM users ORDER BY created_at`);
  res.json({ data: result.rows });
});

const createBody = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address')),
  fullName: z.string().trim().min(2).max(120),
  role: z.enum(ROLES),
  organization: z.string().trim().max(160).optional().nullable(),
  password: passwordSchema,
});

usersRouter.post('/', async (req, res) => {
  const body = parse(createBody, req.body);
  await assertEmailAvailable(body.email, null);
  const user = await queryOne(
    `INSERT INTO users (email, full_name, role, organization, password_hash)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING ${USER_COLUMNS}`,
    [body.email, body.fullName, body.role, body.organization ?? null, await hashPassword(body.password)],
  );
  await audit(req, 'user.create', 'user', user?.id as string, { email: body.email, role: body.role });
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
  if (body.password !== undefined) add('password_hash', await hashPassword(body.password));
  if (!sets.length) throw badRequest('Nothing to update');

  const user = await queryOne(`UPDATE users SET ${sets.join(', ')} WHERE id = $1 RETURNING ${USER_COLUMNS}`, params);
  const { password: _omit, email: _email, ...logged } = body;
  await audit(req, 'user.update', 'user', id, {
    ...logged,
    ...(newEmail ? { email: { from: existing.email, to: newEmail } } : {}),
    passwordReset: body.password !== undefined,
  });
  res.json({ data: user });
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
