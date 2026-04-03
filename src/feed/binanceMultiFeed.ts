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
 * Single combined-stream WebSocket connection that fans out to N Scanner callbacks.
 *
 * Architecture:
 *   1. Each Scanner registers a callback via getRoutedFeed(...).start()
 *   2. After all scanners have registered, call multiFeed.start() once
 *   3. start() bootstraps all pairs (batched REST) then opens one combined WS
 *   4. Every incoming kline close is routed to the correct callback by stream name
 *
 * Routing key format:  `${symbol.toLowerCase()}@kline_${timeframe}`
 *   e.g. "btcusdt@kline_1m", "ethusdt@kline_5m"
 *
 * Combined stream wire format per message:
 *   { stream: "btcusdt@kline_1m", data: { e:"kline", k:{ x:true, ... } } }
 */
export class BinanceMultiFeed {
  private readonly pairs:    ScanPair[];
  private readonly opts:     MultiFeedOptions;

  /** streamName → handler, e.g. "btcusdt@kline_1m" → Scanner.onCandle */
  private readonly registry  = new Map<string, CandleClosedHandler>();

  private ws:               WebSocket | null = null;
  private destroyed         = false;
  private reconnectDelay    = RECONNECT_BASE_MS;

  constructor(pairs: ScanPair[], opts: MultiFeedOptions) {
    this.pairs = pairs;
    this.opts  = opts;
  }

  /**
   * Returns a thin Feed adapter for a single (symbol, timeframe) pair.
   * Calling start() on the returned Feed only registers the callback —
   * it does NOT open a WebSocket or fetch any data.
   * Call BinanceMultiFeed.start() separately to bootstrap + open the WS.
   */
  getRoutedFeed(pair: ScanPair, onCandleClosed: CandleClosedHandler): Feed {
    const streamName = toStreamName(pair.symbol, pair.timeframe);
    const self = this;
    return {
      start: async (): Promise<void> => {
        self.registry.set(streamName, onCandleClosed);
        logger.info(`[BinanceMultiFeed] Registered ${streamName}`);
      },
      stop: (): void => {
        // Lifecycle is managed by BinanceMultiFeed — individual feeds are no-ops
      },
    };
  }

  /**
   * Bootstrap all registered pairs via REST (batched), then open the combined WS.
   * Must be called AFTER all Scanner.start() calls have completed so the
   * callback registry is fully populated before bootstrap candles are dispatched.
   */
  async start(): Promise<void> {
    logger.info(
      `[BinanceMultiFeed] Starting — ${this.pairs.length} streams across ` +
      `${new Set(this.pairs.map((p) => p.symbol)).size} symbols`,
    );
    await this.bootstrapAll();
    this.connect();
  }

  stop(): void {
    this.destroyed = true;
    this.ws?.terminate();
    this.ws = null;
    appStatus.wsConnected = false;
  }

  // ─── Bootstrap ──────────────────────────────────────────────────────────────

  private async bootstrapAll(): Promise<void> {
    // Batch to avoid overwhelming the REST API
    for (let i = 0; i < this.pairs.length; i += BOOTSTRAP_BATCH) {
      const batch = this.pairs.slice(i, i + BOOTSTRAP_BATCH);
      await Promise.all(batch.map((pair) => this.bootstrapOne(pair)));
      if (i + BOOTSTRAP_BATCH < this.pairs.length) {
        await sleep(BOOTSTRAP_GAP_MS);
      }
    }
    logger.info('[BinanceMultiFeed] All pairs bootstrapped');
  }

  private async bootstrapOne(pair: ScanPair): Promise<void> {
    const streamName = toStreamName(pair.symbol, pair.timeframe);
    const handler    = this.registry.get(streamName);
    if (!handler) {
      logger.warn(`[BinanceMultiFeed] No handler for ${streamName} — skipping bootstrap`);
      return;
    }

    logger.info(`[BinanceMultiFeed] Bootstrapping ${pair.symbol} ${pair.timeframe}`);
    const { data } = await axios.get<BinanceKlineRow[]>(
      `${this.opts.restUrl}/fapi/v1/klines`,
      {
        params:  { symbol: pair.symbol, interval: pair.timeframe, limit: BOOTSTRAP_LIMIT },
        timeout: 15_000,
      },
    );

    const closed = data.slice(0, -1); // exclude the still-open last candle
    for (const row of closed) {
      const candle = rowToCandle(row, pair.symbol, pair.timeframe);
      // Persist 1m candles to TimescaleDB (non-fatal)
      if (pair.timeframe === '1m') {
        insertCandle1m(candle).catch((err: unknown) => {
          logger.warn('[BinanceMultiFeed] Failed to persist bootstrap candle:', err);
        });
      }
      await handler(candle);
    }
    logger.info(
      `[BinanceMultiFeed] Bootstrap done ${pair.symbol} ${pair.timeframe} — ${closed.length} candles`,
    );
  }

  // ─── WebSocket ──────────────────────────────────────────────────────────────

  private connect(): void {
    if (this.destroyed) return;

    const streamPath = this.pairs
      .map((p) => toStreamName(p.symbol, p.timeframe))
      .join('/');
    const wsUrl = `${this.opts.wsUrl}/${streamPath}`;

    logger.info(
      `[BinanceMultiFeed] Connecting combined stream — ${this.pairs.length} streams`,
    );

    const ws = new WebSocket(wsUrl);
    this.ws  = ws;

    ws.on('open', () => {
      logger.info('[BinanceMultiFeed] Combined stream connected');
      appStatus.wsConnected = true;
      this.reconnectDelay = RECONNECT_BASE_MS;
    });

    ws.on('message', (raw: Buffer) => {
      let msg: BinanceCombinedMessage;
      try {
        msg = JSON.parse(raw.toString()) as BinanceCombinedMessage;
      } catch {
        return;
      }

      if (msg.data?.e !== 'kline' || !msg.data.k.x) return;

      const streamName = `${msg.data.k.s.toLowerCase()}@kline_${msg.data.k.i}`;
      const handler = this.registry.get(streamName);
      if (!handler) return;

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
      if (msg.data.k.i === '1m') {
        insertCandle1m(candle).catch((err: unknown) => {
          logger.warn('[BinanceMultiFeed] Failed to persist live candle:', err);
        });
      }

      handler(candle).catch((err: unknown) => {
        logger.error(`[BinanceMultiFeed] Handler error for ${streamName}:`, err);
      });
    });

    ws.on('error', (err: Error) => {
      logger.error('[BinanceMultiFeed] WebSocket error:', err.message);
    });

    ws.on('close', (code: number) => {
      appStatus.wsConnected = false;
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
      try {
        await this.bootstrapAll();
      } catch (err: unknown) {
        logger.error('[BinanceMultiFeed] Re-bootstrap failed:', err);
      }
      this.connect();
    }, this.reconnectDelay);

    this.reconnectDelay = Math.min(this.reconnectDelay * 2, RECONNECT_MAX_MS);
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function toStreamName(symbol: string, timeframe: string): string {
  return `${symbol.toLowerCase()}@kline_${timeframe}`;
}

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
