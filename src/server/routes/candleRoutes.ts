import { Router, Request, Response } from 'express';
import {
  getAggregatedCandles,
} from '../../persistence/repositories/candleRepo';

export const candleRouter = Router();

const VALID_CATEGORIES = ['crypto', 'stocks', 'forex', 'commodities'];
const VALID_PROVIDERS  = ['binance', 'bybit', 'okx', 'alpaca', 'oanda'];
const VALID_MARKETS    = ['spot', 'futures', 'margin', 'cfd'];
const VALID_TIMEFRAMES = ['1m', '5m', '15m', '30m', '1h', '4h', '1d', '1w'];

const MAX_LIMIT     = 1000;
const DEFAULT_LIMIT = 100;

/**
 * GET /candles/:category/:provider/:market/:symbol/:timeframe?limit=100&page=1
 *
 * Returns aggregated OHLCV candles for any supported timeframe.
 * All data is derived from candles_1m via SQL bucketing — no separate tables.
 *
 * Path params:
 *   category  — asset class: crypto | stocks | forex | commodities
 *   provider  — exchange: binance | bybit | okx | alpaca | oanda
 *   market    — market type: spot | futures | margin | cfd
 *   symbol    — trading pair, e.g. BTCUSDT
 *   timeframe — 1m | 5m | 15m | 30m | 1h | 4h | 1d | 1w
 *
 * Query params:
 *   limit — candles per page (default 100, max 1000)
 *   page  — 1-indexed page number (default 1)
 *
 * Example: GET /candles/crypto/binance/futures/BTCUSDT/5m?limit=100&page=1
 */
candleRouter.get(
  '/:category/:provider/:market/:symbol/:timeframe',
  async (req: Request, res: Response) => {
    const category  = (req.params.category  ?? '').toLowerCase();
    const provider  = (req.params.provider  ?? '').toLowerCase();
    const market    = (req.params.market    ?? '').toLowerCase();
    const symbol    = (req.params.symbol    ?? '').toUpperCase();
    const timeframe =  req.params.timeframe ?? '';

    if (!VALID_CATEGORIES.includes(category)) {
      res.status(400).json({ error: `Invalid category. Use: ${VALID_CATEGORIES.join(', ')}` });
      return;
    }
    if (!VALID_PROVIDERS.includes(provider)) {
      res.status(400).json({ error: `Invalid provider. Use: ${VALID_PROVIDERS.join(', ')}` });
      return;
    }
    if (!VALID_MARKETS.includes(market)) {
      res.status(400).json({ error: `Invalid market. Use: ${VALID_MARKETS.join(', ')}` });
      return;
    }
    if (!VALID_TIMEFRAMES.includes(timeframe)) {
      res.status(400).json({ error: `Invalid timeframe. Use: ${VALID_TIMEFRAMES.join(', ')}` });
      return;
    }

    const limitRaw = parseInt(String(req.query.limit ?? DEFAULT_LIMIT), 10);
    const limit    = isNaN(limitRaw) || limitRaw < 1
      ? DEFAULT_LIMIT
      : Math.min(limitRaw, MAX_LIMIT);

    const pageRaw = parseInt(String(req.query.page ?? '1'), 10);
    const page    = isNaN(pageRaw) || pageRaw < 1 ? 1 : pageRaw;
    const offset  = (page - 1) * limit;

    try {
      const { total, data } = await getAggregatedCandles(
        category, provider, market, symbol, timeframe, limit, offset,
      );
      res.json({
        category,
        provider,
        market,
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
  },
);
