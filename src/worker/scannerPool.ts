/**
 * ScannerPool — no-op stub.
 *
 * EMA calculation and signal detection are temporarily disabled while the
 * clean candle ingestion pipeline is validated. All functions are no-ops.
 * BinanceMultiFeed handles WS subscription and DB inserts directly.
 */

import { BinanceMultiFeed } from '../feed/binanceMultiFeed';
import { ScannerConfig } from './scanner';
import { ScanPair } from '../config/scanPairs';
import { logger } from '../utils/logger';

let activeFeed: BinanceMultiFeed | null = null;

export async function initPool(
  configPairs: ScanPair[],
  multiFeed:   BinanceMultiFeed,
): Promise<void> {
  activeFeed = multiFeed;
  logger.info(`[ScannerPool] initPool: ${configPairs.length} pair(s) — EMA pipeline disabled`);
}

export async function startAll(): Promise<void> {
  // no-op
}

export function stopAll(): void {
  activeFeed = null;
}

export function ensureScanner(_cfg: ScannerConfig): void {
  // no-op
}

export function releaseScanner(_cfg: ScannerConfig): void {
  // no-op
}

export function getActivePairs(): ScanPair[] {
  return [];
}
