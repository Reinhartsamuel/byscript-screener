/**
 * EMA (Exponential Moving Average) utilities.
 *
 * Formula: EMA_t = price_t * k + EMA_(t-1) * (1 - k)
 *          where k = 2 / (period + 1)
 */

export function emaMultiplier(period: number): number {
  if (period <= 0) throw new Error(`EMA period must be > 0, got ${period}`);
  return 2 / (period + 1);
}

/**
 * Calculate initial EMA from an array of close prices using SMA of first `period` values,
 * then iterating the rest with the EMA formula.
 *
 * Requires prices.length >= period.
 */
export function calcInitialEma(prices: number[], period: number): number {
  if (prices.length < period) {
    throw new Error(`Need at least ${period} prices to initialise EMA, got ${prices.length}`);
  }

  // Seed with SMA of first `period` prices
  const slice = prices.slice(0, period);
  const sma = slice.reduce((a, b) => a + b, 0) / period;

  const k = emaMultiplier(period);
  let ema = sma;

  for (let i = period; i < prices.length; i++) {
    const price = prices[i];
    if (price === undefined) break;
    ema = updateEma(price, ema, k);
  }

  return ema;
}

/**
 * Apply one incremental EMA update.
 * k can be pre-computed with emaMultiplier() for efficiency.
 */
export function updateEma(price: number, prevEma: number, k: number): number {
  return price * k + prevEma * (1 - k);
}
