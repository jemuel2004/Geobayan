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
const SIGN_IN_ACTIONS = [
  'auth.login',
  'auth.login_failed',
  'auth.code_failed',
  'auth.login_blocked',
  'auth.change_password',
  'auth.sign_out_others',
  'auth.two_factor_on',
  'auth.two_factor_off',
  'auth.recovery_codes',
  'user.unblock',
  'user.sign_out',
  'user.two_factor_reset',
  'security.sign_out_all',
];

securityRouter.get('/overview', async (_req, res) => {
  const [maxLoginAttempts, minLength, sessionHours, twoFactor, blockedAddresses] = await Promise.all([
    getSetting('security.max_login_attempts'),
    passwordMinLength(),
    getSetting('security.session_hours'),
    getSetting('security.two_factor'),
    blockedAddressCount(),
  ]);
  const [blocked, temporary, counts, recent, people, wrongCodes] = await Promise.all([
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
              count(*) FILTER (WHERE action IN ('auth.login_failed', 'auth.code_failed', 'auth.login_blocked'))::int AS failed,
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
    // Two-step sign-in, account by account (active accounts): those without it first.
    query(
      `SELECT u.id, u.email, u.full_name AS "fullName", u.role, u.totp_enabled_at AS "enabledAt",
              (SELECT count(*) FROM user_recovery_codes c WHERE c.user_id = u.id AND c.used_at IS NULL)::int AS "recoveryCodesLeft"
         FROM users u WHERE u.is_active
        ORDER BY u.totp_enabled_at IS NOT NULL, u.role = 'admin' DESC, u.full_name`,
    ),
    // Wrong codes typed after the right password (last 24 hours): someone else may know these passwords.
    query(
      `SELECT u.id, u.email, u.full_name AS "fullName", count(*)::int AS failures, max(a.created_at) AS "lastAt"
         FROM audit_logs a JOIN users u ON u.id::text = a.entity_id
        WHERE a.entity_type = 'user' AND a.created_at > now() - interval '24 hours'
          AND (a.action = 'auth.code_failed' OR (a.action = 'auth.login_blocked' AND a.details->>'step' = 'code'))
        GROUP BY u.id
        ORDER BY max(a.created_at) DESC`,
    ),
  ]);
  res.json({
    data: {
      settings: { maxLoginAttempts, passwordMinLength: minLength, sessionHours, twoFactor, blockMinutes: BLOCK_MINUTES },
      twoFactor: people.rows,
      wrongCodes: wrongCodes.rows,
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
