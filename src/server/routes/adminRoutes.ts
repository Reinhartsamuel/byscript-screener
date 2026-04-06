import { Router, Request, Response } from 'express';
import { listAllWithUsers } from '../../persistence/repositories/screenerConfigRepo';
import { fetchCandles } from '../../persistence/repositories/candleRepo';
import { IndicatorRegistry } from '../../engine/indicators/IndicatorRegistry';

export const adminRouter = Router();

/**
 * GET /admin-api/screeners
 * Returns all screener configs across all users with owner info.
 * No JWT — admin auth is handled at the frontend level.
 */
adminRouter.get('/screeners', async (_req: Request, res: Response) => {
  const rows = await listAllWithUsers();
  res.json(rows.map((r) => ({
    id:          r.id,
    userId:      r.user_id,
    name:        r.name,
    symbol:      r.symbol,
    timeframe:   r.timeframe,
    emaFast:     r.ema_fast,
    emaSlow:     r.ema_slow,
    enabled:     r.enabled,
    createdAt:   r.created_at,
    updatedAt:   r.updated_at,
    ownerName:   r.display_name,
    ownerEmail:  r.email,
  })));
});

/**
 * GET /admin-api/indicator-definitions
 * Returns all supported indicator types with their input/output metadata.
 */
adminRouter.get('/indicator-definitions', (_req: Request, res: Response) => {
  res.json(IndicatorRegistry.definitions());
});

/**
 * GET /admin-api/indicator?symbol=BTCUSDT&timeframe=1h&type=ema&params={"length":9}&limit=200
 * Seeds and runs an indicator over historical candles, returns [{openTime, value}] array.
 */
adminRouter.get('/indicator', async (req: Request, res: Response) => {
  try {
    const { symbol, timeframe, type, indicator } = req.query as Record<string, string>;
    const indicatorType = type ?? indicator;
    const limit  = parseInt((req.query['limit'] as string) ?? '200', 10);

    let params: Record<string, number | string> = {};
    try {
      params = JSON.parse((req.query['params'] as string) ?? '{}');
    } catch { /* invalid JSON — use defaults */ }

    if (!symbol || !timeframe || !indicatorType) {
      res.status(400).json({ error: 'symbol, timeframe, and indicator (or type) are required' });
      return;
    }

    const ind     = IndicatorRegistry.create(indicatorType, params);
    const candles = await fetchCandles(symbol.toUpperCase(), timeframe, limit + ind.warmupPeriod() + 50);

    const results: Array<{ openTime: number; value: unknown }> = [];
    for (const c of candles) {
      const r = ind.update(c);
      if (r) results.push({ openTime: c.openTime, value: r.value });
    }

    res.json(results.slice(-limit));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});
