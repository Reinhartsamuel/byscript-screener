/**
 * ScannerPool — manages the lifecycle of all Scanner instances.
 *
 * On startup: merges scan_config.json pairs with enabled screener_configs from DB,
 * deduplicates by (symbol:timeframe:emaFast:emaSlow), starts one Scanner per unique combo.
 *
 * Dynamic management (MVP):
 * - ensureScanner: if combo already running → increment refCount (no-op for feed);
 *                  if new combo → mark as pending restart (backend will pick it up on next deploy)
 * - releaseScanner: decrement refCount; if 0 → stop scanner
 *
 * Alert routing is per-user and is handled entirely by alertDispatcher — the pool
 * only cares about which scanner combos are running, not who gets which alert.
 */

import { Scanner, ScannerConfig, FeedFactory } from './scanner';
import { BinanceMultiFeed } from '../feed/binanceMultiFeed';
import { KrakenMultiFeed } from '../feed/krakenMultiFeed';
import { ScanPair } from '../config/scanPairs';
import { listAllEnabled } from '../persistence/repositories/screenerConfigRepo';
import { isPostgresEnabled } from '../persistence/db';
import { logger } from '../utils/logger';

interface PoolEntry {
  scanner: Scanner;
  config:  ScannerConfig;
  refCount: number;
}

type AnyMultiFeed = BinanceMultiFeed | KrakenMultiFeed;

const pool = new Map<string, PoolEntry>();
let activeFeed: AnyMultiFeed | null = null;

function comboKey(symbol: string, timeframe: string, emaFast: number, emaSlow: number): string {
  return `${symbol}:${timeframe}:${emaFast}:${emaSlow}`;
}

/**
 * Initialize the scanner pool from both scan_config.json pairs and DB screener_configs.
 * Called once at startup before multiFeed.start().
 */
export async function initPool(
  configPairs: ScanPair[],
  multiFeed: AnyMultiFeed,
  makeFeedFactory: (pair: ScanPair) => FeedFactory,
): Promise<void> {
  activeFeed = multiFeed;

  // Merge config pairs + DB pairs into a unique set
  const allPairs = new Map<string, ScanPair>();

  // 1. Config pairs (always included)
  for (const pair of configPairs) {
    const key = comboKey(pair.symbol, pair.timeframe, pair.emaFast, pair.emaSlow);
    allPairs.set(key, pair);
  }

  // 2. DB pairs (enabled user screeners)
  if (isPostgresEnabled()) {
    try {
      const dbConfigs = await listAllEnabled();
      for (const row of dbConfigs) {
        const key = comboKey(row.symbol, row.timeframe, row.ema_fast, row.ema_slow);
        if (!allPairs.has(key)) {
          allPairs.set(key, {
            symbol:       row.symbol,
            krakenSymbol: '',   // not needed for Binance feed
            timeframe:    row.timeframe,
            emaFast:      row.ema_fast,
            emaSlow:      row.ema_slow,
            pairKey:      `${row.symbol}:${row.timeframe}`,
          });
        }
      }
      logger.info(`[ScannerPool] ${dbConfigs.length} screener configs loaded from DB`);
    } catch (err) {
      logger.warn('[ScannerPool] Could not load screener configs from DB — using config file only:', err);
    }
  }

  // 3. Create and register scanners
  const pairs = Array.from(allPairs.values());
  for (const pair of pairs) {
    const key = comboKey(pair.symbol, pair.timeframe, pair.emaFast, pair.emaSlow);
    const scanner = new Scanner(
      { symbol: pair.symbol, timeframe: pair.timeframe, emaFast: pair.emaFast, emaSlow: pair.emaSlow },
      makeFeedFactory(pair),
    );
    pool.set(key, { scanner, config: { symbol: pair.symbol, timeframe: pair.timeframe, emaFast: pair.emaFast, emaSlow: pair.emaSlow }, refCount: 1 });
  }

  logger.info(`[ScannerPool] Initialized with ${pool.size} unique scanner combos`);
}

/**
 * Start all registered scanners. Call this before multiFeed.start().
 */
export async function startAll(): Promise<void> {
  await Promise.all(Array.from(pool.values()).map((e) => e.scanner.start()));
  logger.info(`[ScannerPool] All ${pool.size} scanner callbacks registered`);
}

/**
 * Stop all scanners and clear the pool. Used for graceful shutdown.
 */
export function stopAll(): void {
  for (const entry of pool.values()) {
    entry.scanner.stop();
  }
  pool.clear();
  activeFeed = null;
}

/**
 * Ensure a scanner is running for the given config.
 * - If already running: increment refCount (alert routing handles per-user delivery)
 * - If new combo: log a warning — will be picked up on next backend restart
 */
export function ensureScanner(cfg: ScannerConfig): void {
  const key = comboKey(cfg.symbol, cfg.timeframe, cfg.emaFast, cfg.emaSlow);
  const existing = pool.get(key);
  if (existing) {
    existing.refCount++;
    logger.info(`[ScannerPool] ensureScanner — existing combo refCount=${existing.refCount}: ${key}`);
  } else {
    // New combo not in current pool — backend restart will pick it up from DB
    logger.warn(
      `[ScannerPool] New combo not yet running: ${key} — ` +
      `will be active on next backend restart. ` +
      `Consider adding it to scan_config.json for immediate effect.`,
    );
  }
}

/**
 * Decrement refCount for a combo. If it reaches 0, stop the scanner.
 */
export function releaseScanner(cfg: ScannerConfig): void {
  const key = comboKey(cfg.symbol, cfg.timeframe, cfg.emaFast, cfg.emaSlow);
  const existing = pool.get(key);
  if (!existing) return;

  existing.refCount--;
  logger.info(`[ScannerPool] releaseScanner — refCount=${existing.refCount}: ${key}`);

  if (existing.refCount <= 0) {
    existing.scanner.stop();
    pool.delete(key);
    logger.info(`[ScannerPool] Scanner stopped and removed: ${key}`);
  }
}

/**
 * Get all active pairs (for /status endpoint).
 */
export function getActivePairs(): ScanPair[] {
  return Array.from(pool.values()).map((e) => ({
    symbol:       e.config.symbol,
    krakenSymbol: '',
    timeframe:    e.config.timeframe,
    emaFast:      e.config.emaFast,
    emaSlow:      e.config.emaSlow,
    pairKey:      `${e.config.symbol}:${e.config.timeframe}`,
  }));
}
