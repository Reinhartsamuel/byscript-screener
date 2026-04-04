import 'dotenv/config';
import { config } from './config/env';
import { expandedPairs } from './config/scanPairs';
import { Scanner, FeedFactory } from './worker/scanner';
import { HistoricalFeed } from './feed/historicalFeed';
import { BinanceMultiFeed } from './feed/binanceMultiFeed';
import { KrakenMultiFeed } from './feed/krakenMultiFeed';
import { createApp, startServer, appStatus } from './server/app';
import { startPolling, stopPolling } from './dispatcher/telegramConnect';
import { closePool, query } from './persistence/db';
import { closeRedis, getRedis } from './persistence/redis';
import { logger } from './utils/logger';
import { initPool, startAll, stopAll } from './worker/scannerPool';
import { runBackfillJob } from './jobs/backfillJob';

async function main(): Promise<void> {
  // ── Historical replay mode ──────────────────────────────────────────────────
  if (config.flags.historicalReplay) {
    await runReplay();
    return;
  }

  // ── Live mode ───────────────────────────────────────────────────────────────
  await runLive();
}

// ─── Replay mode ────────────────────────────────────────────────────────────────

async function runReplay(): Promise<void> {
  logger.info('=== Screener App — HISTORICAL REPLAY MODE ===');
  logger.info(`Symbol:    ${config.scanner.symbol}`);
  logger.info(`Timeframe: ${config.scanner.timeframe}`);
  logger.info(`EMA:       ${config.scanner.emaFast} / ${config.scanner.emaSlow}`);
  logger.info(`File:      ${config.replay.file}`);
  logger.info(`Delay:     ${config.replay.intervalMs}ms per candle`);
  logger.info('Redis:     disabled (in-memory fallback)');
  logger.info('Postgres:  disabled (no persistence)');
  logTelegramStatus();
  logger.info('─────────────────────────────────────────────────────');

  // Start HTTP server first so /health and /status are reachable during replay
  const app = createApp();
  startServer(app);
  startPolling();

  const scanner = new Scanner(
    {
      symbol: config.scanner.symbol,
      timeframe: config.scanner.timeframe,
      emaFast: config.scanner.emaFast,
      emaSlow: config.scanner.emaSlow,
    },
    (onCandleClosed) =>
      new HistoricalFeed({
        symbol: config.scanner.symbol,
        interval: config.scanner.timeframe,
        file: config.replay.file,
        intervalMs: config.replay.intervalMs,
        onCandleClosed,
      }),
  );

  await scanner.start();

  logger.info('─────────────────────────────────────────────────────');
  logger.info(`=== Replay finished — ${appStatus.replayCandlesProcessed} candles processed ===`);
  logger.info(`[Server] Status available at http://localhost:${config.app.port}/status`);
  logger.info('[Server] Press Ctrl+C to exit.');

  // Keep process alive so the user can query /status after replay completes.
  // The HTTP server's open socket already holds the event loop; register
  // SIGINT/SIGTERM so Ctrl+C exits cleanly.
  process.on('SIGINT', () => {
    logger.info('[Main] Shutting down.');
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    logger.info('[Main] Shutting down.');
    process.exit(0);
  });
}

// ─── Live mode ────────────────────────────────────────────────────────────────

async function runLive(): Promise<void> {
  // ── Load scan pairs from scan_config.json ───────────────────────────────────
  const pairs       = expandedPairs();
  const uniqueSyms  = new Set(pairs.map((p) => p.symbol)).size;
  const provider    = config.app.marketDataProvider;
  const feedLabel   = provider === 'binance'
    ? 'Binance Futures WebSocket (combined stream)'
    : `Kraken WebSocket v2 (multi-subscribe)`;

  logger.info('=== Screener App — Live Mode ===');
  logger.info(`Provider:  ${feedLabel}`);
  logger.info(`Pairs:     ${pairs.length} streams — ${uniqueSyms} symbols`);
  pairs.forEach((p) =>
    logger.info(`           ${p.symbol} ${p.timeframe}  EMA${p.emaFast}/${p.emaSlow}`),
  );

  // ── Log active dev flags ──────────────────────────────────────────────────
  if (config.flags.dryRun)          logger.warn('[Config] DRY_RUN=true — Postgres suppressed');
  if (config.flags.feedsDisabled)   logger.warn('[Config] FEEDS_DISABLED=true — market data feeds will not start');
  if (config.flags.redisDisabled)   logger.warn('[Config] REDIS_DISABLED=true — in-memory EMA state and dedup');
  if (config.flags.postgresDisabled) logger.warn('[Config] POSTGRES_DISABLED=true — signal persistence skipped');
  logTelegramStatus();

  // ── Probe: PostgreSQL ───────────────────────────────────────────────────────
  if (!config.flags.postgresDisabled) {
    logger.info('[DB] Probing PostgreSQL connection...');
    try {
      await query('SELECT 1');
      appStatus.postgresReady = true;
      logger.info('[DB] PostgreSQL OK');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error('[DB] Cannot connect to PostgreSQL:', msg);
      logger.error('[DB] Fix: set POSTGRES_DISABLED=true or start PostgreSQL (brew services start postgresql@16)');
      process.exit(1);
    }
  }

  // ── Probe: Redis ────────────────────────────────────────────────────────────
  if (!config.flags.redisDisabled) {
    logger.info('[Redis] Probing Redis connection...');
    try {
      const redis = getRedis();
      await redis.ping();
      appStatus.redisReady = true;
      logger.info('[Redis] Redis OK');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error('[Redis] Cannot connect to Redis:', msg);
      logger.error('[Redis] Fix: set REDIS_DISABLED=true or start Redis (brew services start redis)');
      process.exit(1);
    }
  }

  // ── Start HTTP server ───────────────────────────────────────────────────────
  const app = createApp();
  startServer(app);

  // ── Start Telegram update polling (for user connection flow) ─────────────────
  startPolling();

  // ── Feeds: skip entirely when FEEDS_DISABLED=true (or DRY_RUN=true) ──────────
  if (config.flags.feedsDisabled) {
    logger.warn('[Config] FEEDS_DISABLED=true — market data feeds skipped, HTTP + Telegram only');

    const shutdown = async (signal: string): Promise<void> => {
      logger.info(`[Main] Received ${signal}, shutting down...`);
      stopPolling();
      await closePool();
      await closeRedis();
      process.exit(0);
    };
    process.on('SIGINT',  () => void shutdown('SIGINT'));
    process.on('SIGTERM', () => void shutdown('SIGTERM'));
    return;
  }

  // ── Create shared MultiFeed (one WS for all pairs) ──────────────────────────
  const multiFeed = provider === 'binance'
    ? new BinanceMultiFeed(pairs, {
        wsUrl:   config.binance.wsUrl,
        restUrl: config.binance.restUrl,
      })
    : new KrakenMultiFeed(pairs, {
        wsUrl:         config.kraken.wsUrl,
        tlsSkipVerify: config.kraken.tlsSkipVerify,
      });

  // ── Create engine / scanner pool (merges config file + DB screener_configs) ─
  // Binance: AssetEngine per symbol — no makeFeedFactory needed (registered inside initPool).
  // Kraken:  legacy Scanner per combo — makeFeedFactory still required.
  const makeFeedFactory = provider === 'kraken'
    ? (pair: (typeof pairs)[0]): FeedFactory =>
        (onCandleClosed) => (multiFeed as KrakenMultiFeed).getRoutedFeed(pair, onCandleClosed)
    : undefined;

  await initPool(pairs, multiFeed, makeFeedFactory);

  // ── Step 1: Start all scanners (registers callbacks, Redis restore) ──────────
  // Must complete before multiFeed.start() so the callback registry is fully
  // populated before bootstrap candles are dispatched.
  await startAll();

  // ── Step 2: Bootstrap (REST) + connect single WebSocket ─────────────────────
  await multiFeed.start();

  // ── Step 3: Background historical backfill (non-blocking) ────────────────────
  // Runs after WebSocket is live so healthcheck passes immediately.
  // Idempotent — skips symbols already covered by 90 days of candle data.
  const backfillSymbols = [...new Set(pairs.map((p) => p.symbol))];
  runBackfillJob(backfillSymbols).catch((err: unknown) => {
    logger.warn('[Main] Background backfill failed:', err instanceof Error ? err.message : err);
  });

  // ── Graceful shutdown ───────────────────────────────────────────────────────
  const shutdown = async (signal: string): Promise<void> => {
    logger.info(`[Main] Received ${signal}, shutting down...`);
    stopPolling();
    stopAll();
    multiFeed.stop();
    await closePool();
    await closeRedis();
    logger.info('[Main] Shutdown complete');
    process.exit(0);
  };

  process.on('SIGINT',  () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  process.on('uncaughtException', (err: Error) => {
    logger.error('[Main] Uncaught exception:', err);
    process.exit(1);
  });

  process.on('unhandledRejection', (reason: unknown) => {
    logger.error('[Main] Unhandled rejection:', reason);
    process.exit(1);
  });
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function logTelegramStatus(): void {
  if (config.flags.telegramDisabled) {
    logger.warn('[Telegram] Disabled — signals will be logged to terminal only');
    logger.warn('[Telegram] Set TELEGRAM_DISABLED=false and provide credentials to send real alerts');
    return;
  }
  if (!config.telegram.botToken) {
    logger.warn('[Telegram] Enabled but TELEGRAM_BOT_TOKEN is missing — alerts will fail at send time');
    return;
  }
  if (!config.telegram.chatId) {
    logger.warn('[Telegram] Enabled but TELEGRAM_CHAT_ID is missing — alerts will fail at send time');
    return;
  }
  logger.info('[Telegram] Enabled and configured — alerts will be sent to chatId=' + config.telegram.chatId);
}

main().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`\n[Fatal] Startup failed: ${msg}`);
  if (err instanceof Error && err.stack) {
    console.error(err.stack);
  }
  console.error('\nCheck the logs above for actionable fix instructions.\n');
  process.exit(1);
});
