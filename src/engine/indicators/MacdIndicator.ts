import { Indicator, IndicatorResult, IndicatorValue } from './IndicatorBase';

function emaK(period: number): number { return 2 / (period + 1); }

function calcEma(closes: number[], period: number): number[] {
  const k = emaK(period);
  const out: number[] = [];
  let ema = closes.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out.push(ema);
  for (let i = period; i < closes.length; i++) {
    ema = closes[i]! * k + ema * (1 - k);
    out.push(ema);
  }
  return out;
}

/**
 * MACD indicator.
 * params: { fast, slow, signal }  (defaults: 12, 26, 9)
 * getValue() returns Record: { macd, signal, histogram }
 */
export class MacdIndicator implements Indicator {
  readonly type   = 'macd';
  readonly params: Record<string, number>;

  private readonly fast:   number;
  private readonly slow:   number;
  private readonly signal: number;

  private _value: Record<string, number> | null = null;
  private _prev:  Record<string, number> | null = null;
  private _ready = false;
  private _coldBuf: number[] = [];

  // Incremental state
  private _kFast:    number;
  private _kSlow:    number;
  private _kSignal:  number;
  private _emaFast:  number | null = null;
  private _emaSlow:  number | null = null;
  private _emaSignal: number | null = null;
  private _lastClose: number | null = null;

  constructor(params: { fast: number; slow: number; signal: number }) {
    this.fast   = params.fast;
    this.slow   = params.slow;
    this.signal = params.signal;
    this.params = { fast: params.fast, slow: params.slow, signal: params.signal };
    this._kFast   = emaK(this.fast);
    this._kSlow   = emaK(this.slow);
    this._kSignal = emaK(this.signal);
  }

  warmupPeriod(): number { return this.slow + this.signal; }

  getValue():     IndicatorValue | null { return this._value; }
  getPrevValue(): IndicatorValue | null { return this._prev;  }

  seed(closes: number[]): boolean {
    if (closes.length < this.slow + this.signal) return false;

    const fastEmas = calcEma(closes, this.fast);
    const slowEmas = calcEma(closes, this.slow);
    const offset   = this.slow - this.fast;

    // MACD line = fast EMA - slow EMA (aligned from slow period start)
    const macdLine: number[] = [];
    for (let i = 0; i < slowEmas.length; i++) {
      macdLine.push(fastEmas[i + offset]! - slowEmas[i]!);
    }

    // Signal line = EMA of MACD line
    const signalEmas = calcEma(macdLine, this.signal);

    this._emaFast   = fastEmas[fastEmas.length - 1]!;
    this._emaSlow   = slowEmas[slowEmas.length - 1]!;
    this._emaSignal = signalEmas[signalEmas.length - 1]!;
    this._lastClose = closes[closes.length - 1]!;

    const macd      = this._emaFast - this._emaSlow;
    this._value     = { macd, signal: this._emaSignal, histogram: macd - this._emaSignal };
    this._ready     = true;
    return true;
  }

  update(close: number): IndicatorResult | null {
    if (!this._ready) {
      this._coldBuf.push(close);
      if (this._coldBuf.length < this.slow + this.signal) return null;
      this.seed(this._coldBuf);
      this._coldBuf = [];
      return { value: this._value!, prev: null };
    }

    this._emaFast   = close * this._kFast  + this._emaFast!  * (1 - this._kFast);
    this._emaSlow   = close * this._kSlow  + this._emaSlow!  * (1 - this._kSlow);
    const macd      = this._emaFast - this._emaSlow;
    this._emaSignal = macd  * this._kSignal + this._emaSignal! * (1 - this._kSignal);

    this._prev  = this._value;
    this._value = { macd, signal: this._emaSignal, histogram: macd - this._emaSignal };
    this._lastClose = close;
    return { value: this._value, prev: this._prev };
  }
}
