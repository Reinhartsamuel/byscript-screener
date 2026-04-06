import { Router, Request, Response } from 'express';
import * as screenerConfigRepo from '../../persistence/repositories/screenerConfigRepo';
import { ensureScanner, releaseScanner } from '../../worker/scannerPool';
import { logger } from '../../utils/logger';

const router = Router();

/** GET /screeners — list all screeners for the logged-in user */
router.get('/', async (req: Request, res: Response) => {
  try {
    const rows = await screenerConfigRepo.listByUser(req.user!.id);
    res.json(rows.map(toResponse));
  } catch (err) {
    logger.error('[ScreenerRoutes] GET /screeners error:', err);
    res.status(500).json({ error: 'Failed to fetch screeners' });
  }
});

/** POST /screeners — create a new screener */
router.post('/', async (req: Request, res: Response) => {
  try {
    const { name, symbol, timeframe, emaFast, emaSlow } = req.body as {
      name?:      string;
      symbol?:    string;
      timeframe?: string;
      emaFast?:   number;
      emaSlow?:   number;
    };

    if (!symbol || !timeframe || !emaFast || !emaSlow) {
      res.status(400).json({ error: 'symbol, timeframe, emaFast, and emaSlow are required' });
      return;
    }

    if (emaFast < 2 || emaSlow < 2) {
      res.status(400).json({ error: 'EMA periods must be at least 2' });
      return;
    }
    if (emaSlow <= emaFast) {
      res.status(400).json({ error: 'emaSlow must be greater than emaFast' });
      return;
    }

    const row = await screenerConfigRepo.create(req.user!.id, {
      name,
      symbol: symbol.toUpperCase(),
      timeframe,
      emaFast: Number(emaFast),
      emaSlow: Number(emaSlow),
    });

    // Notify scanner pool — if combo exists, increments refCount; if new, logs warning
    ensureScanner({ symbol: row.symbol, timeframe: row.timeframe, emaFast: row.ema_fast, emaSlow: row.ema_slow });

    logger.info(`[ScreenerRoutes] Created screener id=${row.id} for user_id=${req.user!.id}: ${row.symbol}/${row.timeframe}`);
    res.status(201).json(toResponse(row));
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    // Handle unique constraint violation (duplicate screener)
    if (msg.includes('screener_configs_user_symbol_tf_ema')) {
      res.status(409).json({ error: 'You already have a screener for this pair with the same EMA settings' });
      return;
    }
    logger.error('[ScreenerRoutes] POST /screeners error:', err);
    res.status(500).json({ error: 'Failed to create screener' });
  }
});

/** PATCH /screeners/:id — toggle enabled/disabled */
router.patch('/:id', async (req: Request, res: Response) => {
  try {
    const id = parseInt(req.params['id'] ?? '', 10);
    if (isNaN(id)) { res.status(400).json({ error: 'Invalid screener id' }); return; }

    const { enabled, name } = req.body as { enabled?: boolean; name?: string };

    if (enabled === undefined && name === undefined) {
      res.status(400).json({ error: 'enabled or name is required' });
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

    // Fetch updated row to return
    const row = await screenerConfigRepo.getById(id);
    if (!row) { res.status(404).json({ error: 'Screener not found' }); return; }

    res.json(toResponse(row));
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

    // Fetch first to get config for pool release
    const row = await screenerConfigRepo.getById(id);
    if (row && row.user_id === req.user!.id) {
      await screenerConfigRepo.deleteById(id, req.user!.id);
      releaseScanner({ symbol: row.symbol, timeframe: row.timeframe, emaFast: row.ema_fast, emaSlow: row.ema_slow });
      logger.info(`[ScreenerRoutes] Deleted screener id=${id} for user_id=${req.user!.id}`);
    }

    res.json({ ok: true });
  } catch (err) {
    logger.error('[ScreenerRoutes] DELETE /screeners/:id error:', err);
    res.status(500).json({ error: 'Failed to delete screener' });
  }
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function toResponse(row: screenerConfigRepo.ScreenerConfigRow) {
  return {
    id:        row.id,
    name:      row.name ?? `${row.symbol.replace('USDT', '')} ${row.timeframe}`,
    symbol:    row.symbol,
    timeframe: row.timeframe,
    emaFast:   row.ema_fast,
    emaSlow:   row.ema_slow,
    enabled:   row.enabled,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export { router as screenerRouter };
