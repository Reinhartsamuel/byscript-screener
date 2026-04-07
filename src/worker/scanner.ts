import { Candle } from '../feed/types';
import { BinanceFeed } from '../feed/binanceFeed';
import { calcInitialEma, updateEma, emaMultiplier } from '../indicator/ema';
import {
  detectCross,
  composeCrossSignal,
  getRelation,
  EmaRelation,
} from '../detector/crossDetector';
import { markEventIfNew, setEmaState, getEmaState } from '../persistence/redis';
import { fetchCloses } from '../persistence/repositories/candleRepo';
import { dispatchAlert } from '../dispatcher/alertDispatcher';
import { appStatus } from '../server/app';
import { logger } from '../utils/logger';

/** Convert a timeframe string (e.g. "1m", "4h", "1w") to milliseconds. */
function timeframeMs(tf: string): number {
  const unit = tf.slice(-1);
  const val  = parseInt(tf.slice(0, -1), 10);
  switch (unit) {
    case 'm': return val * 60_000;
    case 'h': return val * 3_600_000;
    case 'd': return val * 86_400_000;
    case 'w': return val * 7 * 86_400_000;
    default:  return 60_000;
  }
}

export interface ScannerConfig {
  symbol: string;
  timeframe: string;
  emaFast: number;
  emaSlow: number;
}

interface Feed {
  start(): Promise<void>;
  stop(): void;
}

/**
 * Factory function that receives the candle callback and returns a feed instance.
 * Used to inject HistoricalFeed during replay mode without changing Scanner internals.
 */
export type FeedFactory = (onCandleClosed: (candle: Candle) => Promise<void>) => Feed;

/**
 * Scanner orchestrates one symbol/timeframe/EMA combo.
 *
 * Phase 2 changes:
 *   - Receives raw 1m candles from BinanceMultiFeed (fan-out by symbol)
 *   - Applies bucket-close check: only processes candles whose closeTime aligns with
 *     this scanner's timeframe boundary (e.g. every 5th 1m for a 5m scanner)
 *   - EMA seeded from DB (fetchCloses) on startup; Redis and feed bootstrap as fallback
 *
 * State machine per bucket close:
 *   1. DB seed in start() → isReady=true, skip feed bootstrap
 *   2. OR Redis restore → isReady=true
 *   3. OR feed bootstrap: accumulate closes in buffer until emaSlow reached
 *   4. Every bucket close: incremental EMA update → cross check → alert if new cross
 */
export class Scanner {
  private cfg: ScannerConfig;
  private feed: Feed;

  // EMA values
  private kFast: number;
  private kSlow: number;
  private emaFast: number | null = null;
  private emaSlow: number | null = null;

  // Cross detection — track the last known relation instead of raw EMA floats.
  private prevRelation: EmaRelation | null = null;

  // Bootstrap buffer — accumulates close prices until we have enough for initial EMA
  private bootstrapBuffer: number[] = [];
  private isReady = false;

  // True while replaying historical bootstrap candles from the feed.
  // Alerts are suppressed until a genuinely live candle arrives.
  // A candle is considered live when its closeTime is within 2× the timeframe of now.
  private isBootstrapping = true;

  constructor(cfg: ScannerConfig, feedFactory?: FeedFactory) {
    this.cfg = cfg;
    this.kFast = emaMultiplier(cfg.emaFast);
    this.kSlow = emaMultiplier(cfg.emaSlow);

    const factory: FeedFactory = feedFactory ?? ((cb) =>
      new BinanceFeed({
        symbol: cfg.symbol,
        interval: cfg.timeframe,
        onCandleClosed: cb,
      })
    );

    this.feed = factory((candle) => this.onCandle(candle));
  }

  async start(): Promise<void> {
    logger.info(`[Scanner] Starting ${this.cfg.symbol} ${this.cfg.timeframe} EMA${this.cfg.emaFast}/${this.cfg.emaSlow}`);

    // ── 1. Seed EMA from DB (primary path) ────────────────────────────────────
    // Requires enough candles in the aggregate view for this timeframe.
    // Works immediately if candles_1m has been running and TimescaleDB CAs have refreshed.
    try {
      const closes = await fetchCloses(
        this.cfg.symbol,
        this.cfg.timeframe,
        this.cfg.emaSlow + 50,
      );
      if (closes.length >= this.cfg.emaSlow) {
        this.emaFast = calcInitialEma(closes, this.cfg.emaFast);
        this.emaSlow = calcInitialEma(closes, this.cfg.emaSlow);
        this.prevRelation = getRelation(this.emaFast, this.emaSlow);
        this.isReady = true;
        logger.info(
          `[Scanner] EMA seeded from DB (${closes.length} closes) — ` +
          `fast=${this.emaFast.toFixed(4)} slow=${this.emaSlow.toFixed(4)} relation=${this.prevRelation}`,
        );
      } else {
        logger.info(
          `[Scanner] Not enough DB data for ${this.cfg.symbol} ${this.cfg.timeframe} ` +
          `(${closes.length}/${this.cfg.emaSlow}) — trying Redis`,
        );
      }
    } catch (err: unknown) {
      logger.warn(
        '[Scanner] Could not seed EMA from DB:',
        err instanceof Error ? err.message : err,
      );
    }

    // ── 2. Redis restore (fallback) ────────────────────────────────────────────
    if (!this.isReady) {
      try {
        const cached = await getEmaState(this.cfg.symbol, this.cfg.timeframe);
        if (cached) {
          this.emaFast = cached.fast;
          this.emaSlow = cached.slow;
          this.prevRelation = getRelation(cached.fast, cached.slow);
          this.isReady = true;
          logger.info(
            `[Scanner] Restored EMA from Redis — fast=${cached.fast} slow=${cached.slow} relation=${this.prevRelation}`,
          );
        }
      } catch (err: unknown) {
        logger.warn(
          '[Scanner] Could not restore EMA state from Redis:',
          err instanceof Error ? err.message : err,
        );
        logger.warn('[Scanner] Cold-starting — will bootstrap from feed data.');
      }
    }

    await this.feed.start();
  }

  stop(): void {
    this.feed.stop();
  }

  private async onCandle(candle: Candle): Promise<void> {
    // ── Bucket-close check ──────────────────────────────────────────────────
    // BinanceMultiFeed now delivers raw 1m candles for all timeframes.
    // Only process a candle when its closeTime falls on this scanner's timeframe boundary.
    // Binance closeTime = openTime + intervalMs - 1, so closeTime + 1 is divisible by intervalMs
    // at the start of every new bucket.
    const tfMs = timeframeMs(this.cfg.timeframe);
    if ((candle.closeTime + 1) % tfMs !== 0) return;

    appStatus.wsConnected = true;

    const price = candle.close;

    // Determine whether this is a live candle (closeTime within 2× the timeframe of now).
    if (this.isBootstrapping) {
      if (Date.now() - candle.closeTime <= tfMs * 2) {
        this.isBootstrapping = false;
        logger.info(`[Scanner] Bootstrap complete — live candles now active: ${this.cfg.symbol} ${this.cfg.timeframe}`);
      }
    }

    if (!this.isReady) {
      // Accumulate bootstrap candles
      this.bootstrapBuffer.push(price);

      if (this.bootstrapBuffer.length >= this.cfg.emaSlow) {
        this.emaFast = calcInitialEma(this.bootstrapBuffer, this.cfg.emaFast);
        this.emaSlow = calcInitialEma(this.bootstrapBuffer, this.cfg.emaSlow);
        this.prevRelation = getRelation(this.emaFast, this.emaSlow);
        this.isReady = true;
        this.bootstrapBuffer = [];

        try {
          await setEmaState(this.cfg.symbol, this.cfg.timeframe, this.emaFast, this.emaSlow);
        } catch (err: unknown) {
          logger.warn('[Scanner] Could not persist EMA state:', err instanceof Error ? err.message : err);
        }

        logger.info(
          `[Scanner] EMA initialised from feed — fast=${this.emaFast.toFixed(4)} slow=${this.emaSlow.toFixed(4)} relation=${this.prevRelation}`,
        );
      }
      return;
    }

    // ── Incremental EMA update ──────────────────────────────────────────────
    const currFast = updateEma(price, this.emaFast!, this.kFast);
    const currSlow = updateEma(price, this.emaSlow!, this.kSlow);

    this.emaFast = currFast;
    this.emaSlow = currSlow;

    try {
      await setEmaState(this.cfg.symbol, this.cfg.timeframe, currFast, currSlow);
    } catch (err: unknown) {
      logger.warn('[Scanner] Could not persist EMA state:', err instanceof Error ? err.message : err);
    }

    // ── Cross detection ─────────────────────────────────────────────────────
    const currRelation = getRelation(currFast, currSlow);
    const crossType = detectCross(this.prevRelation!, currRelation);

    if (currRelation !== 'equal') {
      this.prevRelation = currRelation;
    }

    if (!crossType) return;

    // Suppress alerts during historical bootstrap replay
    if (this.isBootstrapping) {
      logger.debug(`[Scanner] Bootstrap cross suppressed (historical): ${this.cfg.symbol} ${this.cfg.timeframe} ${crossType}`);
      return;
    }

    const signal = composeCrossSignal(
      candle.symbol,
      candle.interval,
      crossType,
      candle.openTime,
      candle.closeTime,
      price,
      currFast,
      currSlow,
    );

    logger.info(`[Scanner] Cross detected: ${signal.eventKey}`);

    // ── Dedup check ─────────────────────────────────────────────────────────
    let isNew: boolean;
    try {
      isNew = await markEventIfNew(signal.eventKey);
    } catch (err: unknown) {
      logger.warn('[Scanner] Dedup check failed, assuming new event:', err instanceof Error ? err.message : err);
      isNew = true;
    }

    if (!isNew) {
      logger.warn(`[Scanner] Duplicate event skipped: ${signal.eventKey}`);
      return;
    }


    // ── Dispatch alert ──────────────────────────────────────────────────────
    try {
      await dispatchAlert({
        screenerId:           0,
        screenerName:         `${signal.symbol} ${signal.timeframe}`,
        symbol:               signal.symbol,
        timeframe:            signal.timeframe,
        candleOpenTime:       signal.candleOpenTime,
        candleCloseTime:      signal.candleCloseTime,
        price:                signal.price,
        indicatorValues:      {
          [`ema:length=${this.cfg.emaFast},source=close`]: signal.emaFastValue,
          [`ema:length=${this.cfg.emaSlow},source=close`]: signal.emaSlowValue,
        },
        ohlcvValues:          { open: signal.price, high: signal.price, low: signal.price, close: signal.price, volume: 0 },
        usedOhlcv:            new Set<string>(),
        conditions:           [],
        notificationsEnabled: true,
        showIndicators:       true,
        showOhlcv:            false,
        showConditions:       false,
        customMessage:        null,
        userId:               0,
      });
    } catch (err: unknown) {
      logger.error('[Scanner] Alert dispatch failed:', err);
      // Do not re-throw — scanner must keep running
    }
  }
}
