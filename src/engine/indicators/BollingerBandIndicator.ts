import { Indicator, IndicatorResult, IndicatorValue } from './IndicatorBase';

/**
 * Bollinger Bands indicator.
 * params: { period, stdDev }  (defaults: 20, 2)
 * getValue() returns Record: { upper, middle, lower }
 */
export class BollingerBandIndicator implements Indicator {
  readonly type   = 'bb';
  readonly params: Record<string, number>;

  private readonly period: number;
  private readonly stdDev: number;

  private _value:  Record<string, number> | null = null;
  private _prev:   Record<string, number> | null = null;
  private _ready   = false;
  private _window: number[] = [];  // rolling window of last `period` closes
  private _coldBuf: number[] = [];

  constructor(params: { period: number; stdDev: number }) {
    this.period = params.period;
    this.stdDev = params.stdDev;
    this.params = { period: params.period, stdDev: params.stdDev };
  }

  warmupPeriod(): number { return this.period; }

  getValue():     IndicatorValue | null { return this._value; }
  getPrevValue(): IndicatorValue | null { return this._prev;  }

  seed(closes: number[]): boolean {
    if (closes.length < this.period) return false;
    this._window = closes.slice(-this.period);
    this._value  = this._calc();
    this._ready  = true;
    return true;
  }

  update(close: number): IndicatorResult | null {
    if (!this._ready) {
      this._coldBuf.push(close);
      if (this._coldBuf.length < this.period) return null;
      this.seed(this._coldBuf);
      this._coldBuf = [];
      return { value: this._value!, prev: null };
    }

    this._prev   = this._value;
    this._window = [...this._window.slice(1), close];
    this._value  = this._calc();
    return { value: this._value, prev: this._prev };
  }

  private _calc(): Record<string, number> {
    const mean   = this._window.reduce((a, b) => a + b, 0) / this.period;
    const variance = this._window.reduce((a, b) => a + (b - mean) ** 2, 0) / this.period;
    const sd     = Math.sqrt(variance);
    return {
      upper:  mean + this.stdDev * sd,
      middle: mean,
      lower:  mean - this.stdDev * sd,
    };
  }
}
