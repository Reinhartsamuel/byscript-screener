// ─── Indicator types ──────────────────────────────────────────────────────────

export type IndicatorConfig =
  | { type: 'ema';    id: string; period: number; color: string }
  | { type: 'sma';    id: string; period: number; color: string }
  | { type: 'wma';    id: string; period: number; color: string }
  | { type: 'volume'; id: string }
  | { type: 'rsi';    id: string; period: number }
  | { type: 'macd';   id: string; fast: number; slow: number; signal: number }
  | { type: 'bb';     id: string; period: number; stdDev: number }
  | { type: 'stoch';  id: string; kPeriod: number; dPeriod: number }
  | { type: 'atr';    id: string; period: number }
  | { type: 'obv';    id: string };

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
