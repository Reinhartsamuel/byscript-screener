/**
 * ScannerPool — manages the lifecycle of all live-mode engines.
 *
 * One AssetEngine per unique symbol. Each engine handles ALL configured
 * timeframes for that symbol internally via CandleBuffer aggregation.
 * BinanceMultiFeed registers ONE callback per symbol (down from one per
 * symbol × timeframe).
 *
 * Public API: initPool / startAll / stopAll / ensureScanner /
 * releaseScanner / getActivePairs.
 */

import { AssetEngine, TimeframeRule } from '../engine/AssetEngine';
import { ScannerConfig } from './scanner';
import { BinanceMultiFeed } from '../feed/binanceMultiFeed';
import { ScanPair } from '../config/scanPairs';
import { listAllEnabled } from '../persistence/repositories/screenerConfigRepo';
import { isPostgresEnabled } from '../persistence/db';
import { logger } from '../utils/logger';

// ─── Internal state ────────────────────────────────────────────────────────────

// Binance path — one engine per symbol
interface EngineEntry {
  engine: AssetEngine;
  rules:  TimeframeRule[];
}
const enginePool = new Map<string, EngineEntry>(); // symbol → engine

// Shared ref-count tracking
const comboRefCounts  = new Map<string, number>();         // comboKey → count
const combosPerSymbol = new Map<string, Set<string>>();    // symbol → Set<comboKey>

let activeFeed: BinanceMultiFeed | null = null;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function comboKey(symbol: string, tf: string, fast: number, slow: number): string {
  return `${symbol}:${tf}:${fast}:${slow}`;
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Build the engine pool from scan_config.json + DB screener_configs.
 * Groups all pairs by symbol and creates one AssetEngine per symbol.
 * Must be called before startAll() and multiFeed.start().
 */
export async function initPool(
  configPairs: ScanPair[],
  multiFeed:   BinanceMultiFeed,
): Promise<void> {
  activeFeed = multiFeed;

  // ── Merge scan_config.json pairs with enabled DB screener_configs ─────────
  const allPairs = new Map<string, ScanPair>();

  for (const pair of configPairs) {
    allPairs.set(comboKey(pair.symbol, pair.timeframe, pair.emaFast, pair.emaSlow), pair);
  }

  if (isPostgresEnabled()) {
    try {
      const dbConfigs = await listAllEnabled();
      for (const row of dbConfigs) {
        const key = comboKey(row.symbol, row.timeframe, row.ema_fast, row.ema_slow);
        if (!allPairs.has(key)) {
          allPairs.set(key, {
            symbol:    row.symbol,
            timeframe: row.timeframe,
            emaFast:   row.ema_fast,
            emaSlow:   row.ema_slow,
            pairKey:   `${row.symbol}:${row.timeframe}`,
          });
        }
      }
      logger.info(`[ScannerPool] ${dbConfigs.length} DB screener config(s) merged`);
    } catch (err) {
      logger.warn('[ScannerPool] Could not load DB screener configs — using config file only:', err);
    }
  }

  const pairs = Array.from(allPairs.values());

  // ── One AssetEngine per unique symbol ────────────────────────────────────
  const bySymbol = new Map<string, ScanPair[]>();
  for (const pair of pairs) {
    const list = bySymbol.get(pair.symbol) ?? [];
    list.push(pair);
    bySymbol.set(pair.symbol, list);
  }

  for (const [symbol, symPairs] of bySymbol) {
    const rules: TimeframeRule[] = symPairs.map((p) => ({
      timeframe: p.timeframe,
      emaFast:   p.emaFast,
      emaSlow:   p.emaSlow,
    }));

    const engine = new AssetEngine(symbol, rules);
    enginePool.set(symbol, { engine, rules });

    // Register ONE callback for this symbol — AssetEngine handles all TFs internally
    const feed = multiFeed.getRoutedFeed(
      symbol,
      (candle) => engine.onCandle(candle),
    );
    await feed.start();

    // Track per-combo ref-counts for ensureScanner / releaseScanner
    const symCombos = new Set<string>();
    for (const pair of symPairs) {
      const key = comboKey(pair.symbol, pair.timeframe, pair.emaFast, pair.emaSlow);
      comboRefCounts.set(key, 1);
      symCombos.add(key);
    }
    combosPerSymbol.set(symbol, symCombos);
  }

  logger.info(
    `[ScannerPool] ${enginePool.size} asset engine(s), ` +
    `${pairs.length} timeframe rule(s)`,
  );
}

/**
 * Start all engines (EMA seed from DB/Redis, callback registration).
 * Must be called AFTER initPool() and BEFORE multiFeed.start().
 */
export async function startAll(): Promise<void> {
  await Promise.all(Array.from(enginePool.values()).map(({ engine }) => engine.start()));
  logger.info(`[ScannerPool] ${enginePool.size} asset engine(s) started`);
}

/** Stop all engines and clear the pool (graceful shutdown). */
export function stopAll(): void {
  for (const { engine } of enginePool.values()) engine.stop();
  enginePool.clear();
  comboRefCounts.clear();
  combosPerSymbol.clear();
  activeFeed = null;
}

/**
 * Ensure an engine is running for the given config.
 * - If combo already running: increment refCount.
 * - If new combo: log a warning — it will be picked up on next backend restart.
 */
export function ensureScanner(cfg: ScannerConfig): void {
  const key = comboKey(cfg.symbol, cfg.timeframe, cfg.emaFast, cfg.emaSlow);
  const current = comboRefCounts.get(key);
  if (current !== undefined) {
    comboRefCounts.set(key, current + 1);
    logger.info(`[ScannerPool] ensureScanner — refCount=${current + 1}: ${key}`);
  } else {
    logger.warn(
      `[ScannerPool] New combo not yet running: ${key} — ` +
      `will be active on next backend restart.`,
    );
  }
}

/**
 * Decrement refCount for a combo.
 * If ALL combos for a symbol reach 0, stops the engine.
 */
export function releaseScanner(cfg: ScannerConfig): void {
  const key     = comboKey(cfg.symbol, cfg.timeframe, cfg.emaFast, cfg.emaSlow);
  const current = comboRefCounts.get(key);
  if (current === undefined) return;

  const next = current - 1;
  logger.info(`[ScannerPool] releaseScanner — refCount=${next}: ${key}`);
  comboRefCounts.set(key, next);

  // Check whether all combos for this symbol have drained
  const symCombos = combosPerSymbol.get(cfg.symbol);
  if (symCombos) {
    const allDrained = [...symCombos].every((k) => (comboRefCounts.get(k) ?? 0) <= 0);
    if (allDrained) {
      const entry = enginePool.get(cfg.symbol);
      if (entry) {
        entry.engine.stop();
        enginePool.delete(cfg.symbol);
        combosPerSymbol.delete(cfg.symbol);
        logger.info(`[ScannerPool] AssetEngine stopped: ${cfg.symbol}`);
      }
    }
  }
}

/** Return all active (symbol, timeframe, ema) pairs — used by the /status endpoint. */
export function getActivePairs(): ScanPair[] {
  const result: ScanPair[] = [];
  for (const [symbol, { rules }] of enginePool) {
    for (const rule of rules) {
      result.push({
        symbol,
        timeframe: rule.timeframe,
        emaFast:   rule.emaFast,
        emaSlow:   rule.emaSlow,
        pairKey:   `${symbol}:${rule.timeframe}`,
      });
    }
  }
  return result;
}
