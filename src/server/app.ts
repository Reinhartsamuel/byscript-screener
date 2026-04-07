import express, { Request, Response } from 'express';
import { config } from '../config/env';
import { query } from '../persistence/db';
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
import { addSseClient, removeSseClient } from './sse';

// ─── AppStatus ────────────────────────────────────────────────────────────────

/**
 * Shared mutable status object.
 * Updated by BinanceMultiFeed, AssetEngine, index.ts, and Telegram dispatcher.
 */
export const appStatus = {
  // ── WebSocket ─────────────────────────────────────────────────────────────
  wsConnected: false,
  wsSymbols:   [] as string[],

  // ── Last candle received per symbol (epoch ms) ────────────────────────────
  lastCandle: {} as Record<string, number>,

  // ── Screener counts ───────────────────────────────────────────────────────
  activeScreeners: 0,

  // ── Recent signals (last 20, populated per /status request) ──────────────
  recentSignals: [] as Array<{
    id:         number;
    symbol:     string;
    timeframe:  string;
    signalType: string;
    price:      number;
    createdAt:  string;
  }>,

  // ── Infrastructure ────────────────────────────────────────────────────────
  redisReady:    false,
  postgresReady: false,

  // ── Telegram ──────────────────────────────────────────────────────────────
  lastTelegramStatus: null as 'sent' | 'failed' | 'suppressed' | null,

  // ── Historical replay ─────────────────────────────────────────────────────
  replayCandlesTotal:     0,
  replayCandlesProcessed: 0,
  replayCompleted:        false,
};

// ─── Express App ──────────────────────────────────────────────────────────────

export function createApp(): express.Application {
  const app = express();
  app.use(express.json({ limit: '50mb' }));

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
      // Fetch active screener count from DB
      let activeScreeners = 0;
      try {
        const rows = await query<{ count: string }>(
          `SELECT COUNT(*) AS count FROM screener_configs WHERE enabled = TRUE AND user_id IS NOT NULL`,
        );
        activeScreeners = parseInt(rows[0]?.count ?? '0', 10);
      } catch { /* ignore — DB may not be ready yet */ }

      // Fetch recent signals from DB
      let recentSignals: typeof appStatus.recentSignals = [];
      try {
        const rows = await query<{
          id:          number;
          symbol:      string;
          timeframe:   string;
          signal_type: string;
          price:       string;
          created_at:  string;
        }>(
          `SELECT id, symbol, timeframe, signal_type, price, created_at
           FROM screener_signal_events
           ORDER BY created_at DESC
           LIMIT 20`,
        );
        recentSignals = rows.map((r) => ({
          id:         r.id,
          symbol:     r.symbol,
          timeframe:  r.timeframe,
          signalType: r.signal_type,
          price:      parseFloat(r.price),
          createdAt:  r.created_at,
        }));
      } catch { /* ignore */ }

      res.json({
        mode:        'live',
        wsConnected: appStatus.wsConnected,
        symbols:     appStatus.wsSymbols,
        lastCandle:  appStatus.lastCandle,
        activeScreeners,
        dependencies: {
          redis: {
            enabled: true,
            ready:   appStatus.redisReady,
          },
          postgres: {
            enabled: true,
            ready:   appStatus.postgresReady,
          },
          telegram: {
            enabled:    !config.flags.telegramDisabled,
            configured: Boolean(config.telegram.botToken && config.telegram.chatId),
          },
        },
        recentSignals,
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
      '📊 <b>byScript Screener</b>\n\n✅ Notifications are working correctly.\n\n<i>You\'ll receive alerts here when your screener conditions are triggered.</i>',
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

  /**
   * GET /events — SSE stream
   * Frontend subscribes here to receive real-time candle close events.
   * Requires JWT auth (via Authorization header or ?token= query param for EventSource).
   */
  app.get('/events', verifyJWT, (req: Request, res: Response) => {
    res.setHeader('Content-Type',      'text/event-stream');
    res.setHeader('Cache-Control',     'no-cache');
    res.setHeader('Connection',        'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no'); // disable nginx buffering

    // Initial heartbeat so the client knows the connection is alive
    res.write('data: {"type":"connected"}\n\n');

    addSseClient(res);

    // Heartbeat every 30 s to keep the connection alive through proxies
    const heartbeat = setInterval(() => {
      try { res.write('data: {"type":"ping"}\n\n'); } catch { /* ignore */ }
    }, 30_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      removeSseClient(res);
    });
  });

  return app;
}

export function startServer(app: express.Application): void {
  app.listen(config.app.port, () => {
    logger.info(`[Server] Listening on http://localhost:${config.app.port}`);
  });
}
