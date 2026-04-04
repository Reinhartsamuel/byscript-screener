/** A finalized (closed) candle from Binance */
export interface Candle {
  symbol:                 string;
  interval:               string;
  openTime:               number;   // ms
  closeTime:              number;   // ms
  open:                   number;
  high:                   number;
  low:                    number;
  close:                  number;
  volume:                 number;
  quoteVolume:            number;
  count:                  number;
  takerBuyVolume:         number;
  takerBuyQuoteVolume:    number;
  isClosed:               boolean;
}

/**
 * Raw Binance kline REST response row (array format).
 * Index reference:
 *   0  open_time
 *   1  open
 *   2  high
 *   3  low
 *   4  close
 *   5  volume
 *   6  close_time
 *   7  quote_volume
 *   8  count (number of trades)
 *   9  taker_buy_volume
 *   10 taker_buy_quote_volume
 *   11 ignore
 */
export type BinanceKlineRow = [
  number,  // 0  openTime
  string,  // 1  open
  string,  // 2  high
  string,  // 3  low
  string,  // 4  close
  string,  // 5  volume
  number,  // 6  closeTime
  string,  // 7  quoteAssetVolume
  number,  // 8  numberOfTrades
  string,  // 9  takerBuyBaseAssetVolume
  string,  // 10 takerBuyQuoteAssetVolume
  string,  // 11 ignore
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
    v: string;   // volume (base asset)
    q: string;   // quote asset volume
    n: number;   // number of trades
    V: string;   // taker buy base asset volume
    Q: string;   // taker buy quote asset volume
    x: boolean;  // is closed
  };
}

/** One aggregated OHLCV candle returned by the aggregation query */
export interface AggregatedCandle {
  bucket:                 Date;
  open:                   string;
  high:                   string;
  low:                    string;
  close:                  string;
  volume:                 string;
  quote_volume:           string;
  count:                  string;
  taker_buy_volume:       string;
  taker_buy_quote_volume: string;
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
