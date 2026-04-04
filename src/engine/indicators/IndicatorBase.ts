import { Candle } from '../../feed/types';  // import Candle for reference but seed uses closes

export type IndicatorValue = number | Record<string, number>;

export interface IndicatorResult {
  value: IndicatorValue;
  prev:  IndicatorValue | null;
}

/**
 * Base interface for all technical indicators.
 *
 * All indicators in this system are close-price based and follow the same lifecycle:
 *   1. seed(closes)   — initialize from historical close prices (oldest → newest)
 *   2. update(close)  — incremental update on each closed candle's close price
 *
 * This interface is indicator-agnostic. EMA, RSI, MACD, BB all implement it.
 * New indicators (VWAP, Ichimoku, Stochastic, etc.) can be added without
 * touching AssetEngine or ConditionEvaluator.
 */
export interface Indicator {
  readonly type:   string;
  readonly params: Record<string, number>;

  /** Minimum candles required before the indicator produces valid output. */
  warmupPeriod(): number;

  /**
   * Seed from historical close prices (oldest → newest).
   * Returns true if seeding was successful (enough data).
   */
  seed(closes: number[]): boolean;

  /**
   * Incremental update with the close price of the latest closed candle.
   * Returns null while still accumulating (cold-start buffer not full yet).
   */
  update(close: number): IndicatorResult | null;

  /** Current indicator value. Null before first successful update. */
  getValue(): IndicatorValue | null;

  /** Previous candle's indicator value. Null before second update. */
  getPrevValue(): IndicatorValue | null;
}

// Suppress unused import warning — Candle is imported for documentation purposes
void (undefined as unknown as Candle);
