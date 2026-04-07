-- ─── Users ────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS screener_users (
  id            SERIAL       PRIMARY KEY,
  email         VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  display_name  VARCHAR(100) NOT NULL,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ─── Screener configs ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS screener_configs (
  id          SERIAL       PRIMARY KEY,
  user_id     INTEGER      REFERENCES screener_users(id) ON DELETE CASCADE,
  name        VARCHAR(100),
  symbol      VARCHAR(20)  NOT NULL,
  timeframe   VARCHAR(10)  NOT NULL,
  enabled                BOOLEAN      NOT NULL DEFAULT TRUE,
  notifications_enabled  BOOLEAN      NOT NULL DEFAULT TRUE,
  show_indicators   BOOLEAN      NOT NULL DEFAULT TRUE,
  show_ohlcv        BOOLEAN      NOT NULL DEFAULT TRUE,
  show_conditions   BOOLEAN      NOT NULL DEFAULT TRUE,
  custom_message    TEXT,
  created_at             TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

ALTER TABLE screener_configs
  ADD COLUMN IF NOT EXISTS notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE screener_configs
  ADD COLUMN IF NOT EXISTS show_indicators BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE screener_configs
  ADD COLUMN IF NOT EXISTS show_ohlcv BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE screener_configs
  ADD COLUMN IF NOT EXISTS show_conditions BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE screener_configs
  ADD COLUMN IF NOT EXISTS custom_message TEXT;

ALTER TABLE screener_signal_events
  ADD COLUMN IF NOT EXISTS screener_id INTEGER REFERENCES screener_configs(id) ON DELETE SET NULL;
ALTER TABLE screener_signal_events
  ADD COLUMN IF NOT EXISTS ohlcv_values JSONB;

-- ─── Indicators per screener ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS screener_indicators (
  id              SERIAL      PRIMARY KEY,
  screener_id     INTEGER     NOT NULL REFERENCES screener_configs(id) ON DELETE CASCADE,
  indicator_type  VARCHAR(30) NOT NULL,
  params          JSONB       NOT NULL,
  display_order   SMALLINT    NOT NULL DEFAULT 0
);

-- ─── Conditions per screener ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS screener_conditions (
  id              SERIAL      PRIMARY KEY,
  screener_id     INTEGER     NOT NULL REFERENCES screener_configs(id) ON DELETE CASCADE,
  condition_type  VARCHAR(50) NOT NULL,
  left_operand    JSONB       NOT NULL,
  right_operand   JSONB       NOT NULL,
  logic_operator  VARCHAR(5)  NOT NULL DEFAULT 'AND'
);

-- ─── Signal events ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS screener_signal_events (
  id                BIGSERIAL      PRIMARY KEY,
  symbol            VARCHAR(20)    NOT NULL,
  timeframe         VARCHAR(10)    NOT NULL,
  signal_type       VARCHAR(30)    NOT NULL,
  candle_open_time  TIMESTAMPTZ    NOT NULL,
  candle_close_time TIMESTAMPTZ    NOT NULL,
  price             NUMERIC(20, 8) NOT NULL,
  event_key         VARCHAR(200)   NOT NULL UNIQUE,
  indicator_values  JSONB,
  created_at        TIMESTAMPTZ    NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_signal_events_created
  ON screener_signal_events (created_at DESC);

-- ─── Telegram users ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS screener_telegram_users (
  id           SERIAL      PRIMARY KEY,
  user_id      INTEGER     NOT NULL REFERENCES screener_users(id) ON DELETE CASCADE,
  chat_id      VARCHAR(50) NOT NULL UNIQUE,
  display_name VARCHAR(100),
  username     VARCHAR(100),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_telegram_users_user_id
  ON screener_telegram_users (user_id);

-- ─── Pending Telegram connections ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS screener_pending_connections (
  token      VARCHAR(64)  PRIMARY KEY,
  user_id    INTEGER      NOT NULL REFERENCES screener_users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ  NOT NULL DEFAULT (NOW() + INTERVAL '10 minutes')
);

-- ─── Telegram deliveries ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS screener_telegram_deliveries (
  id                BIGSERIAL   PRIMARY KEY,
  signal_id         BIGINT      NOT NULL REFERENCES screener_signal_events(id),
  chat_id           VARCHAR(50) NOT NULL,
  status            VARCHAR(10) NOT NULL,
  response_payload  JSONB,
  sent_at           TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Candles ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS candles (
  category               VARCHAR(20)  NOT NULL,
  provider               VARCHAR(20)  NOT NULL,
  market                 VARCHAR(10)  NOT NULL,
  symbol                 VARCHAR(20)  NOT NULL,
  timeframe              VARCHAR(5)   NOT NULL,
  open_time              BIGINT       NOT NULL,
  close_time             BIGINT       NOT NULL,
  open                   NUMERIC      NOT NULL,
  high                   NUMERIC      NOT NULL,
  low                    NUMERIC      NOT NULL,
  close                  NUMERIC      NOT NULL,
  volume                 NUMERIC      NOT NULL,
  quote_volume           NUMERIC      NOT NULL,
  count                  INTEGER      NOT NULL,
  taker_buy_volume       NUMERIC      NOT NULL,
  taker_buy_quote_volume NUMERIC      NOT NULL,
  UNIQUE (category, provider, market, symbol, timeframe, open_time)
);

CREATE INDEX IF NOT EXISTS idx_candles_lookup
  ON candles (category, provider, market, symbol, timeframe, open_time DESC);
