import { Router, Request, Response } from 'express';
import { listAllWithUsers } from '../../persistence/repositories/screenerConfigRepo';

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
