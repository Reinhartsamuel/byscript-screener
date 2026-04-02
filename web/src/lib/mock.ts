// ─── Mock Data ────────────────────────────────────────────────────────────────
// Replace individual fetch calls with real API calls as the backend grows.

export interface MockScreener {
  id: number;
  name: string;
  symbol: string;
  timeframe: string;
  emaFast: number;
  emaSlow: number;
  status: 'active' | 'paused';
  lastSignal: 'bullish_cross' | 'bearish_cross' | null;
  lastSignalAt: string | null;
  owner: string;
}

export interface MockUser {
  id: number;
  name: string;
  email: string;
  role: 'admin' | 'user';
  screeners: number;
  createdAt: string;
}

export interface MockAsset {
  id: number;
  symbol: string;
  krakenSymbol: string;
  name: string;
  timeframes: string[];
  active: boolean;
}

export interface MockLog {
  id: number;
  ts: string;
  level: 'info' | 'warn' | 'error';
  msg: string;
}

export interface MockSignal {
  id: number;
  symbol: string;
  timeframe: string;
  signalType: 'bullish_cross' | 'bearish_cross';
  price: number;
  emaFast: number;
  emaSlow: number;
  at: string;
}

// ─── Screeners ────────────────────────────────────────────────────────────────

export const MOCK_SCREENERS: MockScreener[] = [
  { id: 1,  name: 'BTC 1m Scalp',    symbol: 'BTCUSDT', timeframe: '1m',  emaFast: 9, emaSlow: 21, status: 'active', lastSignal: 'bullish_cross',  lastSignalAt: '2026-04-02T18:34:00Z', owner: 'Edwin' },
  { id: 2,  name: 'BTC 5m Swing',    symbol: 'BTCUSDT', timeframe: '5m',  emaFast: 9, emaSlow: 21, status: 'active', lastSignal: 'bearish_cross',  lastSignalAt: '2026-04-02T17:20:00Z', owner: 'Edwin' },
  { id: 3,  name: 'BTC 15m Trend',   symbol: 'BTCUSDT', timeframe: '15m', emaFast: 9, emaSlow: 21, status: 'active', lastSignal: null,             lastSignalAt: null,                   owner: 'Edwin' },
  { id: 4,  name: 'BTC 30m',         symbol: 'BTCUSDT', timeframe: '30m', emaFast: 9, emaSlow: 21, status: 'active', lastSignal: 'bullish_cross',  lastSignalAt: '2026-04-02T14:00:00Z', owner: 'Edwin' },
  { id: 5,  name: 'BTC 1h',          symbol: 'BTCUSDT', timeframe: '1h',  emaFast: 9, emaSlow: 21, status: 'active', lastSignal: 'bearish_cross',  lastSignalAt: '2026-04-01T22:00:00Z', owner: 'Edwin' },
  { id: 6,  name: 'BTC 4h',          symbol: 'BTCUSDT', timeframe: '4h',  emaFast: 9, emaSlow: 21, status: 'active', lastSignal: null,             lastSignalAt: null,                   owner: 'Edwin' },
  { id: 7,  name: 'ETH 1m Scalp',    symbol: 'ETHUSDT', timeframe: '1m',  emaFast: 9, emaSlow: 21, status: 'active', lastSignal: 'bullish_cross',  lastSignalAt: '2026-04-02T18:30:00Z', owner: 'Alice' },
  { id: 8,  name: 'ETH 5m',          symbol: 'ETHUSDT', timeframe: '5m',  emaFast: 9, emaSlow: 21, status: 'active', lastSignal: null,             lastSignalAt: null,                   owner: 'Alice' },
  { id: 9,  name: 'ETH 15m',         symbol: 'ETHUSDT', timeframe: '15m', emaFast: 9, emaSlow: 21, status: 'paused', lastSignal: 'bearish_cross',  lastSignalAt: '2026-04-02T10:00:00Z', owner: 'Alice' },
  { id: 10, name: 'ETH 1h',          symbol: 'ETHUSDT', timeframe: '1h',  emaFast: 9, emaSlow: 21, status: 'active', lastSignal: null,             lastSignalAt: null,                   owner: 'Bob'   },
  { id: 11, name: 'SOL 1m Scalp',    symbol: 'SOLUSDT', timeframe: '1m',  emaFast: 9, emaSlow: 21, status: 'active', lastSignal: 'bullish_cross',  lastSignalAt: '2026-04-02T18:35:00Z', owner: 'Bob'   },
  { id: 12, name: 'SOL 5m',          symbol: 'SOLUSDT', timeframe: '5m',  emaFast: 9, emaSlow: 21, status: 'active', lastSignal: null,             lastSignalAt: null,                   owner: 'Bob'   },
  { id: 13, name: 'SOL 15m',         symbol: 'SOLUSDT', timeframe: '15m', emaFast: 9, emaSlow: 21, status: 'active', lastSignal: 'bearish_cross',  lastSignalAt: '2026-04-02T09:45:00Z', owner: 'Bob'   },
];

// ─── Users ────────────────────────────────────────────────────────────────────

export const MOCK_USERS: MockUser[] = [
  { id: 1, name: 'Edwin',  email: 'admin@screener.app', role: 'admin', screeners: 6,  createdAt: '2026-01-01T00:00:00Z' },
  { id: 2, name: 'Alice',  email: 'alice@screener.app', role: 'user',  screeners: 3,  createdAt: '2026-02-15T00:00:00Z' },
  { id: 3, name: 'Bob',    email: 'bob@screener.app',   role: 'user',  screeners: 4,  createdAt: '2026-03-01T00:00:00Z' },
];

// ─── Assets ───────────────────────────────────────────────────────────────────

export const MOCK_ASSETS: MockAsset[] = [
  { id: 1, symbol: 'BTCUSDT', krakenSymbol: 'BTC/USD', name: 'Bitcoin',  timeframes: ['1m','5m','15m','30m','1h','4h'], active: true  },
  { id: 2, symbol: 'ETHUSDT', krakenSymbol: 'ETH/USD', name: 'Ethereum', timeframes: ['1m','5m','15m','1h'],            active: true  },
  { id: 3, symbol: 'SOLUSDT', krakenSymbol: 'SOL/USD', name: 'Solana',   timeframes: ['1m','5m','15m'],                 active: true  },
];

// ─── Logs ─────────────────────────────────────────────────────────────────────

export const MOCK_LOGS: MockLog[] = [
  { id: 1,  ts: '2026-04-02T18:35:02Z', level: 'info',  msg: '[Scanner] Cross detected: SOLUSDT:1m:bullish_cross:1743619902000' },
  { id: 2,  ts: '2026-04-02T18:35:01Z', level: 'info',  msg: '[Telegram] Alert sent to chatId=-100123456789' },
  { id: 3,  ts: '2026-04-02T18:34:12Z', level: 'info',  msg: '[Scanner] Cross detected: BTCUSDT:1m:bullish_cross:1743619452000' },
  { id: 4,  ts: '2026-04-02T18:34:11Z', level: 'info',  msg: '[Telegram] Alert sent to chatId=-100123456789' },
  { id: 5,  ts: '2026-04-02T18:30:10Z', level: 'info',  msg: '[Scanner] Cross detected: ETHUSDT:1m:bullish_cross:1743619210000' },
  { id: 6,  ts: '2026-04-02T18:30:09Z', level: 'info',  msg: '[Telegram] Alert sent to chatId=-100123456789' },
  { id: 7,  ts: '2026-04-02T18:00:00Z', level: 'info',  msg: '[BinanceMultiFeed] Combined stream connected' },
  { id: 8,  ts: '2026-04-02T17:59:58Z', level: 'info',  msg: '[BinanceMultiFeed] All pairs bootstrapped' },
  { id: 9,  ts: '2026-04-02T17:59:55Z', level: 'info',  msg: '[Main] All 13 scanner callbacks registered' },
  { id: 10, ts: '2026-04-02T17:59:54Z', level: 'info',  msg: '[Scanner] Starting SOLUSDT 15m EMA9/21' },
  { id: 11, ts: '2026-04-02T17:59:54Z', level: 'info',  msg: '[Scanner] Starting SOLUSDT 5m EMA9/21' },
  { id: 12, ts: '2026-04-02T17:59:54Z', level: 'info',  msg: '[Scanner] Starting SOLUSDT 1m EMA9/21' },
  { id: 13, ts: '2026-04-02T17:59:53Z', level: 'info',  msg: '[Scanner] Starting ETHUSDT 1h EMA9/21' },
  { id: 14, ts: '2026-04-02T17:59:53Z', level: 'info',  msg: '[Scanner] Starting ETHUSDT 15m EMA9/21' },
  { id: 15, ts: '2026-04-02T17:20:00Z', level: 'info',  msg: '[Scanner] Cross detected: BTCUSDT:5m:bearish_cross:1743617200000' },
  { id: 16, ts: '2026-04-02T17:20:00Z', level: 'warn',  msg: '[Scanner] Duplicate event skipped: BTCUSDT:5m:bearish_cross:1743617140000' },
  { id: 17, ts: '2026-04-02T14:00:00Z', level: 'info',  msg: '[Scanner] Cross detected: BTCUSDT:30m:bullish_cross:1743602400000' },
  { id: 18, ts: '2026-04-02T10:00:00Z', level: 'info',  msg: '[Scanner] Cross detected: ETHUSDT:15m:bearish_cross:1743588000000' },
  { id: 19, ts: '2026-04-02T09:45:00Z', level: 'info',  msg: '[Scanner] Cross detected: SOLUSDT:15m:bearish_cross:1743587100000' },
  { id: 20, ts: '2026-04-02T09:00:00Z', level: 'error', msg: '[Scanner] Alert dispatch failed: Telegram API 429 Too Many Requests' },
];

// ─── Recent Signals ───────────────────────────────────────────────────────────

export const MOCK_SIGNALS: MockSignal[] = [
  { id: 1, symbol: 'SOLUSDT', timeframe: '1m',  signalType: 'bullish_cross', price: 142.35, emaFast: 141.92, emaSlow: 141.78, at: '2026-04-02T18:35:02Z' },
  { id: 2, symbol: 'BTCUSDT', timeframe: '1m',  signalType: 'bullish_cross', price: 83420,  emaFast: 83380,  emaSlow: 83350,  at: '2026-04-02T18:34:12Z' },
  { id: 3, symbol: 'ETHUSDT', timeframe: '1m',  signalType: 'bullish_cross', price: 1892.4, emaFast: 1891.2, emaSlow: 1890.5, at: '2026-04-02T18:30:10Z' },
  { id: 4, symbol: 'BTCUSDT', timeframe: '5m',  signalType: 'bearish_cross', price: 83150,  emaFast: 83200,  emaSlow: 83240,  at: '2026-04-02T17:20:00Z' },
  { id: 5, symbol: 'BTCUSDT', timeframe: '30m', signalType: 'bullish_cross', price: 82800,  emaFast: 82750,  emaSlow: 82700,  at: '2026-04-02T14:00:00Z' },
  { id: 6, symbol: 'ETHUSDT', timeframe: '15m', signalType: 'bearish_cross', price: 1870.0, emaFast: 1872.0, emaSlow: 1875.0, at: '2026-04-02T10:00:00Z' },
  { id: 7, symbol: 'SOLUSDT', timeframe: '15m', signalType: 'bearish_cross', price: 138.50, emaFast: 139.00, emaSlow: 139.50, at: '2026-04-02T09:45:00Z' },
];
