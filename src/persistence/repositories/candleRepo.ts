/**
 * candleRepo — persistence layer for OHLCV candle data.
 *
 * Storage layout (TimescaleDB):
 *   candles_1m      — raw 1m hypertable, written by BinanceMultiFeed on every close
 *   candles_5m  }
 *   candles_15m }   — continuous aggregates, auto-refreshed by TimescaleDB workers
 *   candles_30m }
 *   candles_1h  }
 *   candles_4h  }
 *   candles_1d  }
 *   candles_1w  }
 *
 * All public functions are no-ops when Postgres is disabled.
 */

import { query, isPostgresEnabled } from '../db';
import { AggregatedCandle, Candle } from '../../feed/types';
import { logger } from '../../utils/logger';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface CandleRow {
  symbol:                 string;
  open_time:              Date;
  close_time:             Date;
  open:                   string;   // NUMERIC comes back as string from pg
  high:                   string;
  low:                    string;
  close:                  string;
  volume:                 string;
  quote_volume:           string;
  count:                  number;
  taker_buy_volume:       string;
  taker_buy_quote_volume: string;
}

/** Map timeframe string to the correct table / view name. */
export const TIMEFRAME_TABLE: Record<string, string> = {
  '1m':  'candles_1m',
  '5m':  'candles_5m',
  '15m': 'candles_15m',
  '30m': 'candles_30m',
  '1h':  'candles_1h',
  '4h':  'candles_4h',
  '1d':  'candles_1d',
  '1w':  'candles_1w',
};

// ─── Write ────────────────────────────────────────────────────────────────────

/**
 * Upsert a single closed 1m candle.
 * ON CONFLICT updates high/low/close/volume to handle reconnect re-bootstraps
 * where the same candle may arrive twice.
 */
export async function insertCandle1m(candle: Candle): Promise<void> {
  if (!isPostgresEnabled()) return;

  await query(
    `INSERT INTO candles_1m
       (symbol, open_time, close_time, open, high, low, close, volume,
        quote_volume, count, taker_buy_volume, taker_buy_quote_volume)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     ON CONFLICT (symbol, open_time) DO UPDATE SET
       high                   = GREATEST(candles_1m.high, EXCLUDED.high),
       low                    = LEAST(candles_1m.low,     EXCLUDED.low),
       close                  = EXCLUDED.close,
       volume                 = EXCLUDED.volume,
       quote_volume           = EXCLUDED.quote_volume,
       count                  = EXCLUDED.count,
       taker_buy_volume       = EXCLUDED.taker_buy_volume,
       taker_buy_quote_volume = EXCLUDED.taker_buy_quote_volume,
       close_time             = EXCLUDED.close_time`,
    [
      candle.symbol,
      new Date(candle.openTime),
      new Date(candle.closeTime),
      candle.open,
      candle.high,
      candle.low,
      candle.close,
      candle.volume,
      candle.quoteVolume,
      candle.count,
      candle.takerBuyVolume,
      candle.takerBuyQuoteVolume,
    ],
  );
}

/**
 * Bulk upsert candles — used by backfill script for high-throughput ingestion.
 * Inserts up to `candles.length` rows in a single query using unnest().
 */
export async function bulkInsertCandles1m(candles: Candle[]): Promise<void> {
  if (!isPostgresEnabled() || candles.length === 0) return;

  const symbols              = candles.map((c) => c.symbol);
  const openTimes            = candles.map((c) => new Date(c.openTime));
  const closeTimes           = candles.map((c) => new Date(c.closeTime));
  const opens                = candles.map((c) => c.open);
  const highs                = candles.map((c) => c.high);
  const lows                 = candles.map((c) => c.low);
  const closes               = candles.map((c) => c.close);
  const volumes              = candles.map((c) => c.volume);
  const quoteVolumes         = candles.map((c) => c.quoteVolume);
  const counts               = candles.map((c) => c.count);
  const takerBuyVolumes      = candles.map((c) => c.takerBuyVolume);
  const takerBuyQuoteVolumes = candles.map((c) => c.takerBuyQuoteVolume);

  await query(
    `INSERT INTO candles_1m
       (symbol, open_time, close_time, open, high, low, close, volume,
        quote_volume, count, taker_buy_volume, taker_buy_quote_volume)
     SELECT * FROM unnest(
       $1::varchar[],
       $2::timestamptz[],
       $3::timestamptz[],
       $4::numeric[],
       $5::numeric[],
       $6::numeric[],
       $7::numeric[],
       $8::numeric[],
       $9::numeric[],
       $10::integer[],
       $11::numeric[],
       $12::numeric[]
     )
     ON CONFLICT (symbol, open_time) DO UPDATE SET
       high                   = GREATEST(candles_1m.high, EXCLUDED.high),
       low                    = LEAST(candles_1m.low,     EXCLUDED.low),
       close                  = EXCLUDED.close,
       volume                 = EXCLUDED.volume,
       quote_volume           = EXCLUDED.quote_volume,
       count                  = EXCLUDED.count,
       taker_buy_volume       = EXCLUDED.taker_buy_volume,
       taker_buy_quote_volume = EXCLUDED.taker_buy_quote_volume,
       close_time             = EXCLUDED.close_time`,
    [
      symbols, openTimes, closeTimes, opens, highs, lows, closes, volumes,
      quoteVolumes, counts, takerBuyVolumes, takerBuyQuoteVolumes,
    ],
  );
}

// ─── Read ─────────────────────────────────────────────────────────────────────

export interface RawCandlePage {
  total:  number;
  rows:   CandleRow[];
}

/**
 * Paginated fetch of raw 1m candles for a symbol.
 * Ordered newest → oldest (open_time DESC) to match CSV export convention.
 * page is 1-indexed.
 */
export async function getRawCandles1m(
  symbol: string,
  limit:  number,
  page:   number,
): Promise<RawCandlePage> {
  if (!isPostgresEnabled()) return { total: 0, rows: [] };

  const offset = (page - 1) * limit;

  const [countRows, dataRows] = await Promise.all([
    query<{ total: string }>(
      `SELECT COUNT(*) AS total FROM candles_1m WHERE symbol = $1`,
      [symbol],
    ),
    query<CandleRow>(
      `SELECT symbol, open_time, close_time, open, high, low, close, volume,
              quote_volume, count, taker_buy_volume, taker_buy_quote_volume
       FROM candles_1m
       WHERE symbol = $1
       ORDER BY open_time DESC
       LIMIT $2 OFFSET $3`,
      [symbol, limit, offset],
    ),
  ]);

  return {
    total: parseInt(countRows[0]?.total ?? '0', 10),
    rows:  dataRows,
  };
}

// ─── Aggregated candles (all timeframes derived from candles_1m) ──────────────

/**
 * Timeframe → bucket size in seconds.
 * Used for epoch-based bucketing in getAggregatedCandles().
 */
const TIMEFRAME_SECONDS: Record<string, number> = {
  '1m':  60,
  '5m':  300,
  '15m': 900,
  '30m': 1_800,
  '1h':  3_600,
  '4h':  14_400,
  '1d':  86_400,
  '1w':  604_800,
};

export const VALID_AGG_TIMEFRAMES = Object.keys(TIMEFRAME_SECONDS);

export interface AggregatedCandlePage {
  total: number;
  data:  AggregatedCandle[];
}

/**
 * Aggregate candles_1m into any supported timeframe using plain SQL.
 * Works on standard PostgreSQL — no TimescaleDB required.
 *
 * Bucket boundaries are epoch-aligned (UTC floor division), e.g.:
 *   5m  → 00:00, 00:05, 00:10 …
 *   4h  → 00:00, 04:00, 08:00 …
 *
 * open  = open of the first 1m candle in the bucket
 * close = close of the last  1m candle in the bucket
 * high  = MAX(high)  across all 1m candles in the bucket
 * low   = MIN(low)   across all 1m candles in the bucket
 * *_volume, count = SUM of all 1m candles in the bucket
 */
export async function getAggregatedCandles(
  symbol:    string,
  timeframe: string,
  limit:     number,
  offset:    number,
): Promise<AggregatedCandlePage> {
  if (!isPostgresEnabled()) return { total: 0, data: [] };

  const bucketSecs = TIMEFRAME_SECONDS[timeframe];
  if (!bucketSecs) throw new Error(`Unsupported timeframe: ${timeframe}`);

  const sym = symbol.toUpperCase();

  // Count distinct buckets for pagination
  const countRows = await query<{ total: string }>(
    `SELECT COUNT(*) AS total
     FROM (
       SELECT floor(extract(epoch from open_time) / $1)
       FROM candles_1m
       WHERE symbol = $2
       GROUP BY 1
     ) t`,
    [bucketSecs, sym],
  );
  const total = parseInt(countRows[0]?.total ?? '0', 10);

  if (total === 0) return { total: 0, data: [] };

  // Aggregate OHLCV per bucket; JOIN back to get open (first candle) and close (last candle)
  const dataRows = await query<AggregatedCandle>(
    `WITH agg AS (
       SELECT
         to_timestamp(floor(extract(epoch from open_time) / $1) * $1) AS bucket,
         MIN(open_time) AS first_time,
         MAX(open_time) AS last_time,
         MAX(high::numeric)                   AS high,
         MIN(low::numeric)                    AS low,
         SUM(volume::numeric)                 AS volume,
         SUM(quote_volume::numeric)           AS quote_volume,
         SUM(count)::text                     AS count,
         SUM(taker_buy_volume::numeric)       AS taker_buy_volume,
         SUM(taker_buy_quote_volume::numeric) AS taker_buy_quote_volume
       FROM candles_1m
       WHERE symbol = $2
       GROUP BY 1
     )
     SELECT
       agg.bucket,
       fo.open::numeric  AS open,
       agg.high,
       agg.low,
       lc.close::numeric AS close,
       agg.volume,
       agg.quote_volume,
       agg.count,
       agg.taker_buy_volume,
       agg.taker_buy_quote_volume
     FROM agg
     JOIN candles_1m fo ON fo.symbol = $2 AND fo.open_time = agg.first_time
     JOIN candles_1m lc ON lc.symbol = $2 AND lc.open_time = agg.last_time
     ORDER BY agg.bucket DESC
     LIMIT $3 OFFSET $4`,
    [bucketSecs, sym, limit, offset],
  );

  return { total, data: dataRows };
}

/**
 * Fetch the last `limit` closed candles for a symbol + timeframe.
 * Returns rows ordered oldest → newest (ready for EMA calculation).
 * Maps timeframe to the correct table/view automatically.
 */
export async function fetchCandles(
  symbol:    string,
  timeframe: string,
  limit:     number,
  before?:   Date,
): Promise<CandleRow[]> {
  if (!isPostgresEnabled()) return [];

  const table = TIMEFRAME_TABLE[timeframe];
  if (!table) {
    logger.warn(`[CandleRepo] Unknown timeframe: ${timeframe}`);
    return [];
  }

  const rows = before
    ? await query<CandleRow>(
        `SELECT * FROM ${table}
         WHERE symbol = $1 AND open_time < $2
         ORDER BY open_time DESC
         LIMIT $3`,
        [symbol, before, limit],
      )
    : await query<CandleRow>(
        `SELECT * FROM ${table}
         WHERE symbol = $1
         ORDER BY open_time DESC
         LIMIT $2`,
        [symbol, limit],
      );

  // Reverse to get oldest → newest order (needed for EMA seed)
  return rows.reverse();
}

/**
 * Fetch close prices only — lightweight version for EMA seeding.
 * Returns oldest → newest.
 */
export async function fetchCloses(
  symbol:    string,
  timeframe: string,
  limit:     number,
): Promise<number[]> {
  if (!isPostgresEnabled()) return [];

  const table = TIMEFRAME_TABLE[timeframe];
  if (!table) return [];

  const rows = await query<{ close: string }>(
    `SELECT close FROM ${table}
     WHERE symbol = $1
     ORDER BY open_time DESC
     LIMIT $2`,
    [symbol, limit],
  );

  return rows.map((r) => parseFloat(r.close)).reverse();
}

/**
 * Get the most recent closed candle for a symbol + timeframe.
 * Returns null if no candles exist yet.
 */
export async function getLatestCandle(
  symbol:    string,
  timeframe: string,
): Promise<CandleRow | null> {
  if (!isPostgresEnabled()) return null;

  const table = TIMEFRAME_TABLE[timeframe];
  if (!table) return null;

  const rows = await query<CandleRow>(
    `SELECT * FROM ${table}
     WHERE symbol = $1
     ORDER BY open_time DESC
     LIMIT 1`,
    [symbol],
  );

  return rows[0] ?? null;
}

/**
 * Count of stored 1m candles per symbol — used for health checks / status.
 */
export async function getCandleCounts(): Promise<Record<string, number>> {
  if (!isPostgresEnabled()) return {};

  const rows = await query<{ symbol: string; count: string }>(
    `SELECT symbol, COUNT(*) AS count
     FROM candles_1m
     GROUP BY symbol`,
  );

  return Object.fromEntries(rows.map((r) => [r.symbol, parseInt(r.count, 10)]));
}

export interface CandleInventoryRow {
  timeframe: string;
  table:     string;
  symbol:    string;
  count:     number;
  oldest:    string | null;
  newest:    string | null;
}

/**
 * Full candle inventory — count + oldest + newest per symbol per timeframe.
 * Queries all 8 tables (1m hypertable + 7 continuous aggregates) in parallel.
 */
export async function getCandleInventory(): Promise<CandleInventoryRow[]> {
  if (!isPostgresEnabled()) return [];

  const entries = Object.entries(TIMEFRAME_TABLE);
  const results = await Promise.all(
    entries.map(async ([timeframe, table]) => {
      try {
        const rows = await query<{ symbol: string; count: string; oldest: Date | null; newest: Date | null }>(
          `SELECT symbol,
                  COUNT(*)     AS count,
                  MIN(open_time) AS oldest,
                  MAX(open_time) AS newest
           FROM ${table}
           GROUP BY symbol
           ORDER BY symbol`,
        );
        return rows.map((r) => ({
          timeframe,
          table,
          symbol:  r.symbol,
          count:   parseInt(r.count, 10),
          oldest:  r.oldest ? new Date(r.oldest).toISOString() : null,
          newest:  r.newest ? new Date(r.newest).toISOString() : null,
        }));
      } catch {
        return [] as CandleInventoryRow[];
      }
    }),
  );

  return results.flat();
}
