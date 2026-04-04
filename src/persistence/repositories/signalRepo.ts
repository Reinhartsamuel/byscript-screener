import { query } from '../db';
import { isPostgresEnabled } from '../db';
import { CrossSignal } from '../../feed/types';
import { logger } from '../../utils/logger';

export interface SignalEventRow {
  id: number;
  symbol: string;
  timeframe: string;
  signal_type: string;
  candle_open_time: Date;
  candle_close_time: Date;
  price: string;
  ema_fast_value: string;
  ema_slow_value: string;
  event_key: string;
  created_at: Date;
}

/** Persist a signal event. Returns the inserted row id. */
export async function insertSignalEvent(signal: CrossSignal): Promise<number> {
  if (!isPostgresEnabled()) {
    logger.warn(`[SignalRepo] POSTGRES_DISABLED — signal not persisted: ${signal.eventKey}`);
    return 0; // fake id; delivery repo will also skip
  }

  const rows = await query<{ id: number }>(
    `INSERT INTO screener_signal_events
       (symbol, timeframe, signal_type, candle_open_time, candle_close_time,
        price, ema_fast_value, ema_slow_value, event_key)
     VALUES ($1, $2, $3, to_timestamp($4 / 1000.0), to_timestamp($5 / 1000.0),
             $6, $7, $8, $9)
     RETURNING id`,
    [
      signal.symbol,
      signal.timeframe,
      signal.signalType,
      signal.candleOpenTime,
      signal.candleCloseTime,
      signal.price,
      signal.emaFastValue,
      signal.emaSlowValue,
      signal.eventKey,
    ],
  );

  const row = rows[0];
  if (!row) throw new Error('insertSignalEvent returned no row');
  return row.id;
}

/** Fetch the most recent signal events (for /status endpoint). */
export async function getRecentSignals(limit = 10): Promise<SignalEventRow[]> {
  if (!isPostgresEnabled()) return [];
  return query<SignalEventRow>(
    `SELECT * FROM screener_signal_events ORDER BY created_at DESC LIMIT $1`,
    [limit],
  );
}
