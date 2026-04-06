import { Indicator } from './IndicatorBase';
import { EmaIndicator } from '../EmaIndicator';
import { SmaIndicator } from './SmaIndicator';
import { RsiIndicator } from './RsiIndicator';
import { MacdIndicator } from './MacdIndicator';
import { BollingerBandIndicator } from './BollingerBandIndicator';
import { AtrIndicator } from './AtrIndicator';
import { StochasticIndicator } from './StochasticIndicator';

export interface InputDef {
  key:      string;
  label:    string;
  type:     'int' | 'float' | 'source' | 'select';
  default:  number | string;
  min?:     number;
  max?:     number;
  options?: string[];
}

export interface IndicatorDef {
  type:    string;
  label:   string;
  inputs:  InputDef[];
  outputs: string[];
}

const SOURCE_INPUT: InputDef = {
  key:     'source',
  label:   'Source',
  type:    'source',
  default: 'close',
  options: ['open', 'high', 'low', 'close', 'volume', 'hl2', 'hlc3', 'ohlc4'],
};

function n(key: string, label: string, def: number, min = 1, max = 500): InputDef {
  return { key, label, type: 'int', default: def, min, max };
}

function f(key: string, label: string, def: number, min?: number, max?: number): InputDef {
  return { key, label, type: 'float', default: def, min, max };
}

const DEFINITIONS: IndicatorDef[] = [
  {
    type: 'ema', label: 'EMA',
    inputs:  [n('length', 'Length', 9), SOURCE_INPUT],
    outputs: ['value'],
  },
  {
    type: 'sma', label: 'SMA',
    inputs:  [n('length', 'Length', 9), SOURCE_INPUT],
    outputs: ['value'],
  },
  {
    type: 'rsi', label: 'RSI',
    inputs:  [n('length', 'Length', 14), SOURCE_INPUT],
    outputs: ['value'],
  },
  {
    type: 'macd', label: 'MACD',
    inputs:  [n('fast', 'Fast', 12), n('slow', 'Slow', 26), n('signal', 'Signal', 9), SOURCE_INPUT],
    outputs: ['macd', 'signal', 'histogram'],
  },
  {
    type: 'bb', label: 'Bollinger Bands',
    inputs:  [n('length', 'Length', 20), f('stdDev', 'Std Dev', 2, 0.1, 10), SOURCE_INPUT],
    outputs: ['upper', 'middle', 'lower'],
  },
  {
    type: 'atr', label: 'ATR',
    inputs:  [
      n('length', 'Length', 14),
      { key: 'smoothing', label: 'Smoothing', type: 'select', default: 'RMA', options: ['RMA', 'SMA', 'EMA', 'WMA'] },
    ],
    outputs: ['value'],
  },
  {
    type: 'stochastic', label: 'Stochastic',
    inputs:  [n('periodK', '%K Period', 14), n('smoothK', '%K Smooth', 3), n('periodD', '%D Period', 3)],
    outputs: ['k', 'd'],
  },
];

export class IndicatorRegistry {
  static create(type: string, params: Record<string, number | string>): Indicator {
    const p = params as Record<string, number & string>;
    switch (type.toLowerCase()) {
      case 'ema':
        return new EmaIndicator({ length: +p['length']!, source: p['source'] });
      case 'sma':
        return new SmaIndicator({ length: +p['length']!, source: p['source'] });
      case 'rsi':
        return new RsiIndicator({ length: +p['length']!, source: p['source'] });
      case 'macd':
        return new MacdIndicator({ fast: +p['fast']!, slow: +p['slow']!, signal: +p['signal']!, source: p['source'] });
      case 'bb':
        return new BollingerBandIndicator({ length: +p['length']!, stdDev: +p['stdDev']!, source: p['source'] });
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
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join(',');
    return `${type.toLowerCase()}:${sortedParams}`;
  }

  static definitions(): IndicatorDef[] {
    return DEFINITIONS;
  }
}
