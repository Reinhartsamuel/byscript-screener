/**
 * candleRepo — persistence layer for OHLCV candle data.
 *
 * Storage layout:
 *   candles — unified table with a `timeframe` column.
 *             1h candles are written live by BinanceMultiFeed.
 *             4h / 1d / 1w are aggregated at query time via SQL bucketing.
 *
 * All public functions are no-ops when Postgres is disabled.
 */

import { query, isPostgresEnabled } from '../db';
import { Candle } from '../../feed/types';
import { logger } from '../../utils/logger';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface CandleRow {
  open_time:              number;   // BIGINT epoch ms (comes back as string from pg at runtime)
  close_time:             number;   // BIGINT epoch ms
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

// ─── Write ────────────────────────────────────────────────────────────────────

/**
 * Insert a single closed candle.
 * timeframe is taken from candle.interval (e.g. '1h').
 * ON CONFLICT DO NOTHING: duplicates (e.g. on reconnect) are silently skipped.
 */
export async function insertCandle(
  candle:   Candle,
  provider: string,
  category  = 'crypto',
  market    = 'futures',
): Promise<void> {
  if (!isPostgresEnabled()) return;

  await query(
    `INSERT INTO candles
       (category, provider, market, symbol, timeframe,
        open_time, close_time,
        open, high, low, close, volume,
        quote_volume, count, taker_buy_volume, taker_buy_quote_volume)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
     ON CONFLICT (category, provider, market, symbol, timeframe, open_time) DO NOTHING`,
    [
      category.toLowerCase(),
      provider.toLowerCase(),
      market.toLowerCase(),
      candle.symbol.toUpperCase(),
      candle.interval,
      candle.openTime,
      candle.closeTime,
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
 * Bulk insert candles — used by gap recovery and the import API.
 * Simple for-loop so each row benefits from ON CONFLICT DO NOTHING.
 */
export async function bulkInsertCandles(
  candles:  Candle[],
  provider  = 'binance',
  category  = 'crypto',
  market    = 'futures',
): Promise<void> {
  if (!isPostgresEnabled() || candles.length === 0) return;

  for (const candle of candles) {
    await insertCandle(candle, provider, category, market);
  }
}

// ─── Read ─────────────────────────────────────────────────────────────────────

const TIMEFRAME_BUCKET_SECS: Record<string, number> = {
  '4h': 14_400,
  '1d': 86_400,
  '1w': 604_800,
};

export interface CandlePage {
  total: number;
  data:  CandleRow[];
}

/**
 * Paginated fetch of OHLCV candles for any supported timeframe.
 *
 *   1h  — direct query against the `candles` table (timeframe = '1h')
 *   4h / 1d / 1w — aggregated at query time from stored '1h' rows
 *                  using integer-division epoch bucketing (UTC-aligned)
 *
 * Returns rows ordered newest → oldest (open_time DESC) with total count for pagination.
 */
export async function getCandles(
  category:  string,
  provider:  string,
  market:    string,
  symbol:    string,
  timeframe: string,
  limit:     number,
  offset:    number,
): Promise<CandlePage> {
  if (!isPostgresEnabled()) return { total: 0, data: [] };

  const cat  = category.toLowerCase();
  const prov = provider.toLowerCase();
  const mkt  = market.toLowerCase();
  const sym  = symbol.toUpperCase();

  if (timeframe === '1h') {
    // ── Direct 1h query ─────────────────────────────────────────────────────
    const rows = await query<CandleRow & { total_count: string }>(
      `SELECT open_time, close_time,
              open, high, low, close, volume,
              quote_volume, count,
              taker_buy_volume, taker_buy_quote_volume,
              COUNT(*) OVER () AS total_count
       FROM candles
       WHERE category = $1 AND provider = $2 AND market = $3
         AND symbol = $4 AND timeframe = '1h'
       ORDER BY open_time DESC
       LIMIT $5 OFFSET $6`,
      [cat, prov, mkt, sym, limit, offset],
    );

    const total = rows.length > 0 ? parseInt(rows[0]!.total_count, 10) : 0;
    return { total, data: rows };
  }

  // ── Aggregated timeframes (4h / 1d / 1w) ──────────────────────────────────
  const bucketSecs = TIMEFRAME_BUCKET_SECS[timeframe];
  if (!bucketSecs) throw new Error(`Unsupported timeframe: ${timeframe}`);

  const rows = await query<{
    open_time:              string;
    close_time:             string;
    open:                   string;
    high:                   string;
    low:                    string;
    close:                  string;
    volume:                 string;
    quote_volume:           string;
    count:                  number;
    taker_buy_volume:       string;
    taker_buy_quote_volume: string;
    total_count:            string;
  }>(
    `WITH buckets AS (
       SELECT
         (open_time / ($1::bigint * 1000)) * ($1::bigint * 1000) AS bucket_ms,
         MIN(open_time)                   AS first_time,
         MAX(open_time)                   AS last_time,
         MAX(high::numeric)               AS high,
         MIN(low::numeric)                AS low,
         SUM(volume::numeric)             AS volume,
         SUM(quote_volume::numeric)       AS quote_volume,
         SUM(count)::integer              AS count,
         SUM(taker_buy_volume::numeric)   AS taker_buy_volume,
         SUM(taker_buy_quote_volume::numeric) AS taker_buy_quote_volume,
         COUNT(*) OVER ()                 AS total_count
       FROM candles
       WHERE category = $2 AND provider = $3 AND market = $4
         AND symbol = $5 AND timeframe = '1h'
       GROUP BY bucket_ms
     )
     SELECT
       b.bucket_ms                          AS open_time,
       (b.bucket_ms + $1::bigint * 1000 - 1) AS close_time,
       fo.open,
       b.high,
       b.low,
       lc.close,
       b.volume,
       b.quote_volume,
       b.count,
       b.taker_buy_volume,
       b.taker_buy_quote_volume,
       b.total_count
     FROM buckets b
     JOIN candles fo
       ON fo.category = $2 AND fo.provider = $3 AND fo.market = $4
      AND fo.symbol   = $5 AND fo.timeframe = '1h'
      AND fo.open_time = b.first_time
     JOIN candles lc
       ON lc.category = $2 AND lc.provider = $3 AND lc.market = $4
      AND lc.symbol   = $5 AND lc.timeframe = '1h'
      AND lc.open_time = b.last_time
     ORDER BY b.bucket_ms DESC
     LIMIT $6 OFFSET $7`,
    [bucketSecs, cat, prov, mkt, sym, limit, offset],
  );

  const total = rows.length > 0 ? parseInt(rows[0]!.total_count, 10) : 0;
  return {
    total,
    data: rows.map((r) => ({
      open_time:              Number(r.open_time),
      close_time:             Number(r.close_time),
      open:                   r.open,
      high:                   r.high,
      low:                    r.low,
      close:                  r.close,
      volume:                 r.volume,
      quote_volume:           r.quote_volume,
      count:                  r.count,
      taker_buy_volume:       r.taker_buy_volume,
      taker_buy_quote_volume: r.taker_buy_quote_volume,
    })),
  };
}

/**
 * Fetch close prices only — lightweight version for EMA seeding.
 * Returns oldest → newest.
 * Called by AssetEngine and scanner — signature unchanged.
 */
export async function fetchCloses(
  symbol:    string,
  timeframe: string,
  limit:     number,
): Promise<number[]> {
  if (!isPostgresEnabled()) return [];

  const rows = await query<{ close: string }>(
    `SELECT close FROM candles
     WHERE symbol = $1 AND timeframe = $2
     ORDER BY open_time DESC
     LIMIT $3`,
    [symbol.toUpperCase(), timeframe, limit],
  );

  return rows.map((r) => parseFloat(r.close)).reverse();
}

/**
 * Fetch OHLCV candles for indicator seeding.
 * Returns oldest → newest as CandleInput[].
 */
export async function fetchCandles(
  symbol:    string,
  timeframe: string,
  limit:     number,
): Promise<import('../../engine/indicators/IndicatorBase').CandleInput[]> {
  if (!isPostgresEnabled()) return [];

  const rows = await query<{
    open_time: string;
    open:      string;
    high:      string;
    low:       string;
    close:     string;
    volume:    string;
  }>(
    `SELECT open_time, open, high, low, close, volume
     FROM candles
     WHERE symbol = $1 AND timeframe = $2
     ORDER BY open_time DESC
     LIMIT $3`,
    [symbol.toUpperCase(), timeframe, limit],
  );

  return rows
    .reverse()
    .map((r) => ({
      openTime: Number(r.open_time),
      open:     parseFloat(r.open),
      high:     parseFloat(r.high),
      low:      parseFloat(r.low),
      close:    parseFloat(r.close),
      volume:   parseFloat(r.volume),
    }));
}

// ─── Inventory ────────────────────────────────────────────────────────────────

export interface CandleInventoryRow {
  timeframe: string;
  table:     string;
  symbol:    string;
  count:     number;
  oldest:    string | null;
  newest:    string | null;
}

/**
 * Candle inventory — count + oldest + newest per symbol per timeframe.
 * Queries the unified `candles` table grouped by timeframe + symbol.
 */
export async function getCandleInventory(): Promise<CandleInventoryRow[]> {
  if (!isPostgresEnabled()) return [];

  try {
    const rows = await query<{
      timeframe: string;
      symbol:    string;
      count:     string;
      oldest:    string | null;
      newest:    string | null;
    }>(
      `SELECT timeframe,
              symbol,
              COUNT(*)           AS count,
              MIN(open_time)::text AS oldest,
              MAX(open_time)::text AS newest
       FROM candles
       GROUP BY timeframe, symbol
       ORDER BY timeframe, symbol`,
    );

    return rows.map((r) => ({
      timeframe: r.timeframe,
      table:     'candles',
      symbol:    r.symbol,
      count:     parseInt(r.count, 10),
      oldest:    r.oldest ?? null,
      newest:    r.newest ?? null,
    }));
  } catch (err) {
    logger.warn('[CandleRepo] getCandleInventory failed:', err);
    return [];
  }
}
