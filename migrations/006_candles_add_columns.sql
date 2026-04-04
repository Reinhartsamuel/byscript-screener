-- ─── Migration 006: Add extended columns to candles_1m ────────────────────────
-- Safe guard: if candles_1m was created by an older migration (e.g. 003) with
-- only 8 columns (OHLCV), this ensures the 4 new columns are added.
-- All statements are idempotent (IF NOT EXISTS).

ALTER TABLE candles_1m ADD COLUMN IF NOT EXISTS close_time             TIMESTAMPTZ    NOT NULL DEFAULT NOW();
ALTER TABLE candles_1m ADD COLUMN IF NOT EXISTS quote_volume           NUMERIC(28, 8) NOT NULL DEFAULT 0;
ALTER TABLE candles_1m ADD COLUMN IF NOT EXISTS count                  INTEGER        NOT NULL DEFAULT 0;
ALTER TABLE candles_1m ADD COLUMN IF NOT EXISTS taker_buy_volume       NUMERIC(28, 8) NOT NULL DEFAULT 0;
ALTER TABLE candles_1m ADD COLUMN IF NOT EXISTS taker_buy_quote_volume NUMERIC(28, 8) NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_candles_1m_sym_time
  ON candles_1m (symbol, open_time DESC);
