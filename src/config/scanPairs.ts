import * as fs from 'fs';
import * as path from 'path';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ScanPairConfig {
  /** Binance/internal symbol, e.g. "BTCUSDT" */
  symbol: string;
  /** Kraken market symbol, e.g. "BTC/USD" */
  krakenSymbol: string;
  /** Timeframe strings, e.g. ["1m", "5m", "15m", "1h"] */
  timeframes: string[];
  /** Override global emaFast for this symbol (optional) */
  emaFast?: number;
  /** Override global emaSlow for this symbol (optional) */
  emaSlow?: number;
}

export interface ScanConfigFile {
  /** Global default EMA fast period */
  emaFast: number;
  /** Global default EMA slow period */
  emaSlow: number;
  pairs: ScanPairConfig[];
}

/** A fully-resolved symbol × timeframe unit ready for Scanner instantiation */
export interface ScanPair {
  /** Internal/Binance symbol, e.g. "BTCUSDT" */
  symbol: string;
  /** Kraken market symbol, e.g. "BTC/USD" */
  krakenSymbol: string;
  /** Timeframe string, e.g. "1m" */
  timeframe: string;
  emaFast: number;
  emaSlow: number;
  /** Canonical routing key: "BTCUSDT:1m" — used everywhere for routing and status */
  pairKey: string;
}

// ─── Loader ───────────────────────────────────────────────────────────────────

const CONFIG_PATH = path.resolve(process.cwd(), 'scan_config.json');

/**
 * Loads and validates scan_config.json from the project root.
 * Called once at startup — throws with a clear message if the file is missing.
 */
export function loadScanConfig(): ScanConfigFile {
  if (!fs.existsSync(CONFIG_PATH)) {
    throw new Error(
      `scan_config.json not found at ${CONFIG_PATH}\n` +
      `Create it in the project root to define which pairs to scan.\n` +
      `See the bundled scan_config.json for the expected format.`,
    );
  }
  const raw = fs.readFileSync(CONFIG_PATH, 'utf-8');
  const cfg = JSON.parse(raw) as ScanConfigFile;

  if (!Array.isArray(cfg.pairs) || cfg.pairs.length === 0) {
    throw new Error('scan_config.json must have a non-empty "pairs" array');
  }
  if (typeof cfg.emaFast !== 'number' || typeof cfg.emaSlow !== 'number') {
    throw new Error('scan_config.json must have numeric "emaFast" and "emaSlow" fields');
  }
  return cfg;
}

/**
 * Returns the fully-expanded flat list of (symbol, timeframe) pairs.
 * Each pair is ready to be passed directly to a Scanner constructor.
 */
export function expandedPairs(): ScanPair[] {
  const cfg = loadScanConfig();
  const result: ScanPair[] = [];

  for (const pair of cfg.pairs) {
    for (const timeframe of pair.timeframes) {
      result.push({
        symbol:       pair.symbol.toUpperCase(),
        krakenSymbol: pair.krakenSymbol,
        timeframe,
        emaFast:      pair.emaFast ?? cfg.emaFast,
        emaSlow:      pair.emaSlow ?? cfg.emaSlow,
        pairKey:      `${pair.symbol.toUpperCase()}:${timeframe}`,
      });
    }
  }

  return result;
}
