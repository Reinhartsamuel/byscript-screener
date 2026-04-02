import { CrossSignal, SignalType } from '../feed/types';

// ─── Relation state ───────────────────────────────────────────────────────────

/**
 * Positional relation of the fast EMA to the slow EMA on a single candle.
 * Storing this as an explicit enum rather than raw floats prevents the
 * "one-candle-lag" bug where the previous snapshot still satisfies the
 * cross condition on the very next candle.
 */
export type EmaRelation = 'above' | 'below' | 'equal';

/** Compute the relation of fast to slow for a single EMA snapshot. */
export function getRelation(fast: number, slow: number): EmaRelation {
  if (fast > slow) return 'above';
  if (fast < slow) return 'below';
  return 'equal';
}

// ─── Cross detection ──────────────────────────────────────────────────────────

/**
 * Detects EMA cross events by comparing the relation on two consecutive candles.
 *
 * A signal fires exactly once per true state transition:
 *   bullish_cross: (below | equal) → above
 *   bearish_cross: (above | equal) → below
 *
 * Staying in the same relation ('above' → 'above', 'below' → 'below') never
 * fires, which prevents duplicate signals on consecutive candles with a
 * sustained price move.
 *
 * Returns null if no cross occurred.
 */
export function detectCross(
  prevRelation: EmaRelation,
  currRelation: EmaRelation,
): SignalType | null {
  if ((prevRelation === 'below' || prevRelation === 'equal') && currRelation === 'above') {
    return 'bullish_cross';
  }
  if ((prevRelation === 'above' || prevRelation === 'equal') && currRelation === 'below') {
    return 'bearish_cross';
  }
  return null;
}

// ─── Signal composition ───────────────────────────────────────────────────────

/**
 * Build the dedup event key for a signal.
 * Format: signal:{symbol}:{timeframe}:{candleCloseTime}:{signalType}
 */
export function buildEventKey(
  symbol: string,
  timeframe: string,
  candleCloseTime: number,
  signalType: SignalType,
): string {
  return `signal:${symbol}:${timeframe}:${candleCloseTime}:${signalType}`;
}

/**
 * Compose a CrossSignal value object from its parts.
 */
export function composeCrossSignal(
  symbol: string,
  timeframe: string,
  signalType: SignalType,
  candleOpenTime: number,
  candleCloseTime: number,
  price: number,
  emaFastValue: number,
  emaSlowValue: number,
): CrossSignal {
  return {
    symbol,
    timeframe,
    signalType,
    candleOpenTime,
    candleCloseTime,
    price,
    emaFastValue,
    emaSlowValue,
    eventKey: buildEventKey(symbol, timeframe, candleCloseTime, signalType),
  };
}
