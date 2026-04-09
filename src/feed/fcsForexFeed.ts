import WebSocket from 'ws';
import { insertCandle } from '../persistence/repositories/candleRepo';
import { broadcastCandle } from '../server/sse';
import { logger } from '../utils/logger';
import { scheduleGapCheck } from './fcsGapCheck';

const FCS_WEBSOCKET_KEY = 'fcs_socket_demo';
const FCS_WS_URL        = 'wss://ws-v4.fcsapi.com/ws';

const DB_PROVIDER  = 'fcsapi';
const DB_CATEGORY  = 'commodities';
const DB_MARKET    = 'spot';

export function startFcsForexFeed(): void {
  let ws: WebSocket;
  let pingInterval: NodeJS.Timeout;
  let lastCandleTime = 0;
  let lastCandle: { o: number; h: number; l: number; c: number; v: number } | null = null;

  function connect(): void {
    logger.info('[FCS] Connecting...');
    ws = new WebSocket(`${FCS_WS_URL}?access_key=${FCS_WEBSOCKET_KEY}`);

    ws.on('open', () => {
      logger.info('[FCS] Socket open — waiting for welcome...');
    });

    ws.on('message', (raw) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let msg: any;
      try { msg = JSON.parse(raw.toString()); } catch { return; }

      // ── Welcome → join XAUUSD 1h room ──────────────────────────────────────
      if (msg.short === 'welcome' || msg.type === 'welcome') {
        logger.info('[FCS] Welcome — joining FX:XAUUSD 1h');
        ws.send(JSON.stringify({
          type:      'join_symbol',
          symbol:    'FX:XAUUSD',
          timeframe: '60',
        }));
        pingInterval = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);
        return;
      }

      // ── Joined room confirmation ────────────────────────────────────────────
      if (msg.type === 'message' && msg.short === 'joined_room') {
        logger.info('[FCS] Joined room for FX:XAUUSD');
        return;
      }

      if (msg.type !== 'price' || !msg.prices) return;

      const { mode } = msg.prices as { mode: string };

      // ── Initial snapshot — seed state, do NOT insert to DB ─────────────────
      if (mode === 'initial') {
        const p = msg.prices;
        lastCandleTime = Number(p.t);
        lastCandle     = { o: Number(p.o), h: Number(p.h), l: Number(p.l), c: Number(p.c), v: Number(p.v) || 0 };
        logger.info(`[FCS] Initial candle seeded: t=${new Date(lastCandleTime * 1000).toISOString()} c=${p.c}`);
        return;
      }

      // ── Live candle update ─────────────────────────────────────────────────
      if (mode === 'candle') {
        const p = msg.prices;
        const t = Number(p.t);
        const o = Number(p.o);
        const h = Number(p.h);
        const l = Number(p.l);
        const c = Number(p.c);
        const v = Number(p.v) || 0;

        if (lastCandleTime !== 0 && t !== lastCandleTime) {
          // Previous candle just closed — lastCandle holds its final OHLCV
          const closedOpenTime = lastCandleTime;
          const closed         = lastCandle!;

          insertCandle(
            {
              symbol:              'XAUUSD',
              interval:            '1h',
              openTime:            closedOpenTime * 1000,
              closeTime:           t * 1000 - 1,
              open:                closed.o,
              high:                closed.h,
              low:                 closed.l,
              close:               closed.c,
              volume:              closed.v,
              quoteVolume:         0,
              count:               0,
              takerBuyVolume:      0,
              takerBuyQuoteVolume: 0,
              isClosed:            true,
            },
            DB_PROVIDER,
            DB_CATEGORY,
            DB_MARKET,
          )
            .then(() => {
              logger.info(`[FCS] Candle closed & inserted: ${new Date(closedOpenTime * 1000).toISOString()}`);
              broadcastCandle('XAUUSD', '1h');
              scheduleGapCheck(closedOpenTime);
            })
            .catch((err: unknown) => logger.error('[FCS] Insert failed:', err));
        }

        // Update live state
        lastCandle     = { o, h, l, c, v };
        lastCandleTime = t;

        // Broadcast live (non-closed) update to frontend
        broadcastCandle('XAUUSD', '1h');
        return;
      }

      // askbid, profile → ignore silently
    });

    ws.on('close', () => {
      logger.warn('[FCS] Disconnected — reconnecting in 5s');
      clearInterval(pingInterval);
      setTimeout(connect, 5000);
    });

    ws.on('error', (err) => {
      logger.error('[FCS] Error:', err.message);
    });
  }

  connect();
}
