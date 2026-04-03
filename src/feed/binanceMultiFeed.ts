import WebSocket from 'ws';
import axios from 'axios';
import { Candle, BinanceKlineRow } from './types';
import { ScanPair } from '../config/scanPairs';
import { appStatus } from '../server/app';
import { insertCandle1m } from '../persistence/repositories/candleRepo';
import { logger } from '../utils/logger';

// ─── Types ────────────────────────────────────────────────────────────────────

type CandleClosedHandler = (candle: Candle) => Promise<void>;

interface Feed {
  start(): Promise<void>;
  stop(): void;
}

/** Binance combined stream message wrapper */
interface BinanceCombinedMessage {
  stream: string;
  data: {
    e: string;
    k: {
      t: number;
      T: number;
      s: string;
      i: string;
      o: string;
      c: string;
      h: string;
      l: string;
      v: string;
      x: boolean;
    };
  };
}

interface MultiFeedOptions {
  wsUrl:   string;
  restUrl: string;
}

const RECONNECT_BASE_MS  = 1_000;
const RECONNECT_MAX_MS   = 30_000;
const BOOTSTRAP_LIMIT    = 200;
const BOOTSTRAP_BATCH    = 5;    // max concurrent REST calls
const BOOTSTRAP_GAP_MS   = 200;  // delay between batches

// ─── BinanceMultiFeed ─────────────────────────────────────────────────────────

/**
 * Single combined-stream WebSocket connection that fans out 1m candles to N Scanner callbacks.
 *
 * Architecture (Phase 2):
 *   1. Each Scanner registers a callback via getRoutedFeed(symbol, ...).start()
 *   2. After all scanners have registered, call multiFeed.start() once
 *   3. start() bootstraps all unique symbols (1m REST only) then opens one combined WS
 *   4. Every incoming 1m kline close is fanned out to ALL handlers for that symbol
 *      — each Scanner applies its own bucket-close check to decide whether to process
 *
 * Registry key: lowercase symbol (e.g. "btcusdt")
 * WS streams:   one @kline_1m per unique symbol (3 streams instead of 13)
 */
const HEARTBEAT_INTERVAL_MS = 30_000;  // send ping every 30s
const HEARTBEAT_TIMEOUT_MS  = 10_000;  // expect pong within 10s

export class BinanceMultiFeed {
  private readonly pairs:    ScanPair[];
  private readonly opts:     MultiFeedOptions;

  /** symbol → handlers[], e.g. "btcusdt" → [Scanner1m.onCandle, Scanner5m.onCandle, ...] */
  private readonly registry  = new Map<string, CandleClosedHandler[]>();

  private ws:               WebSocket | null = null;
  private destroyed         = false;
  private reconnectDelay    = RECONNECT_BASE_MS;

  // ── Heartbeat ──────────────────────────────────────────────────────────────
  private heartbeatTimer:  ReturnType<typeof setInterval> | null = null;
  private pongTimer:       ReturnType<typeof setTimeout>  | null = null;
  private pongReceived     = false;

  constructor(pairs: ScanPair[], opts: MultiFeedOptions) {
    this.pairs = pairs;
    this.opts  = opts;
  }

  /**
   * Returns a thin Feed adapter for a single symbol.
   * Calling start() on the returned Feed only registers the callback —
   * it does NOT open a WebSocket or fetch any data.
   * Call BinanceMultiFeed.start() separately to bootstrap + open the WS.
   *
   * Multiple scanners for the same symbol (different timeframes / EMA combos) all
   * register here and receive every 1m candle — each Scanner applies its own
   * bucket-close check internally.
   */
  getRoutedFeed(symbol: string, onCandleClosed: CandleClosedHandler): Feed {
    const sym = symbol.toLowerCase();
    const self = this;
    return {
      start: async (): Promise<void> => {
        const existing = self.registry.get(sym) ?? [];
        existing.push(onCandleClosed);
        self.registry.set(sym, existing);
        logger.info(`[BinanceMultiFeed] Registered handler for ${sym} (total: ${existing.length})`);
      },
      stop: (): void => {
        // Lifecycle is managed by BinanceMultiFeed — individual feeds are no-ops
      },
    };
  }

  /**
   * Bootstrap all unique symbols via 1m REST (batched), then open the combined WS.
   * Must be called AFTER all Scanner.start() calls have completed so the
   * callback registry is fully populated before bootstrap candles are dispatched.
   */
  async start(): Promise<void> {
    const uniqueSymbols = this.uniqueSymbols();
    logger.info(
      `[BinanceMultiFeed] Starting — ${uniqueSymbols.length} unique symbols, 1m stream per symbol`,
    );
    await this.bootstrapAll(uniqueSymbols);
    this.connect(uniqueSymbols);
  }

  stop(): void {
    this.destroyed = true;
    this.stopHeartbeat();
    this.ws?.terminate();
    this.ws = null;
    appStatus.wsConnected = false;
  }

  // ─── Heartbeat ──────────────────────────────────────────────────────────────

  private startHeartbeat(ws: WebSocket): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (ws.readyState !== WebSocket.OPEN) return;
      this.pongReceived = false;
      ws.ping();
      this.pongTimer = setTimeout(() => {
        if (!this.pongReceived) {
          logger.warn('[BinanceMultiFeed] Pong timeout — forcing reconnect');
          ws.terminate();
        }
      }, HEARTBEAT_TIMEOUT_MS);
    }, HEARTBEAT_INTERVAL_MS);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) { clearInterval(this.heartbeatTimer); this.heartbeatTimer = null; }
    if (this.pongTimer)      { clearTimeout(this.pongTimer);       this.pongTimer      = null; }
  }

  // ─── Bootstrap ──────────────────────────────────────────────────────────────

  private async bootstrapAll(symbols: string[]): Promise<void> {
    for (let i = 0; i < symbols.length; i += BOOTSTRAP_BATCH) {
      const batch = symbols.slice(i, i + BOOTSTRAP_BATCH);
      await Promise.all(batch.map((sym) => this.bootstrapOne(sym)));
      if (i + BOOTSTRAP_BATCH < symbols.length) {
        await sleep(BOOTSTRAP_GAP_MS);
      }
    }
    logger.info('[BinanceMultiFeed] All symbols bootstrapped (1m candles)');
  }

  private async bootstrapOne(symbol: string): Promise<void> {
    const sym      = symbol.toLowerCase();
    const handlers = this.registry.get(sym);
    if (!handlers?.length) {
      logger.warn(`[BinanceMultiFeed] No handlers for ${symbol} — skipping bootstrap`);
      return;
    }

    logger.info(`[BinanceMultiFeed] Bootstrapping ${symbol} 1m`);
    const { data } = await axios.get<BinanceKlineRow[]>(
      `${this.opts.restUrl}/fapi/v1/klines`,
      {
        params:  { symbol, interval: '1m', limit: BOOTSTRAP_LIMIT },
        timeout: 15_000,
      },
    );

    const closed = data.slice(0, -1); // exclude the still-open last candle
    for (const row of closed) {
      const candle = rowToCandle(row, symbol, '1m');
      // Persist to TimescaleDB (non-fatal fire-and-forget)
      insertCandle1m(candle).catch((err: unknown) => {
        logger.warn('[BinanceMultiFeed] Failed to persist bootstrap candle:', err);
      });
      // Fan-out to all handlers for this symbol
      await Promise.all(handlers.map((h) => h(candle)));
    }
    logger.info(
      `[BinanceMultiFeed] Bootstrap done ${symbol} 1m — ${closed.length} candles`,
    );
  }

  // ─── WebSocket ──────────────────────────────────────────────────────────────

  private connect(symbols: string[]): void {
    if (this.destroyed) return;

    // One @kline_1m stream per unique symbol
    const streamPath = symbols.map((s) => `${s.toLowerCase()}@kline_1m`).join('/');
    const wsUrl = `${this.opts.wsUrl}/${streamPath}`;

    logger.info(
      `[BinanceMultiFeed] Connecting combined stream — ${symbols.length} symbols (1m only)`,
    );

    const ws = new WebSocket(wsUrl);
    this.ws  = ws;

    ws.on('open', () => {
      logger.info('[BinanceMultiFeed] Combined stream connected');
      appStatus.wsConnected = true;
      this.reconnectDelay = RECONNECT_BASE_MS;
      this.startHeartbeat(ws);
    });

    ws.on('pong', () => {
      this.pongReceived = true;
      if (this.pongTimer) { clearTimeout(this.pongTimer); this.pongTimer = null; }
    });

    ws.on('message', (raw: Buffer) => {
      let msg: BinanceCombinedMessage;
      try {
        msg = JSON.parse(raw.toString()) as BinanceCombinedMessage;
      } catch {
        return;
      }

      if (msg.data?.e !== 'kline' || !msg.data.k.x) return;

      const sym      = msg.data.k.s.toLowerCase();
      const handlers = this.registry.get(sym);
      if (!handlers?.length) return;

      const candle: Candle = {
        symbol:    msg.data.k.s,
        interval:  msg.data.k.i,
        openTime:  msg.data.k.t,
        closeTime: msg.data.k.T,
        open:      parseFloat(msg.data.k.o),
        high:      parseFloat(msg.data.k.h),
        low:       parseFloat(msg.data.k.l),
        close:     parseFloat(msg.data.k.c),
        volume:    parseFloat(msg.data.k.v),
        isClosed:  true,
      };

      // Persist every live 1m candle to TimescaleDB (non-fatal, fire-and-forget)
      insertCandle1m(candle).catch((err: unknown) => {
        logger.warn('[BinanceMultiFeed] Failed to persist live candle:', err);
      });

      // Fan-out to all handlers for this symbol
      for (const handler of handlers) {
        handler(candle).catch((err: unknown) => {
          logger.error(`[BinanceMultiFeed] Handler error for ${sym}:`, err);
        });
      }
    });

    ws.on('error', (err: Error) => {
      logger.error('[BinanceMultiFeed] WebSocket error:', err.message);
    });

    ws.on('close', (code: number) => {
      appStatus.wsConnected = false;
      this.stopHeartbeat();
      if (this.destroyed) return;
      logger.warn(
        `[BinanceMultiFeed] WebSocket closed (code=${code}), reconnecting in ${this.reconnectDelay}ms`,
      );
      this.scheduleReconnect();
    });
  }

  private scheduleReconnect(): void {
    setTimeout(async () => {
      if (this.destroyed) return;
      const symbols = this.uniqueSymbols();
      try {
        await this.bootstrapAll(symbols);
      } catch (err: unknown) {
        logger.error('[BinanceMultiFeed] Re-bootstrap failed:', err);
      }
      this.connect(symbols);
    }, this.reconnectDelay);

    this.reconnectDelay = Math.min(this.reconnectDelay * 2, RECONNECT_MAX_MS);
  }

  private uniqueSymbols(): string[] {
    return [...new Set(this.pairs.map((p) => p.symbol))];
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function rowToCandle(row: BinanceKlineRow, symbol: string, interval: string): Candle {
  return {
    symbol,
    interval,
    openTime:  row[0],
    closeTime: row[6],
    open:      parseFloat(row[1]),
    high:      parseFloat(row[2]),
    low:       parseFloat(row[3]),
    close:     parseFloat(row[4]),
    volume:    parseFloat(row[5]),
    isClosed:  true,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((res) => setTimeout(res, ms));
}
