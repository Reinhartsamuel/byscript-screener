/**
 * backfillJob — fills candles_1m with 90 days of history from Binance Futures REST,
 * then refreshes all continuous aggregates.
 *
 * Exported so it can be called from:
 *   - scripts/backfill.ts  (manual CLI run)
 *   - src/index.ts         (automatic background run at app startup)
 *
 * Fully idempotent — skips symbols that already have ≥ 90 days of data.
 */

import axios from 'axios';
import { bulkInsertCandles1m } from '../persistence/repositories/candleRepo';
import { query } from '../persistence/db';
import { isPostgresEnabled } from '../persistence/db';
import { Candle } from '../feed/types';
import { logger } from '../utils/logger';
import { config } from '../config/env';

const DAYS_BACK  = 90;
const BATCH_SIZE = 1500;
const DELAY_MS   = 400;

type KlineRow = [number, string, string, string, string, string, number, ...unknown[]];

function sleep(ms: number): Promise<void> {
  return new Promise((res) => setTimeout(res, ms));
}

async function fetchKlines(symbol: string, startTime: number, endTime: number): Promise<Candle[]> {
  const { data } = await axios.get<KlineRow[]>(`${config.binance.restUrl}/fapi/v1/klines`, {
    params:  { symbol, interval: '1m', startTime, endTime, limit: BATCH_SIZE },
    timeout: 30_000,
  });

  return data.map((row) => ({
    symbol,
    interval:  '1m',
    openTime:  row[0],
    closeTime: row[6],
    open:      parseFloat(row[1]),
    high:      parseFloat(row[2]),
    low:       parseFloat(row[3]),
    close:     parseFloat(row[4]),
    volume:    parseFloat(row[5]),
    isClosed:  true,
  }));
}

async function getOldestCandleTime(symbol: string): Promise<number | null> {
  const rows = await query<{ min: Date | null }>(
    `SELECT MIN(open_time) AS min FROM candles_1m WHERE symbol = $1`,
    [symbol],
  );
  const val = rows[0]?.min;
  return val ? new Date(val).getTime() : null;
}

async function backfillSymbol(symbol: string): Promise<void> {
  const now         = Date.now();
  const targetStart = now - DAYS_BACK * 24 * 60 * 60 * 1_000;
  const oldestInDb  = await getOldestCandleTime(symbol);

  if (oldestInDb !== null && oldestInDb <= targetStart) {
    logger.info(`[Backfill] ${symbol}: already covers ${DAYS_BACK} days — skipped`);
    return;
  }

  const fillEnd   = oldestInDb ?? now;
  const fillStart = targetStart;

  logger.info(
    `[Backfill] ${symbol}: ${new Date(fillStart).toISOString()} → ${new Date(fillEnd).toISOString()}`,
  );

  let cursor        = fillStart;
  let totalInserted = 0;
  let batchNum      = 0;

  while (cursor < fillEnd) {
    batchNum++;
    const batchEnd = Math.min(cursor + BATCH_SIZE * 60_000, fillEnd);

    let candles: Candle[];
    try {
      candles = await fetchKlines(symbol, cursor, batchEnd);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn(`[Backfill] ${symbol}: batch ${batchNum} failed (${msg}) — retrying after 10s`);
      await sleep(10_000);
      candles = await fetchKlines(symbol, cursor, batchEnd);
    }

    if (candles.length === 0) break;

    const closed = candles.filter((c) => c.closeTime < now - 5_000);
    if (closed.length > 0) {
      await bulkInsertCandles1m(closed);
      totalInserted += closed.length;
    }

    cursor = candles[candles.length - 1]!.openTime + 60_000;
    const pct = Math.min(100, Math.round(((cursor - fillStart) / (fillEnd - fillStart)) * 100));
    logger.info(`[Backfill] ${symbol}: batch ${batchNum} done (${totalInserted} total, ${pct}%)`);

    if (cursor < fillEnd) await sleep(DELAY_MS);
  }

  logger.info(`[Backfill] ${symbol}: complete — ${totalInserted} candles inserted`);
}

async function refreshAggregates(): Promise<void> {
  const views = ['candles_5m', 'candles_15m', 'candles_30m', 'candles_1h', 'candles_4h', 'candles_1d', 'candles_1w'];
  logger.info('[Backfill] Refreshing continuous aggregates...');
  for (const view of views) {
    try {
      await query(`CALL refresh_continuous_aggregate('${view}', NULL, NOW())`);
      logger.info(`[Backfill]   ✅ ${view}`);
    } catch (err) {
      logger.warn(`[Backfill]   ⚠️  ${view}:`, err instanceof Error ? err.message : err);
    }
  }
}

/**
 * Run the full backfill for all configured symbols.
 * Safe to call multiple times — skips symbols already fully covered.
 */
export async function runBackfillJob(symbols: string[]): Promise<void> {
  if (!isPostgresEnabled()) {
    logger.warn('[Backfill] Postgres disabled — skipping backfill');
    return;
  }

  logger.info(`[Backfill] Starting — ${symbols.join(', ')}, ${DAYS_BACK} days`);

  for (const symbol of symbols) {
    await backfillSymbol(symbol);
  }

  await refreshAggregates();
  logger.info('[Backfill] Done.');
}
