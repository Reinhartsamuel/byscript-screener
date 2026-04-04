import * as fs from 'fs';
import * as path from 'path';
import { Candle } from './types';
import { appStatus } from '../server/app';
import { logger } from '../utils/logger';

type CandleClosedHandler = (candle: Candle) => Promise<void>;

interface HistoricalFeedOptions {
  symbol: string;
  interval: string;
  file: string;
  intervalMs: number;
  onCandleClosed: CandleClosedHandler;
}

/**
 * Offline feed that reads candles from a local CSV or JSON file and replays
 * them one-by-one into the scanner engine. No network connection is required.
 *
 * CSV format (header row required):
 *   timestamp,open,high,low,close,volume
 *   (timestamp = Unix milliseconds for candle open time)
 *
 * JSON format (array of objects):
 *   [{ "timestamp": 1735689600000, "open": 83000, "high": 83050,
 *      "low": 82950, "close": 83000, "volume": 125.34 }, ...]
 */
export class HistoricalFeed {
  private opts: HistoricalFeedOptions;
  private stopped = false;

  constructor(opts: HistoricalFeedOptions) {
    this.opts = opts;
  }

  async start(): Promise<void> {
    const candles = this.loadCandles();
    appStatus.replayCandlesTotal = candles.length;
    appStatus.replayCandlesProcessed = 0;
    appStatus.replayCompleted = false;

    logger.info(`[HistoricalFeed] Loaded ${candles.length} candles from: ${this.opts.file}`);
    logger.info(`[HistoricalFeed] Replaying ${this.opts.symbol} ${this.opts.interval} — delay=${this.opts.intervalMs}ms`);

    let processed = 0;
    for (const candle of candles) {
      if (this.stopped) break;
      await this.opts.onCandleClosed(candle);
      appStatus.replayCandlesProcessed = ++processed;
      if (this.opts.intervalMs > 0 && processed < candles.length) {
        await sleep(this.opts.intervalMs);
      }
    }

    appStatus.replayCompleted = true;
    logger.info('[HistoricalFeed] Replay complete.');
  }

  stop(): void {
    this.stopped = true;
  }

  // ─── Loaders ────────────────────────────────────────────────────────────────

  private loadCandles(): Candle[] {
    const resolved = path.resolve(this.opts.file);
    if (!fs.existsSync(resolved)) {
      throw new Error(
        `Historical data file not found: ${resolved}\n` +
        `Set HISTORICAL_FILE=./data/btcusdt_1m_sample.csv or provide your own file.`,
      );
    }
    const ext = path.extname(resolved).toLowerCase();
    if (ext === '.csv') return this.parseCsv(resolved);
    if (ext === '.json') return this.parseJson(resolved);
    throw new Error(`Unsupported file format "${ext}". Use .csv or .json`);
  }

  private parseCsv(file: string): Candle[] {
    const lines = fs.readFileSync(file, 'utf-8').split('\n');

    // Skip leading comment/blank lines to find the actual header row.
    // This allows CSV files that start with "# comment" lines (e.g. the
    // bundled sample files) to parse correctly without any manual editing.
    const headerIdx = lines.findIndex((l) => l.trim() !== '' && !l.trim().startsWith('#'));
    if (headerIdx === -1) throw new Error('CSV file is empty or contains only comments');
    const headerLine = lines[headerIdx] ?? '';
    const header = headerLine.trim().split(',').map((h) => h.trim().toLowerCase());

    const col = (name: string): number => {
      const i = header.indexOf(name);
      if (i === -1) throw new Error(`CSV missing required column: "${name}"`);
      return i;
    };

    const idxTs    = col('timestamp');
    const idxOpen  = col('open');
    const idxHigh  = col('high');
    const idxLow   = col('low');
    const idxClose = col('close');
    const idxVol   = col('volume');

    return lines
      .slice(headerIdx + 1)
      .filter((l) => l.trim() !== '' && !l.trim().startsWith('#'))
      .map((line, rowIndex) => {
        const cols = line.split(',');
        const tsRaw = cols[idxTs];
        if (!tsRaw) throw new Error(`Missing timestamp on CSV row ${rowIndex + 2}`);
        const openTime = parseInt(tsRaw.trim(), 10);
        if (isNaN(openTime)) {
          throw new Error(`Invalid timestamp on CSV row ${rowIndex + 2}: "${tsRaw}"`);
        }
        return {
          symbol:              this.opts.symbol,
          interval:            this.opts.interval,
          openTime,
          closeTime:           openTime + 60_000 - 1, // assumes 1m candles
          open:                parseFloat((cols[idxOpen]  ?? '0').trim()),
          high:                parseFloat((cols[idxHigh]  ?? '0').trim()),
          low:                 parseFloat((cols[idxLow]   ?? '0').trim()),
          close:               parseFloat((cols[idxClose] ?? '0').trim()),
          volume:              parseFloat((cols[idxVol]   ?? '0').trim()),
          quoteVolume:         0,
          count:               0,
          takerBuyVolume:      0,
          takerBuyQuoteVolume: 0,
          isClosed:            true,
        };
      });
  }

  private parseJson(file: string): Candle[] {
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8')) as Array<Record<string, unknown>>;
    if (!Array.isArray(raw)) throw new Error('JSON file must contain an array of candle objects');
    return raw.map((row, i) => {
      const openTime = Number(row['timestamp']);
      if (isNaN(openTime)) throw new Error(`Invalid timestamp on JSON item ${i}`);
      return {
        symbol:    this.opts.symbol,
        interval:  this.opts.interval,
        openTime,
        closeTime: openTime + 60_000 - 1,
        open:      Number(row['open']),
        high:      Number(row['high']),
        low:                 Number(row['low']),
        close:               Number(row['close']),
        volume:              Number(row['volume']),
        quoteVolume:         0,
        count:               0,
        takerBuyVolume:      0,
        takerBuyQuoteVolume: 0,
        isClosed:            true,
      };
    });
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((res) => setTimeout(res, ms));
}
