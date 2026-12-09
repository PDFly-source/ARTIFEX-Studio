-- Anonymous device identity: no login, OAuth, email or password.
-- The bearer token is displayed once; only its SHA-256 hash is stored.
-- Projects still use the existing users table as an internal anonymous owner record.
CREATE TABLE IF NOT EXISTS anonymous_devices (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_anonymous_devices_user_active
  ON anonymous_devices(user_id, last_seen_at DESC) WHERE revoked_at IS NULL;
