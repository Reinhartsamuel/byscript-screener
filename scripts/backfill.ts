/**
 * Historical backfill — fetches 90 days of 1m candles from Binance Futures REST
 * and bulk-inserts them into candles_1m, then refreshes all continuous aggregates.
 *
 * Run once manually:
 *   npm run backfill
 *
 * Safe to re-run — uses ON CONFLICT DO UPDATE, so duplicate candles are idempotent.
 * Only fills the gap between 90 days ago and the oldest row already in DB.
 */

import 'dotenv/config';
import axios from 'axios';
import { bulkInsertCandles1m } from '../src/persistence/repositories/candleRepo';
import { query, closePool } from '../src/persistence/db';
import { Candle } from '../src/feed/types';

// ─── Config ────────────────────────────────────────────────────────────────────

const SYMBOLS     = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
const DAYS_BACK   = 90;
const BATCH_SIZE  = 1500;   // Binance Futures max per klines request (weight = 10)
const DELAY_MS    = 400;    // ~2.5 req/sec → well within rate limits
const REST_URL    = process.env.BINANCE_REST_URL ?? 'https://fapi.binance.com';

type KlineRow = [number, string, string, string, string, string, number, ...unknown[]];

// ─── Helpers ───────────────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise((res) => setTimeout(res, ms));
}

function log(msg: string): void {
  console.log(`[${new Date().toISOString()}] ${msg}`);
}

async function fetchKlines(symbol: string, startTime: number, endTime: number): Promise<Candle[]> {
  const { data } = await axios.get<KlineRow[]>(`${REST_URL}/fapi/v1/klines`, {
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

// ─── Per-symbol backfill ────────────────────────────────────────────────────────

async function backfillSymbol(symbol: string): Promise<void> {
  const now          = Date.now();
  const targetStart  = now - DAYS_BACK * 24 * 60 * 60 * 1_000;
  const oldestInDb   = await getOldestCandleTime(symbol);

  // If DB already covers the full 90-day window, nothing to do
  if (oldestInDb !== null && oldestInDb <= targetStart) {
    log(`${symbol}: DB already covers ${DAYS_BACK} days (oldest=${new Date(oldestInDb).toISOString()}) — skipping`);
    return;
  }

  // Fill from targetStart up to either oldest DB candle (gap-fill) or now (empty DB)
  const fillEnd    = oldestInDb ?? now;
  const fillStart  = targetStart;

  log(`${symbol}: filling ${new Date(fillStart).toISOString()} → ${new Date(fillEnd).toISOString()}`);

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
      log(`${symbol}: fetch error on batch ${batchNum}: ${msg} — retrying after 5s`);
      await sleep(5_000);
      candles = await fetchKlines(symbol, cursor, batchEnd);
    }

    if (candles.length === 0) break;

    // Exclude any candle that hasn't closed yet
    const closed = candles.filter((c) => c.closeTime < now - 5_000);

    if (closed.length > 0) {
      await bulkInsertCandles1m(closed);
      totalInserted += closed.length;
    }

    // Advance cursor past the last fetched candle
    cursor = candles[candles.length - 1]!.openTime + 60_000;

    const pct = Math.min(100, Math.round(((cursor - fillStart) / (fillEnd - fillStart)) * 100));
    log(`${symbol}: batch ${batchNum} — ${closed.length} inserted (total ${totalInserted}, ${pct}%)`);

    if (cursor < fillEnd) await sleep(DELAY_MS);
  }

  log(`${symbol}: backfill complete — ${totalInserted} candles inserted`);
}

// ─── Refresh continuous aggregates ─────────────────────────────────────────────

async function refreshAggregates(): Promise<void> {
  const views = ['candles_5m', 'candles_15m', 'candles_30m', 'candles_1h', 'candles_4h', 'candles_1d', 'candles_1w'];
  log('Refreshing continuous aggregates...');
  for (const view of views) {
    try {
      await query(`CALL refresh_continuous_aggregate('${view}', NULL, NOW())`);
      log(`  ✅ ${view}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      log(`  ⚠️  ${view}: ${msg}`);
    }
  }
}

// ─── Main ──────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  log('=== Historical Backfill ===');
  log(`Symbols: ${SYMBOLS.join(', ')}`);
  log(`Days:    ${DAYS_BACK}`);
  log(`Batch:   ${BATCH_SIZE} candles / request`);
  log('─────────────────────────');

  for (const symbol of SYMBOLS) {
    await backfillSymbol(symbol);
  }

  await refreshAggregates();

  log('─────────────────────────');
  log('Backfill finished.');
  await closePool();
}

main().catch((err) => {
  console.error('[Backfill] Fatal:', err instanceof Error ? err.message : err);
  process.exit(1);
});
