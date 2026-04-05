import { Router, Request, Response } from 'express';
import express from 'express';
import {
  getAggregatedCandles,
  bulkInsertCandles1m,
} from '../../persistence/repositories/candleRepo';

export const candleRouter = Router();

const VALID_CATEGORIES = ['crypto', 'stocks', 'forex', 'commodities'];
const VALID_PROVIDERS  = ['binance', 'bybit', 'okx', 'alpaca', 'oanda'];
const VALID_MARKETS    = ['spot', 'futures', 'margin', 'cfd'];
const VALID_TIMEFRAMES = ['1m', '5m', '15m', '30m', '1h', '4h', '1d', '1w'];

const MAX_LIMIT     = 1000;
const DEFAULT_LIMIT = 100;

// ─── POST /candles/import ────────────────────────────────────────────────────

interface ImportRow {
  open_time:               number;
  close_time:              number;
  open:                    string;
  high:                    string;
  low:                     string;
  close:                   string;
  volume:                  string;
  quote_volume:            string;
  count:                   number;
  taker_buy_volume:        string;
  taker_buy_quote_volume:  string;
}

const IMPORT_BATCH_SIZE = 500;

candleRouter.post(
  '/import',
  express.json({ limit: '50mb' }),
  async (req: Request, res: Response) => {
    const { category, provider, market, symbol, rows } = req.body as {
      category: string;
      provider: string;
      market:   string;
      symbol:   string;
      rows:     ImportRow[];
    };

    if (!category || !VALID_CATEGORIES.includes(category.toLowerCase())) {
      res.status(400).json({ error: `Invalid category. Use: ${VALID_CATEGORIES.join(', ')}` });
      return;
    }
    if (!provider || !VALID_PROVIDERS.includes(provider.toLowerCase())) {
      res.status(400).json({ error: `Invalid provider. Use: ${VALID_PROVIDERS.join(', ')}` });
      return;
    }
    if (!market || !VALID_MARKETS.includes(market.toLowerCase())) {
      res.status(400).json({ error: `Invalid market. Use: ${VALID_MARKETS.join(', ')}` });
      return;
    }
    if (!symbol || typeof symbol !== 'string' || symbol.trim() === '') {
      res.status(400).json({ error: 'Symbol is required' });
      return;
    }
    if (!Array.isArray(rows) || rows.length === 0) {
      res.status(400).json({ error: 'rows must be a non-empty array' });
      return;
    }

    const sym = symbol.trim().toUpperCase();
    let inserted = 0;

    try {
      for (let i = 0; i < rows.length; i += IMPORT_BATCH_SIZE) {
        const batch = rows.slice(i, i + IMPORT_BATCH_SIZE);
        const candles = batch.map((r) => ({
          symbol:               sym,
          interval:             '1m',
          isClosed:             true,
          openTime:             Number(r.open_time),
          closeTime:            Number(r.close_time),
          open:                 parseFloat(r.open),
          high:                 parseFloat(r.high),
          low:                  parseFloat(r.low),
          close:                parseFloat(r.close),
          volume:               parseFloat(r.volume),
          quoteVolume:          parseFloat(r.quote_volume),
          count:                Number(r.count),
          takerBuyVolume:       parseFloat(r.taker_buy_volume),
          takerBuyQuoteVolume:  parseFloat(r.taker_buy_quote_volume),
        }));
        await bulkInsertCandles1m(candles, provider, category, market);
        inserted += batch.length;
      }

      // skipped = rows that triggered ON CONFLICT DO NOTHING
      res.json({ inserted, skipped: rows.length - inserted, total: rows.length });
    } catch (err) {
      res.status(500).json({ error: 'Import failed', detail: String(err) });
    }
  },
);

// ─── GET /candles/:category/:provider/:market/:symbol/:timeframe ─────────────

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
// ─── POST /candles/import ────────────────────────────────────────────────────

interface ImportRow {
  open_time:               number;
  close_time:              number;
  open:                    string;
  high:                    string;
  low:                     string;
  close:                   string;
  volume:                  string;
  quote_volume:            string;
  count:                   number;
  taker_buy_volume:        string;
  taker_buy_quote_volume:  string;
}

const IMPORT_BATCH_SIZE = 500;

candleRouter.post(
  '/import',
  express.json({ limit: '50mb' }),
  async (req: Request, res: Response) => {
    const { category, provider, market, symbol, rows } = req.body as {
      category: string;
      provider: string;
      market:   string;
      symbol:   string;
      rows:     ImportRow[];
    };

    if (!category || !VALID_CATEGORIES.includes(category.toLowerCase())) {
      res.status(400).json({ error: `Invalid category. Use: ${VALID_CATEGORIES.join(', ')}` });
      return;
    }
    if (!provider || !VALID_PROVIDERS.includes(provider.toLowerCase())) {
      res.status(400).json({ error: `Invalid provider. Use: ${VALID_PROVIDERS.join(', ')}` });
      return;
    }
    if (!market || !VALID_MARKETS.includes(market.toLowerCase())) {
      res.status(400).json({ error: `Invalid market. Use: ${VALID_MARKETS.join(', ')}` });
      return;
    }
    if (!symbol || typeof symbol !== 'string' || symbol.trim() === '') {
      res.status(400).json({ error: 'Symbol is required' });
      return;
    }
    if (!Array.isArray(rows) || rows.length === 0) {
      res.status(400).json({ error: 'rows must be a non-empty array' });
      return;
    }

    const sym = symbol.trim().toUpperCase();
    let inserted = 0;

    try {
      for (let i = 0; i < rows.length; i += IMPORT_BATCH_SIZE) {
        const batch = rows.slice(i, i + IMPORT_BATCH_SIZE);
        const candles = batch.map((r) => ({
          symbol:               sym,
          openTime:             Number(r.open_time),
          closeTime:            Number(r.close_time),
          open:                 r.open,
          high:                 r.high,
          low:                  r.low,
          close:                r.close,
          volume:               r.volume,
          quoteVolume:          r.quote_volume,
          count:                Number(r.count),
          takerBuyVolume:       r.taker_buy_volume,
          takerBuyQuoteVolume:  r.taker_buy_quote_volume,
        }));
        await bulkInsertCandles1m(candles, provider, category, market);
        inserted += batch.length;
      }

      // skipped = rows that triggered ON CONFLICT DO NOTHING
      // We can't easily count exact skips without a separate query, so we
      // report total sent vs inserted approximation (inserted = total for new data).
      res.json({ inserted, skipped: rows.length - inserted, total: rows.length });
    } catch (err) {
      res.status(500).json({ error: 'Import failed', detail: String(err) });
    }
  },
);

// ─── GET /candles/:category/:provider/:market/:symbol/:timeframe ─────────────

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
