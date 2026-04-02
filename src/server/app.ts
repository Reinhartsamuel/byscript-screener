import express, { Request, Response } from 'express';
import { config } from '../config/env';
import { getRecentSignals } from '../persistence/repositories/signalRepo';
import { getEmaState } from '../persistence/redis';
import { logger } from '../utils/logger';

// Shared status state — updated by the scanner, startup probes, and historical feed
export const appStatus = {
  // Live feed / scanner state
  wsConnected: false,
  lastCandleCloseTime: null as number | null,
  lastSignalKey: null as string | null,
  redisReady: false,
  postgresReady: false,
  // Historical replay state (populated only when HISTORICAL_REPLAY=true)
  replayCandlesTotal: 0,
  replayCandlesProcessed: 0,
  replayCompleted: false,
  // Telegram delivery state
  lastTelegramStatus: null as 'sent' | 'failed' | 'suppressed' | null,
};

export function createApp(): express.Application {
  const app = express();
  app.use(express.json());

  app.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', ts: new Date().toISOString() });
  });

  app.get('/status', async (_req: Request, res: Response) => {
    try {
      const ema = await getEmaState(config.scanner.symbol, config.scanner.timeframe);
      const recentSignals = await getRecentSignals(5);

      res.json({
        mode: config.flags.historicalReplay ? 'historical_replay' : 'live',
        ...(config.flags.historicalReplay && {
          replay: {
            file: config.replay.file,
            intervalMs: config.replay.intervalMs,
            candlesTotal: appStatus.replayCandlesTotal,
            candlesProcessed: appStatus.replayCandlesProcessed,
            completed: appStatus.replayCompleted,
          },
        }),
        scanner: {
          symbol: config.scanner.symbol,
          timeframe: config.scanner.timeframe,
          emaFast: config.scanner.emaFast,
          emaSlow: config.scanner.emaSlow,
        },
        dependencies: {
          redis: {
            enabled: !config.flags.redisDisabled,
            ready: config.flags.redisDisabled ? null : appStatus.redisReady,
            note: config.flags.redisDisabled ? 'in-memory fallback active' : undefined,
          },
          postgres: {
            enabled: !config.flags.postgresDisabled,
            ready: config.flags.postgresDisabled ? null : appStatus.postgresReady,
            note: config.flags.postgresDisabled ? 'persistence disabled' : undefined,
          },
          telegram: {
            enabled: !config.flags.telegramDisabled,
            configured: config.telegram.configured,
            lastSendStatus: appStatus.lastTelegramStatus,
            note: config.flags.telegramDisabled
              ? 'messages are only logged'
              : !config.telegram.configured
                ? 'credentials missing — set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID'
                : undefined,
          },
        },
        flags: {
          redisDisabled: config.flags.redisDisabled,
          postgresDisabled: config.flags.postgresDisabled,
          telegramDisabled: config.flags.telegramDisabled,
          dryRun: config.flags.dryRun,
          historicalReplay: config.flags.historicalReplay,
        },
        feed: config.flags.historicalReplay
          ? {
              provider: 'historical_replay',
              wsConnected: false,
              liveFeed: false,
              lastCandleCloseTime: appStatus.lastCandleCloseTime
                ? new Date(appStatus.lastCandleCloseTime).toISOString()
                : null,
            }
          : {
              provider: config.app.marketDataProvider === 'binance'
                ? 'binance_websocket'
                : 'kraken_websocket',
              wsConnected: appStatus.wsConnected,
              liveFeed: true,
              lastCandleCloseTime: appStatus.lastCandleCloseTime
                ? new Date(appStatus.lastCandleCloseTime).toISOString()
                : null,
            },
        emaState: ema,
        lastSignalKey: appStatus.lastSignalKey,
        recentSignals: recentSignals.map((s) => ({
          id: s.id,
          signalType: s.signal_type,
          candleCloseTime: s.candle_close_time,
          price: s.price,
          createdAt: s.created_at,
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
