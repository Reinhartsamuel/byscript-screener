import { query, isPostgresEnabled } from '../db';
import { logger } from '../../utils/logger';

export interface SignalEvent {
  screenerId:      number;
  symbol:          string;
  timeframe:       string;
  signalType:      string;
  candleOpenTime:  number;
  candleCloseTime: number;
  price:           number;
  eventKey:        string;
  indicatorValues: Record<string, number | Record<string, number>>;
  ohlcvValues:     { open: number; high: number; low: number; close: number; volume: number };
}

export interface SignalEventRow {
  id:                number;
  screener_id:       number | null;
  symbol:            string;
  timeframe:         string;
  signal_type:       string;
  candle_open_time:  Date;
  candle_close_time: Date;
  price:             string;
  event_key:         string;
  indicator_values:  Record<string, number | Record<string, number>> | null;
  ohlcv_values:      { open: number; high: number; low: number; close: number; volume: number } | null;
  created_at:        Date;
}

export async function insertSignalEvent(signal: SignalEvent): Promise<number> {
  if (!isPostgresEnabled()) {
    logger.warn(`[SignalRepo] POSTGRES_DISABLED — signal not persisted: ${signal.eventKey}`);
    return 0;
  }

  const rows = await query<{ id: number }>(
    `INSERT INTO screener_signal_events
       (screener_id, symbol, timeframe, signal_type,
        candle_open_time, candle_close_time,
        price, event_key, indicator_values, ohlcv_values)
     VALUES ($1, $2, $3, $4,
             to_timestamp($5 / 1000.0), to_timestamp($6 / 1000.0),
             $7, $8, $9, $10)
     ON CONFLICT (event_key) DO NOTHING
     RETURNING id`,
    [
      signal.screenerId,
      signal.symbol,
      signal.timeframe,
      signal.signalType,
      signal.candleOpenTime,
      signal.candleCloseTime,
      signal.price,
      signal.eventKey,
      JSON.stringify(signal.indicatorValues),
      JSON.stringify(signal.ohlcvValues),
    ],
  );

  return rows[0]?.id ?? 0;
}

export async function getRecentSignals(limit = 20): Promise<SignalEventRow[]> {
  if (!isPostgresEnabled()) return [];
  return query<SignalEventRow>(
    `SELECT * FROM screener_signal_events ORDER BY created_at DESC LIMIT $1`,
    [limit],
  );
}
