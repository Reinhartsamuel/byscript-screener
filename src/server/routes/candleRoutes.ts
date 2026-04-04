import { Router, Request, Response } from 'express';
import {
  getCandleCounts,
  getCandleInventory,
  getAggregatedCandles,
  getRawCandles1m,
  VALID_AGG_TIMEFRAMES,
} from '../../persistence/repositories/candleRepo';

export const candleRouter = Router();

const VALID_SYMBOLS     = new Set(['BTCUSDT', 'ETHUSDT', 'SOLUSDT']);
const MAX_LIMIT         = 1000;
const AGG_DEFAULT_LIMIT = 100;
const RAW_DEFAULT_LIMIT = 100;

/**
 * GET /candles/:symbol/raw?limit=100&page=1
 *
 * Paginated raw 1m candles, newest → oldest.
 * Columns match Binance CSV export format exactly.
 *
 * NOTE: registered BEFORE /:symbol/:timeframe to prevent "raw" being
 * captured as a timeframe parameter.
 */
candleRouter.get('/:symbol/raw', async (req: Request, res: Response) => {
  const symbol = (req.params.symbol ?? '').toUpperCase();

  if (!VALID_SYMBOLS.has(symbol)) {
    res.status(400).json({ error: `Unknown symbol: ${symbol}` });
    return;
  }

  const limitRaw = parseInt(String(req.query.limit ?? RAW_DEFAULT_LIMIT), 10);
  const limit    = isNaN(limitRaw) || limitRaw < 1
    ? RAW_DEFAULT_LIMIT
    : Math.min(limitRaw, MAX_LIMIT);

  const pageRaw = parseInt(String(req.query.page ?? '1'), 10);
  const page    = isNaN(pageRaw) || pageRaw < 1 ? 1 : pageRaw;

  const { total, rows } = await getRawCandles1m(symbol, limit, page);

  res.json({
    symbol,
    total,
    page,
    limit,
    data: rows.map((r) => ({
      open_time:              new Date(r.open_time).getTime(),
      open:                   r.open,
      high:                   r.high,
      low:                    r.low,
      close:                  r.close,
      volume:                 r.volume,
      close_time:             new Date(r.close_time).getTime(),
      quote_volume:           r.quote_volume,
      count:                  r.count,
      taker_buy_volume:       r.taker_buy_volume,
      taker_buy_quote_volume: r.taker_buy_quote_volume,
    })),
  });
});

/**
 * GET /candles/:symbol/:timeframe?limit=100&page=1
 *
 * Returns aggregated OHLCV candles derived from candles_1m via SQL bucketing.
 * Supports all timeframes: 1m, 5m, 15m, 30m, 1h, 4h, 1d, 1w.
 * No separate aggregate tables required.
 *
 * Query params:
 *   limit — candles per page (default 100, max 1000)
 *   page  — 1-indexed page number (default 1)
 *
 * Response ordered newest → oldest (bucket DESC).
 */
candleRouter.get('/:symbol/:timeframe', async (req: Request, res: Response) => {
  const symbol    = (req.params.symbol ?? '').toUpperCase();
  const timeframe = req.params.timeframe ?? '';

  if (!VALID_SYMBOLS.has(symbol)) {
    res.status(400).json({ error: `Unknown symbol: ${symbol}` });
    return;
  }
  if (!VALID_AGG_TIMEFRAMES.includes(timeframe)) {
    res.status(400).json({
      error: `Invalid timeframe. Use: ${VALID_AGG_TIMEFRAMES.join(', ')}`,
    });
    return;
  }

  const limitRaw = parseInt(String(req.query.limit ?? AGG_DEFAULT_LIMIT), 10);
  const limit    = isNaN(limitRaw) || limitRaw < 1
    ? AGG_DEFAULT_LIMIT
    : Math.min(limitRaw, MAX_LIMIT);

  const pageRaw = parseInt(String(req.query.page ?? '1'), 10);
  const page    = isNaN(pageRaw) || pageRaw < 1 ? 1 : pageRaw;
  const offset  = (page - 1) * limit;

  try {
    const { total, data } = await getAggregatedCandles(symbol, timeframe, limit, offset);
    res.json({
      symbol,
      timeframe,
      total,
      page,
      limit,
      data: data.map((r) => ({
        open_time:              new Date(r.bucket).getTime(),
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
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch aggregated candles' });
  }
});

/**
 * GET /candles/info
 *
 * Returns candle inventory: count + oldest + newest per symbol.
 */
candleRouter.get('/info', async (_req: Request, res: Response) => {
  const [counts, inventory] = await Promise.all([getCandleCounts(), getCandleInventory()]);
  res.json({ counts, inventory });
});
