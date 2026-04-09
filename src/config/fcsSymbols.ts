export interface FcsSymbolConfig {
  wsSymbol:    string;  // FCS WS format e.g. 'FX:XAUUSD'
  dbSymbol:    string;  // DB storage e.g. 'XAUUSD'
  timeframe:   string;  // DB timeframe e.g. '1h'
  wsTimeframe: string;  // FCS WS timeframe e.g. '60'
  provider:    string;  // e.g. 'fcsapi'
  category:    string;  // e.g. 'commodities'
  market:      string;  // e.g. 'cfd'
}

export const FCS_SYMBOLS: FcsSymbolConfig[] = [
  {
    wsSymbol:    'FX:XAUUSD',
    dbSymbol:    'XAUUSD',
    timeframe:   '1h',
    wsTimeframe: '60',
    provider:    'fcsapi',
    category:    'commodities',
    market:      'cfd',
  },
];
