-- ─── Migration 003: TimescaleDB candle store ──────────────────────────────────
-- Prerequisite: TimescaleDB extension must be enabled.
-- The extension is auto-created by docker/timescaledb/init.sql on first boot.
-- Run: psql $DATABASE_URL -c "CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE;"
--      psql $DATABASE_URL -f migrations/003_timescaledb_candles.sql

-- ── 1. Raw 1m candle hypertable ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS candles_1m (
  symbol     VARCHAR(20)    NOT NULL,
  open_time  TIMESTAMPTZ    NOT NULL,
  close_time TIMESTAMPTZ    NOT NULL,
  open       NUMERIC(20, 8) NOT NULL,
  high       NUMERIC(20, 8) NOT NULL,
  low        NUMERIC(20, 8) NOT NULL,
  close      NUMERIC(20, 8) NOT NULL,
  volume     NUMERIC(28, 8) NOT NULL,
  PRIMARY KEY (symbol, open_time)
);

-- Convert to hypertable — partition by time (7-day chunks) + by symbol
SELECT create_hypertable(
  'candles_1m',
  'open_time',
  partitioning_column => 'symbol',
  number_partitions    => 4,
  chunk_time_interval  => INTERVAL '7 days',
  if_not_exists        => TRUE
);

-- Columnar compression for chunks older than 7 days
ALTER TABLE candles_1m SET (
  timescaledb.compress,
  timescaledb.compress_orderby   = 'open_time ASC',
  timescaledb.compress_segmentby = 'symbol'
);

SELECT add_compression_policy('candles_1m', INTERVAL '7 days', if_not_exists => TRUE);

-- Retain 90 days of 1m data; adjust to taste
SELECT add_retention_policy('candles_1m', INTERVAL '90 days', if_not_exists => TRUE);

-- Fast range query index
CREATE INDEX IF NOT EXISTS idx_candles_1m_sym_time
  ON candles_1m (symbol, open_time DESC);

-- ── 2. Continuous Aggregates (one per supported timeframe) ────────────────────
-- TimescaleDB auto-refreshes these on a schedule.
-- FIRST(open, open_time)  → chronologically earliest open in bucket
-- LAST(close, open_time)  → chronologically latest close in bucket

-- 5m
CREATE MATERIALIZED VIEW IF NOT EXISTS candles_5m
WITH (timescaledb.continuous) AS
SELECT
  symbol,
  time_bucket('5 minutes',  open_time) AS open_time,
  FIRST(open,  open_time)              AS open,
  MAX(high)                            AS high,
  MIN(low)                             AS low,
  LAST(close,  open_time)              AS close,
  SUM(volume)                          AS volume
FROM candles_1m
GROUP BY symbol, time_bucket('5 minutes', open_time)
WITH NO DATA;

SELECT add_continuous_aggregate_policy('candles_5m',
  start_offset    => INTERVAL '10 minutes',
  end_offset      => INTERVAL '5 minutes',
  schedule_interval => INTERVAL '5 minutes',
  if_not_exists   => TRUE
);

-- 15m
CREATE MATERIALIZED VIEW IF NOT EXISTS candles_15m
WITH (timescaledb.continuous) AS
SELECT
  symbol,
  time_bucket('15 minutes', open_time) AS open_time,
  FIRST(open,  open_time)              AS open,
  MAX(high)                            AS high,
  MIN(low)                             AS low,
  LAST(close,  open_time)              AS close,
  SUM(volume)                          AS volume
FROM candles_1m
GROUP BY symbol, time_bucket('15 minutes', open_time)
WITH NO DATA;

SELECT add_continuous_aggregate_policy('candles_15m',
  start_offset    => INTERVAL '30 minutes',
  end_offset      => INTERVAL '15 minutes',
  schedule_interval => INTERVAL '15 minutes',
  if_not_exists   => TRUE
);

-- 30m
CREATE MATERIALIZED VIEW IF NOT EXISTS candles_30m
WITH (timescaledb.continuous) AS
SELECT
  symbol,
  time_bucket('30 minutes', open_time) AS open_time,
  FIRST(open,  open_time)              AS open,
  MAX(high)                            AS high,
  MIN(low)                             AS low,
  LAST(close,  open_time)              AS close,
  SUM(volume)                          AS volume
FROM candles_1m
GROUP BY symbol, time_bucket('30 minutes', open_time)
WITH NO DATA;

SELECT add_continuous_aggregate_policy('candles_30m',
  start_offset    => INTERVAL '1 hour',
  end_offset      => INTERVAL '30 minutes',
  schedule_interval => INTERVAL '30 minutes',
  if_not_exists   => TRUE
);

-- 1h
CREATE MATERIALIZED VIEW IF NOT EXISTS candles_1h
WITH (timescaledb.continuous) AS
SELECT
  symbol,
  time_bucket('1 hour',    open_time) AS open_time,
  FIRST(open,  open_time)             AS open,
  MAX(high)                           AS high,
  MIN(low)                            AS low,
  LAST(close,  open_time)             AS close,
  SUM(volume)                         AS volume
FROM candles_1m
GROUP BY symbol, time_bucket('1 hour', open_time)
WITH NO DATA;

SELECT add_continuous_aggregate_policy('candles_1h',
  start_offset    => INTERVAL '2 hours',
  end_offset      => INTERVAL '1 hour',
  schedule_interval => INTERVAL '1 hour',
  if_not_exists   => TRUE
);

-- 4h
CREATE MATERIALIZED VIEW IF NOT EXISTS candles_4h
WITH (timescaledb.continuous) AS
SELECT
  symbol,
  time_bucket('4 hours',   open_time) AS open_time,
  FIRST(open,  open_time)             AS open,
  MAX(high)                           AS high,
  MIN(low)                            AS low,
  LAST(close,  open_time)             AS close,
  SUM(volume)                         AS volume
FROM candles_1m
GROUP BY symbol, time_bucket('4 hours', open_time)
WITH NO DATA;

SELECT add_continuous_aggregate_policy('candles_4h',
  start_offset    => INTERVAL '8 hours',
  end_offset      => INTERVAL '4 hours',
  schedule_interval => INTERVAL '4 hours',
  if_not_exists   => TRUE
);

-- 1D
CREATE MATERIALIZED VIEW IF NOT EXISTS candles_1d
WITH (timescaledb.continuous) AS
SELECT
  symbol,
  time_bucket('1 day',     open_time) AS open_time,
  FIRST(open,  open_time)             AS open,
  MAX(high)                           AS high,
  MIN(low)                            AS low,
  LAST(close,  open_time)             AS close,
  SUM(volume)                         AS volume
FROM candles_1m
GROUP BY symbol, time_bucket('1 day', open_time)
WITH NO DATA;

SELECT add_continuous_aggregate_policy('candles_1d',
  start_offset    => INTERVAL '2 days',
  end_offset      => INTERVAL '1 day',
  schedule_interval => INTERVAL '1 hour',
  if_not_exists   => TRUE
);

-- 1W
CREATE MATERIALIZED VIEW IF NOT EXISTS candles_1w
WITH (timescaledb.continuous) AS
SELECT
  symbol,
  time_bucket('1 week',    open_time) AS open_time,
  FIRST(open,  open_time)             AS open,
  MAX(high)                           AS high,
  MIN(low)                            AS low,
  LAST(close,  open_time)             AS close,
  SUM(volume)                         AS volume
FROM candles_1m
GROUP BY symbol, time_bucket('1 week', open_time)
WITH NO DATA;

SELECT add_continuous_aggregate_policy('candles_1w',
  start_offset    => INTERVAL '2 weeks',
  end_offset      => INTERVAL '1 week',
  schedule_interval => INTERVAL '4 hours',
  if_not_exists   => TRUE
);

-- ── 3. After backfill: refresh all CAs manually ───────────────────────────────
-- CALL refresh_continuous_aggregate('candles_5m',  NULL, NOW());
-- CALL refresh_continuous_aggregate('candles_15m', NULL, NOW());
-- CALL refresh_continuous_aggregate('candles_30m', NULL, NOW());
-- CALL refresh_continuous_aggregate('candles_1h',  NULL, NOW());
-- CALL refresh_continuous_aggregate('candles_4h',  NULL, NOW());
-- CALL refresh_continuous_aggregate('candles_1d',  NULL, NOW());
-- CALL refresh_continuous_aggregate('candles_1w',  NULL, NOW());
