/**
 * Repository for the v2 screener schema (post-migration 004).
 * Queries: screener_configs, screener_indicators, screener_conditions.
 */
import { query, isPostgresEnabled } from '../db';

export interface ScreenerConfigV2Row {
  id:                   number;
  user_id:              number;
  name:                 string | null;
  symbol:               string;
  timeframe:            string;
  enabled:              boolean;
  notifications_enabled: boolean;
  show_indicators:      boolean;
  show_ohlcv:           boolean;
  show_conditions:      boolean;
  custom_message:       string | null;
}

export interface ScreenerIndicatorRow {
  id:             number;
  screener_id:    number;
  indicator_type: string;
  params:         Record<string, number | string>;
  display_order:  number;
}

export interface ScreenerConditionRow {
  id:              number;
  screener_id:     number;
  condition_type:  string;
  left_operand:    { indicator?: string; output?: string; value?: number; ohlcv?: string };
  right_operand:   { indicator?: string; output?: string; value?: number; ohlcv?: string };
  logic_operator:  'AND' | 'OR';
}

export interface LoadedScreener {
  config:     ScreenerConfigV2Row;
  indicators: ScreenerIndicatorRow[];
  conditions: ScreenerConditionRow[];
}

/**
 * Load all enabled screeners for a symbol, with their indicators and conditions.
 * Returns empty array if the screener_configs table doesn't exist yet (pre-migration).
 */
export async function loadScreenersForSymbol(symbol: string): Promise<LoadedScreener[]> {
  if (!isPostgresEnabled()) return [];
  try {
    const configs = await query<ScreenerConfigV2Row>(
      `SELECT id, user_id, name, symbol, timeframe, enabled,
              notifications_enabled, show_indicators, show_ohlcv,
              show_conditions, custom_message
       FROM screener_configs
       WHERE symbol = $1 AND enabled = TRUE AND user_id IS NOT NULL
       ORDER BY id`,
      [symbol],
    );
    if (configs.length === 0) return [];

    const ids = configs.map((c) => c.id);
    const placeholders = ids.map((_, i) => `$${i + 1}`).join(', ');

    const [indicators, conditions] = await Promise.all([
      query<ScreenerIndicatorRow>(
        `SELECT * FROM screener_indicators WHERE screener_id IN (${placeholders}) ORDER BY screener_id, display_order`,
        ids,
      ),
      query<ScreenerConditionRow>(
        `SELECT * FROM screener_conditions WHERE screener_id IN (${placeholders}) ORDER BY screener_id, id`,
        ids,
      ),
    ]);

    return configs.map((config) => ({
      config,
      indicators: indicators.filter((i) => i.screener_id === config.id),
      conditions: conditions.filter((c) => c.screener_id === config.id),
    }));
  } catch {
    // Table doesn't exist yet (pre-migration) — return empty
    return [];
  }
}

/** Get all unique (symbol, timeframe) pairs from enabled screener_configs. */
export async function getAllEnabledPairs(): Promise<Array<{ symbol: string; timeframe: string }>> {
  if (!isPostgresEnabled()) return [];
  try {
    return query<{ symbol: string; timeframe: string }>(
      `SELECT DISTINCT symbol, timeframe FROM screener_configs
       WHERE enabled = TRUE AND user_id IS NOT NULL
       ORDER BY symbol, timeframe`,
    );
  } catch {
    return [];
  }
}
