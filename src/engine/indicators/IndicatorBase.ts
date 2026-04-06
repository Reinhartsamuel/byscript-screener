export type IndicatorValue = number | Record<string, number>;

export interface IndicatorResult {
  value: IndicatorValue;
  prev:  IndicatorValue | null;
}

/**
 * Full OHLCV candle input — all indicators receive this.
 * Single-source indicators (EMA, SMA, RSI, MACD, BB) resolve
 * their source field internally via resolveSource().
 * Multi-source indicators (ATR, Stochastic) use H/L/C directly.
 */
export interface CandleInput {
  openTime: number;
  open:     number;
  high:     number;
  low:      number;
  close:    number;
  volume:   number;
}

/**
 * Resolve a source string to a numeric value from a CandleInput.
 * Supported: 'open' | 'high' | 'low' | 'close' | 'volume'
 *            'hl2' | 'hlc3' | 'ohlc4'
 * Defaults to close if source is unrecognized.
 */
export function resolveSource(candle: CandleInput, source: string): number {
  switch (source) {
    case 'open':   return candle.open;
    case 'high':   return candle.high;
    case 'low':    return candle.low;
    case 'volume': return candle.volume;
    case 'hl2':    return (candle.high + candle.low) / 2;
    case 'hlc3':   return (candle.high + candle.low + candle.close) / 3;
    case 'ohlc4':  return (candle.open + candle.high + candle.low + candle.close) / 4;
    case 'close':
    default:       return candle.close;
  }
}

/**
 * Base interface for all technical indicators.
 *
 * Lifecycle:
 *   1. seed(candles)  — initialize from historical OHLCV candles (oldest → newest)
 *   2. update(candle) — incremental update on each closed candle
 *
 * All indicators implement this interface.
 * New indicators can be added without touching AssetEngine or ConditionEvaluator.
 */
export interface Indicator {
  readonly type:   string;
  readonly params: Record<string, number | string>;

  /** Minimum candles required before the indicator produces valid output. */
  warmupPeriod(): number;

  /**
   * Seed from historical OHLCV candles (oldest → newest).
   * Returns true if seeding was successful (enough data).
   */
  seed(candles: CandleInput[]): boolean;

  /**
   * Incremental update with the latest closed candle.
   * Returns null while still in warmup.
   */
  update(candle: CandleInput): IndicatorResult | null;

  /** Current indicator value. Null before first successful update. */
  getValue(): IndicatorValue | null;

  /** Previous candle's indicator value. Null before second update. */
  getPrevValue(): IndicatorValue | null;
}
