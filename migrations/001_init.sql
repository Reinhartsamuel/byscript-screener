-- ─── Migration 001: Initial schema ────────────────────────────────────────────
-- Run with: psql $DATABASE_URL -f migrations/001_init.sql

BEGIN;

-- ─── scanner_configs ──────────────────────────────────────────────────────────
-- Stores configuration for each active scanner (symbol + timeframe + EMA params).
-- Designed for multi-pair / multi-timeframe expansion: one row per scanner.
CREATE TABLE IF NOT EXISTS scanner_configs (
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

-- ─── signal_events ────────────────────────────────────────────────────────────
-- One row per detected cross event. event_key is used for dedup.
CREATE TABLE IF NOT EXISTS signal_events (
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

CREATE INDEX IF NOT EXISTS idx_signal_events_symbol_tf
  ON signal_events (symbol, timeframe, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_signal_events_created_at
  ON signal_events (created_at DESC);

-- ─── telegram_deliveries ──────────────────────────────────────────────────────
-- Tracks every Telegram send attempt for a signal event.
-- Supports multi-user expansion: one delivery row per (signal_event, chat_id).
CREATE TABLE IF NOT EXISTS telegram_deliveries (
  id                BIGSERIAL PRIMARY KEY,
  signal_event_id   BIGINT          NOT NULL REFERENCES signal_events(id),
  chat_id           VARCHAR(50)     NOT NULL,
  status            VARCHAR(10)     NOT NULL,  -- sent | failed
  response_payload  JSONB,
  sent_at           TIMESTAMPTZ,
  created_at        TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_telegram_deliveries_signal
  ON telegram_deliveries (signal_event_id);

-- ─── Seed default scanner config ─────────────────────────────────────────────
INSERT INTO scanner_configs (symbol, timeframe, ema_fast, ema_slow, enabled)
VALUES ('BTCUSDT', '1m', 9, 21, TRUE)
ON CONFLICT (symbol, timeframe) DO NOTHING;

COMMIT;
