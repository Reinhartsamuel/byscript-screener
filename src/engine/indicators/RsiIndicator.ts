import { Indicator, IndicatorResult, IndicatorValue } from './IndicatorBase';

/**
 * RSI (Relative Strength Index) — Wilder's smoothing method.
 * params: { period: number }  (default 14)
 * getValue() returns a single number 0–100.
 */
export class RsiIndicator implements Indicator {
  readonly type   = 'rsi';
  readonly params: Record<string, number>;

  private readonly period: number;

  private _value:   number | null = null;
  private _prev:    number | null = null;
  private _avgGain: number | null = null;
  private _avgLoss: number | null = null;
  private _lastClose: number | null = null;
  private _ready  = false;
  private _coldBuf: number[] = [];

  constructor(params: { period: number }) {
    this.period = params.period;
    this.params = { period: params.period };
  }

  warmupPeriod(): number { return this.period + 1; }

  getValue():     IndicatorValue | null { return this._value; }
  getPrevValue(): IndicatorValue | null { return this._prev;  }

  seed(closes: number[]): boolean {
    if (closes.length < this.period + 1) return false;

    // Initial average gain/loss over first `period` changes
    let gains = 0, losses = 0;
    for (let i = 1; i <= this.period; i++) {
      const change = closes[i]! - closes[i - 1]!;
      if (change > 0) gains  += change;
      else            losses -= change;
    }
    this._avgGain  = gains  / this.period;
    this._avgLoss  = losses / this.period;
    this._lastClose = closes[this.period]!;

    // Wilder smoothing for remaining closes
    for (let i = this.period + 1; i < closes.length; i++) {
      const change = closes[i]! - closes[i - 1]!;
      const gain   = change > 0 ?  change : 0;
      const loss   = change < 0 ? -change : 0;
      this._avgGain  = (this._avgGain!  * (this.period - 1) + gain)  / this.period;
      this._avgLoss  = (this._avgLoss!  * (this.period - 1) + loss)  / this.period;
      this._lastClose = closes[i]!;
    }

    this._value = this._calcRsi();
    this._ready = true;
    return true;
  }

  update(close: number): IndicatorResult | null {
    if (!this._ready) {
      this._coldBuf.push(close);
      if (this._coldBuf.length < this.period + 1) return null;
      this.seed(this._coldBuf);
      this._coldBuf = [];
      return { value: this._value!, prev: null };
    }

    const change = close - this._lastClose!;
    const gain   = change > 0 ?  change : 0;
    const loss   = change < 0 ? -change : 0;
    this._avgGain   = (this._avgGain!  * (this.period - 1) + gain)  / this.period;
    this._avgLoss   = (this._avgLoss!  * (this.period - 1) + loss)  / this.period;
    this._lastClose = close;

    this._prev  = this._value;
    this._value = this._calcRsi();
    return { value: this._value, prev: this._prev };
  }

  private _calcRsi(): number {
    if (this._avgLoss === 0) return 100;
    const rs = this._avgGain! / this._avgLoss!;
    return 100 - (100 / (1 + rs));
  }
}
