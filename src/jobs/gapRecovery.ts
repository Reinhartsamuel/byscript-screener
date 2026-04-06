/**
 * Gap Recovery Job
 *
 * Runs on every app startup BEFORE the live feed connects.
 * Detects 1h candles missing in the `candles` table since last shutdown.
 * Fetches missed candles from Binance Futures REST API (interval=1h).
 * Bulk-inserts into `candles` so indicators re-seed correctly on startup.
 *
 * Skips when:
 *   - Postgres is disabled
 *   - `candles` is empty for the symbol (fresh deploy — WS bootstrap handles it)
 *   - gap < 2 hours   (noise / rounding)
 *   - gap > 168 hours / 7 days (warn and skip — too large to backfill safely)
 */

import axios from 'axios';
import { query, isPostgresEnabled } from '../persistence/db';
import { bulkInsertCandles } from '../persistence/repositories/candleRepo';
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
  // BIGINT comes back from pg as a string — use ::text cast to be explicit
  const rows = await query<{ last_close: string | null }>(
    `SELECT MAX(close_time)::text AS last_close
     FROM candles
     WHERE symbol = $1 AND timeframe = '1h'`,
    [symbol],
  );

  const lastCloseRaw = rows[0]?.last_close ?? null;
  if (!lastCloseRaw) {
    // No rows — fresh deploy, WS bootstrap handles it
    return;
  }

  const lastCloseMs = parseInt(lastCloseRaw, 10);
  if (isNaN(lastCloseMs) || lastCloseMs <= 0) return;

  const nowMs    = Date.now();
  const gapMs    = nowMs - lastCloseMs;
  const gapHours = gapMs / 3_600_000;

  if (gapHours < 2) {
    // No meaningful gap
    return;
  }

  if (gapHours > 168) {
    logger.warn(
      `[GapRecovery] ${symbol}: gap too large (${Math.round(gapHours)}h > 168h) — skipping`,
    );
    return;
  }

  // Fetch missed 1h candles from Binance REST API
  const url = `${config.binance.restUrl}/fapi/v1/klines`;
  const response = await axios.get<BinanceKlineRow[]>(url, {
    params: {
      symbol,
      interval:  '1h',
      startTime: lastCloseMs + 1,
      endTime:   nowMs,
      limit:     200,
    },
  });

  const klines = response.data;
  if (!klines || klines.length === 0) return;

  // Filter out the currently-open candle (closeTime within the last 1h)
  const cutoff = nowMs - 3_600_000;
  const candles: Candle[] = klines
    .filter((k) => k[6] < cutoff)  // closeTime < now - 1h → closed candle
    .map((k): Candle => ({
      symbol,
      interval:            '1h',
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

  await bulkInsertCandles(candles, 'binance', 'crypto', 'futures');
  logger.info(
    `[GapRecovery] ${symbol}: filled ${candles.length} candle(s) (gap: ${Math.round(gapHours)}h)`,
  );
}
