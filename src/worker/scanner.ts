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
import { dispatchAlert } from '../dispatcher/alertDispatcher';
import { appStatus } from '../server/app';
import { logger } from '../utils/logger';

/** Convert a timeframe string (e.g. "1m", "4h") to milliseconds. */
function timeframeMs(tf: string): number {
  const unit = tf.slice(-1);
  const val  = parseInt(tf.slice(0, -1), 10);
  switch (unit) {
    case 'm': return val * 60_000;
    case 'h': return val * 3_600_000;
    case 'd': return val * 86_400_000;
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
 * State machine per candle close:
 *   1. First N candles (bootstrap) → accumulate in buffer.
 *   2. Once buffer has enough data → compute initial EMA and set as ready.
 *   3. Every subsequent candle → incremental EMA update → cross check → alert if new cross.
 *
 * Cross detection uses EmaRelation state ('above' | 'below' | 'equal') so that
 * a signal fires exactly once per true directional change.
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
  // Storing the relation prevents duplicate signals when price continues in the
  // same direction after a cross (the relation stays 'above'/'below' and no new
  // transition fires).
  private prevRelation: EmaRelation | null = null;

  // Bootstrap buffer — accumulates close prices until we have enough for initial EMA
  private bootstrapBuffer: number[] = [];
  private isReady = false;

  // True while replaying historical bootstrap candles from BinanceFeed.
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

    // Attempt to restore EMA state from Redis (useful after a quick restart).
    // Non-fatal: if Redis is unavailable, scanner cold-bootstraps from feed.
    try {
      const cached = await getEmaState(this.cfg.symbol, this.cfg.timeframe);
      if (cached) {
        this.emaFast = cached.fast;
        this.emaSlow = cached.slow;
        // Seed the relation from the restored snapshot so the first live
        // candle has a valid previous relation to compare against.
        this.prevRelation = getRelation(cached.fast, cached.slow);
        this.isReady = true;
        logger.info(`[Scanner] Restored EMA state — fast=${cached.fast} slow=${cached.slow} relation=${this.prevRelation}`);
      }
    } catch (err: unknown) {
      logger.warn(
        '[Scanner] Could not restore EMA state from Redis:',
        err instanceof Error ? err.message : err,
      );
      logger.warn('[Scanner] Cold-starting — will bootstrap from feed data.');
    }

    await this.feed.start();
  }

  stop(): void {
    this.feed.stop();
    const pk = `${this.cfg.symbol}:${this.cfg.timeframe}`;
    const status = appStatus.scannerStatus[pk];
    if (status) status.wsConnected = false;
  }

  private async onCandle(candle: Candle): Promise<void> {
    appStatus.wsConnected = true;

    // Per-scanner status (keyed by "SYMBOL:timeframe")
    const pk = `${this.cfg.symbol}:${this.cfg.timeframe}`;
    if (!appStatus.scannerStatus[pk]) {
      appStatus.scannerStatus[pk] = {
        wsConnected:         false,
        lastCandleCloseTime: null,
        lastSignalKey:       null,
        emaFast:             this.cfg.emaFast,
        emaSlow:             this.cfg.emaSlow,
      };
    }
    const scanStatus = appStatus.scannerStatus[pk]!;
    scanStatus.wsConnected         = true;
    scanStatus.lastCandleCloseTime = candle.closeTime;

    const price = candle.close;

    // Determine whether this is a live candle (closeTime within 2× the timeframe of now).
    // Historical bootstrap candles from BinanceFeed arrive in rapid succession and have
    // past close times — we use this to suppress alert dispatch during bootstrap replay.
    if (this.isBootstrapping) {
      const tfMs = timeframeMs(this.cfg.timeframe);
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
        // Seed the initial relation so the first live candle has a baseline.
        this.prevRelation = getRelation(this.emaFast, this.emaSlow);
        this.isReady = true;
        this.bootstrapBuffer = [];

        try {
          await setEmaState(this.cfg.symbol, this.cfg.timeframe, this.emaFast, this.emaSlow);
        } catch (err: unknown) {
          logger.warn('[Scanner] Could not persist EMA state:', err instanceof Error ? err.message : err);
        }

        logger.info(
          `[Scanner] EMA initialised — fast=${this.emaFast.toFixed(4)} slow=${this.emaSlow.toFixed(4)} relation=${this.prevRelation}`,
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
    // prevRelation is guaranteed non-null here: it is set during bootstrap
    // initialisation and during Redis restore, both before isReady=true.
    const currRelation = getRelation(currFast, currSlow);
    const crossType = detectCross(this.prevRelation!, currRelation);

    // Only advance the relation when not 'equal'.
    // This prevents a spurious bullish cross when price oscillates at the boundary
    // (e.g. above → equal → above) while still allowing the bootstrap 'equal' seed
    // to transition correctly on the first genuine cross.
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

    appStatus.lastSignalKey = signal.eventKey; // overall most-recent (backward compat)
    const pkSig = `${this.cfg.symbol}:${this.cfg.timeframe}`;
    const sigStatus = appStatus.scannerStatus[pkSig];
    if (sigStatus) sigStatus.lastSignalKey = signal.eventKey;

    // ── Dispatch alert ──────────────────────────────────────────────────────
    try {
      await dispatchAlert(signal, this.cfg.emaFast, this.cfg.emaSlow);
    } catch (err: unknown) {
      logger.error('[Scanner] Alert dispatch failed:', err);
      // Do not re-throw — scanner must keep running
    }
  }
}
