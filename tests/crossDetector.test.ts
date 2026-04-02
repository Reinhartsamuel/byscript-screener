import { describe, it, expect } from 'vitest';
import {
  detectCross,
  getRelation,
  buildEventKey,
  composeCrossSignal,
  EmaRelation,
} from '../src/detector/crossDetector';

// ─── getRelation ──────────────────────────────────────────────────────────────

describe('getRelation', () => {
  it('returns "above" when fast > slow', () => {
    expect(getRelation(101, 100)).toBe('above');
  });

  it('returns "below" when fast < slow', () => {
    expect(getRelation(99, 100)).toBe('below');
  });

  it('returns "equal" when fast === slow', () => {
    expect(getRelation(100, 100)).toBe('equal');
  });
});

// ─── detectCross — basic transitions ─────────────────────────────────────────

describe('detectCross — basic transitions', () => {
  it('bullish cross: below → above', () => {
    expect(detectCross('below', 'above')).toBe('bullish_cross');
  });

  it('bullish cross: equal → above (cross from flat)', () => {
    expect(detectCross('equal', 'above')).toBe('bullish_cross');
  });

  it('bearish cross: above → below', () => {
    expect(detectCross('above', 'below')).toBe('bearish_cross');
  });

  it('bearish cross: equal → below (cross from flat)', () => {
    expect(detectCross('equal', 'below')).toBe('bearish_cross');
  });

  it('null: above → above (fast stays above slow)', () => {
    expect(detectCross('above', 'above')).toBeNull();
  });

  it('null: below → below (fast stays below slow)', () => {
    expect(detectCross('below', 'below')).toBeNull();
  });

  it('null: equal → equal (no movement)', () => {
    expect(detectCross('equal', 'equal')).toBeNull();
  });

  it('null: above → equal (fast touches slow from above — not a bearish cross)', () => {
    expect(detectCross('above', 'equal')).toBeNull();
  });

  it('null: below → equal (fast touches slow from below — not a bullish cross)', () => {
    expect(detectCross('below', 'equal')).toBeNull();
  });
});

// ─── detectCross — duplicate prevention ──────────────────────────────────────

describe('detectCross — duplicate prevention', () => {
  /**
   * Simulate a sequence of relation states and collect all signals.
   * Mirrors the scanner's rule: prevRelation is NOT advanced on 'equal',
   * so a momentary equal touch does not reset the effective prior side.
   */
  function collectSignals(states: EmaRelation[]): string[] {
    const signals: string[] = [];
    let effectivePrev = states[0];
    for (let i = 1; i < states.length; i++) {
      const curr = states[i];
      const sig = detectCross(effectivePrev, curr);
      if (sig) signals.push(sig);
      // Only advance when not equal — mirrors scanner.ts behavior
      if (curr !== 'equal') effectivePrev = curr;
    }
    return signals;
  }

  it('one bullish cross fires exactly once even when fast stays above slow for many candles', () => {
    const signals = collectSignals(['below', 'above', 'above', 'above', 'above']);
    expect(signals).toEqual(['bullish_cross']);
  });

  it('one bearish cross fires exactly once even when fast stays below slow for many candles', () => {
    const signals = collectSignals(['above', 'below', 'below', 'below', 'below']);
    expect(signals).toEqual(['bearish_cross']);
  });

  it('alternating signals: bullish then bearish then bullish', () => {
    const signals = collectSignals(['below', 'above', 'below', 'above']);
    expect(signals).toEqual(['bullish_cross', 'bearish_cross', 'bullish_cross']);
  });

  it('no signal when fast oscillates at the boundary without crossing (above → equal → above)', () => {
    // prevRelation stays 'above' across the equal touch, so equal→above fires null
    const signals = collectSignals(['above', 'equal', 'above', 'equal', 'above']);
    expect(signals).toHaveLength(0);
  });

  it('bearish fires correctly when an equal touch precedes the drop (above → equal → below)', () => {
    // prevRelation stays 'above' during equal, then above→below fires bearish
    const signals = collectSignals(['above', 'equal', 'below']);
    expect(signals).toEqual(['bearish_cross']);
  });

  it('bullish fires correctly when an equal touch precedes the rise (below → equal → above)', () => {
    // prevRelation stays 'below' during equal, then below→above fires bullish
    const signals = collectSignals(['below', 'equal', 'above']);
    expect(signals).toEqual(['bullish_cross']);
  });

  it('bootstrap equal seed transitions correctly to first bullish cross', () => {
    // Bootstrap with flat prices sets prevRelation='equal'.
    // detectCross('equal', 'above') fires bullish — then prevRelation advances to 'above'.
    // Subsequent candles with 'above' do not re-fire.
    const signals = collectSignals(['equal', 'above', 'above', 'above']);
    expect(signals).toEqual(['bullish_cross']);
  });

  it('realistic sequence: flat init → bullish → sustained → bearish → sustained → bullish', () => {
    const states: EmaRelation[] = [
      'equal',  // bootstrap seed
      'above',  // bullish cross fires
      'above',  // stays above — no duplicate
      'above',
      'below',  // bearish cross fires
      'below',  // stays below — no duplicate
      'below',
      'above',  // second bullish cross fires
      'above',  // stays above
    ];
    const signals = collectSignals(states);
    expect(signals).toEqual(['bullish_cross', 'bearish_cross', 'bullish_cross']);
  });
});

// ─── buildEventKey ────────────────────────────────────────────────────────────

describe('buildEventKey', () => {
  it('produces a deterministic key', () => {
    const key = buildEventKey('BTCUSDT', '1m', 1712000000000, 'bullish_cross');
    expect(key).toBe('signal:BTCUSDT:1m:1712000000000:bullish_cross');
  });
});

// ─── composeCrossSignal ───────────────────────────────────────────────────────

describe('composeCrossSignal', () => {
  it('sets eventKey from buildEventKey', () => {
    const signal = composeCrossSignal(
      'BTCUSDT', '1m', 'bearish_cross',
      1712000000000, 1712000060000,
      68420.5, 68418.3, 68421.1,
    );
    expect(signal.eventKey).toBe('signal:BTCUSDT:1m:1712000060000:bearish_cross');
    expect(signal.price).toBe(68420.5);
    expect(signal.signalType).toBe('bearish_cross');
  });
});
