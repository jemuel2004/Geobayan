import { Router } from 'express';
import { z } from 'zod';
import { queryOne, withTransaction } from '../../db/pool.js';
import { AUTH_USER_COLUMNS, revokeSessions, startSession, toAuthUser, type UserRow } from '../../middleware/auth.js';
import { badRequest } from '../../utils/http-error.js';
import { parse } from '../../utils/validation.js';
import { audit } from '../audit/audit.service.js';
import { verifyPassword } from './password.js';
import { confirmSetup, replaceRecoveryCodes, startSetup, turnOff, twoFactorRequired, twoFactorStatus } from './two-factor.js';

/** /auth/two-factor: the signed-in person's own two-step sign-in (Settings > Password, or the set-up screen). */
export const twoFactorRouter = Router();

async function freshUser(id: string) {
  const row = await queryOne<UserRow>(`SELECT ${AUTH_USER_COLUMNS} FROM users WHERE id = $1`, [id]);
  return row ? await toAuthUser(row) : null;
}

/** Turning it off or getting new recovery codes asks for the password again: a borrowed session is not enough. */
async function assertPassword(userId: string, password: string): Promise<void> {
  const row = await queryOne<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [userId]);
  if (!row || !(await verifyPassword(password, row.password_hash))) throw badRequest('Password is incorrect');
}

twoFactorRouter.get('/', async (req, res) => {
  res.json({ data: await twoFactorStatus(req.user!.id, req.user!.role) });
});

/** Step 1: a new key, shown as a QR code (and as text). Nothing changes until step 2 confirms it. */
twoFactorRouter.post('/setup', async (req, res) => {
  const me = req.user!;
  if (me.twoFactorEnabled) throw badRequest('Two-step sign-in is already on. Turn it off first to move it to another phone.');
  res.json({ data: await startSetup(me.id, me.email) });
});

const codeBody = z.object({ code: z.string().trim().min(6, 'Enter the 6-digit code').max(12) });

/**
 * Step 2: a code from the app proves the key was added; two-step sign-in is on from now. Other devices, signed in
 * with the password alone, are signed out; this one gets a new session. Returns the recovery codes (shown once).
 */
twoFactorRouter.post('/enable', async (req, res) => {
  const me = req.user!;
  const { code } = parse(codeBody, req.body);
  if (me.twoFactorEnabled) throw badRequest('Two-step sign-in is already on');
  const recoveryCodes = await confirmSetup(me.id, code);
  await revokeSessions(me.id);
  await audit(req, 'auth.two_factor_on', 'user', me.id);
  res.json({ data: { recoveryCodes }, ...(await startSession(req, res, me)), user: await freshUser(me.id) });
});

const passwordBody = z.object({ password: z.string().min(1, 'Enter your password') });

/** New recovery codes; the old ones stop working. */
twoFactorRouter.post('/recovery-codes', async (req, res) => {
  const me = req.user!;
  const { password } = parse(passwordBody, req.body);
  if (!me.twoFactorEnabled) throw badRequest('Turn on two-step sign-in first');
  await assertPassword(me.id, password);
  const recoveryCodes = await replaceRecoveryCodes(me.id);
  await audit(req, 'auth.recovery_codes', 'user', me.id);
  res.json({ data: { recoveryCodes } });
});

twoFactorRouter.post('/disable', async (req, res) => {
  const me = req.user!;
  const { password } = parse(passwordBody, req.body);
  if (!me.twoFactorEnabled) throw badRequest('Two-step sign-in is already off');
  if (await twoFactorRequired(me.role)) throw badRequest('Your administrator requires two-step sign-in for your account, so it cannot be turned off.');
  await assertPassword(me.id, password);
  await withTransaction((client) => turnOff(me.id, client));
  await audit(req, 'auth.two_factor_off', 'user', me.id);
  res.json({ user: await freshUser(me.id) });
});
