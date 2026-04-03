import express, { Request, Response } from 'express';
import { config } from '../config/env';
import { expandedPairs } from '../config/scanPairs';
import { getRecentSignals } from '../persistence/repositories/signalRepo';
import { getEmaState } from '../persistence/redis';
import { logger } from '../utils/logger';
import {
  getConnection,
  createPendingConnection,
  removeConnection,
  sendToUser,
} from '../dispatcher/telegramConnect';
import { verifyJWT } from './middleware/auth';
import { authRouter } from './routes/authRoutes';
import { screenerRouter } from './routes/screenerRoutes';
import { candleRouter } from './routes/candleRoutes';
import { adminRouter } from './routes/adminRoutes';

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

  // ── CORS — allow frontend on any origin (Railway, Vercel, localhost) ──────
  app.use((_req: Request, res: Response, next) => {
    res.setHeader('Access-Control-Allow-Origin',  '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-User-Id');
    if (_req.method === 'OPTIONS') { res.sendStatus(204); return; }
    next();
  });

  // ── Auth routes ───────────────────────────────────────────────────────────
  app.use('/auth', authRouter);

  // ── Screener CRUD routes (JWT required) ───────────────────────────────────
  app.use('/screeners', verifyJWT, screenerRouter);

  // ── Candle data (public — market data, no auth required) ──────────────────
  app.use('/candles', candleRouter);

  // ── Admin API (no JWT — admin auth is frontend-only password gate) ─────────
  app.use('/admin-api', adminRouter);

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
                ? 'credentials missing — set TELEGRAM_BOT_TOKEN'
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
          id:              s.id,
          signalType:      s.signal_type,
          candleCloseTime: s.candle_close_time,
          price:           s.price,
          createdAt:       s.created_at,
        })),
      });
    } catch (err: unknown) {
      logger.error('[Server] /status error:', err);
      res.status(500).json({ error: 'Internal error' });
    }
  });

  // ── Telegram user connection (JWT required) ────────────────────────────────

  const BOT_USERNAME = '@byScriptScreenerBot';

  /** GET /telegram/status */
  app.get('/telegram/status', verifyJWT, async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const conn = await getConnection(userId);
    res.json({
      connected:   !!conn,
      botUsername: BOT_USERNAME,
      ...(conn && {
        displayName: conn.firstName,
        username:    conn.username ? `@${conn.username}` : undefined,
      }),
    });
  });

  /** POST /telegram/connect/request */
  app.post('/telegram/connect/request', verifyJWT, async (req: Request, res: Response) => {
    const userId = req.user!.id;
    if (!config.telegram.botToken) {
      res.status(503).json({ error: 'Bot not configured — set TELEGRAM_BOT_TOKEN' });
      return;
    }
    const token = await createPendingConnection(userId);
    res.json({
      botUsername: BOT_USERNAME,
      deepLink:    `https://t.me/byScriptScreenerBot?start=${token}`,
    });
  });

  /** POST /telegram/connect/verify */
  app.post('/telegram/connect/verify', verifyJWT, async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const conn = await getConnection(userId);
    if (!conn) {
      res.json({ success: false });
      return;
    }
    res.json({
      success:     true,
      displayName: conn.firstName,
      username:    conn.username ? `@${conn.username}` : undefined,
    });
  });

  /** POST /telegram/test */
  app.post('/telegram/test', verifyJWT, async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const conn = await getConnection(userId);
    if (!conn) { res.status(400).json({ error: 'Telegram not connected' }); return; }

    const result = await sendToUser(
      conn.chatId,
      '🔔 <b>Test Alert</b>\n\nYour Screener App notifications are working correctly!\n\n<i>This is a test message sent from your connected account.</i>',
    );
    res.json({ sent: result.ok });
  });

  /** POST /telegram/disconnect */
  app.post('/telegram/disconnect', verifyJWT, async (req: Request, res: Response) => {
    const userId = req.user!.id;
    await removeConnection(userId);
    logger.info(`[TelegramConnect] User id=${userId} disconnected`);
    res.json({ ok: true });
  });

  return app;
}

export function startServer(app: express.Application): void {
  app.listen(config.app.port, () => {
    logger.info(`[Server] Listening on http://localhost:${config.app.port}`);
  });
}
