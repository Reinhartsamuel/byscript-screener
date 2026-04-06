import { Indicator, IndicatorResult, IndicatorValue, CandleInput, resolveSource } from './IndicatorBase';

/**
 * SMA — Simple Moving Average.
 * params: { length, source }
 * getValue() returns a single number.
 */
export class SmaIndicator implements Indicator {
  readonly type   = 'sma';
  readonly params: Record<string, number | string>;

  private readonly length: number;
  private readonly source: string;

  private _value:   number | null = null;
  private _prev:    number | null = null;
  private _ready    = false;
  private _window:  number[] = [];
  private _coldBuf: number[] = [];

  constructor(params: { length: number; source?: string }) {
    this.length = params.length;
    this.source = params.source ?? 'close';
    this.params = { length: params.length, source: this.source };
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
      const synth = this._coldBuf.map((c) => ({ openTime: 0, open: c, high: c, low: c, close: c, volume: 0 }));
      this.seed(synth);
      this._coldBuf = [];
      return { value: this._value!, prev: null };
    }

    this._prev   = this._value;
    this._window = [...this._window.slice(1), price];
    this._value  = this._calc();
    return { value: this._value, prev: this._prev };
  }

  private _calc(): number {
    return this._window.reduce((a, b) => a + b, 0) / this.length;
  }
}
