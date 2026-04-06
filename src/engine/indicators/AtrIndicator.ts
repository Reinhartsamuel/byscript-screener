import { Indicator, IndicatorResult, IndicatorValue, CandleInput } from './IndicatorBase';

type Smoothing = 'RMA' | 'SMA' | 'EMA' | 'WMA';

/**
 * ATR — Average True Range (TradingView-compatible).
 * True Range = max(high - low, |high - prev_close|, |low - prev_close|)
 * Smoothing options: RMA (default/Wilder), SMA, EMA, WMA
 * params: { length, smoothing }
 * getValue() returns a single number.
 */
export class AtrIndicator implements Indicator {
  readonly type   = 'atr';
  readonly params: Record<string, number | string>;

  private readonly length:    number;
  private readonly smoothing: Smoothing;

  private _value:      number | null = null;
  private _prev:       number | null = null;
  private _ready       = false;
  private _prevClose:  number | null = null;

  // RMA state
  private _rma:        number | null = null;
  // SMA/WMA state
  private _window:     number[] = [];
  // EMA state
  private _ema:        number | null = null;
  private readonly _k: number;

  private _coldBuf:    CandleInput[] = [];

  constructor(params: { length: number; smoothing?: string }) {
    this.length    = params.length;
    this.smoothing = (params.smoothing ?? 'RMA') as Smoothing;
    this.params    = { length: params.length, smoothing: this.smoothing };
    this._k        = 2 / (this.length + 1); // EMA multiplier
  }

  warmupPeriod(): number { return this.length + 1; } // +1 for prev_close

  getValue():     IndicatorValue | null { return this._value; }
  getPrevValue(): IndicatorValue | null { return this._prev;  }

  private _trueRange(candle: CandleInput, prevClose: number): number {
    return Math.max(
      candle.high - candle.low,
      Math.abs(candle.high - prevClose),
      Math.abs(candle.low  - prevClose),
    );
  }

  seed(candles: CandleInput[]): boolean {
    if (candles.length < this.length + 1) return false;

    // Compute TR series
    const trs: number[] = [];
    for (let i = 1; i < candles.length; i++) {
      trs.push(this._trueRange(candles[i]!, candles[i - 1]!.close));
    }

    // Seed smoothing
    switch (this.smoothing) {
      case 'RMA': {
        // Wilder: seed with SMA of first `length` TRs, then RMA
        let rma = trs.slice(0, this.length).reduce((a, b) => a + b, 0) / this.length;
        for (let i = this.length; i < trs.length; i++) {
          rma = (rma * (this.length - 1) + trs[i]!) / this.length;
        }
        this._rma = rma;
        break;
      }
      case 'SMA':
      case 'WMA':
        this._window = trs.slice(-this.length);
        break;
      case 'EMA': {
        let ema = trs.slice(0, this.length).reduce((a, b) => a + b, 0) / this.length;
        for (let i = this.length; i < trs.length; i++) {
          ema = trs[i]! * this._k + ema * (1 - this._k);
        }
        this._ema = ema;
        break;
      }
    }

    this._prevClose = candles[candles.length - 1]!.close;
    this._value     = this._calcSmoothed(trs[trs.length - 1]!);
    this._ready     = true;
    return true;
  }

  update(candle: CandleInput): IndicatorResult | null {
    if (!this._ready) {
      this._coldBuf.push(candle);
      if (this._coldBuf.length < this.length + 1) return null;
      this.seed(this._coldBuf);
      this._coldBuf = [];
      return { value: this._value!, prev: null };
    }

    const tr        = this._trueRange(candle, this._prevClose!);
    this._prev      = this._value;
    this._value     = this._calcSmoothed(tr);
    this._prevClose = candle.close;
    return { value: this._value, prev: this._prev };
  }

  private _calcSmoothed(tr: number): number {
    switch (this.smoothing) {
      case 'RMA':
        this._rma   = this._rma === null
          ? tr
          : (this._rma * (this.length - 1) + tr) / this.length;
        return this._rma;

      case 'SMA':
        this._window = [...(this._window.slice(-(this.length - 1))), tr];
        return this._window.reduce((a, b) => a + b, 0) / this._window.length;

      case 'EMA':
        this._ema = this._ema === null
          ? tr
          : tr * this._k + this._ema * (1 - this._k);
        return this._ema;

      case 'WMA': {
        this._window = [...(this._window.slice(-(this.length - 1))), tr];
        const n      = this._window.length;
        const denom  = (n * (n + 1)) / 2;
        return this._window.reduce((sum, v, i) => sum + v * (i + 1), 0) / denom;
      }
    }
  }
}
