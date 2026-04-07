import { query } from '../db';
import { isPostgresEnabled } from '../db';

export interface ScreenerConfigRow {
  id:                    number;
  user_id:               number;
  name:                  string | null;
  symbol:                string;
  timeframe:             string;
  enabled:               boolean;
  notifications_enabled: boolean;
  show_indicators:       boolean;
  show_ohlcv:            boolean;
  show_conditions:       boolean;
  custom_message:        string | null;
  created_at:            Date;
  updated_at:            Date;
}

// ── New multi-indicator types ─────────────────────────────────────────────────

export interface IndicatorParam {
  type:          string;
  params:        Record<string, number | string>;
  display_order: number;
}

export interface ConditionParam {
  condition_type: string;
  left_operand:   { indicator?: string; output?: string; value?: number; ohlcv?: string };
  right_operand:  { indicator?: string; output?: string; value?: number; ohlcv?: string };
  logic_operator: 'AND' | 'OR';
}

export interface CreateScreenerParams {
  name?:       string;
  symbol:      string;
  timeframe:   string;
  indicators:  IndicatorParam[];
  conditions:  ConditionParam[];
}

export interface FullScreenerRow extends ScreenerConfigRow {
  indicators: Array<{
    id:             number;
    indicator_type: string;
    params:         Record<string, number | string>;
    display_order:  number;
  }>;
  conditions: Array<{
    id:             number;
    condition_type: string;
    left_operand:   Record<string, unknown>;
    right_operand:  Record<string, unknown>;
    logic_operator: string;
  }>;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Attach indicators and conditions to a base screener row. */
async function hydrate(row: ScreenerConfigRow): Promise<FullScreenerRow> {
  const indicators = await query<{
    id: number; indicator_type: string; params: Record<string, number | string>; display_order: number;
  }>(
    `SELECT id, indicator_type, params, display_order
     FROM screener_indicators WHERE screener_id = $1 ORDER BY display_order`,
    [row.id],
  );
  const conditions = await query<{
    id: number; condition_type: string; left_operand: Record<string, unknown>;
    right_operand: Record<string, unknown>; logic_operator: string;
  }>(
    `SELECT id, condition_type, left_operand, right_operand, logic_operator
     FROM screener_conditions WHERE screener_id = $1 ORDER BY id`,
    [row.id],
  );
  return { ...row, indicators, conditions };
}

// ── Public API ────────────────────────────────────────────────────────────────

/** List all screeners (full) for a specific user. */
export async function listFullByUser(userId: number): Promise<FullScreenerRow[]> {
  if (!isPostgresEnabled()) return [];
  try {
    const rows = await query<ScreenerConfigRow>(
      `SELECT id, user_id, name, symbol, timeframe, enabled,
              notifications_enabled, show_indicators, show_ohlcv,
              show_conditions, custom_message,
              created_at, updated_at
       FROM screener_configs WHERE user_id = $1 ORDER BY created_at ASC`,
      [userId],
    );
    return Promise.all(rows.map(hydrate));
  } catch {
    return [];
  }
}

/** Legacy: list screeners (flat, with ema_fast/ema_slow from old join). */
export async function listByUser(userId: number): Promise<ScreenerConfigRow[]> {
  if (!isPostgresEnabled()) return [];
  try {
    return query<ScreenerConfigRow>(
      `SELECT id, user_id, name, symbol, timeframe, enabled, created_at, updated_at
       FROM screener_configs
       WHERE user_id = $1
       ORDER BY created_at ASC`,
      [userId],
    );
  } catch {
    return [];
  }
}

/** Create a new screener config with indicators and conditions. */
export async function create(
  userId: number,
  params: CreateScreenerParams,
): Promise<FullScreenerRow> {
  const rows = await query<ScreenerConfigRow>(
    `INSERT INTO screener_configs (user_id, name, symbol, timeframe, enabled)
     VALUES ($1, $2, $3, $4, TRUE)
     RETURNING id, user_id, name, symbol, timeframe, enabled, created_at, updated_at`,
    [userId, params.name ?? null, params.symbol, params.timeframe],
  );
  const row = rows[0];
  if (!row) throw new Error('createScreenerConfig returned no row');

  // Insert indicators
  for (const ind of params.indicators) {
    await query(
      `INSERT INTO screener_indicators (screener_id, indicator_type, params, display_order)
       VALUES ($1, $2, $3, $4)`,
      [row.id, ind.type, JSON.stringify(ind.params), ind.display_order],
    );
  }

  // Insert conditions
  for (const cond of params.conditions) {
    await query(
      `INSERT INTO screener_conditions (screener_id, condition_type, left_operand, right_operand, logic_operator)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        row.id,
        cond.condition_type,
        JSON.stringify(cond.left_operand),
        JSON.stringify(cond.right_operand),
        cond.logic_operator,
      ],
    );
  }

  return hydrate(row);
}

/** Get a single screener (full) by id — no user filter (used internally). */
export async function getFullById(id: number): Promise<FullScreenerRow | null> {
  if (!isPostgresEnabled()) return null;
  try {
    const rows = await query<ScreenerConfigRow>(
      `SELECT id, user_id, name, symbol, timeframe, enabled,
              notifications_enabled, show_indicators, show_ohlcv,
              show_conditions, custom_message,
              created_at, updated_at
       FROM screener_configs WHERE id = $1 LIMIT 1`,
      [id],
    );
    if (!rows[0]) return null;
    return hydrate(rows[0]);
  } catch {
    return null;
  }
}

/** Get a single screener by id (flat) — used internally for PATCH/DELETE. */
export async function getById(id: number): Promise<ScreenerConfigRow | null> {
  if (!isPostgresEnabled()) return null;
  try {
    const rows = await query<ScreenerConfigRow>(
      `SELECT id, user_id, name, symbol, timeframe, enabled, created_at, updated_at
       FROM screener_configs WHERE id = $1 LIMIT 1`,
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
    `UPDATE screener_configs SET enabled = $1, updated_at = NOW() WHERE id = $2 AND user_id = $3`,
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
    `UPDATE screener_configs SET name = $1, updated_at = NOW() WHERE id = $2 AND user_id = $3`,
    [name.trim() || null, id, userId],
  );
}

/** Toggle notifications on/off. Validates userId to prevent cross-user mutation. */
export async function updateNotifications(
  id:      number,
  userId:  number,
  enabled: boolean,
): Promise<void> {
  await query(
    `UPDATE screener_configs
     SET notifications_enabled = $1, updated_at = NOW()
     WHERE id = $2 AND user_id = $3`,
    [enabled, id, userId],
  );
}

export async function updateNotificationSettings(
  id:     number,
  userId: number,
  settings: {
    notifications_enabled?: boolean;
    show_indicators?:        boolean;
    show_ohlcv?:             boolean;
    show_conditions?:        boolean;
    custom_message?:         string | null;
  },
): Promise<void> {
  const fields: string[] = [];
  const values: unknown[] = [];
  let idx = 1;

  if (settings.notifications_enabled !== undefined) {
    fields.push(`notifications_enabled = $${idx++}`);
    values.push(settings.notifications_enabled);
  }
  if (settings.show_indicators !== undefined) {
    fields.push(`show_indicators = $${idx++}`);
    values.push(settings.show_indicators);
  }
  if (settings.show_ohlcv !== undefined) {
    fields.push(`show_ohlcv = $${idx++}`);
    values.push(settings.show_ohlcv);
  }
  if (settings.show_conditions !== undefined) {
    fields.push(`show_conditions = $${idx++}`);
    values.push(settings.show_conditions);
  }
  if (settings.custom_message !== undefined) {
    fields.push(`custom_message = $${idx++}`);
    values.push(settings.custom_message);
  }

  if (fields.length === 0) return;
  fields.push(`updated_at = NOW()`);
  values.push(id, userId);

  await query(
    `UPDATE screener_configs SET ${fields.join(', ')} WHERE id = $${idx++} AND user_id = $${idx++}`,
    values,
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
 */
export async function listAllEnabled(): Promise<FullScreenerRow[]> {
  if (!isPostgresEnabled()) return [];
  try {
    const rows = await query<ScreenerConfigRow>(
      `SELECT id, user_id, name, symbol, timeframe, enabled, created_at, updated_at
       FROM screener_configs
       WHERE enabled = TRUE AND user_id IS NOT NULL
       ORDER BY symbol, timeframe`,
    );
    return Promise.all(rows.map(hydrate));
  } catch {
    return [];
  }
}

export interface ScreenerConfigWithUser extends ScreenerConfigRow {
  display_name: string | null;
  email:        string | null;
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
              u.display_name, u.email
       FROM screener_configs sc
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
  symbol:    string,
  timeframe: string,
): Promise<ScreenerConfigRow[]> {
  if (!isPostgresEnabled()) return [];
  try {
    return query<ScreenerConfigRow>(
      `SELECT id, user_id, name, symbol, timeframe, enabled, created_at, updated_at
       FROM screener_configs
       WHERE symbol = $1 AND timeframe = $2 AND enabled = TRUE AND user_id IS NOT NULL`,
      [symbol, timeframe],
    );
  } catch {
    return [];
  }
}
