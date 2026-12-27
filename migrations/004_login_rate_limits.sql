-- PrimeConnect login abuse protection.
-- Apply after migrations 001, 002 and 003.
CREATE TABLE IF NOT EXISTS auth_rate_limits (
  identifier TEXT PRIMARY KEY,
  window_started_at TEXT NOT NULL DEFAULT (datetime('now')),
  attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT
);
CREATE INDEX IF NOT EXISTS idx_auth_rate_limits_lock ON auth_rate_limits(locked_until);
