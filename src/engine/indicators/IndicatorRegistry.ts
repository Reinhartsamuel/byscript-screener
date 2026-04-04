import { Indicator } from './IndicatorBase';
import { EmaIndicator } from '../EmaIndicator';
import { RsiIndicator } from './RsiIndicator';
import { MacdIndicator } from './MacdIndicator';
import { BollingerBandIndicator } from './BollingerBandIndicator';

/**
 * Factory that creates indicator instances by type string.
 * Add new indicators here — no other files need to change.
 */
export class IndicatorRegistry {
  static create(type: string, params: Record<string, number>): Indicator {
    switch (type.toLowerCase()) {
      case 'ema':  return new EmaIndicator({ fast: params['fast'] ?? 9, slow: params['slow'] ?? 21 });
      case 'rsi':  return new RsiIndicator({ period: params['period'] ?? 14 });
      case 'macd': return new MacdIndicator({
        fast:   params['fast']   ?? 12,
        slow:   params['slow']   ?? 26,
        signal: params['signal'] ?? 9,
      });
      case 'bb':   return new BollingerBandIndicator({
        period: params['period'] ?? 20,
        stdDev: params['stdDev'] ?? 2,
      });
      default: throw new Error(`[IndicatorRegistry] Unknown indicator type: ${type}`);
    }
  }

  /** Build a stable string key for a given (type, params) combo. */
  static key(type: string, params: Record<string, number>): string {
    const sortedParams = Object.entries(params)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join(',');
    return `${type.toLowerCase()}:${sortedParams}`;
  }
}
