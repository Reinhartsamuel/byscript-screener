/** A finalized (closed) candle from Binance */
export interface Candle {
  symbol: string;
  interval: string;
  openTime: number;   // ms
  closeTime: number;  // ms
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  isClosed: boolean;
}

/** Raw Binance kline REST response row */
export type BinanceKlineRow = [
  number,  // openTime
  string,  // open
  string,  // high
  string,  // low
  string,  // close
  string,  // volume
  number,  // closeTime
  string,  // quoteAssetVolume
  number,  // numberOfTrades
  string,  // takerBuyBaseAssetVolume
  string,  // takerBuyQuoteAssetVolume
  string,  // ignore
];

/** Binance Futures WebSocket kline message */
export interface BinanceWsKlineMessage {
  e: 'kline';
  E: number;
  s: string;
  k: {
    t: number;   // open time
    T: number;   // close time
    s: string;   // symbol
    i: string;   // interval
    o: string;   // open
    c: string;   // close
    h: string;   // high
    l: string;   // low
    v: string;   // volume
    x: boolean;  // is closed
  };
}

export type SignalType = 'bullish_cross' | 'bearish_cross';

export interface CrossSignal {
  symbol: string;
  timeframe: string;
  signalType: SignalType;
  candleOpenTime: number;
  candleCloseTime: number;
  price: number;
  emaFastValue: number;
  emaSlowValue: number;
  /** Dedup key used for Redis and DB */
  eventKey: string;
}
