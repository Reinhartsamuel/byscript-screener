import WebSocket from 'ws';
import { Candle } from './types';
import { config } from '../config/env';
import { logger } from '../utils/logger';

const RECONNECT_BASE_MS = 1_000;
const RECONNECT_MAX_MS  = 30_000;
const WS_URL            = 'wss://ws.kraken.com/v2';

export type CandleClosedHandler = (candle: Candle) => Promise<void>;

interface FeedOptions {
  /** Internal symbol used in Candle objects and logs (e.g. 'BTCUSDT') */
  symbol: string;
  /** Kraken market symbol for the subscription (e.g. 'BTC/USD') */
  krakenSymbol: string;
  /** Timeframe string stored on Candle objects (e.g. '1m') */
  interval: string;
  onCandleClosed: CandleClosedHandler;
}

// ─── Kraken WS v2 OHLC wire types ─────────────────────────────────────────────

interface KrakenOhlcData {
  symbol:          string;
  open:            string;
  high:            string;
  low:             string;
  close:           string;
  volume:          string;
  vwap:            string;
  trades:          number;
  interval_begin:  string; // ISO-8601, e.g. "2024-01-01T00:00:00.000000000Z"
  interval:        number; // minutes
  timestamp:       string;
}

interface KrakenOhlcMessage {
  channel: string;
  type:    string;   // 'snapshot' | 'update'
  data:    KrakenOhlcData[];
}

// ─── Feed ──────────────────────────────────────────────────────────────────────

/**
 * Kraken WebSocket v2 OHLC feed.
 *
 * Bootstrap strategy (no separate REST call needed):
 *   On subscribe Kraken sends a `snapshot` message with up to 720 candles.
 *   All candles except the last are finalized — we replay them as closed candles
 *   so the Scanner can build its initial EMA from real market data.
 *   The last snapshot candle (currently open) becomes the pending accumulator.
 *
 * Closed-candle detection during live streaming:
 *   Each `update` message carries `interval_begin` (the open-time of the current
 *   1-minute bar).  When that value changes we know the previous bar is complete
 *   and emit it via `onCandleClosed`.
 *
 * Reconnect: exponential back-off (1 s → 30 s cap), resubscribes on `open`.
 */
export class KrakenFeed {
  private ws:               WebSocket | null = null;
  private reconnectDelay    = RECONNECT_BASE_MS;
  private destroyed         = false;
  private onCandleClosed:   CandleClosedHandler;
  private symbol:           string;
  private krakenSymbol:     string;
  private interval:         string;
  private intervalMinutes:  number;

  // Accumulator for the currently-open candle
  private pendingData:          KrakenOhlcData | null = null;
  private currentIntervalBegin: string | null         = null;

  constructor(opts: FeedOptions) {
    this.symbol          = opts.symbol;
    this.krakenSymbol    = opts.krakenSymbol;
    this.interval        = opts.interval;
    this.intervalMinutes = parseIntervalMinutes(opts.interval);
    this.onCandleClosed  = opts.onCandleClosed;
  }

  async start(): Promise<void> {
    this.connect();
    // Resolves immediately — the feed is driven by WebSocket events
  }

  stop(): void {
    this.destroyed = true;
    this.ws?.terminate();
    this.ws = null;
  }

  // ─── Private ────────────────────────────────────────────────────────────────

  private connect(): void {
    if (this.destroyed) return;

    if (config.kraken.tlsSkipVerify) {
      logger.warn('[KrakenFeed] KRAKEN_TLS_SKIP_VERIFY=true — TLS certificate verification is DISABLED (dev only)');
    }

    logger.info(`[KrakenFeed] Connecting to ${WS_URL}`);
    const ws = new WebSocket(WS_URL, {
      rejectUnauthorized: !config.kraken.tlsSkipVerify,
    });
    this.ws  = ws;

    ws.on('open', () => {
      logger.info('[KrakenFeed] WebSocket connected — subscribing to OHLC');
      this.reconnectDelay = RECONNECT_BASE_MS;

      ws.send(JSON.stringify({
        method: 'subscribe',
        params: {
          channel:  'ohlc',
          symbol:   [this.krakenSymbol],
          interval: this.intervalMinutes,
        },
      }));
    });

    ws.on('message', (raw: Buffer) => {
      let msg: KrakenOhlcMessage;
      try {
        msg = JSON.parse(raw.toString()) as KrakenOhlcMessage;
      } catch {
        return;
      }

      if (msg.channel !== 'ohlc') return;
      if (!Array.isArray(msg.data) || msg.data.length === 0) return;

      if (msg.type === 'snapshot') {
        this.handleSnapshot(msg.data);
      } else if (msg.type === 'update') {
        const tick = msg.data[0];
        if (tick) this.handleUpdate(tick);
      }
    });

    ws.on('error', (err: Error) => {
      logger.error('[KrakenFeed] WebSocket error:', err.message);
    });

    ws.on('close', (code: number) => {
      if (this.destroyed) return;
      logger.warn(`[KrakenFeed] WebSocket closed (code=${code}), reconnecting in ${this.reconnectDelay}ms`);
      // Reset accumulator on disconnect so stale data is not emitted after reconnect
      this.pendingData          = null;
      this.currentIntervalBegin = null;
      this.scheduleReconnect();
    });
  }

  /**
   * A snapshot carries the recent history for the subscribed interval.
   * All entries except the last are finalized bars — replay them so the
   * Scanner can bootstrap its EMA without a separate REST request.
   * The last entry is the still-open bar; store it as the pending accumulator.
   */
  private handleSnapshot(data: KrakenOhlcData[]): void {
    // Sort chronologically (should already be ordered, but be defensive)
    const sorted = [...data].sort((a, b) =>
      a.interval_begin.localeCompare(b.interval_begin),
    );

    logger.info(`[KrakenFeed] Snapshot received — ${sorted.length} candles (replaying ${sorted.length - 1} closed)`);

    if (sorted.length === 0) return;

    // Replay all but the last as closed candles (bootstrap)
    const closedRows = sorted.slice(0, -1);
    for (const row of closedRows) {
      const candle = this.rowToCandle(row);
      this.onCandleClosed(candle).catch((err: unknown) => {
        logger.error('[KrakenFeed] onCandleClosed error during snapshot replay:', err);
      });
    }

    // Track the last (open) candle as the current pending bar.
    // sorted is non-empty (checked above) so this cast is safe.
    const last = sorted[sorted.length - 1] as KrakenOhlcData;
    this.currentIntervalBegin = last.interval_begin;
    this.pendingData          = last;
  }

  /**
   * Each update carries the current candle's latest OHLCV tick.
   * When `interval_begin` advances we know the previous bar just closed.
   */
  private handleUpdate(tick: KrakenOhlcData): void {
    if (this.currentIntervalBegin === null) {
      // No snapshot yet — bootstrap from this first update
      this.currentIntervalBegin = tick.interval_begin;
      this.pendingData          = tick;
      return;
    }

    if (tick.interval_begin !== this.currentIntervalBegin) {
      // New bar started → previous bar is closed
      if (this.pendingData) {
        const candle = this.rowToCandle(this.pendingData);
        this.onCandleClosed(candle).catch((err: unknown) => {
          logger.error('[KrakenFeed] onCandleClosed error:', err);
        });
      }

      // Advance accumulator to the new bar
      this.currentIntervalBegin = tick.interval_begin;
      this.pendingData          = tick;
    } else {
      // Same bar — update latest OHLCV (close / high / low / volume may change)
      this.pendingData = tick;
    }
  }

  private rowToCandle(row: KrakenOhlcData): Candle {
    const openTimeMs  = new Date(row.interval_begin).getTime();
    const closeTimeMs = openTimeMs + this.intervalMinutes * 60_000 - 1;
    return {
      symbol:    this.symbol,
      interval:  this.interval,
      openTime:  openTimeMs,
      closeTime: closeTimeMs,
      open:      parseFloat(row.open),
      high:      parseFloat(row.high),
      low:       parseFloat(row.low),
      close:     parseFloat(row.close),
      volume:    parseFloat(row.volume),
      isClosed:  true,
    };
  }

  private scheduleReconnect(): void {
    setTimeout(() => {
      if (this.destroyed) return;
      this.connect();
    }, this.reconnectDelay);

    this.reconnectDelay = Math.min(this.reconnectDelay * 2, RECONNECT_MAX_MS);
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Parse a timeframe string such as '1m', '5m', '1h' into minutes. */
function parseIntervalMinutes(interval: string): number {
  const mMatch = interval.match(/^(\d+)m$/);
  if (mMatch && mMatch[1]) return parseInt(mMatch[1], 10);
  const hMatch = interval.match(/^(\d+)h$/);
  if (hMatch && hMatch[1]) return parseInt(hMatch[1], 10) * 60;
  logger.warn(`[KrakenFeed] Unrecognised interval "${interval}", defaulting to 1 minute`);
  return 1;
}
