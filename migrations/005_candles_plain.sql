-- ─── Migration 005: candles_1m as plain PostgreSQL table ──────────────────────
-- Replaces the disabled TimescaleDB hypertable (003) with a standard PG table.
-- All columns match the Binance kline REST/WS response exactly.

CREATE TABLE IF NOT EXISTS candles_1m (
  symbol                  VARCHAR(20)    NOT NULL,
  open_time               TIMESTAMPTZ    NOT NULL,
  close_time              TIMESTAMPTZ    NOT NULL,
  open                    NUMERIC(20, 8) NOT NULL,
  high                    NUMERIC(20, 8) NOT NULL,
  low                     NUMERIC(20, 8) NOT NULL,
  close                   NUMERIC(20, 8) NOT NULL,
  volume                  NUMERIC(28, 8) NOT NULL,
  quote_volume            NUMERIC(28, 8) NOT NULL DEFAULT 0,
  count                   INTEGER        NOT NULL DEFAULT 0,
  taker_buy_volume        NUMERIC(28, 8) NOT NULL DEFAULT 0,
  taker_buy_quote_volume  NUMERIC(28, 8) NOT NULL DEFAULT 0,
  PRIMARY KEY (symbol, open_time)
);

CREATE INDEX IF NOT EXISTS idx_candles_1m_sym_time
  ON candles_1m (symbol, open_time DESC);
