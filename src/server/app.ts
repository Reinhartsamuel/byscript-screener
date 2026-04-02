import express, { Request, Response } from 'express';
import { config } from '../config/env';
import { expandedPairs } from '../config/scanPairs';
import { getRecentSignals } from '../persistence/repositories/signalRepo';
import { getEmaState } from '../persistence/redis';
import { logger } from '../utils/logger';

// ─── AppStatus ────────────────────────────────────────────────────────────────

/** Per-scanner live status tracked by Scanner.onCandle() and Scanner.stop() */
export interface ScannerStatus {
  wsConnected:         boolean;
  lastCandleCloseTime: number | null;
  lastSignalKey:       string | null;
  emaFast:             number;
  emaSlow:             number;
}

/**
 * Shared mutable status object.
 * Updated by Scanner (per-pair fields), MultiFeed (wsConnected),
 * HistoricalFeed (replay fields), and Telegram dispatcher.
 */
export const appStatus = {
  // ── Per-scanner state — keyed by "SYMBOL:timeframe" e.g. "BTCUSDT:1m" ──────
  scannerStatus: {} as Record<string, ScannerStatus>,

  // ── Overall / provider-level ───────────────────────────────────────────────
  /** True when at least one scanner is receiving candles */
  wsConnected:     false,
  /** Most recent signal key across all scanners (for quick-glance monitoring) */
  lastSignalKey:   null as string | null,

  // ── Infrastructure ─────────────────────────────────────────────────────────
  redisReady:    false,
  postgresReady: false,

  // ── Historical replay ──────────────────────────────────────────────────────
  replayCandlesTotal:     0,
  replayCandlesProcessed: 0,
  replayCompleted:        false,

  // ── Telegram ───────────────────────────────────────────────────────────────
  lastTelegramStatus: null as 'sent' | 'failed' | 'suppressed' | null,
};

// ─── Express App ──────────────────────────────────────────────────────────────

export function createApp(): express.Application {
  const app = express();
  app.use(express.json());

  // ── Health ────────────────────────────────────────────────────────────────
  app.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', ts: new Date().toISOString() });
  });

  // ── Status ────────────────────────────────────────────────────────────────
  app.get('/status', async (_req: Request, res: Response) => {
    try {
      const isReplay = config.flags.historicalReplay;

      // ── Per-pair EMA states (parallel, non-fatal) ──────────────────────────
      let pairs: ReturnType<typeof expandedPairs> = [];
      let emaStates: (Awaited<ReturnType<typeof getEmaState>>)[] = [];

      if (!isReplay) {
        try {
          pairs = expandedPairs();
          emaStates = await Promise.all(
            pairs.map((p) =>
              getEmaState(p.symbol, p.timeframe).catch(() => null),
            ),
          );
        } catch {
          // scan_config.json missing or invalid — degrade gracefully
        }
      } else {
        // Replay: single scanner, use config.scanner fields
        pairs = [{
          symbol:       config.scanner.symbol,
          krakenSymbol: '',
          timeframe:    config.scanner.timeframe,
          emaFast:      config.scanner.emaFast,
          emaSlow:      config.scanner.emaSlow,
          pairKey:      `${config.scanner.symbol}:${config.scanner.timeframe}`,
        }];
        emaStates = [await getEmaState(config.scanner.symbol, config.scanner.timeframe).catch(() => null)];
      }

      // ── Build per-scanner breakdown ────────────────────────────────────────
      const scannersOut: Record<string, object> = {};
      for (let i = 0; i < pairs.length; i++) {
        const pair      = pairs[i];
        const emaState  = emaStates[i] ?? null;
        if (!pair) continue;
        const status    = appStatus.scannerStatus[pair.pairKey];

        scannersOut[pair.pairKey] = {
          symbol:              pair.symbol,
          timeframe:           pair.timeframe,
          emaFast:             pair.emaFast,
          emaSlow:             pair.emaSlow,
          wsConnected:         status?.wsConnected        ?? false,
          lastCandleCloseTime: status?.lastCandleCloseTime != null
            ? new Date(status.lastCandleCloseTime).toISOString()
            : null,
          lastSignalKey:       status?.lastSignalKey ?? null,
          emaState,
        };
      }

      // ── Aggregate feed health ──────────────────────────────────────────────
      const allStatuses  = Object.values(appStatus.scannerStatus);
      const activeCount  = allStatuses.filter((s) => s.wsConnected).length;
      const totalCount   = pairs.length;
      const providerLabel = isReplay
        ? 'historical_replay'
        : config.app.marketDataProvider === 'binance'
          ? 'binance_websocket'
          : 'kraken_websocket';

      // ── Recent signals (Postgres, may be empty) ────────────────────────────
      const recentSignals = await getRecentSignals(5);

      res.json({
        mode: isReplay ? 'historical_replay' : 'live',

        ...(isReplay && {
          replay: {
            file:             config.replay.file,
            intervalMs:       config.replay.intervalMs,
            candlesTotal:     appStatus.replayCandlesTotal,
            candlesProcessed: appStatus.replayCandlesProcessed,
            completed:        appStatus.replayCompleted,
          },
        }),

        feed: isReplay
          ? {
              provider:       'historical_replay',
              wsConnected:    false,
              liveFeed:       false,
              totalScanners:  1,
              activeScanners: appStatus.replayCandlesProcessed > 0 ? 1 : 0,
            }
          : {
              provider:       providerLabel,
              wsConnected:    appStatus.wsConnected,
              liveFeed:       true,
              totalScanners:  totalCount,
              activeScanners: activeCount,
              lastSignalKey:  appStatus.lastSignalKey,
            },

        scanners: scannersOut,

        dependencies: {
          redis: {
            enabled: !config.flags.redisDisabled,
            ready:   config.flags.redisDisabled ? null : appStatus.redisReady,
            note:    config.flags.redisDisabled ? 'in-memory fallback active' : undefined,
          },
          postgres: {
            enabled: !config.flags.postgresDisabled,
            ready:   config.flags.postgresDisabled ? null : appStatus.postgresReady,
            note:    config.flags.postgresDisabled ? 'persistence disabled' : undefined,
          },
          telegram: {
            enabled:        !config.flags.telegramDisabled,
            configured:     config.telegram.configured,
            lastSendStatus: appStatus.lastTelegramStatus,
            note: config.flags.telegramDisabled
              ? 'messages are only logged'
              : !config.telegram.configured
                ? 'credentials missing — set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID'
                : undefined,
          },
        },

        flags: {
          redisDisabled:    config.flags.redisDisabled,
          postgresDisabled: config.flags.postgresDisabled,
          telegramDisabled: config.flags.telegramDisabled,
          dryRun:           config.flags.dryRun,
          historicalReplay: config.flags.historicalReplay,
        },

        recentSignals: recentSignals.map((s) => ({
          id:             s.id,
          signalType:     s.signal_type,
          candleCloseTime: s.candle_close_time,
          price:          s.price,
          createdAt:      s.created_at,
        })),
      });
    } catch (err: unknown) {
      logger.error('[Server] /status error:', err);
      res.status(500).json({ error: 'Internal error' });
    }
  });

  return app;
}

export function startServer(app: express.Application): void {
  app.listen(config.app.port, () => {
    logger.info(`[Server] Listening on http://localhost:${config.app.port}`);
  });
}
