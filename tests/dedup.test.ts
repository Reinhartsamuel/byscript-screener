import { describe, it, expect } from 'vitest';
import { buildEventKey } from '../src/detector/crossDetector';

/**
 * Dedup key uniqueness tests.
 * The Redis markEventIfNew is integration-level (requires Redis),
 * so here we test only key construction properties.
 */
describe('dedup event key', () => {
  it('same inputs produce the same key', () => {
    const a = buildEventKey('BTCUSDT', '1m', 1712000060000, 'bullish_cross');
    const b = buildEventKey('BTCUSDT', '1m', 1712000060000, 'bullish_cross');
    expect(a).toBe(b);
  });

  it('different signal types produce different keys', () => {
    const bullish = buildEventKey('BTCUSDT', '1m', 1712000060000, 'bullish_cross');
    const bearish = buildEventKey('BTCUSDT', '1m', 1712000060000, 'bearish_cross');
    expect(bullish).not.toBe(bearish);
  });

  it('different close times produce different keys', () => {
    const t1 = buildEventKey('BTCUSDT', '1m', 1712000060000, 'bullish_cross');
    const t2 = buildEventKey('BTCUSDT', '1m', 1712000120000, 'bullish_cross');
    expect(t1).not.toBe(t2);
  });

  it('different symbols produce different keys', () => {
    const btc = buildEventKey('BTCUSDT', '1m', 1712000060000, 'bullish_cross');
    const eth = buildEventKey('ETHUSDT', '1m', 1712000060000, 'bullish_cross');
    expect(btc).not.toBe(eth);
  });

  it('different timeframes produce different keys', () => {
    const m1 = buildEventKey('BTCUSDT', '1m', 1712000060000, 'bullish_cross');
    const m5 = buildEventKey('BTCUSDT', '5m', 1712000060000, 'bullish_cross');
    expect(m1).not.toBe(m5);
  });
});
