import { calcInitialEma, updateEma, emaMultiplier } from '../indicator/ema';
import { Indicator, IndicatorResult, IndicatorValue, CandleInput, resolveSource } from './indicators/IndicatorBase';

export interface EmaConfig {
  length:  number;
  source?: string;
}

export class EmaIndicator implements Indicator {
  readonly type   = 'ema';
  readonly params: Record<string, number | string>;

  private readonly length: number;
  private readonly source: string;
  private readonly k:      number;

  private _value:   number | null = null;
  private _prev:    number | null = null;
  private _ready    = false;
  private _coldBuf: number[] = [];

  constructor(cfg: EmaConfig) {
    this.length = cfg.length;
    this.source = cfg.source ?? 'close';
    this.k      = emaMultiplier(cfg.length);
    this.params = { length: cfg.length, source: this.source };
  }

  warmupPeriod(): number        { return this.length; }
  get isReady():   boolean       { return this._ready; }
  get value():     number | null { return this._value; }
  get prevValue(): number | null { return this._prev;  }

  getValue():     IndicatorValue | null { return this._value; }
  getPrevValue(): IndicatorValue | null { return this._prev;  }

  seed(candles: CandleInput[]): boolean {
    if (candles.length < this.length) return false;
    const closes = candles.map((c) => resolveSource(c, this.source));
    this._value  = calcInitialEma(closes, this.length);
    this._ready  = true;
    return true;
  }

  restore(value: number): void {
    this._value = value;
    this._ready = true;
  }

  update(candle: CandleInput): IndicatorResult | null {
    const price = resolveSource(candle, this.source);
    if (!this._ready) {
      this._coldBuf.push(price);
      if (this._coldBuf.length < this.length) return null;
      const synth = this._coldBuf.map((p) => ({ openTime: 0, open: p, high: p, low: p, close: p, volume: 0 }));
      this.seed(synth);
      this._coldBuf = [];
    } else {
      this._prev  = this._value;
      this._value = updateEma(price, this._value!, this.k);
    }
    return { value: this._value!, prev: this._prev };
  }
}
