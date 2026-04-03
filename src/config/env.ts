import 'dotenv/config';

function required(key: string): string {
  const value = process.env[key];
  if (!value) throw new Error(`Missing required env var: ${key}`);
  return value;
}

function optional(key: string, fallback: string): string {
  return process.env[key] ?? fallback;
}

function optionalInt(key: string, fallback: number): number {
  const raw = process.env[key];
  if (!raw) return fallback;
  const parsed = parseInt(raw, 10);
  if (isNaN(parsed)) throw new Error(`Env var ${key} must be an integer, got: ${raw}`);
  return parsed;
}

function flag(key: string): boolean {
  return process.env[key] === 'true';
}

// ─── Dev flags ────────────────────────────────────────────────────────────────

const historicalReplay = flag('HISTORICAL_REPLAY');
const dryRun           = flag('DRY_RUN');
const feedsDisabled    = flag('FEEDS_DISABLED') || dryRun;

// Redis / Postgres: auto-disabled in replay and dry-run modes.
const redisDisabled    = flag('REDIS_DISABLED') || historicalReplay;
const postgresDisabled = flag('POSTGRES_DISABLED') || dryRun || historicalReplay;

// Telegram: intentionally NOT coupled to historicalReplay or dryRun.
// Set TELEGRAM_DISABLED=true explicitly when you want log-only behavior.
// This lets you test real Telegram delivery from replay mode.
const telegramDisabled = flag('TELEGRAM_DISABLED');

// Credentials: read as optional strings; validated lazily at send time so a
// missing credential produces a clear log message rather than a startup crash.
const botToken = optional('TELEGRAM_BOT_TOKEN', '');
const chatId   = optional('TELEGRAM_CHAT_ID', '');

export const config = {
  auth: {
    jwtSecret: optional('JWT_SECRET', ''),
  },
  database: {
    url: postgresDisabled ? '' : required('DATABASE_URL'),
  },
  redis: {
    url: optional('REDIS_URL', 'redis://localhost:6379'),
  },
  binance: {
    wsUrl:   optional('BINANCE_FUTURES_WS_URL',  'wss://fstream.binance.com/ws'),
    restUrl: optional('BINANCE_FUTURES_REST_URL', 'https://fapi.binance.com'),
  },
  kraken: {
    wsUrl:         optional('KRAKEN_WS_URL', 'wss://ws.kraken.com/v2'),
    symbol:        optional('KRAKEN_SYMBOL', 'BTC/USD'),
    // Safety escape-hatch for dev environments behind SSL-inspecting proxies / VPNs.
    // When true, TLS certificate verification is skipped for the Kraken WebSocket.
    // NEVER enable this in production.
    tlsSkipVerify: flag('KRAKEN_TLS_SKIP_VERIFY'),
  },
  telegram: {
    botToken,
    chatId,
    // true only when Telegram is enabled AND both credentials are present
    configured: !telegramDisabled && botToken !== '' && chatId !== '',
  },
  scanner: {
    symbol:    optional('DEFAULT_SYMBOL',    'BTCUSDT'),
    timeframe: optional('DEFAULT_TIMEFRAME', '1m'),
    emaFast:   optionalInt('DEFAULT_EMA_FAST', 9),
    emaSlow:   optionalInt('DEFAULT_EMA_SLOW', 21),
  },
  replay: {
    enabled:    historicalReplay,
    file:       optional('HISTORICAL_FILE', './data/btcusdt_1m_sample.csv'),
    intervalMs: optionalInt('REPLAY_INTERVAL_MS', 100),
  },
  app: {
    timezone:           optional('APP_TIMEZONE', 'Asia/Jakarta'),
    port:               optionalInt('PORT', 3000),
    logLevel:           optional('LOG_LEVEL', 'info'),
    // 'kraken' (default) | 'binance'
    marketDataProvider: optional('MARKET_DATA_PROVIDER', 'kraken'),
  },
  flags: {
    redisDisabled,
    postgresDisabled,
    telegramDisabled,
    feedsDisabled,
    dryRun,
    historicalReplay,
  },
};
