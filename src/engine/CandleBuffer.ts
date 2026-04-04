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

// ─── Types ────────────────────────────────────────────────────────────────────

interface Bucket {
  open:     number;
  high:     number;
  low:      number;
  close:    number;
  volume:   number;
  openTime: number;
}

// ─── CandleBuffer ─────────────────────────────────────────────────────────────

/**
 * Accumulates closed 1m candles and emits synthetic higher-timeframe candles.
 *
 * This is the canonical candle aggregation layer. All indicators downstream
 * consume candles produced here — never raw WebSocket events directly.
 *
 * How it works:
 *   - For each registered timeframe (except 1m) it keeps an open OHLCV bucket.
 *   - Each incoming 1m candle is merged into every open bucket.
 *   - When (candle.closeTime + 1) % tfMs === 0, the bucket is closed and
 *     emitted as a synthetic candle with interval = timeframe.
 *   - 1m is always passed through immediately (no accumulation needed).
 *
 * Adding new timeframes: just include them in the constructor — no other
 * changes required anywhere in the pipeline.
 */
export class CandleBuffer {
  private readonly symbol:     string;
  private readonly timeframes: string[];          // higher-TF only (not 1m)
  private readonly buckets = new Map<string, Bucket | null>();

  constructor(symbol: string, timeframes: string[]) {
    this.symbol     = symbol;
    this.timeframes = timeframes.filter((tf) => tf !== '1m');
    for (const tf of this.timeframes) {
      this.buckets.set(tf, null);
    }
  }

  /**
   * Feed one closed 1m candle.
   *
   * Returns an array of [timeframe, syntheticCandle] pairs for every timeframe
   * whose bucket completed with this 1m candle.  The 1m entry is always first.
   */
  add(candle: Candle): Array<[string, Candle]> {
    const results: Array<[string, Candle]> = [
      ['1m', { ...candle, interval: '1m' }],
    ];

    for (const tf of this.timeframes) {
      const tfMs   = timeframeMs(tf);
      const bucket = this.buckets.get(tf) ?? null;

      if (!bucket) {
        // Start a fresh bucket with this candle's values
        this.buckets.set(tf, {
          open:     candle.open,
          high:     candle.high,
          low:      candle.low,
          close:    candle.close,
          volume:   candle.volume,
          openTime: candle.openTime,
        });
      } else {
        // Merge into open bucket: extend OHLCV
        bucket.high    = Math.max(bucket.high, candle.high);
        bucket.low     = Math.min(bucket.low,  candle.low);
        bucket.close   = candle.close;
        bucket.volume += candle.volume;
      }

      // Bucket closes when this 1m candle lands on the timeframe boundary
      if ((candle.closeTime + 1) % tfMs === 0) {
        const b = this.buckets.get(tf)!;
        results.push([tf, {
          symbol:              this.symbol,
          interval:            tf,
          openTime:            b.openTime,
          closeTime:           candle.closeTime,
          open:                b.open,
          high:                b.high,
          low:                 b.low,
          close:               b.close,
          volume:              b.volume,
          quoteVolume:         0,
          count:               0,
          takerBuyVolume:      0,
          takerBuyQuoteVolume: 0,
          isClosed:            true,
        }]);
        this.buckets.set(tf, null); // reset for next period
      }
    }

    return results;
  }
}
