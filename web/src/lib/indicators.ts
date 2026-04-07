// ─── Indicator types ──────────────────────────────────────────────────────────

export type IndicatorConfig =
  | { type: 'ema';    id: string; period: number; color: string;  lineWidth?: number }
  | { type: 'sma';    id: string; period: number; color: string;  lineWidth?: number }
  | { type: 'wma';    id: string; period: number; color: string;  lineWidth?: number }
  | { type: 'volume'; id: string }
  | { type: 'rsi';    id: string; period: number;                 lineWidth?: number }
  | { type: 'macd';   id: string; fast: number; slow: number; signal: number; lineWidth?: number }
  | { type: 'bb';     id: string; period: number; stdDev: number; lineWidth?: number }
  | { type: 'stoch';  id: string; kPeriod: number; dPeriod: number; lineWidth?: number }
  | { type: 'atr';    id: string; period: number;                 lineWidth?: number }
  | { type: 'obv';    id: string;                                 lineWidth?: number };

export type ActiveIndicators = IndicatorConfig[];

export const EMA_COLORS = ['#818cf8', '#f59e0b', '#34d399', '#f87171', '#a78bfa'];
export const EMA_PRESETS = [7, 25, 99];

// ─── Calculations ─────────────────────────────────────────────────────────────

export function calcEma(closes: number[], period: number): (number | null)[] {
  if (closes.length < period) return closes.map(() => null);
  const k = 2 / (period + 1);
  const result: (number | null)[] = [];
  let ema = closes.slice(0, period).reduce((s, v) => s + v, 0) / period;
  for (let i = 0; i < closes.length; i++) {
    if (i < period - 1) {
      result.push(null);
    } else if (i === period - 1) {
      result.push(ema);
    } else {
      ema = closes[i]! * k + ema * (1 - k);
      result.push(ema);
    }
  }
  return result;
}

export function calcSma(closes: number[], period: number): (number | null)[] {
  const result: (number | null)[] = new Array(closes.length).fill(null);
  for (let i = period - 1; i < closes.length; i++) {
    const slice = closes.slice(i - period + 1, i + 1);
    result[i] = slice.reduce((s, v) => s + v, 0) / period;
  }
  return result;
}

export function calcWma(closes: number[], period: number): (number | null)[] {
  const result: (number | null)[] = new Array(closes.length).fill(null);
  const denom = (period * (period + 1)) / 2;
  for (let i = period - 1; i < closes.length; i++) {
    let sum = 0;
    for (let j = 0; j < period; j++) {
      sum += closes[i - period + 1 + j]! * (j + 1);
    }
    result[i] = sum / denom;
  }
  return result;
}

export function calcRsi(closes: number[], period: number): (number | null)[] {
  const result: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length <= period) return result;

  let avgGain = 0;
  let avgLoss = 0;

  for (let i = 1; i <= period; i++) {
    const diff = closes[i]! - closes[i - 1]!;
    if (diff >= 0) avgGain += diff;
    else           avgLoss += Math.abs(diff);
  }
  avgGain /= period;
  avgLoss /= period;

  result[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i]! - closes[i - 1]!;
    avgGain = (avgGain * (period - 1) + (diff >= 0 ? diff : 0)) / period;
    avgLoss = (avgLoss * (period - 1) + (diff < 0 ? Math.abs(diff) : 0)) / period;
    result[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }

  return result;
}

export interface BBResult {
  upper:  (number | null)[];
  middle: (number | null)[];
  lower:  (number | null)[];
}

export function calcBB(closes: number[], period: number, stdDevMult: number): BBResult {
  const upper:  (number | null)[] = new Array(closes.length).fill(null);
  const middle: (number | null)[] = new Array(closes.length).fill(null);
  const lower:  (number | null)[] = new Array(closes.length).fill(null);

  for (let i = period - 1; i < closes.length; i++) {
    const slice = closes.slice(i - period + 1, i + 1);
    const sma = slice.reduce((s, v) => s + v, 0) / period;
    const sd  = Math.sqrt(slice.reduce((s, v) => s + (v - sma) ** 2, 0) / period);
    middle[i] = sma;
    upper[i]  = sma + sd * stdDevMult;
    lower[i]  = sma - sd * stdDevMult;
  }

  return { upper, middle, lower };
}

export function calcATR(
  highs: number[], lows: number[], closes: number[],
  period: number,
): (number | null)[] {
  const result: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length < period) return result;

  const trs: number[] = closes.map((_, i) => {
    if (i === 0) return highs[0]! - lows[0]!;
    return Math.max(
      highs[i]! - lows[i]!,
      Math.abs(highs[i]! - closes[i - 1]!),
      Math.abs(lows[i]! - closes[i - 1]!),
    );
  });

  let atr = trs.slice(0, period).reduce((s, v) => s + v, 0) / period;
  result[period - 1] = atr;
  for (let i = period; i < closes.length; i++) {
    atr = (atr * (period - 1) + trs[i]!) / period;
    result[i] = atr;
  }
  return result;
}

export interface MACDResult {
  macd:      (number | null)[];
  signal:    (number | null)[];
  histogram: (number | null)[];
}

export function calcMACD(
  closes: number[], fast: number, slow: number, signalPeriod: number,
): MACDResult {
  const emaFastArr = calcEma(closes, fast);
  const emaSlowArr = calcEma(closes, slow);

  const macdArr: (number | null)[] = closes.map((_, i) => {
    const f = emaFastArr[i];
    const s = emaSlowArr[i];
    return f != null && s != null ? f - s : null;
  });

  // Build dense array for signal EMA, then map back to original indices
  const nonNullMacd: number[]  = [];
  const nonNullIdx:  number[]  = [];
  macdArr.forEach((v, i) => { if (v !== null) { nonNullMacd.push(v); nonNullIdx.push(i); } });

  const rawSignal  = calcEma(nonNullMacd, signalPeriod);
  const signalArr: (number | null)[] = new Array(closes.length).fill(null);
  rawSignal.forEach((v, j) => { if (v !== null) signalArr[nonNullIdx[j]!] = v; });

  const histogramArr: (number | null)[] = closes.map((_, i) => {
    const m = macdArr[i];
    const s = signalArr[i];
    return m !== null && s !== null ? m - s : null;
  });

  return { macd: macdArr, signal: signalArr, histogram: histogramArr };
}

export interface StochResult {
  k: (number | null)[];
  d: (number | null)[];
}

export function calcStoch(
  highs: number[], lows: number[], closes: number[],
  kPeriod: number, dPeriod: number,
): StochResult {
  const kArr: (number | null)[] = new Array(closes.length).fill(null);

  for (let i = kPeriod - 1; i < closes.length; i++) {
    const sliceH  = highs.slice(i - kPeriod + 1, i + 1);
    const sliceL  = lows.slice(i - kPeriod + 1, i + 1);
    const highest = Math.max(...sliceH);
    const lowest  = Math.min(...sliceL);
    kArr[i] = highest === lowest ? 50 : ((closes[i]! - lowest) / (highest - lowest)) * 100;
  }

  // D = SMA of K (dPeriod), aligned with K indices
  const nonNullK:   number[] = [];
  const nonNullKIdx: number[] = [];
  kArr.forEach((v, i) => { if (v !== null) { nonNullK.push(v); nonNullKIdx.push(i); } });

  const dArr: (number | null)[] = new Array(closes.length).fill(null);
  for (let j = dPeriod - 1; j < nonNullK.length; j++) {
    const slice = nonNullK.slice(j - dPeriod + 1, j + 1);
    dArr[nonNullKIdx[j]!] = slice.reduce((s, v) => s + v, 0) / dPeriod;
  }

  return { k: kArr, d: dArr };
}

export function calcOBV(closes: number[], volumes: number[]): number[] {
  const result: number[] = [0];
  for (let i = 1; i < closes.length; i++) {
    const prev = result[result.length - 1]!;
    if (closes[i]! > closes[i - 1]!) {
      result.push(prev + volumes[i]!);
    } else if (closes[i]! < closes[i - 1]!) {
      result.push(prev - volumes[i]!);
    } else {
      result.push(prev);
    }
  }
  return result;
}
