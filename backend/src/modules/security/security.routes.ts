import { Router } from 'express';
import { query } from '../../db/pool.js';
import { requireRole, revokeAllSessionsExcept } from '../../middleware/auth.js';
import { audit } from '../audit/audit.service.js';
import { blockedAddressCount, BLOCK_MINUTES, emailKeySql } from '../auth/login-guard.js';
import { passwordMinLength } from '../auth/password.js';
import { getSetting } from '../settings/settings.service.js';

/** Settings > Security: what protects sign-in right now, who needs attention, and recent sign-in activity. */
export const securityRouter = Router();
securityRouter.use(requireRole('admin'));

/** Sign-in events shown on the Security page (the audit log keeps them all). */
const SIGN_IN_ACTIONS = ['auth.login', 'auth.login_failed', 'auth.login_blocked', 'auth.change_password', 'auth.sign_out_others', 'user.unblock', 'user.sign_out', 'security.sign_out_all'];

securityRouter.get('/overview', async (_req, res) => {
  const [maxLoginAttempts, minLength, sessionHours, blockedAddresses] = await Promise.all([
    getSetting('security.max_login_attempts'),
    passwordMinLength(),
    getSetting('security.session_hours'),
    blockedAddressCount(),
  ]);
  const [blocked, temporary, counts, recent] = await Promise.all([
    query(
      `SELECT u.id, u.email, u.full_name AS "fullName", f.blocked_until AS "blockedUntil"
         FROM users u JOIN login_failures f ON f.email_hash = ${emailKeySql('u.email')}
        WHERE f.blocked_until > now()
        ORDER BY f.blocked_until DESC`,
    ),
    query(
      `SELECT id, email, full_name AS "fullName", last_login_at AS "lastLoginAt"
         FROM users WHERE must_change_password AND is_active ORDER BY full_name`,
    ),
    query<{ signins: number; failed: number; blocks: number }>(
      `SELECT count(*) FILTER (WHERE action = 'auth.login')::int AS signins,
              count(*) FILTER (WHERE action IN ('auth.login_failed', 'auth.login_blocked'))::int AS failed,
              count(*) FILTER (WHERE action = 'auth.login_blocked')::int AS blocks
         FROM audit_logs WHERE action LIKE 'auth.%' AND created_at > now() - interval '24 hours'`,
    ),
    query(
      `SELECT a.id, a.action, a.created_at AS "createdAt", a.ip_address AS "ip", a.details,
              -- The account as it is now; for a deleted one, the address the log kept.
              coalesce(t.full_name, a.details->>'email', a.user_email) AS "subjectName",
              coalesce(t.email, a.details->>'email', a.user_email) AS "subjectEmail",
              a.user_email AS "actorEmail"
         FROM audit_logs a
         LEFT JOIN users t ON a.entity_type = 'user' AND t.id::text = a.entity_id
        WHERE a.action = ANY($1)
        ORDER BY a.created_at DESC
        LIMIT 25`,
      [SIGN_IN_ACTIONS],
    ),
  ]);
  res.json({
    data: {
      settings: { maxLoginAttempts, passwordMinLength: minLength, sessionHours, blockMinutes: BLOCK_MINUTES },
      blockedAddresses,
      blockedAccounts: blocked.rows,
      temporaryPasswords: temporary.rows,
      last24h: counts.rows[0] ?? { signins: 0, failed: 0, blocks: 0 },
      recent: recent.rows,
    },
  });
});

/** Emergency switch: every other account is signed out at once (they sign in again with their password). */
securityRouter.post('/sign-out-all', async (req, res) => {
  const accounts = await revokeAllSessionsExcept(req.user!.id);
  await audit(req, 'security.sign_out_all', 'user', req.user!.id, { accounts });
  res.json({ data: { accounts } });
});
