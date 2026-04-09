import { Router, Request, Response } from 'express';
import express from 'express';
import https from 'https';
import {
  getCandles,
  bulkInsertCandles,
} from '../../persistence/repositories/candleRepo';
import { query, isPostgresEnabled } from '../../persistence/db';
import type { Candle } from '../../feed/types';

export const candleRouter = Router();

const VALID_CATEGORIES = ['crypto', 'stocks', 'forex', 'commodities'];
const VALID_PROVIDERS  = ['binance', 'bybit', 'okx', 'alpaca', 'oanda', 'twelvedata', 'fcsapi'];
const VALID_MARKETS    = ['spot', 'futures', 'margin', 'cfd'];
const VALID_TIMEFRAMES = ['1h', '4h', '1d', '1w'];

const MAX_LIMIT        = 5000;
const DEFAULT_LIMIT    = 5000;
const IMPORT_BATCH_SIZE = 500;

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
          interval:             '1h',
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
        await bulkInsertCandles(candles, provider, category, market);
        inserted += batch.length;
      }

      res.json({ inserted, skipped: rows.length - inserted, total: rows.length });
    } catch (err) {
      console.error('[import] error:', err);
      res.status(500).json({ error: 'Import failed', detail: String(err) });
    }
  },
);

// ─── GET /candles/inventory ──────────────────────────────────────────────────

candleRouter.get('/inventory', async (req: Request, res: Response) => {
  try {
    if (!isPostgresEnabled()) {
      res.json({ data: [] });
      return;
    }
    const rows = await query<{
      symbol:    string;
      category:  string;
      provider:  string;
      market:    string;
      timeframe: string;
      count:     string;
      oldest:    string | null;
      newest:    string | null;
    }>(
      `SELECT symbol, category, provider, market, timeframe,
              COUNT(*)             AS count,
              MIN(open_time)::text AS oldest,
              MAX(open_time)::text AS newest
       FROM candles
       GROUP BY symbol, category, provider, market, timeframe
       ORDER BY symbol, timeframe`,
    );
    res.json({
      data: rows.map((r) => ({
        symbol:    r.symbol,
        category:  r.category,
        provider:  r.provider,
        market:    r.market,
        timeframe: r.timeframe,
        count:     parseInt(r.count, 10),
        oldest:    r.oldest ? Number(r.oldest) : null,
        newest:    r.newest ? Number(r.newest) : null,
      })),
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch inventory' });
  }
});

// ─── DELETE /candles/symbol ───────────────────────────────────────────────────

candleRouter.delete(
  '/symbol',
  express.json({ limit: '1mb' }),
  async (req: Request, res: Response) => {
    const { symbol, category, provider, market } = req.body as {
      symbol: string; category: string; provider: string; market: string;
    };
    if (!symbol || !category || !provider || !market) {
      res.status(400).json({ error: 'symbol, category, provider, market required' });
      return;
    }
    try {
      await query(
        `DELETE FROM candles WHERE symbol=$1 AND category=$2 AND provider=$3 AND market=$4`,
        [symbol.toUpperCase(), category.toLowerCase(), provider.toLowerCase(), market.toLowerCase()],
      );
      res.json({ deleted: true, symbol: symbol.toUpperCase() });
    } catch (err) {
      res.status(500).json({ error: 'Delete failed', detail: String(err) });
    }
  },
);

// ─── Twelve Data fetch helper ────────────────────────────────────────────────

async function fetchFromTwelveData(opts: {
  api_key:   string;
  symbol:    string;
  interval:  string;
  from:      string;
  to:        string;
  db_symbol: string;
}): Promise<Candle[]> {
  const { api_key, symbol, interval, from, to, db_symbol } = opts;

  const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=${interval}&start_date=${from}&end_date=${to}&outputsize=5000&order=ASC&timezone=UTC&apikey=${api_key}`;

  const raw = await new Promise<string>((resolve, reject) => {
    https.get(url, (res) => {
      let data = '';
      res.on('data', (chunk: Buffer) => { data += chunk; });
      res.on('end', () => resolve(data));
      res.on('error', reject);
    }).on('error', reject);
  });

  const json = JSON.parse(raw) as {
    status?:  string;
    code?:    number;
    message?: string;
    values?:  Array<{
      datetime: string;
      open:     string;
      high:     string;
      low:      string;
      close:    string;
      volume?:  string;
    }>;
  };

  if (json.status === 'error' || json.code) {
    throw new Error(json.message ?? 'Twelve Data API error');
  }

  if (!json.values || json.values.length === 0) return [];

  return json.values.map((v) => {
    const openTime  = new Date(v.datetime + ' UTC').getTime();
    const closeTime = openTime + 3_600_000 - 1;
    return {
      symbol:              db_symbol.toUpperCase(),
      interval:            '1h',
      isClosed:            true,
      openTime,
      closeTime,
      open:                parseFloat(v.open),
      high:                parseFloat(v.high),
      low:                 parseFloat(v.low),
      close:               parseFloat(v.close),
      volume:              parseFloat(v.volume ?? '0'),
      quoteVolume:         0,
      count:               0,
      takerBuyVolume:      0,
      takerBuyQuoteVolume: 0,
    } satisfies Candle;
  });
}

// ─── FCS API fetch helper ────────────────────────────────────────────────────

async function fetchFromFcsApi(
  symbol:   string,
  interval: string,
  from?:    string,
  to?:      string,
): Promise<Candle[]> {
  const apiKey = process.env.FCS_API_ACCESS_KEY ?? '';
  if (!apiKey) throw new Error('FCS_API_ACCESS_KEY not configured');

  const periodMap: Record<string, string> = {
    '1h': '60', '4h': '240', '1d': '1D', '1w': '1W',
  };
  const period = periodMap[interval] ?? '60';

  // Convert from/to to ms timestamps for filtering (inclusive)
  const fromMs = from ? new Date(from).getTime()              : null;
  const toMs   = to   ? new Date(to).getTime() + 86_400_000   : null; // end of day

  // Up to 3 pages × 300 candles = 900 candles max (~37 days of 1h data)
  const MAX_PAGES  = 3;
  const allCandles: Candle[] = [];

  for (let page = 1; page <= MAX_PAGES; page++) {
    const url = `https://api-v4.fcsapi.com/forex/history?symbol=${symbol}&period=${period}&type=commodity&length=300&page=${page}&access_key=${apiKey}`;

    const res  = await fetch(url);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const json = await res.json() as any;

    if (!json.status || !json.response) {
      if (page > 1) break; // pages 2/3 may be empty — not an error
      throw new Error(`FCS API error: ${String(json.msg ?? 'Unknown error')}`);
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const candles = Object.values(json.response) as any[];
    if (candles.length === 0) break;

    let oldestInPage = Infinity;

    for (const c of candles) {
      if (!c.t || !c.o || !c.h || !c.l || !c.c) continue;
      const openTimeMs = Number(c.t) * 1000;
      oldestInPage = Math.min(oldestInPage, openTimeMs);

      // Apply date-range filter when provided
      if (fromMs !== null && openTimeMs < fromMs) continue;
      if (toMs   !== null && openTimeMs > toMs)   continue;

      allCandles.push({
        symbol:              symbol.toUpperCase(),
        interval,
        openTime:            openTimeMs,
        closeTime:           (Number(c.t) + 3600) * 1000 - 1,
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
      } satisfies Candle);
    }

    // Stop fetching if the oldest candle on this page is already before fromMs
    // (FCS returns newest-first, so going further back is pointless)
    if (fromMs !== null && oldestInPage < fromMs) break;

    // Stop if fewer than 300 returned — no more pages available
    if (candles.length < 300) break;
  }

  // Return sorted ascending (oldest first) for consistent bulk insert
  allCandles.sort((a, b) => a.openTime - b.openTime);
  return allCandles;
}

// ─── POST /candles/fetch-from-provider ───────────────────────────────────────

interface FetchFromProviderBody {
  provider_name: string;
  symbol:        string;
  db_symbol:     string;
  interval:      string;
  from:          string;
  to:            string;
  category:      string;
  market:        string;
}

candleRouter.post(
  '/fetch-from-provider',
  express.json({ limit: '1mb' }),
  async (req: Request, res: Response) => {
    const {
      provider_name, symbol, db_symbol,
      interval, from, to, category, market,
    } = req.body as FetchFromProviderBody;

    if (!provider_name || !symbol || !db_symbol || !interval || !from || !to) {
      res.status(400).json({ error: 'Missing required fields' });
      return;
    }
    if (!VALID_CATEGORIES.includes(category?.toLowerCase())) {
      res.status(400).json({ error: `Invalid category. Use: ${VALID_CATEGORIES.join(', ')}` });
      return;
    }
    if (!VALID_MARKETS.includes(market?.toLowerCase())) {
      res.status(400).json({ error: `Invalid market. Use: ${VALID_MARKETS.join(', ')}` });
      return;
    }

    try {
      let candles: Candle[] = [];

      if (provider_name === 'twelvedata') {
        const api_key = process.env.TWELVEDATA_API_KEY;
        if (!api_key) {
          res.status(500).json({ error: 'TWELVEDATA_API_KEY not configured in environment' });
          return;
        }
        candles = await fetchFromTwelveData({ api_key, symbol, interval, from, to, db_symbol });
      } else if (provider_name === 'fcsapi') {
        candles = await fetchFromFcsApi(symbol, interval, from, to);
      } else {
        res.status(400).json({ error: `Unsupported provider: ${provider_name}` });
        return;
      }

      if (candles.length === 0) {
        res.json({ inserted: 0, skipped: 0, total: 0, message: 'No candles returned from provider' });
        return;
      }

      let inserted = 0;
      for (let i = 0; i < candles.length; i += IMPORT_BATCH_SIZE) {
        const batch = candles.slice(i, i + IMPORT_BATCH_SIZE);
        await bulkInsertCandles(batch, provider_name, category.toLowerCase(), market.toLowerCase());
        inserted += batch.length;
      }

      res.json({ inserted, skipped: 0, total: candles.length });
    } catch (err) {
      console.error('[fetch-from-provider] error:', err);
      res.status(500).json({ error: 'Fetch failed', detail: String(err) });
    }
  },
);

// ─── GET /candles/:category/:provider/:market/:symbol/:timeframe ─────────────

/**
 * GET /candles/:category/:provider/:market/:symbol/:timeframe?limit=100&page=1
 *
 * Returns aggregated OHLCV candles for any supported timeframe.
 * All data is served from the unified `candles` table (timeframe column).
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
      const { total, data } = await getCandles(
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
          open_time:              Number(r.open_time),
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
