import { query } from '../db';
import { isPostgresEnabled } from '../db';

export interface ScreenerConfigRow {
  id: number;
  user_id: number;
  name: string | null;
  symbol: string;
  timeframe: string;
  ema_fast: number;
  ema_slow: number;
  enabled: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface CreateScreenerParams {
  name?: string;
  symbol: string;
  timeframe: string;
  emaFast: number;
  emaSlow: number;
}

/** List all screeners for a specific user. */
export async function listByUser(userId: number): Promise<ScreenerConfigRow[]> {
  if (!isPostgresEnabled()) return [];
  return query<ScreenerConfigRow>(
    `SELECT * FROM screener_configs
     WHERE user_id = $1
     ORDER BY created_at ASC`,
    [userId],
  );
}

/** Create a new screener config for a user. */
export async function create(
  userId: number,
  params: CreateScreenerParams,
): Promise<ScreenerConfigRow> {
  const rows = await query<ScreenerConfigRow>(
    `INSERT INTO screener_configs
       (user_id, name, symbol, timeframe, ema_fast, ema_slow, enabled)
     VALUES ($1, $2, $3, $4, $5, $6, TRUE)
     RETURNING *`,
    [userId, params.name ?? null, params.symbol, params.timeframe, params.emaFast, params.emaSlow],
  );
  const row = rows[0];
  if (!row) throw new Error('createScreenerConfig returned no row');
  return row;
}

/** Get a single screener by id (no user filter — used internally). */
export async function getById(id: number): Promise<ScreenerConfigRow | null> {
  if (!isPostgresEnabled()) return null;
  const rows = await query<ScreenerConfigRow>(
    `SELECT * FROM screener_configs WHERE id = $1 LIMIT 1`,
    [id],
  );
  return rows[0] ?? null;
}

/** Toggle enabled/disabled. Validates userId to prevent cross-user mutation. */
export async function updateEnabled(
  id: number,
  userId: number,
  enabled: boolean,
): Promise<void> {
  await query(
    `UPDATE screener_configs
     SET enabled = $1, updated_at = NOW()
     WHERE id = $2 AND user_id = $3`,
    [enabled, id, userId],
  );
}

/** Delete a screener. Validates userId to prevent cross-user deletion. */
export async function deleteById(id: number, userId: number): Promise<void> {
  await query(
    `DELETE FROM screener_configs WHERE id = $1 AND user_id = $2`,
    [id, userId],
  );
}

/**
 * Fetch all enabled screener configs across all users.
 * Used at startup to initialize the scanner pool.
 * Excludes rows where user_id IS NULL (legacy pre-migration rows).
 */
export async function listAllEnabled(): Promise<ScreenerConfigRow[]> {
  if (!isPostgresEnabled()) return [];
  return query<ScreenerConfigRow>(
    `SELECT * FROM screener_configs
     WHERE enabled = TRUE AND user_id IS NOT NULL
     ORDER BY symbol, timeframe`,
  );
}

export interface ScreenerConfigWithUser extends ScreenerConfigRow {
  display_name: string | null;
  email: string | null;
}

/**
 * Fetch ALL screener configs across all users, joined with user info.
 * Used by admin panel only.
 */
export async function listAllWithUsers(): Promise<ScreenerConfigWithUser[]> {
  if (!isPostgresEnabled()) return [];
  return query<ScreenerConfigWithUser>(
    `SELECT sc.*, u.display_name, u.email
     FROM screener_configs sc
     LEFT JOIN screener_users u ON u.id = sc.user_id
     WHERE sc.user_id IS NOT NULL
     ORDER BY sc.symbol, sc.timeframe, sc.created_at`,
  );
}

/**
 * Find all users subscribed to a specific scanner combo.
 * Used by alertDispatcher to fan-out signals to the right users.
 */
export async function listSubscribedUsers(
  symbol: string,
  timeframe: string,
  emaFast: number,
  emaSlow: number,
): Promise<ScreenerConfigRow[]> {
  if (!isPostgresEnabled()) return [];
  return query<ScreenerConfigRow>(
    `SELECT * FROM screener_configs
     WHERE symbol = $1
       AND timeframe = $2
       AND ema_fast = $3
       AND ema_slow = $4
       AND enabled = TRUE
       AND user_id IS NOT NULL`,
    [symbol, timeframe, emaFast, emaSlow],
  );
}
