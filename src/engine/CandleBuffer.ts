import { Candle } from '../feed/types';

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Convert a timeframe string (e.g. "5m", "1h") to milliseconds. */
export function timeframeMs(tf: string): number {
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

// ─── CandleBuffer ─────────────────────────────────────────────────────────────

/**
 * CandleBuffer — pass-through for same-timeframe candles.
 *
 * Since BinanceMultiFeed now delivers 1h candles directly, and 4h/1d/1w are
 * aggregated at query time in SQL, this buffer simply passes each incoming
 * candle through to screeners registered for its timeframe.
 *
 * The old 1m→higher-TF bucket aggregation is removed — it is no longer needed.
 */
export class CandleBuffer {
  private readonly symbol:     string;
  private readonly timeframes: string[];

  constructor(symbol: string, timeframes: string[]) {
    this.symbol     = symbol;
    this.timeframes = timeframes;
  }

  /**
   * Pass a closed candle through.
   * Returns [timeframe, candle] only if this candle's interval matches a
   * registered timeframe. Otherwise returns empty array.
   */
  add(candle: Candle): Array<[string, Candle]> {
    if (this.timeframes.includes(candle.interval)) {
      return [[candle.interval, candle]];
    }
    return [];
  }
}
