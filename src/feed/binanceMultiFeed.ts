import WebSocket from 'ws';
import { Candle } from './types';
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

/** Kline payload — present at root level for single-stream, under .data for combined */
interface BinanceKlineData {
  e: string;
  s: string;   // symbol
  k: {
    t: number;   // open time
    T: number;   // close time
    s: string;   // symbol
    i: string;   // interval
    o: string;   // open
    c: string;   // close
    h: string;   // high
    l: string;   // low
    v: string;   // volume (base asset)
    q: string;   // quote asset volume
    n: number;   // number of trades
    V: string;   // taker buy base asset volume
    Q: string;   // taker buy quote asset volume
    x: boolean;  // is kline closed
  };
}

/** Combined stream envelope — wraps kline data under .data */
interface BinanceCombinedMessage {
  stream?: string;
  data?:   BinanceKlineData;
  // single-stream fields present at root level
  e?: string;
  s?: string;
  k?: BinanceKlineData['k'];
}

interface MultiFeedOptions {
  wsUrl:   string;
  restUrl: string;
}

const RECONNECT_BASE_MS = 1_000;
const RECONNECT_MAX_MS  = 30_000;

// ─── BinanceMultiFeed ─────────────────────────────────────────────────────────

/**
 * Single combined-stream WebSocket that fans out closed 1m candles per symbol.
 *
 * Architecture:
 *   1. Each AssetEngine registers ONE callback via getRoutedFeed(symbol, ...).start()
 *   2. Call BinanceMultiFeed.start() once — connects WS directly (no REST bootstrap)
 *   3. Every incoming closed 1m kline is fanned out to all handlers for that symbol
 *
 * Candle history / indicator seeding is handled by AssetEngine from TimescaleDB.
 * Gap recovery (missed candles during downtime) is handled by gapRecovery.ts at startup.
 *
 * Registry key: lowercase symbol (e.g. "btcusdt")
 * WS streams:   one @kline_1m per unique symbol
 */
const HEARTBEAT_INTERVAL_MS = 30_000; // send ping every 30s
const HEARTBEAT_TIMEOUT_MS  = 10_000; // expect pong within 10s

export class BinanceMultiFeed {
  private readonly pairs:    ScanPair[];
  private readonly opts:     MultiFeedOptions;

  /** symbol → handlers[] */
  private readonly registry = new Map<string, CandleClosedHandler[]>();

  /** Track first candle received per symbol for startup confirmation */
  private readonly firstCandle = new Set<string>();

  private ws:            WebSocket | null = null;
  private destroyed      = false;
  private reconnectDelay = RECONNECT_BASE_MS;

  // ── Heartbeat ──────────────────────────────────────────────────────────────
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private pongTimer:      ReturnType<typeof setTimeout>  | null = null;
  private pongReceived    = false;

  constructor(pairs: ScanPair[], opts: MultiFeedOptions) {
    this.pairs = pairs;
    this.opts  = opts;
  }

  /**
   * Returns a thin Feed adapter for a single symbol.
   * Calling start() on the returned adapter only registers the callback —
   * it does NOT open a WebSocket or fetch any REST data.
   */
  getRoutedFeed(symbol: string, onCandleClosed: CandleClosedHandler): Feed {
    const sym  = symbol.toLowerCase();
    const self = this;
    return {
      start: async (): Promise<void> => {
        const existing = self.registry.get(sym) ?? [];
        existing.push(onCandleClosed);
        self.registry.set(sym, existing);
        logger.info(`[BinanceMultiFeed] Registered handler for ${sym} (total: ${existing.length})`);
      },
      stop: (): void => {
        // Lifecycle is managed by BinanceMultiFeed — individual adapters are no-ops
      },
    };
  }

  /** Connect the combined WebSocket stream. No REST bootstrap. */
  start(): void {
    const uniqueSymbols = this.uniqueSymbols();
    logger.info(
      `[BinanceMultiFeed] Starting — ${uniqueSymbols.length} unique symbol(s), 1m stream per symbol`,
    );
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

  // ─── WebSocket ──────────────────────────────────────────────────────────────

  private connect(symbols: string[]): void {
    if (this.destroyed) return;

    const streamPath = symbols.map((s) => `${s.toLowerCase()}@kline_1m`).join('/');
    const wsUrl      = `${this.opts.wsUrl}/${streamPath}`;

    logger.info(
      `[BinanceMultiFeed] Connecting combined stream — ${symbols.length} symbol(s) (1m only)`,
    );

    const ws = new WebSocket(wsUrl);
    this.ws  = ws;

    ws.on('open', () => {
      logger.info('[BinanceMultiFeed] Combined stream connected');
      appStatus.wsConnected  = true;
      this.reconnectDelay    = RECONNECT_BASE_MS;
      this.startHeartbeat(ws);
    });

    ws.on('pong', () => {
      this.pongReceived = true;
      if (this.pongTimer) { clearTimeout(this.pongTimer); this.pongTimer = null; }
    });

    ws.on('message', (raw: Buffer) => {
      // 1. Log every raw message received
      logger.info('[BinanceMultiFeed] WS message received');

      let envelope: BinanceCombinedMessage;
      try {
        envelope = JSON.parse(raw.toString()) as BinanceCombinedMessage;
      } catch {
        return;
      }

      // Unwrap: combined stream wraps payload under .data; single stream has it at root
      const data: BinanceKlineData = (envelope.data ?? envelope) as BinanceKlineData;

      // 2. Log after parsing — symbol, interval, isClosed
      logger.info(`[BinanceMultiFeed] Parsed: ${data?.s} ${data?.k?.i} closed=${data?.k?.x}`);

      if (data?.e !== 'kline' || !data.k.x) return;

      const sym = data.k.s.toLowerCase();

      const candle: Candle = {
        symbol:              data.k.s,
        interval:            data.k.i,
        openTime:            data.k.t,
        closeTime:           data.k.T,
        open:                parseFloat(data.k.o),
        high:                parseFloat(data.k.h),
        low:                 parseFloat(data.k.l),
        close:               parseFloat(data.k.c),
        volume:              parseFloat(data.k.v),
        quoteVolume:         parseFloat(data.k.q),
        count:               data.k.n,
        takerBuyVolume:      parseFloat(data.k.V),
        takerBuyQuoteVolume: parseFloat(data.k.Q),
        isClosed:            true,
      };

      // Log the first candle received per symbol to confirm pipeline is alive
      if (!this.firstCandle.has(sym)) {
        this.firstCandle.add(sym);
        logger.info(
          `[BinanceMultiFeed] First candle received: ${candle.symbol} ${candle.interval}` +
          ` open=${candle.open} close=${candle.close}` +
          ` t=${new Date(candle.openTime).toISOString()}`,
        );
      }

      // 3. Log that a closed candle is about to be inserted
      logger.info(`[BinanceMultiFeed] Inserting closed candle: ${candle.symbol} ${candle.closeTime}`);

      // 4. Persist — log success or failure explicitly
      insertCandle1m(candle, 'binance', 'crypto', 'futures')
        .then(() => logger.info(`[BinanceMultiFeed] Insert OK: ${candle.symbol}`))
        .catch((err: unknown) => logger.error('[BinanceMultiFeed] Insert FAILED:', err));

      // Fan-out to all registered handlers for this symbol
      const handlers = this.registry.get(sym);
      if (!handlers?.length) return;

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
    setTimeout(() => {
      if (this.destroyed) return;
      this.connect(this.uniqueSymbols());
    }, this.reconnectDelay);

    this.reconnectDelay = Math.min(this.reconnectDelay * 2, RECONNECT_MAX_MS);
  }

  private uniqueSymbols(): string[] {
    return [...new Set(this.pairs.map((p) => p.symbol))];
  }
}
