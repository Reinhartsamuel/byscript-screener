-- ─── Migration 002: Multi-user support ───────────────────────────────────────
-- Run with: psql $DATABASE_URL -f migrations/002_users_and_per_user.sql
-- Adds user accounts, per-user screener configs, and persisted Telegram mapping.

BEGIN;

-- ─── screener_users ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS screener_users (
  id            SERIAL       PRIMARY KEY,
  email         VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  display_name  VARCHAR(100) NOT NULL,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ─── screener_configs: add user_id + name ─────────────────────────────────────
ALTER TABLE screener_configs
  ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES screener_users(id) ON DELETE CASCADE;

ALTER TABLE screener_configs
  ADD COLUMN IF NOT EXISTS name VARCHAR(100);

-- Drop old global unique constraint (symbol, timeframe) — multiple users can
-- watch the same pair, and the same user can watch a pair with different EMAs.
ALTER TABLE screener_configs
  DROP CONSTRAINT IF EXISTS screener_configs_symbol_timeframe_key;

-- New per-user unique constraint (IF NOT EXISTS not supported for ADD CONSTRAINT)
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'screener_configs_user_symbol_tf_ema'
  ) THEN
    ALTER TABLE screener_configs
      ADD CONSTRAINT screener_configs_user_symbol_tf_ema
      UNIQUE (user_id, symbol, timeframe, ema_fast, ema_slow);
  END IF;
END $$;

-- ─── screener_telegram_users ──────────────────────────────────────────────────
-- Persisted Telegram connections per user (replaces in-memory Map in telegramConnect.ts)
CREATE TABLE IF NOT EXISTS screener_telegram_users (
  id           SERIAL       PRIMARY KEY,
  user_id      INTEGER      NOT NULL REFERENCES screener_users(id) ON DELETE CASCADE,
  chat_id      VARCHAR(50)  NOT NULL UNIQUE,
  display_name VARCHAR(100),
  username     VARCHAR(100),
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- One Telegram account per user
CREATE UNIQUE INDEX IF NOT EXISTS idx_screener_telegram_users_user_id
  ON screener_telegram_users (user_id);

-- ─── screener_pending_connections ─────────────────────────────────────────────
-- Pending bot verification tokens (replaces in-memory Map + setTimeout)
CREATE TABLE IF NOT EXISTS screener_pending_connections (
  token      VARCHAR(64)  PRIMARY KEY,
  user_id    INTEGER      NOT NULL REFERENCES screener_users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ  NOT NULL DEFAULT (NOW() + INTERVAL '10 minutes')
);

CREATE INDEX IF NOT EXISTS idx_screener_pending_connections_user_id
  ON screener_pending_connections (user_id);

COMMIT;
