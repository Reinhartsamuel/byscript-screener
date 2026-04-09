import { logger } from '../utils/logger';
import { insertCandle } from '../persistence/repositories/candleRepo';
import { query, isPostgresEnabled } from '../persistence/db';
import type { FcsSymbolConfig } from '../config/fcsSymbols';

const FCS_API_KEY     = process.env['FCS_API_ACCESS_KEY'] ?? '';
const FCS_HISTORY_URL = 'https://api-v4.fcsapi.com/forex/history';

/**
 * Called 1 minute after each candle close.
 * Checks which 1h candles are missing for today (UTC) and fetches them via FCS REST.
 */
export async function runGapCheck(cfg: FcsSymbolConfig): Promise<void> {
  if (!isPostgresEnabled()) return;

  logger.info(`[FCS GapCheck] Running gap check for ${cfg.dbSymbol}...`);

  const now           = new Date();
  const startOfDayUtc = new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
    0, 0, 0, 0,
  ));

  // Build list of expected closed candle timestamps for today (up to current completed hour)
  const currentHour         = now.getUTCHours();
  const expectedTimestamps: number[] = [];
  for (let h = 0; h < currentHour; h++) {
    expectedTimestamps.push(Math.floor(startOfDayUtc.getTime() / 1000) + h * 3600);
  }

  if (expectedTimestamps.length === 0) {
    logger.info(`[FCS GapCheck] No completed candles expected yet today for ${cfg.dbSymbol}`);
    return;
  }

  // Query DB for candles already stored today
  const rows = await query<{ ts: string }>(
    `SELECT (open_time / 1000)::bigint AS ts
     FROM candles
     WHERE symbol    = $1
       AND timeframe = $2
       AND provider  = $3
       AND open_time >= $4
       AND open_time <  $5`,
    [
      cfg.dbSymbol,
      cfg.timeframe,
      cfg.provider,
      startOfDayUtc.getTime(),  // ms
      now.getTime(),            // ms
    ],
  );

  const existingSet = new Set(rows.map((r) => Number(r.ts)));
  const missing     = expectedTimestamps.filter((ts) => !existingSet.has(ts));

  if (missing.length === 0) {
    logger.info(`[FCS GapCheck] All candles present ✓ (${cfg.dbSymbol})`);
    return;
  }

  logger.warn(
    `[FCS GapCheck] Missing ${missing.length} candle(s) for ${cfg.dbSymbol}: ` +
    missing.map((ts) => new Date(ts * 1000).toISOString()).join(', '),
  );

  if (!FCS_API_KEY) {
    logger.warn('[FCS GapCheck] FCS_API_ACCESS_KEY not set — skipping REST backfill');
    return;
  }

  // Fetch from FCS REST with a small buffer
  const fetchLength = missing.length + 5;
  const url = `${FCS_HISTORY_URL}?symbol=${cfg.dbSymbol}&period=${cfg.wsTimeframe}&type=commodity&length=${fetchLength}&access_key=${FCS_API_KEY}`;

  try {
    const res  = await fetch(url);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const json = await res.json() as any;

    if (!json.status || !json.response) {
      logger.error('[FCS GapCheck] Bad REST response:', JSON.stringify(json));
      return;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const candles = Object.values(json.response) as any[];
    let inserted  = 0;

    for (const c of candles) {
      const ts = Number(c.t);
      if (!missing.includes(ts)) continue;

      await insertCandle(
        {
          symbol:              cfg.dbSymbol,
          interval:            cfg.timeframe,
          openTime:            ts * 1000,
          closeTime:           (ts + 3600) * 1000 - 1,
          open:                parseFloat(c.o),
          high:                parseFloat(c.h),
          low:                 parseFloat(c.l),
          close:               parseFloat(c.c),
          volume:              parseFloat(c.v) || 0,
          quoteVolume:         0,
          count:               0,
          takerBuyVolume:      0,
          takerBuyQuoteVolume: 0,
          isClosed:            true,
        },
        cfg.provider,
        cfg.category,
        cfg.market,
      );
      inserted++;
    }

    logger.info(`[FCS GapCheck] Inserted ${inserted} missing candle(s) for ${cfg.dbSymbol}`);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error('[FCS GapCheck] REST fetch failed:', msg);
  }
}

/**
 * Schedule a gap check to run 1 minute after a candle closes.
 */
export function scheduleGapCheck(cfg: FcsSymbolConfig, _closedCandleTime: number): void {
  setTimeout(() => {
    runGapCheck(cfg).catch((err: unknown) =>
      logger.error('[FCS GapCheck] Uncaught error:', err),
    );
  }, 60 * 1000);
}
