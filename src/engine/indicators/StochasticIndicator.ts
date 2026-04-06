import { Indicator, IndicatorResult, IndicatorValue, CandleInput } from './IndicatorBase';

/**
 * Stochastic Oscillator — TradingView-compatible.
 * Formula: %K = 100 * (close - lowest(low, periodK)) / (highest(high, periodK) - lowest(low, periodK))
 * Then %K is smoothed by SMA(smoothK), %D = SMA(%K, periodD)
 * params: { periodK, smoothK, periodD }
 * getValue() returns Record: { k, d }
 */
export class StochasticIndicator implements Indicator {
  readonly type   = 'stochastic';
  readonly params: Record<string, number | string>;

  private readonly periodK: number;
  private readonly smoothK: number;
  private readonly periodD: number;

  private _value:    Record<string, number> | null = null;
  private _prev:     Record<string, number> | null = null;
  private _ready     = false;
  private _coldBuf:  CandleInput[] = [];

  // Rolling windows
  private _ohlcvWindow: CandleInput[] = []; // last periodK candles
  private _kWindow:     number[] = [];       // last smoothK raw %K values for smoothing
  private _dWindow:     number[] = [];       // last periodD smoothed %K values

  constructor(params: { periodK: number; smoothK: number; periodD: number }) {
    this.periodK = params.periodK;
    this.smoothK = params.smoothK;
    this.periodD = params.periodD;
    this.params  = { periodK: params.periodK, smoothK: params.smoothK, periodD: params.periodD };
  }

  warmupPeriod(): number { return this.periodK + this.smoothK + this.periodD - 2; }

  getValue():     IndicatorValue | null { return this._value; }
  getPrevValue(): IndicatorValue | null { return this._prev;  }

  private _rawK(window: CandleInput[]): number {
    const closes  = window.map((c) => c.close);
    const highs   = window.map((c) => c.high);
    const lows    = window.map((c) => c.low);
    const highest = Math.max(...highs);
    const lowest  = Math.min(...lows);
    const close   = closes[closes.length - 1]!;
    if (highest === lowest) return 50; // avoid division by zero
    return 100 * (close - lowest) / (highest - lowest);
  }

  private _sma(arr: number[]): number {
    return arr.reduce((a, b) => a + b, 0) / arr.length;
  }

  seed(candles: CandleInput[]): boolean {
    const needed = this.periodK + this.smoothK + this.periodD - 2;
    if (candles.length < needed) return false;

    // Compute raw %K for each position starting from periodK
    const rawKs: number[] = [];
    for (let i = this.periodK - 1; i < candles.length; i++) {
      const window = candles.slice(i - this.periodK + 1, i + 1);
      rawKs.push(this._rawK(window));
    }

    // Smooth %K with SMA(smoothK)
    const smoothedKs: number[] = [];
    for (let i = this.smoothK - 1; i < rawKs.length; i++) {
      smoothedKs.push(this._sma(rawKs.slice(i - this.smoothK + 1, i + 1)));
    }

    // %D = SMA(smoothedK, periodD)
    const ds: number[] = [];
    for (let i = this.periodD - 1; i < smoothedKs.length; i++) {
      ds.push(this._sma(smoothedKs.slice(i - this.periodD + 1, i + 1)));
    }

    // Store rolling windows for incremental update
    this._ohlcvWindow = candles.slice(-this.periodK);
    this._kWindow     = rawKs.slice(-this.smoothK);
    this._dWindow     = smoothedKs.slice(-this.periodD);

    const k       = smoothedKs[smoothedKs.length - 1]!;
    const d       = ds[ds.length - 1]!;
    this._value   = { k, d };
    this._ready   = true;
    return true;
  }

  update(candle: CandleInput): IndicatorResult | null {
    if (!this._ready) {
      this._coldBuf.push(candle);
      if (this._coldBuf.length < this.warmupPeriod()) return null;
      this.seed(this._coldBuf);
      this._coldBuf = [];
      return { value: this._value!, prev: null };
    }

    // Update OHLCV window
    this._ohlcvWindow = [...this._ohlcvWindow.slice(1), candle];

    // Raw %K
    const rawK        = this._rawK(this._ohlcvWindow);
    this._kWindow     = [...this._kWindow.slice(-(this.smoothK - 1)), rawK];
    const smoothedK   = this._sma(this._kWindow);

    // %D
    this._dWindow     = [...this._dWindow.slice(-(this.periodD - 1)), smoothedK];
    const d           = this._sma(this._dWindow);

    this._prev        = this._value;
    this._value       = { k: smoothedK, d };
    return { value: this._value, prev: this._prev };
  }
}
