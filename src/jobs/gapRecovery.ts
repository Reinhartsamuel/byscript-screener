/**
 * Gap Recovery Job
 *
 * Runs on every app startup BEFORE the live feed connects.
 * Detects 1m candles missing in candles_1m since last shutdown.
 * Fetches missed candles from Binance Futures REST API.
 * Bulk-inserts into candles_1m so TimescaleDB continuous aggregates stay consistent.
 *
 * The indicator engine re-seeds from DB AFTER gap recovery completes.
 *
 * Skips when:
 *   - Postgres is disabled
 *   - candles_1m is empty (fresh deploy — WS bootstrap handles it)
 *   - gap < 2 minutes (noise / rounding)
 *   - gap > 1440 minutes / 24 hours (warn and skip — too large)
 */

import axios from 'axios';
import { query, isPostgresEnabled } from '../persistence/db';
import { bulkInsertCandles1m } from '../persistence/repositories/candleRepo';
import { Candle, BinanceKlineRow } from '../feed/types';
import { config } from '../config/env';
import { logger } from '../utils/logger';

export async function runGapRecovery(symbols: string[]): Promise<void> {
  if (!isPostgresEnabled()) return;

  for (const symbol of symbols) {
    try {
      await recoverSymbol(symbol);
    } catch (err) {
      // Gap recovery failure must NOT crash startup
      logger.warn(
        `[GapRecovery] ${symbol}: recovery failed (non-fatal):`,
        err instanceof Error ? err.message : err,
      );
    }
  }
}

async function recoverSymbol(symbol: string): Promise<void> {
  const rows = await query<{ last_close: Date | null }>(
    `SELECT MAX(close_time) AS last_close FROM candles_1m WHERE symbol = $1`,
    [symbol],
  );

  const lastClose = rows[0]?.last_close ?? null;
  if (!lastClose) {
    // No rows — fresh deploy, WS bootstrap handles it
    return;
  }

  const lastCloseMs  = lastClose.getTime();
  const nowMs        = Date.now();
  const gapMs        = nowMs - lastCloseMs;
  const gapMinutes   = gapMs / 60_000;

  if (gapMinutes < 2) {
    // No meaningful gap
    return;
  }

  if (gapMinutes > 1440) {
    logger.warn(
      `[GapRecovery] ${symbol}: gap too large (${Math.round(gapMinutes)}m > 1440m) — skipping`,
    );
    return;
  }

  // Fetch missed candles from Binance REST API
  const url = `${config.binance.restUrl}/fapi/v1/klines`;
  const response = await axios.get<BinanceKlineRow[]>(url, {
    params: {
      symbol,
      interval:  '1m',
      startTime: lastCloseMs + 1,
      endTime:   nowMs,
      limit:     1000,
    },
  });

  const klines = response.data;
  if (!klines || klines.length === 0) return;

  // Map to Candle array; filter out the currently-open candle
  const cutoff = nowMs - 60_000;
  const candles: Candle[] = klines
    .filter((k) => k[6] < cutoff)  // closeTime < now - 60s → closed candle
    .map((k): Candle => ({
      symbol,
      interval:            '1m',
      openTime:            k[0],
      closeTime:           k[6],
      open:                parseFloat(k[1]),
      high:                parseFloat(k[2]),
      low:                 parseFloat(k[3]),
      close:               parseFloat(k[4]),
      volume:              parseFloat(k[5]),
      quoteVolume:         parseFloat(k[7]),
      count:               k[8],
      takerBuyVolume:      parseFloat(k[9]),
      takerBuyQuoteVolume: parseFloat(k[10]),
      isClosed:            true,
    }));

  if (candles.length === 0) return;

  await bulkInsertCandles1m(candles, 'binance', 'crypto', 'futures');
  logger.info(
    `[GapRecovery] ${symbol}: filled ${candles.length} candle(s) (gap: ${Math.round(gapMinutes)}m)`,
  );
}
