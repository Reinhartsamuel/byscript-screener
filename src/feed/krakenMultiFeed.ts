import WebSocket from 'ws';
import { Candle } from './types';
import { ScanPair } from '../config/scanPairs';
import { config } from '../config/env';
import { appStatus } from '../server/app';
import { logger } from '../utils/logger';

// ─── Types ────────────────────────────────────────────────────────────────────

type CandleClosedHandler = (candle: Candle) => Promise<void>;

interface Feed {
  start(): Promise<void>;
  stop(): void;
}

/** Kraken WS v2 OHLC data item (snapshot and update) */
interface KrakenOhlcData {
  symbol:         string;  // "BTC/USD"
  open:           string;
  high:           string;
  low:            string;
  close:          string;
  volume:         string;
  vwap:           string;
  trades:         number;
  interval_begin: string;  // ISO-8601 e.g. "2024-01-01T00:00:00.000000000Z"
  interval:       number;  // integer minutes: 1, 5, 15, 30, 60, 240, …
  timestamp:      string;
}

interface KrakenOhlcMessage {
  channel: string;
  type:    string; // 'snapshot' | 'update'
  data:    KrakenOhlcData[];
}

/** Per-(krakenSymbol, intervalMinutes) accumulator */
interface KrakenAccumulator {
  handler:              CandleClosedHandler;
  /** Internal Binance-style symbol, e.g. "BTCUSDT" */
  symbol:               string;
  /** Timeframe string, e.g. "1m" */
  timeframe:            string;
  intervalMinutes:      number;
  pendingData:          KrakenOhlcData | null;
  currentIntervalBegin: string | null;
}

interface MultiFeedOptions {
  wsUrl:         string;
  tlsSkipVerify: boolean;
}

const RECONNECT_BASE_MS = 1_000;
const RECONNECT_MAX_MS  = 30_000;

// ─── KrakenMultiFeed ──────────────────────────────────────────────────────────

/**
 * Single Kraken WebSocket v2 connection that handles multiple symbols
 * and timeframes simultaneously.
 *
 * Subscribe protocol:
 *   For each unique interval, send ONE subscribe message with ALL symbols
 *   at that interval as an array — this is required by the Kraken v2 protocol
 *   (interval must be a scalar, not per-symbol).
 *
 * Routing key format:  `${krakenSymbol}:${intervalMinutes}`
 *   e.g. "BTC/USD:1", "ETH/USD:5"
 *
 * Snapshot: replay all-but-last candles as closed, track last as pending.
 * Update:   emit previous bar when interval_begin advances.
 */
export class KrakenMultiFeed {
  private readonly pairs: ScanPair[];
  private readonly opts:  MultiFeedOptions;

  /** "BTC/USD:1" → accumulator */
  private readonly registry = new Map<string, KrakenAccumulator>();

  private ws:            WebSocket | null = null;
  private destroyed      = false;
  private reconnectDelay = RECONNECT_BASE_MS;

  constructor(pairs: ScanPair[], opts: MultiFeedOptions) {
    this.pairs = pairs;
    this.opts  = opts;
  }

  /**
   * Returns a thin Feed adapter for a single (symbol, timeframe) pair.
   * Calling start() only registers the callback in the accumulator registry.
   * Call KrakenMultiFeed.start() after all Scanners have registered.
   */
  getRoutedFeed(pair: ScanPair, onCandleClosed: CandleClosedHandler): Feed {
    const intervalMinutes = parseIntervalMinutes(pair.timeframe);
    const routingKey      = `${pair.krakenSymbol}:${intervalMinutes}`;
    const self = this;

    return {
      start: async (): Promise<void> => {
        self.registry.set(routingKey, {
          handler:              onCandleClosed,
          symbol:               pair.symbol,
          timeframe:            pair.timeframe,
          intervalMinutes,
          pendingData:          null,
          currentIntervalBegin: null,
        });
        logger.info(`[KrakenMultiFeed] Registered ${routingKey} (${pair.pairKey})`);
      },
      stop: (): void => {
        // Lifecycle owned by KrakenMultiFeed
      },
    };
  }

  /** Open the single WebSocket and subscribe to all registered pairs. */
  async start(): Promise<void> {
    logger.info(
      `[KrakenMultiFeed] Starting — ${this.pairs.length} streams across ` +
      `${new Set(this.pairs.map((p) => p.symbol)).size} symbols`,
    );
    this.connect();
  }

  stop(): void {
    this.destroyed = true;
    this.ws?.terminate();
    this.ws = null;
    appStatus.wsConnected = false;
  }

  // ─── WebSocket ──────────────────────────────────────────────────────────────

  private connect(): void {
    if (this.destroyed) return;

    if (config.kraken.tlsSkipVerify) {
      logger.warn('[KrakenMultiFeed] KRAKEN_TLS_SKIP_VERIFY=true — TLS verification DISABLED (dev only)');
    }

    logger.info(`[KrakenMultiFeed] Connecting to ${this.opts.wsUrl}`);
    const ws = new WebSocket(this.opts.wsUrl, {
      rejectUnauthorized: !this.opts.tlsSkipVerify,
    });
    this.ws = ws;

    ws.on('open', () => {
      logger.info('[KrakenMultiFeed] WebSocket connected — subscribing');
      appStatus.wsConnected = true;
      this.reconnectDelay = RECONNECT_BASE_MS;
      this.subscribeAll(ws);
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
      logger.error('[KrakenMultiFeed] WebSocket error:', err.message);
    });

    ws.on('close', (code: number) => {
      appStatus.wsConnected = false;
      if (this.destroyed) return;
      logger.warn(
        `[KrakenMultiFeed] WebSocket closed (code=${code}), reconnecting in ${this.reconnectDelay}ms`,
      );
      // Reset all accumulators to avoid stale state after reconnect
      for (const acc of this.registry.values()) {
        acc.pendingData          = null;
        acc.currentIntervalBegin = null;
      }
      this.scheduleReconnect();
    });
  }

  private subscribeAll(ws: WebSocket): void {
    // Group all krakenSymbols by unique intervalMinutes
    const byInterval = new Map<number, string[]>();
    for (const pair of this.pairs) {
      const mins = parseIntervalMinutes(pair.timeframe);
      const syms = byInterval.get(mins) ?? [];
      if (!syms.includes(pair.krakenSymbol)) syms.push(pair.krakenSymbol);
      byInterval.set(mins, syms);
    }

    // One subscribe message per unique interval with all symbols at that interval
    for (const [interval, symbols] of byInterval) {
      logger.info(
        `[KrakenMultiFeed] Subscribing ${interval}m OHLC — ${symbols.join(', ')}`,
      );
      ws.send(JSON.stringify({
        method: 'subscribe',
        params: {
          channel:  'ohlc',
          symbol:   symbols,
          interval,
        },
      }));
    }
  }

  private scheduleReconnect(): void {
    setTimeout(() => {
      if (this.destroyed) return;
      this.connect();
    }, this.reconnectDelay);
    this.reconnectDelay = Math.min(this.reconnectDelay * 2, RECONNECT_MAX_MS);
  }

  // ─── Snapshot & Update Handlers ──────────────────────────────────────────────

  /**
   * Snapshot: replay all-but-last closed candles, store last as pending bar.
   * Kraken sends one snapshot message per (krakenSymbol, interval) subscribed.
   */
  private handleSnapshot(data: KrakenOhlcData[]): void {
    if (data.length === 0) return;
    const first = data[0];
    if (!first) return;

    const routingKey = `${first.symbol}:${first.interval}`;
    const acc        = this.registry.get(routingKey);
    if (!acc) {
      logger.warn(`[KrakenMultiFeed] Snapshot for unregistered key ${routingKey} — ignoring`);
      return;
    }

    const sorted = [...data].sort((a, b) =>
      a.interval_begin.localeCompare(b.interval_begin),
    );

    const closedRows = sorted.slice(0, -1);
    logger.info(
      `[KrakenMultiFeed] Snapshot ${routingKey} — replaying ${closedRows.length} closed candles`,
    );

    for (const row of closedRows) {
      const candle = this.rowToCandle(row, acc);
      acc.handler(candle).catch((err: unknown) => {
        logger.error(`[KrakenMultiFeed] Snapshot handler error ${routingKey}:`, err);
      });
    }

    const last = sorted[sorted.length - 1];
    if (last) {
      acc.pendingData          = last;
      acc.currentIntervalBegin = last.interval_begin;
    }
  }

  /**
   * Update: when interval_begin changes, the previous bar has closed — emit it.
   */
  private handleUpdate(tick: KrakenOhlcData): void {
    const routingKey = `${tick.symbol}:${tick.interval}`;
    const acc        = this.registry.get(routingKey);
    if (!acc) return;

    if (acc.currentIntervalBegin === null) {
      // First update before snapshot arrived — just track it
      acc.currentIntervalBegin = tick.interval_begin;
      acc.pendingData          = tick;
      return;
    }

    if (tick.interval_begin !== acc.currentIntervalBegin) {
      // New bar started — previous bar is closed
      if (acc.pendingData) {
        const candle = this.rowToCandle(acc.pendingData, acc);
        acc.handler(candle).catch((err: unknown) => {
          logger.error(`[KrakenMultiFeed] Update handler error ${routingKey}:`, err);
        });
      }
      acc.currentIntervalBegin = tick.interval_begin;
      acc.pendingData          = tick;
    } else {
      // Same bar — update latest tick
      acc.pendingData = tick;
    }
  }

  private rowToCandle(row: KrakenOhlcData, acc: KrakenAccumulator): Candle {
    const openTimeMs  = new Date(row.interval_begin).getTime();
    const closeTimeMs = openTimeMs + acc.intervalMinutes * 60_000 - 1;
    return {
      symbol:    acc.symbol,
      interval:  acc.timeframe,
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
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Parse timeframe string to integer minutes. "1m"→1, "4h"→240 */
function parseIntervalMinutes(interval: string): number {
  const mMatch = interval.match(/^(\d+)m$/);
  if (mMatch && mMatch[1]) return parseInt(mMatch[1], 10);
  const hMatch = interval.match(/^(\d+)h$/);
  if (hMatch && hMatch[1]) return parseInt(hMatch[1], 10) * 60;
  logger.warn(`[KrakenMultiFeed] Unrecognised interval "${interval}", defaulting to 1 minute`);
  return 1;
}
