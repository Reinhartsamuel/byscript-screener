import { Indicator, IndicatorResult, IndicatorValue, CandleInput, resolveSource } from './IndicatorBase';

export class BollingerBandIndicator implements Indicator {
  readonly type   = 'bb';
  readonly params: Record<string, number | string>;

  private readonly length: number;
  private readonly stdDev: number;
  private readonly source: string;

  private _value:   Record<string, number> | null = null;
  private _prev:    Record<string, number> | null = null;
  private _ready    = false;
  private _window:  number[] = [];
  private _coldBuf: number[] = [];

  constructor(params: { length: number; stdDev: number; source?: string }) {
    this.length = params.length;
    this.stdDev = params.stdDev;
    this.source = params.source ?? 'close';
    this.params = { length: params.length, stdDev: params.stdDev, source: this.source };
  }

  warmupPeriod(): number { return this.length; }
  getValue():     IndicatorValue | null { return this._value; }
  getPrevValue(): IndicatorValue | null { return this._prev;  }

  seed(candles: CandleInput[]): boolean {
    const prices = candles.map((c) => resolveSource(c, this.source));
    if (prices.length < this.length) return false;
    this._window = prices.slice(-this.length);
    this._value  = this._calc();
    this._ready  = true;
    return true;
  }

  update(candle: CandleInput): IndicatorResult | null {
    const price = resolveSource(candle, this.source);
    if (!this._ready) {
      this._coldBuf.push(price);
      if (this._coldBuf.length < this.length) return null;
      const synth = this._coldBuf.map((p) => ({ openTime: 0, open: p, high: p, low: p, close: p, volume: 0 }));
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
    const mean     = this._window.reduce((a, b) => a + b, 0) / this.length;
    const variance = this._window.reduce((a, b) => a + (b - mean) ** 2, 0) / this.length;
    const sd       = Math.sqrt(variance);
    return {
      upper:  mean + this.stdDev * sd,
      middle: mean,
      lower:  mean - this.stdDev * sd,
    };
  }
}
