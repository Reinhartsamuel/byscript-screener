import { Indicator, IndicatorResult, IndicatorValue, CandleInput, resolveSource } from './IndicatorBase';

function emaK(period: number): number { return 2 / (period + 1); }

function calcEma(prices: number[], period: number): number[] {
  const k   = emaK(period);
  const out: number[] = [];
  let ema = prices.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out.push(ema);
  for (let i = period; i < prices.length; i++) {
    ema = prices[i]! * k + ema * (1 - k);
    out.push(ema);
  }
  return out;
}

export class MacdIndicator implements Indicator {
  readonly type   = 'macd';
  readonly params: Record<string, number | string>;

  private readonly fast:   number;
  private readonly slow:   number;
  private readonly signal: number;
  private readonly source: string;

  private _value:     Record<string, number> | null = null;
  private _prev:      Record<string, number> | null = null;
  private _ready      = false;
  private _coldBuf:   number[] = [];

  private _kFast:     number;
  private _kSlow:     number;
  private _kSignal:   number;
  private _emaFast:   number | null = null;
  private _emaSlow:   number | null = null;
  private _emaSignal: number | null = null;

  constructor(params: { fast: number; slow: number; signal: number; source?: string }) {
    this.fast   = params.fast;
    this.slow   = params.slow;
    this.signal = params.signal;
    this.source = params.source ?? 'close';
    this.params = { fast: params.fast, slow: params.slow, signal: params.signal, source: this.source };
    this._kFast   = emaK(this.fast);
    this._kSlow   = emaK(this.slow);
    this._kSignal = emaK(this.signal);
  }

  warmupPeriod(): number { return this.slow + this.signal; }
  getValue():     IndicatorValue | null { return this._value; }
  getPrevValue(): IndicatorValue | null { return this._prev;  }

  seed(candles: CandleInput[]): boolean {
    const prices = candles.map((c) => resolveSource(c, this.source));
    if (prices.length < this.slow + this.signal) return false;

    const fastEmas = calcEma(prices, this.fast);
    const slowEmas = calcEma(prices, this.slow);
    const offset   = this.slow - this.fast;

    const macdLine: number[] = [];
    for (let i = 0; i < slowEmas.length; i++) {
      macdLine.push(fastEmas[i + offset]! - slowEmas[i]!);
    }

    const signalEmas    = calcEma(macdLine, this.signal);
    this._emaFast       = fastEmas[fastEmas.length - 1]!;
    this._emaSlow       = slowEmas[slowEmas.length - 1]!;
    this._emaSignal     = signalEmas[signalEmas.length - 1]!;
    const macd          = this._emaFast - this._emaSlow;
    this._value         = { macd, signal: this._emaSignal, histogram: macd - this._emaSignal };
    this._ready         = true;
    return true;
  }

  update(candle: CandleInput): IndicatorResult | null {
    const price = resolveSource(candle, this.source);
    if (!this._ready) {
      this._coldBuf.push(price);
      if (this._coldBuf.length < this.slow + this.signal) return null;
      const synth = this._coldBuf.map((c) => ({ openTime: 0, open: c, high: c, low: c, close: c, volume: 0 }));
      this.seed(synth);
      this._coldBuf = [];
      return { value: this._value!, prev: null };
    }

    this._emaFast   = price * this._kFast   + this._emaFast!   * (1 - this._kFast);
    this._emaSlow   = price * this._kSlow   + this._emaSlow!   * (1 - this._kSlow);
    const macd      = this._emaFast - this._emaSlow;
    this._emaSignal = macd  * this._kSignal + this._emaSignal! * (1 - this._kSignal);

    this._prev  = this._value;
    this._value = { macd, signal: this._emaSignal, histogram: macd - this._emaSignal };
    return { value: this._value, prev: this._prev };
  }
}
