import { Indicator } from './IndicatorBase';
import { EmaIndicator } from '../EmaIndicator';
import { SmaIndicator } from './SmaIndicator';
import { RsiIndicator } from './RsiIndicator';
import { MacdIndicator } from './MacdIndicator';
import { BollingerBandIndicator } from './BollingerBandIndicator';
import { AtrIndicator } from './AtrIndicator';
import { StochasticIndicator } from './StochasticIndicator';

export class IndicatorRegistry {
  static create(type: string, params: Record<string, number | string>): Indicator {
    const p = params as Record<string, number & string>;
    switch (type.toLowerCase()) {
      case 'ema':
        return new EmaIndicator({ fast: +p['fast']!, slow: +p['slow']!, source: p['source'] });
      case 'sma':
        return new SmaIndicator({ length: +p['length']!, source: p['source'] });
      case 'rsi':
        return new RsiIndicator({ period: +p['period']!, source: p['source'] });
      case 'macd':
        return new MacdIndicator({ fast: +p['fast']!, slow: +p['slow']!, signal: +p['signal']!, source: p['source'] });
      case 'bb':
        return new BollingerBandIndicator({ period: +p['period']!, stdDev: +p['stdDev']!, source: p['source'] });
      case 'atr':
        return new AtrIndicator({ length: +p['length']!, smoothing: p['smoothing'] });
      case 'stochastic':
        return new StochasticIndicator({ periodK: +p['periodK']!, smoothK: +p['smoothK']!, periodD: +p['periodD']! });
      default:
        throw new Error(`[IndicatorRegistry] Unknown indicator type: ${type}`);
    }
  }

  static key(type: string, params: Record<string, number | string>): string {
    const sortedParams = Object.entries(params)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join(',');
    return `${type.toLowerCase()}:${sortedParams}`;
  }
}
