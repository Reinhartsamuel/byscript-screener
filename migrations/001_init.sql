-- ─── Migration 001: Initial schema ────────────────────────────────────────────
-- Run with: psql $DATABASE_URL -f migrations/001_init.sql
-- All tables prefixed with "screener_" to avoid conflicts with other apps
-- sharing the same Postgres instance.

BEGIN;

-- ─── screener_configs ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS screener_configs (
  id          SERIAL PRIMARY KEY,
  symbol      VARCHAR(20)  NOT NULL,
  timeframe   VARCHAR(10)  NOT NULL,
  ema_fast    SMALLINT     NOT NULL DEFAULT 9,
  ema_slow    SMALLINT     NOT NULL DEFAULT 21,
  enabled     BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  UNIQUE (symbol, timeframe)
);

-- ─── screener_signals ─────────────────────────────────────────────────────────
-- One row per detected EMA cross event. event_key used for dedup.
CREATE TABLE IF NOT EXISTS screener_signals (
  id                BIGSERIAL PRIMARY KEY,
  symbol            VARCHAR(20)     NOT NULL,
  timeframe         VARCHAR(10)     NOT NULL,
  signal_type       VARCHAR(30)     NOT NULL,  -- bullish_cross | bearish_cross
  candle_open_time  TIMESTAMPTZ     NOT NULL,
  candle_close_time TIMESTAMPTZ     NOT NULL,
  price             NUMERIC(20, 8)  NOT NULL,
  ema_fast_value    NUMERIC(20, 8)  NOT NULL,
  ema_slow_value    NUMERIC(20, 8)  NOT NULL,
  event_key         VARCHAR(200)    NOT NULL UNIQUE,
  created_at        TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_screener_signals_symbol_tf
  ON screener_signals (symbol, timeframe, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_screener_signals_created_at
  ON screener_signals (created_at DESC);

-- ─── screener_telegram_deliveries ─────────────────────────────────────────────
-- Tracks every Telegram send attempt per signal. Supports multi-user.
CREATE TABLE IF NOT EXISTS screener_telegram_deliveries (
  id                BIGSERIAL PRIMARY KEY,
  signal_id         BIGINT          NOT NULL REFERENCES screener_signals(id),
  chat_id           VARCHAR(50)     NOT NULL,
  status            VARCHAR(10)     NOT NULL,  -- sent | failed
  response_payload  JSONB,
  sent_at           TIMESTAMPTZ,
  created_at        TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_screener_tg_deliveries_signal
  ON screener_telegram_deliveries (signal_id);

COMMIT;
