import { BinanceMultiFeed } from '../feed/binanceMultiFeed';
import { ScannerConfig } from './scanner';
import { ScanPair } from '../config/scanPairs';
import { AssetEngine, TimeframeRule } from '../engine/AssetEngine';
import { logger } from '../utils/logger';

const engines = new Map<string, AssetEngine>();

export async function initPool(
  configPairs: ScanPair[],
  multiFeed:   BinanceMultiFeed,
): Promise<void> {
  // Group ScanPairs by symbol → TimeframeRule[]
  const bySymbol = new Map<string, TimeframeRule[]>();
  for (const pair of configPairs) {
    const rules = bySymbol.get(pair.symbol) ?? [];
    rules.push({ timeframe: pair.timeframe, emaFast: pair.emaFast, emaSlow: pair.emaSlow });
    bySymbol.set(pair.symbol, rules);
  }

  // Create one AssetEngine per symbol, register its onCandle callback, then start
  for (const [symbol, rules] of bySymbol) {
    const engine = new AssetEngine(symbol, rules);
    engines.set(symbol, engine);

    // Register with multiFeed BEFORE starting so the handler is ready
    const feed = multiFeed.getRoutedFeed(
      symbol,
      (candle) => engine.onCandle(candle),
    );
    await feed.start();
    await engine.start();

    logger.info(`[ScannerPool] ${symbol} engine started — ${rules.length} timeframe rule(s)`);
  }

  logger.info(`[ScannerPool] initPool complete — ${engines.size} engine(s) active`);
}

export async function startAll(): Promise<void> {
  // Engines are started during initPool
}

export function stopAll(): void {
  for (const [, engine] of engines) engine.stop();
  engines.clear();
}

export function ensureScanner(_cfg: ScannerConfig): void {
  // Screener config changes are handled via DB polling — no-op here
}

export function releaseScanner(_cfg: ScannerConfig): void {
  // no-op
}

export function getActivePairs(): ScanPair[] {
  return [];
}
