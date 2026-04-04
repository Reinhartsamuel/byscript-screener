BEGIN;

-- Preserve old EMA-only screener configs for reference
ALTER TABLE screener_configs RENAME TO screener_configs_v1;

-- New flexible screener config (symbol + timeframe only; indicators are separate)
CREATE TABLE IF NOT EXISTS screener_configs (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER REFERENCES screener_users(id) ON DELETE CASCADE,
  name        VARCHAR(100),
  symbol      VARCHAR(20)  NOT NULL,
  timeframe   VARCHAR(10)  NOT NULL,
  enabled     BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_screener_configs_user_sym_tf
  ON screener_configs (user_id, symbol, timeframe);

-- Indicators attached to a screener (flexible params via JSONB)
CREATE TABLE IF NOT EXISTS screener_indicators (
  id              SERIAL PRIMARY KEY,
  screener_id     INTEGER REFERENCES screener_configs(id) ON DELETE CASCADE,
  indicator_type  VARCHAR(30) NOT NULL,   -- 'ema', 'rsi', 'macd', 'bb'
  params          JSONB       NOT NULL,   -- e.g. {"fast":9,"slow":21} or {"period":14}
  display_order   SMALLINT    NOT NULL DEFAULT 0
);

-- Conditions that define when a signal fires
CREATE TABLE IF NOT EXISTS screener_conditions (
  id               SERIAL PRIMARY KEY,
  screener_id      INTEGER REFERENCES screener_configs(id) ON DELETE CASCADE,
  condition_type   VARCHAR(50) NOT NULL,   -- 'cross_above', 'cross_below', 'above_level', 'below_level', 'above_indicator', 'below_indicator'
  left_operand     JSONB NOT NULL,         -- {"indicator":"ema","params":{"fast":9,"slow":21},"output":"fast"}
  right_operand    JSONB NOT NULL,         -- {"indicator":"ema","params":{"fast":9,"slow":21},"output":"slow"} OR {"value":30}
  logic_operator   VARCHAR(5)  NOT NULL DEFAULT 'AND'  -- 'AND' | 'OR'
);

-- Rename signals table for clarity
ALTER TABLE screener_signals RENAME TO screener_signal_events;

COMMIT;
