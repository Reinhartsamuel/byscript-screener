import { calcInitialEma, updateEma, emaMultiplier } from '../indicator/ema';
import { getRelation, EmaRelation } from '../detector/crossDetector';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface EmaConfig {
  fast: number;
  slow: number;
}

export interface EmaResult {
  fast:     number;
  slow:     number;
  /** Current relation between fast and slow EMA. */
  relation: EmaRelation;
}

// ─── EmaIndicator ─────────────────────────────────────────────────────────────

/**
 * Stateful EMA indicator for one symbol + timeframe.
 *
 * Lifecycle:
 *   1. seed(closes)       — initialize from DB historical data (oldest → newest)
 *   2. restore(fast, slow) — restore from Redis cache (skips seeding step)
 *   3. update(price)       — incremental update on each closed candle
 *
 * Cold-start: if neither seed() nor restore() has been called before the first
 * update(), the indicator accumulates close prices in an internal buffer until
 * enough data is available for the initial EMA calculation.  Once the buffer
 * fills (slowPeriod closes), seed() is called automatically.
 *
 * This class is designed to sit alongside future indicators (RSI, MACD, BB, etc.)
 * that all follow the same seed / update pattern.
 */
export class EmaIndicator {
  readonly fastPeriod: number;
  readonly slowPeriod: number;

  private readonly kFast: number;
  private readonly kSlow: number;

  private _fast:  number | null = null;
  private _slow:  number | null = null;
  private _ready                = false;

  /** Accumulates close prices until slowPeriod candles have arrived (cold-start). */
  private _coldBuf: number[] = [];

  constructor(cfg: EmaConfig) {
    this.fastPeriod = cfg.fast;
    this.slowPeriod = cfg.slow;
    this.kFast      = emaMultiplier(cfg.fast);
    this.kSlow      = emaMultiplier(cfg.slow);
  }

  get isReady():   boolean       { return this._ready; }
  get fastValue(): number | null { return this._fast;  }
  get slowValue(): number | null { return this._slow;  }

  /**
   * Seed from historical close prices (oldest → newest).
   * Returns true when successful, false if not enough data.
   */
  seed(closes: number[]): boolean {
    if (closes.length < this.slowPeriod) return false;
    this._fast  = calcInitialEma(closes, this.fastPeriod);
    this._slow  = calcInitialEma(closes, this.slowPeriod);
    this._ready = true;
    return true;
  }

  /** Restore from pre-computed EMA values (e.g. Redis). */
  restore(fast: number, slow: number): void {
    this._fast  = fast;
    this._slow  = slow;
    this._ready = true;
  }

  /**
   * Update with the close price of the latest completed candle.
   *
   * Returns the new EMA values once the indicator is ready (after seed/restore
   * or once the cold-start buffer fills).  Returns null while still accumulating.
   */
  update(price: number): EmaResult | null {
    if (!this._ready) {
      this._coldBuf.push(price);
      if (this._coldBuf.length < this.slowPeriod) return null;
      // Buffer full — initialise from accumulated data
      this.seed(this._coldBuf);
      this._coldBuf = [];
      // Fall through — _ready is now true, values set
    } else {
      this._fast = updateEma(price, this._fast!, this.kFast);
      this._slow = updateEma(price, this._slow!, this.kSlow);
    }

    return {
      fast:     this._fast!,
      slow:     this._slow!,
      relation: getRelation(this._fast!, this._slow!),
    };
  }
}
