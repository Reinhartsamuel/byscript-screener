import { describe, it, expect } from 'vitest';
import { calcInitialEma, updateEma, emaMultiplier } from '../src/indicator/ema';

describe('emaMultiplier', () => {
  it('returns 2/(period+1)', () => {
    expect(emaMultiplier(9)).toBeCloseTo(2 / 10, 10);
    expect(emaMultiplier(21)).toBeCloseTo(2 / 22, 10);
  });

  it('throws for period <= 0', () => {
    expect(() => emaMultiplier(0)).toThrow();
    expect(() => emaMultiplier(-1)).toThrow();
  });
});

describe('calcInitialEma', () => {
  it('equals SMA when prices array length === period', () => {
    const prices = [10, 20, 30, 40, 50];
    const ema = calcInitialEma(prices, 5);
    expect(ema).toBeCloseTo(30, 5); // SMA = (10+20+30+40+50)/5
  });

  it('produces a value between min and max of the input', () => {
    const prices = Array.from({ length: 50 }, (_, i) => 100 + i);
    const ema = calcInitialEma(prices, 9);
    expect(ema).toBeGreaterThan(100);
    expect(ema).toBeLessThan(149);
  });

  it('throws when not enough prices', () => {
    expect(() => calcInitialEma([1, 2, 3], 9)).toThrow();
  });

  it('is more responsive to recent prices than SMA', () => {
    // A sudden spike at the end should pull EMA closer to it than SMA
    const prices = new Array(20).fill(100) as number[];
    prices.push(200); // spike
    const ema = calcInitialEma(prices, 9);
    const sma = prices.reduce((a, b) => a + b, 0) / prices.length;
    // EMA should be closer to 200 than SMA for the last candle
    expect(Math.abs(ema - 200)).toBeLessThan(Math.abs(sma - 200));
  });
});

describe('updateEma', () => {
  it('equals price when prevEma equals price (no change)', () => {
    const k = emaMultiplier(9);
    expect(updateEma(100, 100, k)).toBeCloseTo(100, 8);
  });

  it('moves toward the new price', () => {
    const k = emaMultiplier(9);
    const result = updateEma(110, 100, k);
    expect(result).toBeGreaterThan(100);
    expect(result).toBeLessThan(110);
  });
});
