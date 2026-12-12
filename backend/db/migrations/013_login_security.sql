-- Sign-in security: blocks after repeated wrong passwords, temporary passwords, and signing out other devices.

-- --- Failed sign-ins ---------------------------------------------------------------
-- Counted per email address typed on the sign-in page, whether or not it has an account, so the page never
-- reveals which addresses do. Only a SHA-256 hash of the address is kept: people sometimes type something
-- else (even a password) in that field by mistake.
CREATE TABLE login_failures (
  email_hash     text        PRIMARY KEY,
  failures       integer     NOT NULL DEFAULT 0,
  blocks         integer     NOT NULL DEFAULT 0,
  blocked_until  timestamptz,
  last_failed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT login_failures_counts_check CHECK (failures >= 0 AND blocks >= 0)
);
COMMENT ON TABLE  login_failures IS 'Failed sign-ins per email address (SHA-256 of the lower-case address). Too many in a row block it for 5, then 10, then 15 minutes.';
COMMENT ON COLUMN login_failures.failures IS 'Wrong passwords (or attempts being checked) since the last sign-in or block.';
COMMENT ON COLUMN login_failures.blocks IS 'Blocks since the last sign-in: each lasts longer, up to 15 minutes.';
CREATE INDEX login_failures_last_failed_idx ON login_failures (last_failed_at);

-- --- Accounts ---------------------------------------------------------------------
ALTER TABLE users
  ADD COLUMN must_change_password boolean NOT NULL DEFAULT false,
  ADD COLUMN password_changed_at  timestamptz,
  ADD COLUMN sessions_revoked_at  timestamptz;
COMMENT ON COLUMN users.must_change_password IS 'The password was set by an administrator: the account opens nothing but "choose your own password" until it is changed.';
COMMENT ON COLUMN users.sessions_revoked_at IS 'Sign-ins (tokens) issued before this moment no longer work: set by a password change, "sign out other devices" and administrators.';

-- The Security page lists recent sign-in events from the audit log.
CREATE INDEX audit_logs_auth_idx ON audit_logs (created_at DESC) WHERE action LIKE 'auth.%';
