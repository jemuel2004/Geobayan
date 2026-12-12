-- Two-step sign-in: a 6-digit code from an authenticator app (TOTP, RFC 6238) after the password, and one-time
-- recovery codes for a lost phone. Settings > Security decides who must use it (security.two_factor).

ALTER TABLE users
  ADD COLUMN totp_secret         text,
  ADD COLUMN totp_pending_secret text,
  ADD COLUMN totp_enabled_at     timestamptz,
  ADD COLUMN totp_last_step      bigint;
COMMENT ON COLUMN users.totp_secret IS 'Authenticator app key, encrypted (AES-256-GCM, key derived from JWT_SECRET). NULL: two-step sign-in is off.';
COMMENT ON COLUMN users.totp_pending_secret IS 'Key being set up: becomes totp_secret once a code from the app is confirmed.';
COMMENT ON COLUMN users.totp_last_step IS 'The 30-second step of the last code accepted: a code works only once.';

-- Ten codes are issued at a time; each works once. Only a slow, salted hash (scrypt) is kept.
CREATE TABLE user_recovery_codes (
  user_id    uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash  text        NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, code_hash)
);
COMMENT ON TABLE user_recovery_codes IS 'One-time recovery codes for two-step sign-in (scrypt hash of the code, salted with the account), used when the phone with the authenticator app is lost.';
