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
  try {
    // v2 schema: join with screener_indicators to get ema params
    return query<ScreenerConfigRow>(
      `SELECT sc.id, sc.user_id, sc.name, sc.symbol, sc.timeframe, sc.enabled, sc.created_at, sc.updated_at,
              COALESCE((si.params->>'fast')::int, 9)  AS ema_fast,
              COALESCE((si.params->>'slow')::int, 21) AS ema_slow
       FROM screener_configs sc
       LEFT JOIN screener_indicators si ON si.screener_id = sc.id AND si.indicator_type = 'ema'
       WHERE sc.user_id = $1
       ORDER BY sc.created_at ASC`,
      [userId],
    );
  } catch {
    // Pre-migration fallback: table may not exist or may be v1
    return [];
  }
}

/** Create a new screener config for a user. */
export async function create(
  userId: number,
  params: CreateScreenerParams,
): Promise<ScreenerConfigRow> {
  // Insert into new screener_configs (no ema_fast/ema_slow columns)
  const rows = await query<{ id: number; user_id: number; name: string | null; symbol: string; timeframe: string; enabled: boolean; created_at: Date; updated_at: Date }>(
    `INSERT INTO screener_configs
       (user_id, name, symbol, timeframe, enabled)
     VALUES ($1, $2, $3, $4, TRUE)
     RETURNING *`,
    [userId, params.name ?? null, params.symbol, params.timeframe],
  );
  const row = rows[0];
  if (!row) throw new Error('createScreenerConfig returned no row');

  // Insert EMA indicator into screener_indicators
  await query(
    `INSERT INTO screener_indicators (screener_id, indicator_type, params, display_order)
     VALUES ($1, 'ema', $2, 0)`,
    [row.id, JSON.stringify({ fast: params.emaFast, slow: params.emaSlow })],
  );

  return {
    ...row,
    ema_fast: params.emaFast,
    ema_slow: params.emaSlow,
  };
}

/** Get a single screener by id (no user filter — used internally). */
export async function getById(id: number): Promise<ScreenerConfigRow | null> {
  if (!isPostgresEnabled()) return null;
  try {
    const rows = await query<ScreenerConfigRow>(
      `SELECT sc.id, sc.user_id, sc.name, sc.symbol, sc.timeframe, sc.enabled, sc.created_at, sc.updated_at,
              COALESCE((si.params->>'fast')::int, 9)  AS ema_fast,
              COALESCE((si.params->>'slow')::int, 21) AS ema_slow
       FROM screener_configs sc
       LEFT JOIN screener_indicators si ON si.screener_id = sc.id AND si.indicator_type = 'ema'
       WHERE sc.id = $1 LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  } catch {
    return null;
  }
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

/** Update the name of a screener. Validates userId to prevent cross-user mutation. */
export async function updateName(
  id: number,
  userId: number,
  name: string,
): Promise<void> {
  await query(
    `UPDATE screener_configs
     SET name = $1, updated_at = NOW()
     WHERE id = $2 AND user_id = $3`,
    [name.trim() || null, id, userId],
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
  try {
    return query<ScreenerConfigRow>(
      `SELECT sc.id, sc.user_id, sc.name, sc.symbol, sc.timeframe, sc.enabled, sc.created_at, sc.updated_at,
              COALESCE((si.params->>'fast')::int, 9)  AS ema_fast,
              COALESCE((si.params->>'slow')::int, 21) AS ema_slow
       FROM screener_configs sc
       LEFT JOIN screener_indicators si ON si.screener_id = sc.id AND si.indicator_type = 'ema'
       WHERE sc.enabled = TRUE AND sc.user_id IS NOT NULL
       ORDER BY sc.symbol, sc.timeframe`,
    );
  } catch {
    return [];
  }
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
  try {
    return query<ScreenerConfigWithUser>(
      `SELECT sc.id, sc.user_id, sc.name, sc.symbol, sc.timeframe, sc.enabled, sc.created_at, sc.updated_at,
              COALESCE((si.params->>'fast')::int, 9)  AS ema_fast,
              COALESCE((si.params->>'slow')::int, 21) AS ema_slow,
              u.display_name, u.email
       FROM screener_configs sc
       LEFT JOIN screener_indicators si ON si.screener_id = sc.id AND si.indicator_type = 'ema'
       LEFT JOIN screener_users u ON u.id = sc.user_id
       WHERE sc.user_id IS NOT NULL
       ORDER BY sc.symbol, sc.timeframe, sc.created_at`,
    );
  } catch {
    return [];
  }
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
  try {
    return query<ScreenerConfigRow>(
      `SELECT sc.id, sc.user_id, sc.name, sc.symbol, sc.timeframe, sc.enabled, sc.created_at, sc.updated_at,
              COALESCE((si.params->>'fast')::int, 9)  AS ema_fast,
              COALESCE((si.params->>'slow')::int, 21) AS ema_slow
       FROM screener_configs sc
       LEFT JOIN screener_indicators si ON si.screener_id = sc.id AND si.indicator_type = 'ema'
       WHERE sc.symbol = $1
         AND sc.timeframe = $2
         AND COALESCE((si.params->>'fast')::int, 9)  = $3
         AND COALESCE((si.params->>'slow')::int, 21) = $4
         AND sc.enabled = TRUE
         AND sc.user_id IS NOT NULL`,
      [symbol, timeframe, emaFast, emaSlow],
    );
  } catch {
    return [];
  }
}
