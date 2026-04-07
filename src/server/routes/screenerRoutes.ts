import { Router, Request, Response } from 'express';
import * as screenerConfigRepo from '../../persistence/repositories/screenerConfigRepo';
import { fetchCandles } from '../../persistence/repositories/candleRepo';
import { IndicatorRegistry } from '../../engine/indicators/IndicatorRegistry';
import type { IndicatorValue } from '../../engine/indicators/IndicatorBase';
import { logger } from '../../utils/logger';
import { query } from '../../persistence/db';

const router = Router();

/** GET /screeners/signals — paginated signal history for the logged-in user */
router.get('/signals', async (req: Request, res: Response) => {
  try {
    const limit  = Math.min(parseInt(req.query['limit']  as string ?? '50', 10) || 50, 200);
    const offset = parseInt(req.query['offset'] as string ?? '0', 10) || 0;
    const screenerIdFilter = req.query['screener_id']
      ? parseInt(req.query['screener_id'] as string, 10)
      : null;

    const userScreeners = await screenerConfigRepo.listFullByUser(req.user!.id);
    if (userScreeners.length === 0) {
      res.json({ total: 0, data: [] });
      return;
    }

    const ids          = userScreeners.map((s) => s.id);
    const placeholders = ids.map((_, i) => `$${i + 1}`).join(', ');

    // If a specific screener filter is requested, verify it belongs to this user
    if (screenerIdFilter !== null && !ids.includes(screenerIdFilter)) {
      res.json({ total: 0, data: [] });
      return;
    }

    const rows = await query<{
      id:                string;
      screener_id:       number | null;
      symbol:            string;
      timeframe:         string;
      signal_type:       string;
      candle_open_time:  string;
      candle_close_time: string;
      price:             string;
      event_key:         string;
      indicator_values:  Record<string, unknown> | null;
      ohlcv_values:      Record<string, unknown> | null;
      created_at:        string;
      total_count:       string;
    }>(
      `SELECT
         e.id, e.screener_id, e.symbol, e.timeframe, e.signal_type,
         e.candle_open_time, e.candle_close_time,
         e.price, e.event_key, e.indicator_values, e.ohlcv_values,
         e.created_at,
         COUNT(*) OVER () AS total_count
       FROM screener_signal_events e
       WHERE e.screener_id IN (${placeholders})
       ${screenerIdFilter !== null ? `AND e.screener_id = $${ids.length + 1}` : ''}
       ORDER BY e.created_at DESC
       LIMIT $${screenerIdFilter !== null ? ids.length + 2 : ids.length + 1} OFFSET $${screenerIdFilter !== null ? ids.length + 3 : ids.length + 2}`,
      screenerIdFilter !== null
        ? [...ids, screenerIdFilter, limit, offset]
        : [...ids, limit, offset],
    );

    const total       = rows.length > 0 ? parseInt(rows[0]!.total_count, 10) : 0;
    const screenerMap = new Map(userScreeners.map((s) => [s.id, s.name ?? `${s.symbol} ${s.timeframe}`]));

    res.json({
      total,
      data: rows.map((r) => ({
        id:              Number(r.id),
        screenerId:      r.screener_id,
        screenerName:    r.screener_id ? (screenerMap.get(r.screener_id) ?? null) : null,
        symbol:          r.symbol,
        timeframe:       r.timeframe,
        signalType:      r.signal_type,
        candleOpenTime:  new Date(r.candle_open_time).getTime(),
        candleCloseTime: new Date(r.candle_close_time).getTime(),
        price:           parseFloat(r.price),
        indicatorValues: r.indicator_values ?? {},
        ohlcvValues:     r.ohlcv_values ?? {},
        createdAt:       r.created_at,
      })),
    });
  } catch (err) {
    logger.error('[ScreenerRoutes] GET /screeners/signals error:', err);
    res.status(500).json({ error: 'Failed to fetch signals' });
  }
});

/** GET /screeners — list all screeners (full) for the logged-in user */
router.get('/', async (req: Request, res: Response) => {
  try {
    const rows = await screenerConfigRepo.listFullByUser(req.user!.id);
    res.json(rows.map(toFullResponse));
  } catch (err) {
    logger.error('[ScreenerRoutes] GET /screeners error:', err);
    res.status(500).json({ error: 'Failed to fetch screeners' });
  }
});

/** GET /screeners/:id/values — compute latest indicator values for a screener */
router.get('/:id/values', async (req: Request, res: Response) => {
  try {
    const id = parseInt(req.params['id'] ?? '', 10);
    if (isNaN(id)) { res.status(400).json({ error: 'Invalid screener id' }); return; }

    const screener = await screenerConfigRepo.getFullById(id);
    if (!screener || screener.user_id !== req.user!.id) {
      res.status(404).json({ error: 'Screener not found' }); return;
    }

    const values: Record<string, IndicatorValue | null> = {};

    for (const ind of screener.indicators) {
      const key = IndicatorRegistry.key(ind.indicator_type, ind.params);
      try {
        const instance = IndicatorRegistry.create(ind.indicator_type, ind.params);
        const candles  = await fetchCandles(
          screener.symbol,
          screener.timeframe,
          instance.warmupPeriod() + 100,
        );

        let lastValue: IndicatorValue | null = null;
        for (const candle of candles) {
          const result = instance.update(candle);
          if (result !== null) lastValue = result.value;
        }

        values[key] = lastValue;
      } catch (err) {
        values[key] = null;
        logger.warn(`[ScreenerRoutes] Indicator compute failed ${ind.indicator_type}:`, err);
      }
    }

    // Latest candle
    const latestCandles = await fetchCandles(screener.symbol, screener.timeframe, 1);
    const latest = latestCandles[latestCandles.length - 1] ?? null;

    res.json({
      symbol:     screener.symbol,
      timeframe:  screener.timeframe,
      candle:     latest ?? null,
      indicators: values,
    });
  } catch (err) {
    logger.error('[ScreenerRoutes] GET /screeners/:id/values error:', err);
    res.status(500).json({ error: 'Failed to compute indicator values' });
  }
});

/** POST /screeners — create a new screener */
router.post('/', async (req: Request, res: Response) => {
  try {
    const { name, symbol, timeframe, indicators, conditions } = req.body as {
      name?:       string;
      symbol?:     string;
      timeframe?:  string;
      indicators?: screenerConfigRepo.IndicatorParam[];
      conditions?: screenerConfigRepo.ConditionParam[];
    };

    if (!symbol || !timeframe) {
      res.status(400).json({ error: 'symbol and timeframe are required' });
      return;
    }
    if (!Array.isArray(indicators) || indicators.length === 0) {
      res.status(400).json({ error: 'At least one indicator is required' });
      return;
    }

    const row = await screenerConfigRepo.create(req.user!.id, {
      name,
      symbol: symbol.toUpperCase(),
      timeframe,
      indicators,
      conditions: conditions ?? [],
    });

    logger.info(`[ScreenerRoutes] Created screener id=${row.id} for user_id=${req.user!.id}: ${row.symbol}/${row.timeframe}`);
    res.status(201).json(toFullResponse(row));
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('screener_configs_user_symbol_tf')) {
      res.status(409).json({ error: 'You already have a screener for this pair' });
      return;
    }
    logger.error('[ScreenerRoutes] POST /screeners error:', err);
    res.status(500).json({ error: 'Failed to create screener' });
  }
});

/** POST /screeners/:id/duplicate — clone a screener */
router.post('/:id/duplicate', async (req: Request, res: Response) => {
  try {
    const id = parseInt(req.params['id'] ?? '', 10);
    if (isNaN(id)) { res.status(400).json({ error: 'Invalid id' }); return; }

    const original = await screenerConfigRepo.getFullById(id);
    if (!original || original.user_id !== req.user!.id) {
      res.status(404).json({ error: 'Screener not found' }); return;
    }

    const copy = await screenerConfigRepo.create(req.user!.id, {
      name:       (original.name ?? `${original.symbol} ${original.timeframe}`) + ' - Copy',
      symbol:     original.symbol,
      timeframe:  original.timeframe,
      indicators: original.indicators.map((ind, i) => ({
        type:          ind.indicator_type,
        params:        ind.params,
        display_order: i,
      })),
      conditions: original.conditions.map((cond) => ({
        condition_type: cond.condition_type,
        left_operand:   cond.left_operand as Record<string, unknown>,
        right_operand:  cond.right_operand as Record<string, unknown>,
        logic_operator: cond.logic_operator as 'AND' | 'OR',
      })),
    });

    // Start with notifications disabled on the copy
    await screenerConfigRepo.updateNotificationSettings(copy.id, req.user!.id, {
      notifications_enabled: false,
    });

    const full = await screenerConfigRepo.getFullById(copy.id);
    if (!full) { res.status(500).json({ error: 'Failed to fetch duplicated screener' }); return; }

    logger.info(`[ScreenerRoutes] Duplicated screener id=${id} → id=${copy.id}`);
    res.status(201).json(toFullResponse(full));
  } catch (err) {
    logger.error('[ScreenerRoutes] POST /screeners/:id/duplicate error:', err);
    res.status(500).json({ error: 'Failed to duplicate screener' });
  }
});

/** PATCH /screeners/:id — toggle enabled/disabled or rename */
router.patch('/:id', async (req: Request, res: Response) => {
  try {
    const id = parseInt(req.params['id'] ?? '', 10);
    if (isNaN(id)) { res.status(400).json({ error: 'Invalid screener id' }); return; }

    const {
      enabled, name, notifications_enabled,
      show_indicators, show_ohlcv, show_conditions, custom_message,
    } = req.body as {
      enabled?:               boolean;
      name?:                  string;
      notifications_enabled?: boolean;
      show_indicators?:       boolean;
      show_ohlcv?:            boolean;
      show_conditions?:       boolean;
      custom_message?:        string | null;
    };

    if (
      enabled === undefined && name === undefined &&
      notifications_enabled === undefined && show_indicators === undefined &&
      show_ohlcv === undefined && show_conditions === undefined && custom_message === undefined
    ) {
      res.status(400).json({ error: 'No valid fields provided' });
      return;
    }

    if (enabled !== undefined) {
      if (typeof enabled !== 'boolean') {
        res.status(400).json({ error: 'enabled must be a boolean' });
        return;
      }
      await screenerConfigRepo.updateEnabled(id, req.user!.id, enabled);
    }

    if (name !== undefined) {
      await screenerConfigRepo.updateName(id, req.user!.id, name);
    }

    if (notifications_enabled !== undefined) {
      await screenerConfigRepo.updateNotifications(id, req.user!.id, notifications_enabled);
    }

    const notifSettings: Parameters<typeof screenerConfigRepo.updateNotificationSettings>[2] = {};
    if (show_indicators !== undefined) notifSettings.show_indicators = show_indicators;
    if (show_ohlcv !== undefined)      notifSettings.show_ohlcv = show_ohlcv;
    if (show_conditions !== undefined) notifSettings.show_conditions = show_conditions;
    if (custom_message !== undefined)  notifSettings.custom_message = custom_message;
    if (Object.keys(notifSettings).length > 0) {
      await screenerConfigRepo.updateNotificationSettings(id, req.user!.id, notifSettings);
    }

    const row = await screenerConfigRepo.getFullById(id);
    if (!row) { res.status(404).json({ error: 'Screener not found' }); return; }

    res.json(toFullResponse(row));
  } catch (err) {
    logger.error('[ScreenerRoutes] PATCH /screeners/:id error:', err);
    res.status(500).json({ error: 'Failed to update screener' });
  }
});

/** DELETE /screeners/:id — remove a screener */
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const id = parseInt(req.params['id'] ?? '', 10);
    if (isNaN(id)) { res.status(400).json({ error: 'Invalid screener id' }); return; }

    const row = await screenerConfigRepo.getById(id);
    if (row && row.user_id === req.user!.id) {
      await screenerConfigRepo.deleteById(id, req.user!.id);
      logger.info(`[ScreenerRoutes] Deleted screener id=${id} for user_id=${req.user!.id}`);
    }

    res.json({ ok: true });
  } catch (err) {
    logger.error('[ScreenerRoutes] DELETE /screeners/:id error:', err);
    res.status(500).json({ error: 'Failed to delete screener' });
  }
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function toFullResponse(row: screenerConfigRepo.FullScreenerRow) {
  return {
    id:                   row.id,
    name:                 row.name ?? `${row.symbol.replace('USDT', '')} ${row.timeframe}`,
    symbol:               row.symbol,
    timeframe:            row.timeframe,
    enabled:              row.enabled,
    notificationsEnabled: row.notifications_enabled,
    showIndicators:       row.show_indicators,
    showOhlcv:            row.show_ohlcv,
    showConditions:       row.show_conditions,
    customMessage:        row.custom_message ?? null,
    indicators:           row.indicators,
    conditions:           row.conditions,
    createdAt:            row.created_at,
    updatedAt:            row.updated_at,
  };
}

export { router as screenerRouter };
