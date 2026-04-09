import WebSocket from 'ws';
import { insertCandle } from '../persistence/repositories/candleRepo';
import { broadcastCandle } from '../server/sse';
import { logger } from '../utils/logger';
import { scheduleGapCheck } from './fcsGapCheck';
import { FCS_SYMBOLS } from '../config/fcsSymbols';

const FCS_WEBSOCKET_KEY = 'fcs_socket_demo';
const FCS_WS_URL        = 'wss://ws-v4.fcsapi.com/ws';

interface SymbolState {
  lastCandleTime: number;
  lastCandle: { o: number; h: number; l: number; c: number; v: number } | null;
}

export function startFcsForexFeed(): void {
  let ws: WebSocket;
  let pingInterval: NodeJS.Timeout;

  // Per-symbol state keyed by wsSymbol (e.g. 'FX:XAUUSD')
  const symbolState = new Map<string, SymbolState>();
  for (const sym of FCS_SYMBOLS) {
    symbolState.set(sym.wsSymbol, { lastCandleTime: 0, lastCandle: null });
  }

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

      // ── Welcome → join all configured symbols ───────────────────────────────
      if (msg.short === 'welcome' || msg.type === 'welcome') {
        for (const sym of FCS_SYMBOLS) {
          logger.info(`[FCS] Joining ${sym.wsSymbol} @ ${sym.wsTimeframe}m`);
          ws.send(JSON.stringify({
            type:      'join_symbol',
            symbol:    sym.wsSymbol,
            timeframe: sym.wsTimeframe,
          }));
        }
        pingInterval = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);
        return;
      }

      // ── Joined room confirmation ────────────────────────────────────────────
      if (msg.type === 'message' && msg.short === 'joined_room') {
        logger.info(`[FCS] Joined room: ${String(msg.symbol ?? '')}`);
        return;
      }

      if (msg.type !== 'price' || !msg.prices) return;

      const { mode } = msg.prices as { mode: string };
      if (mode !== 'initial' && mode !== 'candle') return;

      // Route message to the correct symbol config
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const wsSymbol = String((msg as any).symbol ?? '');
      const cfg      = FCS_SYMBOLS.find((s) => s.wsSymbol === wsSymbol);
      if (!cfg) return;

      const state = symbolState.get(cfg.wsSymbol)!;
      const p     = msg.prices;

      // ── Initial snapshot — seed state, do NOT insert to DB ─────────────────
      if (mode === 'initial') {
        state.lastCandleTime = Number(p.t);
        state.lastCandle     = { o: Number(p.o), h: Number(p.h), l: Number(p.l), c: Number(p.c), v: Number(p.v) || 0 };
        logger.info(`[FCS] Initial candle seeded: ${cfg.dbSymbol} t=${new Date(state.lastCandleTime * 1000).toISOString()} c=${p.c}`);
        return;
      }

      // ── Live candle update ──────────────────────────────────────────────────
      if (mode === 'candle') {
        const t = Number(p.t);
        const o = Number(p.o);
        const h = Number(p.h);
        const l = Number(p.l);
        const c = Number(p.c);
        const v = Number(p.v) || 0;

        if (state.lastCandleTime !== 0 && t !== state.lastCandleTime) {
          // Previous candle just closed — state.lastCandle holds its final OHLCV
          const closedOpenTime = state.lastCandleTime;
          const closed         = state.lastCandle!;

          insertCandle(
            {
              symbol:              cfg.dbSymbol,
              interval:            cfg.timeframe,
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
            cfg.provider,
            cfg.category,
            cfg.market,
          )
            .then(() => {
              logger.info(`[FCS] Candle closed & inserted: ${cfg.dbSymbol} ${new Date(closedOpenTime * 1000).toISOString()}`);
              broadcastCandle(cfg.dbSymbol, cfg.timeframe);
              scheduleGapCheck(cfg, closedOpenTime);
            })
            .catch((err: unknown) => logger.error('[FCS] Insert failed:', err));
        }

        // Update live state
        state.lastCandle     = { o, h, l, c, v };
        state.lastCandleTime = t;

        // Broadcast live (non-closed) update to frontend
        broadcastCandle(cfg.dbSymbol, cfg.timeframe);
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
