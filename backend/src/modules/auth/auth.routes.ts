import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { query, queryOne, withTransaction } from '../../db/pool.js';
import {
  AUTH_USER_COLUMNS,
  requireAuth,
  requirePasswordChosen,
  requireTwoFactorSetUp,
  revokeSessions,
  signUploadPass,
  startSession,
  toAuthUser,
  UPLOAD_PASS_SECONDS,
  type UserRow,
} from '../../middleware/auth.js';
import { loginLimiter } from '../../middleware/rate-limit.js';
import { clearSessionCookies } from '../../middleware/session-cookie.js';
import { badRequest, forbidden, HttpError, unauthorized } from '../../utils/http-error.js';
import { parse } from '../../utils/validation.js';
import { audit } from '../audit/audit.service.js';
import { deleteMedia, imageUpload, storeImage } from '../media/media.service.js';
import { assertEmailAvailable } from '../users/email.js';
import { blockedError, clearFailures, countAttempt, failAttempt, returnAttempt, type Attempt } from './login-guard.js';
import { assertPasswordPolicy, dummyHash, hashPassword, passwordMinLength, passwordSchema, verifyPassword } from './password.js';
import { twoFactorRouter } from './two-factor.routes.js';
import { CHALLENGE_SECONDS, checkSignInCode, readChallenge, recoveryCodesLeft, signChallenge } from './two-factor.js';

export const authRouter = Router();

const loginBody = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address')),
  password: z.string().min(1, 'Password is required'),
});

authRouter.post('/login', loginLimiter, async (req, res) => {
  const body = parse(loginBody, req.body);
  // Counted (and refused while the address is blocked) before the password is even looked at.
  const attempt = await countAttempt(body.email);
  const user = await queryOne<UserRow & { password_hash: string }>(
    `SELECT ${AUTH_USER_COLUMNS}, password_hash FROM users WHERE lower(email) = $1`,
    [body.email],
  );
  // An unknown address is checked against a dummy hash: same time, same message, same counting (no account enumeration).
  const valid = await verifyPassword(body.password, user?.password_hash ?? (await dummyHash()));
  if (!user || !valid) {
    // The address of an existing account is kept for the Security page; what was typed for an unknown one is not.
    throw await refusal(req, attempt, 'auth.login_failed', user?.id ?? null, user ? { email: user.email } : { account: 'unknown' }, (left) =>
      left <= 2
        ? `Incorrect email or password. ${left} more wrong ${left === 1 ? 'try' : 'tries'} and sign-in with this email is blocked for a few minutes.`
        : 'Incorrect email or password',
    );
  }
  if (!user.is_active) {
    await returnAttempt(attempt); // the password was right
    throw unauthorized('This account has been disabled. Contact your administrator.');
  }
  if (user.two_factor_enabled) {
    // The password was right; the code asked for next is counted as an attempt of its own.
    await returnAttempt(attempt);
    res.json({ twoFactor: { challenge: signChallenge(user.id), expiresIn: CHALLENGE_SECONDS } });
    return;
  }
  await signIn(req, res, user, user.must_change_password ? { temporaryPassword: true } : {});
});

/** A wrong password or code: counted (the last allowed one starts a block) and logged. Returns the error to send. */
async function refusal(req: Request, attempt: Attempt, action: string, userId: string | null, details: Record<string, unknown>, message: (attemptsLeft: number) => string): Promise<HttpError> {
  const failure = await failAttempt(attempt);
  await audit(req, failure.blocked ? 'auth.login_blocked' : action, 'user', userId, details);
  return failure.blocked ? blockedError(failure.minutes * 60) : unauthorized(message(failure.attemptsLeft));
}

/** Everything checked: the failures are cleared and the person is signed in (the session cookie, see startSession). */
async function signIn(req: Request, res: Response, user: UserRow, details: Record<string, unknown>): Promise<void> {
  await clearFailures(user.email);
  await query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
  req.user = await toAuthUser(user);
  await audit(req, 'auth.login', 'user', user.id, details);
  res.json({ ...(await startSession(req, res, user)), user: req.user });
}

const codeBody = z.object({
  challenge: z.string().min(1).max(2000),
  code: z.string().trim().min(6, 'Enter the 6-digit code').max(20),
});

/** The second step: the code from the authenticator app (or a recovery code) for the challenge the password gave. */
authRouter.post('/login/code', loginLimiter, async (req, res) => {
  const body = parse(codeBody, req.body);
  const userId = readChallenge(body.challenge);
  const user = userId ? await queryOne<UserRow>(`SELECT ${AUTH_USER_COLUMNS} FROM users WHERE id = $1`, [userId]) : null;
  if (!user || !user.is_active || !user.two_factor_enabled) {
    throw new HttpError(401, 'This sign-in took too long. Enter your email and password again.', { reason: 'challenge_expired' });
  }
  const attempt = await countAttempt(user.email);
  const method = await checkSignInCode(user.id, body.code);
  if (!method) {
    throw await refusal(req, attempt, 'auth.code_failed', user.id, { email: user.email, step: 'code' }, (left) =>
      left <= 2
        ? `That code didn't work. ${left} more wrong ${left === 1 ? 'try' : 'tries'} and sign-in with this email is blocked for a few minutes.`
        : "That code didn't work. Enter the newest code from your authenticator app.",
    );
  }
  const details: Record<string, unknown> = { twoFactor: method };
  if (method === 'recovery') details.recoveryCodesLeft = await recoveryCodesLeft(user.id);
  if (user.must_change_password) details.temporaryPassword = true;
  await signIn(req, res, user, details);
});

/** Turning two-step sign-in on and off, and recovery codes (Settings > Password). After a temporary password: no. */
authRouter.use('/two-factor', requireAuth, requirePasswordChosen, twoFactorRouter);

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

/** Signs this browser out: the session cookies are removed. (Scripts with a Bearer token simply stop sending it.) */
authRouter.post('/logout', (_req, res) => {
  clearSessionCookies(res);
  res.status(204).end();
});

/** A 10-minute pass for one large file sent straight to the API (see signUploadPass). */
authRouter.post('/upload-pass', requireAuth, requirePasswordChosen, requireTwoFactorSetUp, (req, res) => {
  res.json({ token: signUploadPass(req.user!), expiresIn: UPLOAD_PASS_SECONDS });
});

/** What a new password must look like (Settings > Security), for the password forms. */
authRouter.get('/password-policy', requireAuth, async (_req, res) => {
  res.json({ data: { minLength: await passwordMinLength(), lettersAndNumbers: true } });
});

/** Signs this account out on every other device; this one gets a new session and stays signed in. */
authRouter.post('/sign-out-others', requireAuth, async (req, res) => {
  const me = req.user!;
  await revokeSessions(me.id);
  await audit(req, 'auth.sign_out_others', 'user', me.id);
  res.json({ ok: true, ...(await startSession(req, res, me)) });
});

async function currentUser(id: string) {
  const row = await queryOne<UserRow>(`SELECT ${AUTH_USER_COLUMNS} FROM users WHERE id = $1`, [id]);
  return row ? await toAuthUser(row) : null;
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
  const me = req.user!;
  const row = await queryOne<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [me.id]);
  if (!row || !(await verifyPassword(body.currentPassword, row.password_hash))) {
    throw badRequest('Current password is incorrect');
  }
  await assertPasswordPolicy(body.newPassword);
  if (await verifyPassword(body.newPassword, row.password_hash)) throw badRequest('Choose a password different from your current one');
  const wasTemporary = me.mustChangePassword;
  await withTransaction(async (client) => {
    await client.query('UPDATE users SET password_hash = $2, must_change_password = false, password_changed_at = now() WHERE id = $1', [
      me.id,
      await hashPassword(body.newPassword),
    ]);
    // The old password may be known to someone else: every other device is signed out; this one gets a new session.
    await revokeSessions(me.id, client);
  });
  await audit(req, 'auth.change_password', 'user', me.id, wasTemporary ? { replacedTemporary: true } : {});
  res.json({ ok: true, ...(await startSession(req, res, me)), user: await currentUser(me.id) });
});
