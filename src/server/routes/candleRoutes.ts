import { Router, Request, Response } from 'express';
import { fetchCandles, getCandleCounts, getCandleInventory, TIMEFRAME_TABLE } from '../../persistence/repositories/candleRepo';

export const candleRouter = Router();

const VALID_SYMBOLS   = new Set(['BTCUSDT', 'ETHUSDT', 'SOLUSDT']);
const VALID_TIMEFRAMES = new Set(Object.keys(TIMEFRAME_TABLE));
const MAX_LIMIT = 1000;
const DEFAULT_LIMIT = 200;

/**
 * GET /candles/:symbol/:timeframe
 *
 * Returns up to `limit` closed OHLCV candles, oldest → newest.
 *
 * Query params:
 *   limit  — number of candles (default 200, max 1000)
 *   before — ISO timestamp; returns candles with open_time < before
 *
 * Example: GET /candles/BTCUSDT/1h?limit=100
 */
candleRouter.get('/:symbol/:timeframe', async (req: Request, res: Response) => {
  const symbol    = (req.params.symbol ?? '').toUpperCase();
  const timeframe = req.params.timeframe ?? '';

  if (!VALID_SYMBOLS.has(symbol)) {
    res.status(400).json({ error: `Unknown symbol: ${symbol}` });
    return;
  }
  if (!VALID_TIMEFRAMES.has(timeframe)) {
    res.status(400).json({
      error: `Unknown timeframe: ${timeframe}`,
      valid: [...VALID_TIMEFRAMES],
    });
    return;
  }

  const limitRaw = parseInt(String(req.query.limit ?? DEFAULT_LIMIT), 10);
  const limit    = isNaN(limitRaw) || limitRaw < 1 ? DEFAULT_LIMIT : Math.min(limitRaw, MAX_LIMIT);

  let before: Date | undefined;
  if (req.query.before) {
    const parsed = new Date(String(req.query.before));
    if (isNaN(parsed.getTime())) {
      res.status(400).json({ error: 'Invalid `before` timestamp' });
      return;
    }
    before = parsed;
  }

  const rows = await fetchCandles(symbol, timeframe, limit, before);

  res.json({
    symbol,
    timeframe,
    count: rows.length,
    candles: rows.map((r) => ({
      openTime:  new Date(r.open_time).getTime(),
      closeTime: new Date(r.close_time).getTime(),
      open:      parseFloat(r.open),
      high:      parseFloat(r.high),
      low:       parseFloat(r.low),
      close:     parseFloat(r.close),
      volume:    parseFloat(r.volume),
    })),
  });
});

/**
 * GET /candles/info
 *
 * Returns full candle inventory: count + oldest + newest per symbol per timeframe.
 */
candleRouter.get('/info', async (_req: Request, res: Response) => {
  const [counts, inventory] = await Promise.all([getCandleCounts(), getCandleInventory()]);
  res.json({ counts, inventory });
});
