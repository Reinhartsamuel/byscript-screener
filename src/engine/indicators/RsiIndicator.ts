import { Indicator, IndicatorResult, IndicatorValue, CandleInput, resolveSource } from './IndicatorBase';

export class RsiIndicator implements Indicator {
  readonly type   = 'rsi';
  readonly params: Record<string, number | string>;

  private readonly period: number;
  private readonly source: string;

  private _value:     number | null = null;
  private _prev:      number | null = null;
  private _avgGain:   number | null = null;
  private _avgLoss:   number | null = null;
  private _lastPrice: number | null = null;
  private _ready      = false;
  private _coldBuf:   number[] = [];

  constructor(params: { period: number; source?: string }) {
    this.period = params.period;
    this.source = params.source ?? 'close';
    this.params = { period: params.period, source: this.source };
  }

  warmupPeriod(): number { return this.period + 1; }
  getValue():     IndicatorValue | null { return this._value; }
  getPrevValue(): IndicatorValue | null { return this._prev;  }

  seed(candles: CandleInput[]): boolean {
    const prices = candles.map((c) => resolveSource(c, this.source));
    if (prices.length < this.period + 1) return false;

    let gains = 0, losses = 0;
    for (let i = 1; i <= this.period; i++) {
      const change = prices[i]! - prices[i - 1]!;
      if (change > 0) gains  += change;
      else            losses -= change;
    }
    this._avgGain   = gains  / this.period;
    this._avgLoss   = losses / this.period;
    this._lastPrice = prices[this.period]!;

    for (let i = this.period + 1; i < prices.length; i++) {
      const change = prices[i]! - prices[i - 1]!;
      const gain   = change > 0 ?  change : 0;
      const loss   = change < 0 ? -change : 0;
      this._avgGain   = (this._avgGain!  * (this.period - 1) + gain)  / this.period;
      this._avgLoss   = (this._avgLoss!  * (this.period - 1) + loss)  / this.period;
      this._lastPrice = prices[i]!;
    }

    this._value = this._calcRsi();
    this._ready = true;
    return true;
  }

  update(candle: CandleInput): IndicatorResult | null {
    const price = resolveSource(candle, this.source);
    if (!this._ready) {
      this._coldBuf.push(price);
      if (this._coldBuf.length < this.period + 1) return null;
      const synth = this._coldBuf.map((c) => ({ open: c, high: c, low: c, close: c, volume: 0 }));
      this.seed(synth);
      this._coldBuf = [];
      return { value: this._value!, prev: null };
    }

    const change      = price - this._lastPrice!;
    const gain        = change > 0 ?  change : 0;
    const loss        = change < 0 ? -change : 0;
    this._avgGain     = (this._avgGain!  * (this.period - 1) + gain)  / this.period;
    this._avgLoss     = (this._avgLoss!  * (this.period - 1) + loss)  / this.period;
    this._lastPrice   = price;
    this._prev        = this._value;
    this._value       = this._calcRsi();
    return { value: this._value, prev: this._prev };
  }

  private _calcRsi(): number {
    if (this._avgLoss === 0) return 100;
    const rs = this._avgGain! / this._avgLoss!;
    return 100 - (100 / (1 + rs));
  }
}
