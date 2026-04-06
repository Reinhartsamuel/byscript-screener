import { Indicator, IndicatorResult, IndicatorValue, CandleInput } from './IndicatorBase';

/**
 * Stochastic Oscillator — TradingView Pine Script compatible.
 *
 * Pine formula:
 *   rawK[i] = 100 * (close[i] - lowest(low, periodK)[i]) / (highest(high, periodK)[i] - lowest(low, periodK)[i])
 *   %K = SMA(rawK, smoothK)
 *   %D = SMA(%K, periodD)
 *
 * params: { periodK, smoothK, periodD }
 * getValue() returns Record: { k, d }
 */
export class StochasticIndicator implements Indicator {
  readonly type   = 'stochastic';
  readonly params: Record<string, number | string>;

  private readonly periodK: number;
  private readonly smoothK: number;
  private readonly periodD: number;

  private _value:   Record<string, number> | null = null;
  private _prev:    Record<string, number> | null = null;
  private _ready    = false;

  // Rolling window of last periodK candles (for highest high / lowest low)
  private _candleWindow: CandleInput[] = [];
  // Rolling window of last smoothK raw %K values (for %K smoothing)
  private _rawKWindow:   number[]      = [];
  // Rolling window of last periodD smoothed %K values (for %D)
  private _kWindow:      number[]      = [];

  // Cold start buffer
  private _coldBuf: CandleInput[] = [];

  constructor(params: { periodK: number; smoothK: number; periodD: number }) {
    this.periodK = params.periodK;
    this.smoothK = params.smoothK;
    this.periodD = params.periodD;
    this.params  = { periodK: params.periodK, smoothK: params.smoothK, periodD: params.periodD };
  }

  // Warmup: need periodK candles for first rawK, then smoothK-1 more for first %K,
  // then periodD-1 more for first %D
  warmupPeriod(): number {
    return this.periodK + this.smoothK + this.periodD - 2;
  }

  getValue():     IndicatorValue | null { return this._value; }
  getPrevValue(): IndicatorValue | null { return this._prev;  }

  private _rawK(candleWindow: CandleInput[]): number {
    // candleWindow must have exactly periodK candles
    const highest = Math.max(...candleWindow.map((c) => c.high));
    const lowest  = Math.min(...candleWindow.map((c) => c.low));
    const close   = candleWindow[candleWindow.length - 1]!.close;
    if (highest === lowest) return 50; // avoid division by zero
    return 100 * (close - lowest) / (highest - lowest);
  }

  private _sma(arr: number[]): number {
    return arr.reduce((a, b) => a + b, 0) / arr.length;
  }

  seed(candles: CandleInput[]): boolean {
    const needed = this.warmupPeriod();
    if (candles.length < needed) return false;

    // Compute rawK bar-by-bar (exactly like Pine Script)
    const rawKs: number[] = [];
    for (let i = this.periodK - 1; i < candles.length; i++) {
      const window = candles.slice(i - this.periodK + 1, i + 1);
      rawKs.push(this._rawK(window));
    }
    // rawKs.length = candles.length - periodK + 1

    // Compute smoothed %K bar-by-bar: SMA(rawK, smoothK)
    const smoothedKs: number[] = [];
    for (let i = this.smoothK - 1; i < rawKs.length; i++) {
      smoothedKs.push(this._sma(rawKs.slice(i - this.smoothK + 1, i + 1)));
    }
    // smoothedKs.length = rawKs.length - smoothK + 1

    // Compute %D bar-by-bar: SMA(smoothedK, periodD)
    const ds: number[] = [];
    for (let i = this.periodD - 1; i < smoothedKs.length; i++) {
      ds.push(this._sma(smoothedKs.slice(i - this.periodD + 1, i + 1)));
    }

    if (ds.length === 0) return false;

    // Save rolling windows for incremental update
    this._candleWindow = candles.slice(-this.periodK);
    this._rawKWindow   = this.smoothK <= 1
      ? [rawKs[rawKs.length - 1]!]
      : rawKs.slice(-this.smoothK);
    this._kWindow      = smoothedKs.slice(-this.periodD);

    const k     = smoothedKs[smoothedKs.length - 1]!;
    const d     = ds[ds.length - 1]!;
    this._value = { k, d };
    this._ready = true;
    return true;
  }

  update(candle: CandleInput): IndicatorResult | null {
    if (!this._ready) {
      this._coldBuf.push(candle);
      if (this._coldBuf.length < this.warmupPeriod()) return null;
      this.seed(this._coldBuf);
      this._coldBuf = [];
      if (!this._ready) return null;
      return { value: this._value!, prev: null };
    }

    // Update candle window (slide by 1)
    this._candleWindow = [...this._candleWindow.slice(1), candle];

    // Compute new rawK
    const rawK = this._rawK(this._candleWindow);

    // Update rawK window and compute smoothed %K
    this._rawKWindow = this.smoothK <= 1
      ? [rawK]
      : [...this._rawKWindow.slice(-(this.smoothK - 1)), rawK];
    const smoothedK  = this._sma(this._rawKWindow);

    // Update %K window and compute %D
    this._kWindow = this.periodD <= 1
      ? [smoothedK]
      : [...this._kWindow.slice(-(this.periodD - 1)), smoothedK];
    const d       = this._sma(this._kWindow);

    this._prev  = this._value;
    this._value = { k: smoothedK, d };
    return { value: this._value, prev: this._prev };
  }
}
