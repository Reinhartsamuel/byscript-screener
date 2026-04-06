import { Indicator, IndicatorResult, IndicatorValue, CandleInput, resolveSource } from './IndicatorBase';

export class BollingerBandIndicator implements Indicator {
  readonly type   = 'bb';
  readonly params: Record<string, number | string>;

  private readonly period: number;
  private readonly stdDev: number;
  private readonly source: string;

  private _value:   Record<string, number> | null = null;
  private _prev:    Record<string, number> | null = null;
  private _ready    = false;
  private _window:  number[] = [];
  private _coldBuf: number[] = [];

  constructor(params: { period: number; stdDev: number; source?: string }) {
    this.period = params.period;
    this.stdDev = params.stdDev;
    this.source = params.source ?? 'close';
    this.params = { period: params.period, stdDev: params.stdDev, source: this.source };
  }

  warmupPeriod(): number { return this.period; }
  getValue():     IndicatorValue | null { return this._value; }
  getPrevValue(): IndicatorValue | null { return this._prev;  }

  seed(candles: CandleInput[]): boolean {
    const prices = candles.map((c) => resolveSource(c, this.source));
    if (prices.length < this.period) return false;
    this._window = prices.slice(-this.period);
    this._value  = this._calc();
    this._ready  = true;
    return true;
  }

  update(candle: CandleInput): IndicatorResult | null {
    const price = resolveSource(candle, this.source);
    if (!this._ready) {
      this._coldBuf.push(price);
      if (this._coldBuf.length < this.period) return null;
      const synth = this._coldBuf.map((c) => ({ open: c, high: c, low: c, close: c, volume: 0 }));
      this.seed(synth);
      this._coldBuf = [];
      return { value: this._value!, prev: null };
    }

    this._prev   = this._value;
    this._window = [...this._window.slice(1), price];
    this._value  = this._calc();
    return { value: this._value, prev: this._prev };
  }

  private _calc(): Record<string, number> {
    const mean     = this._window.reduce((a, b) => a + b, 0) / this.period;
    const variance = this._window.reduce((a, b) => a + (b - mean) ** 2, 0) / this.period;
    const sd       = Math.sqrt(variance);
    return {
      upper:  mean + this.stdDev * sd,
      middle: mean,
      lower:  mean - this.stdDev * sd,
    };
  }
}
