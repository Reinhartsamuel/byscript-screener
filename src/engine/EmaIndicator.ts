import { calcInitialEma, updateEma, emaMultiplier } from '../indicator/ema';
import { getRelation, EmaRelation } from '../detector/crossDetector';
import { Indicator, IndicatorResult, IndicatorValue } from './indicators/IndicatorBase';

export interface EmaConfig {
  fast: number;
  slow: number;
}

export interface EmaResult {
  fast:     number;
  slow:     number;
  relation: EmaRelation;
}

/**
 * EMA indicator — implements the Indicator interface.
 *
 * Outputs a Record<string, number>: { fast, slow }
 * The 'relation' (above/below/equal) is derivable from fast vs slow.
 */
export class EmaIndicator implements Indicator {
  readonly type   = 'ema';
  readonly params: Record<string, number>;

  readonly fastPeriod: number;
  readonly slowPeriod: number;

  private readonly kFast: number;
  private readonly kSlow: number;

  private _fast:  number | null = null;
  private _slow:  number | null = null;
  private _prev:  { fast: number; slow: number } | null = null;
  private _ready                = false;
  private _coldBuf: number[] = [];

  constructor(cfg: EmaConfig) {
    this.fastPeriod = cfg.fast;
    this.slowPeriod = cfg.slow;
    this.kFast      = emaMultiplier(cfg.fast);
    this.kSlow      = emaMultiplier(cfg.slow);
    this.params     = { fast: cfg.fast, slow: cfg.slow };
  }

  warmupPeriod(): number { return this.slowPeriod; }
  get isReady():   boolean       { return this._ready; }
  get fastValue(): number | null { return this._fast;  }
  get slowValue(): number | null { return this._slow;  }

  getValue(): IndicatorValue | null {
    if (this._fast === null || this._slow === null) return null;
    return { fast: this._fast, slow: this._slow };
  }

  getPrevValue(): IndicatorValue | null {
    if (!this._prev) return null;
    return { fast: this._prev.fast, slow: this._prev.slow };
  }

  seed(closes: number[]): boolean {
    if (closes.length < this.slowPeriod) return false;
    this._fast  = calcInitialEma(closes, this.fastPeriod);
    this._slow  = calcInitialEma(closes, this.slowPeriod);
    this._ready = true;
    return true;
  }

  restore(fast: number, slow: number): void {
    this._fast  = fast;
    this._slow  = slow;
    this._ready = true;
  }

  update(price: number): IndicatorResult | null {
    if (!this._ready) {
      this._coldBuf.push(price);
      if (this._coldBuf.length < this.slowPeriod) return null;
      this.seed(this._coldBuf);
      this._coldBuf = [];
    } else {
      this._prev = this._fast !== null && this._slow !== null
        ? { fast: this._fast, slow: this._slow }
        : null;
      this._fast = updateEma(price, this._fast!, this.kFast);
      this._slow = updateEma(price, this._slow!, this.kSlow);
    }

    const value: Record<string, number> = { fast: this._fast!, slow: this._slow! };
    return {
      value,
      prev: this._prev ? { fast: this._prev.fast, slow: this._prev.slow } : null,
    };
  }

  /** Legacy helper used by AssetEngine for cross detection */
  getRelation(): EmaRelation {
    return getRelation(this._fast ?? 0, this._slow ?? 0);
  }

  getPrevRelation(): EmaRelation | null {
    if (!this._prev) return null;
    return getRelation(this._prev.fast, this._prev.slow);
  }
}
