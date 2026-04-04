import WebSocket from 'ws';
import axios from 'axios';
import { config } from '../config/env';
import { Candle, BinanceKlineRow, BinanceWsKlineMessage } from './types';
import { logger } from '../utils/logger';

const RECONNECT_BASE_MS = 1_000;
const RECONNECT_MAX_MS = 30_000;
const BOOTSTRAP_LIMIT = 200; // candles to fetch on startup / recovery

export type CandleClosedHandler = (candle: Candle) => Promise<void>;

interface FeedOptions {
  symbol: string;
  interval: string;
  onCandleClosed: CandleClosedHandler;
}

/**
 * Binance Futures market feed.
 * - Bootstraps initial candle history via REST on startup and after reconnect.
 * - Streams live candles via WebSocket.
 * - Calls onCandleClosed only when a candle is finalized (k.x === true).
 * - Handles reconnect with exponential backoff.
 */
export class BinanceFeed {
  private ws: WebSocket | null = null;
  private reconnectDelay = RECONNECT_BASE_MS;
  private destroyed = false;
  private onCandleClosed: CandleClosedHandler;
  private symbol: string;
  private interval: string;

  constructor(opts: FeedOptions) {
    this.symbol = opts.symbol.toLowerCase();
    this.interval = opts.interval;
    this.onCandleClosed = opts.onCandleClosed;
  }

  async start(): Promise<void> {
    await this.bootstrap();
    this.connect();
  }

  stop(): void {
    this.destroyed = true;
    this.ws?.terminate();
    this.ws = null;
  }

  /** Fetch historical closed candles from REST and replay them through onCandleClosed. */
  async bootstrap(): Promise<void> {
    logger.info(`[Feed] Bootstrapping ${this.symbol} ${this.interval} — fetching ${BOOTSTRAP_LIMIT} candles`);
    const url = `${config.binance.restUrl}/fapi/v1/klines`;
    const { data } = await axios.get<BinanceKlineRow[]>(url, {
      params: {
        symbol: this.symbol.toUpperCase(),
        interval: this.interval,
        limit: BOOTSTRAP_LIMIT,
      },
      timeout: 10_000,
    });

    // Exclude the last candle if it is still open
    const rows = data.slice(0, -1);
    for (const row of rows) {
      const candle = rowToCandle(row, this.symbol.toUpperCase(), this.interval);
      await this.onCandleClosed(candle);
    }
    logger.info(`[Feed] Bootstrap done — replayed ${rows.length} closed candles`);
  }

  private connect(): void {
    if (this.destroyed) return;

    const streamName = `${this.symbol}@kline_${this.interval}`;
    const wsUrl = `${config.binance.wsUrl}/${streamName}`;
    logger.info(`[Feed] Connecting WebSocket: ${wsUrl}`);

    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.on('open', () => {
      logger.info('[Feed] WebSocket connected');
      this.reconnectDelay = RECONNECT_BASE_MS;
    });

    ws.on('message', (raw: Buffer) => {
      let msg: BinanceWsKlineMessage;
      try {
        msg = JSON.parse(raw.toString()) as BinanceWsKlineMessage;
      } catch {
        return;
      }

      if (msg.e !== 'kline' || !msg.k.x) return; // only closed candles

      const candle: Candle = {
        symbol:              msg.k.s,
        interval:            msg.k.i,
        openTime:            msg.k.t,
        closeTime:           msg.k.T,
        open:                parseFloat(msg.k.o),
        high:                parseFloat(msg.k.h),
        low:                 parseFloat(msg.k.l),
        close:               parseFloat(msg.k.c),
        volume:              parseFloat(msg.k.v),
        quoteVolume:         parseFloat(msg.k.q),
        count:               msg.k.n,
        takerBuyVolume:      parseFloat(msg.k.V),
        takerBuyQuoteVolume: parseFloat(msg.k.Q),
        isClosed:            true,
      };

      this.onCandleClosed(candle).catch((err: unknown) => {
        logger.error('[Feed] onCandleClosed error:', err);
      });
    });

    ws.on('error', (err: Error) => {
      logger.error('[Feed] WebSocket error:', err.message);
    });

    ws.on('close', (code: number) => {
      if (this.destroyed) return;
      logger.warn(`[Feed] WebSocket closed (code=${code}), reconnecting in ${this.reconnectDelay}ms`);
      this.scheduleReconnect();
    });
  }

  private scheduleReconnect(): void {
    setTimeout(async () => {
      if (this.destroyed) return;
      try {
        // Re-bootstrap to recover any candles missed during disconnect
        await this.bootstrap();
      } catch (err: unknown) {
        logger.error('[Feed] Re-bootstrap failed:', err);
      }
      this.connect();
    }, this.reconnectDelay);

    this.reconnectDelay = Math.min(this.reconnectDelay * 2, RECONNECT_MAX_MS);
  }
}

function rowToCandle(row: BinanceKlineRow, symbol: string, interval: string): Candle {
  return {
    symbol,
    interval,
    openTime:            row[0],
    closeTime:           row[6],
    open:                parseFloat(row[1]),
    high:                parseFloat(row[2]),
    low:                 parseFloat(row[3]),
    close:               parseFloat(row[4]),
    volume:              parseFloat(row[5]),
    quoteVolume:         parseFloat(row[7]),
    count:               row[8],
    takerBuyVolume:      parseFloat(row[9]),
    takerBuyQuoteVolume: parseFloat(row[10]),
    isClosed:            true,
  };
}
