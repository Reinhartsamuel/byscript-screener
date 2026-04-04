import { Candle } from '../feed/types';
import { CandleBuffer, timeframeMs } from './CandleBuffer';
import { EmaIndicator } from './EmaIndicator';
import { detectCross, composeCrossSignal, getRelation, EmaRelation } from '../detector/crossDetector';
import { fetchCloses } from '../persistence/repositories/candleRepo';
import { markEventIfNew, getEmaState, setEmaState } from '../persistence/redis';
import { dispatchAlert } from '../dispatcher/alertDispatcher';
import { appStatus } from '../server/app';
import { logger } from '../utils/logger';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface TimeframeRule {
  timeframe: string;
  emaFast:   number;
  emaSlow:   number;
}

// ─── AssetEngine ─────────────────────────────────────────────────────────────

/**
 * AssetEngine — one instance per symbol, handles ALL configured timeframes.
 *
 * Replaces N Scanner instances (one per symbol × timeframe) with a single
 * pipeline that owns one callback slot in BinanceMultiFeed:
 *
 *   BinanceMultiFeed  →  onCandle() [one callback per symbol]
 *       ↓
 *   CandleBuffer      →  aggregates 1m into 5m / 15m / 30m / 1h / 4h
 *       ↓ per completed candle
 *   EmaIndicator      →  incremental EMA fast + slow
 *       ↓ EmaResult
 *   detectCross()     →  bullish / bearish / null
 *       ↓ on cross
 *   dispatchAlert()   →  Telegram
 *
 * Before refactor: 13 callbacks registered with BinanceMultiFeed (one per scanner).
 * After refactor:   3 callbacks registered (one per unique symbol).
 *
 * Adding a new indicator (RSI, MACD, BB …): create an indicator class analogous
 * to EmaIndicator and call it from processPipeline() — no structural changes needed.
 */
export class AssetEngine {
  readonly symbol: string;

  private readonly rules:        TimeframeRule[];
  private readonly buffer:       CandleBuffer;
  private readonly emas          = new Map<string, EmaIndicator>();
  private readonly prevRelations = new Map<string, EmaRelation | null>();
  private readonly bootstrapping = new Map<string, boolean>();
  private          stopped       = false;

  constructor(symbol: string, rules: TimeframeRule[]) {
    this.symbol = symbol;
    this.rules  = rules;

    this.buffer = new CandleBuffer(symbol, rules.map((r) => r.timeframe));

    for (const rule of rules) {
      this.emas.set(rule.timeframe, new EmaIndicator({ fast: rule.emaFast, slow: rule.emaSlow }));
      this.prevRelations.set(rule.timeframe, null);
      this.bootstrapping.set(rule.timeframe, true);
    }
  }

  // ─── Lifecycle ───────────────────────────────────────────────────────────────

  /**
   * Seed EMA state for every configured timeframe.
   * Priority: DB historical closes → Redis cache → cold-start from feed candles.
   * Must be called before the first candle arrives (i.e. before multiFeed.start()).
   */
  async start(): Promise<void> {
    logger.info(
      `[AssetEngine] Starting ${this.symbol} — ` +
      `timeframes: ${this.rules.map((r) => r.timeframe).join(', ')}`,
    );

    for (const rule of this.rules) {
      const ema = this.emas.get(rule.timeframe)!;

      // ── 1. DB seed ────────────────────────────────────────────────────────────
      try {
        const closes = await fetchCloses(this.symbol, rule.timeframe, rule.emaSlow + 50);
        if (ema.seed(closes)) {
          this.prevRelations.set(rule.timeframe, getRelation(ema.fastValue!, ema.slowValue!));
          logger.info(
            `[AssetEngine] ${this.symbol} ${rule.timeframe} EMA seeded from DB ` +
            `(${closes.length} closes) fast=${ema.fastValue!.toFixed(4)} slow=${ema.slowValue!.toFixed(4)}`,
          );
          continue;
        }
        logger.info(
          `[AssetEngine] ${this.symbol} ${rule.timeframe} insufficient DB data ` +
          `(${closes.length}/${rule.emaSlow}) — trying Redis`,
        );
      } catch (err) {
        logger.warn(
          `[AssetEngine] ${this.symbol} ${rule.timeframe} DB seed failed:`,
          err instanceof Error ? err.message : err,
        );
      }

      // ── 2. Redis fallback ─────────────────────────────────────────────────────
      try {
        const cached = await getEmaState(this.symbol, rule.timeframe);
        if (cached) {
          ema.restore(cached.fast, cached.slow);
          this.prevRelations.set(rule.timeframe, getRelation(cached.fast, cached.slow));
          logger.info(`[AssetEngine] ${this.symbol} ${rule.timeframe} EMA restored from Redis`);
          continue;
        }
      } catch (err) {
        logger.warn(
          `[AssetEngine] ${this.symbol} ${rule.timeframe} Redis restore failed:`,
          err instanceof Error ? err.message : err,
        );
      }

      logger.info(
        `[AssetEngine] ${this.symbol} ${rule.timeframe} cold-starting — ` +
        `accumulating ${rule.emaSlow} candles from feed bootstrap`,
      );
    }
  }

  /** Mark all timeframes as disconnected (called on graceful shutdown). */
  stop(): void {
    this.stopped = true;
    for (const rule of this.rules) {
      const status = appStatus.scannerStatus[`${this.symbol}:${rule.timeframe}`];
      if (status) status.wsConnected = false;
    }
  }

  // ─── Main entry point ────────────────────────────────────────────────────────

  /**
   * Called by BinanceMultiFeed for every closed 1m candle for this symbol.
   * Aggregates into all configured timeframes, then runs the indicator pipeline.
   */
  async onCandle(candle: Candle): Promise<void> {
    if (this.stopped) return;
    appStatus.wsConnected = true;

    const completed = this.buffer.add(candle);
    for (const [tf, tfCandle] of completed) {
      await this.processPipeline(tf, tfCandle);
    }
  }

  // ─── Pipeline ────────────────────────────────────────────────────────────────

  private async processPipeline(timeframe: string, candle: Candle): Promise<void> {
    const rule = this.rules.find((r) => r.timeframe === timeframe);
    if (!rule) return;

    // ── Status update (used by /status endpoint) ──────────────────────────────
    const pk = `${this.symbol}:${timeframe}`;
    if (!appStatus.scannerStatus[pk]) {
      appStatus.scannerStatus[pk] = {
        wsConnected:         false,
        lastCandleCloseTime: null,
        lastSignalKey:       null,
        emaFast:             rule.emaFast,
        emaSlow:             rule.emaSlow,
      };
    }
    const status = appStatus.scannerStatus[pk]!;
    status.wsConnected         = true;
    status.lastCandleCloseTime = candle.closeTime;

    // ── Bootstrap detection ───────────────────────────────────────────────────
    // A candle is "live" when its closeTime is within 2× the timeframe of now.
    // Suppress cross alerts until bootstrap is complete.
    if (this.bootstrapping.get(timeframe)) {
      if (Date.now() - candle.closeTime <= timeframeMs(timeframe) * 2) {
        this.bootstrapping.set(timeframe, false);
        logger.info(`[AssetEngine] ${this.symbol} ${timeframe} bootstrap done — live candles active`);
      }
    }

    // ── EMA indicator update ──────────────────────────────────────────────────
    const ema    = this.emas.get(timeframe)!;
    const result = ema.update(candle.close);
    if (!result) return; // still accumulating cold-start buffer

    try {
      await setEmaState(this.symbol, timeframe, result.fast, result.slow);
    } catch (err) {
      logger.warn(
        `[AssetEngine] ${this.symbol} ${timeframe} Redis persist failed:`,
        err instanceof Error ? err.message : err,
      );
    }

    // ── Cross detection ───────────────────────────────────────────────────────
    const prev = this.prevRelations.get(timeframe) ?? null;
    if (!prev) {
      // First result — record relation, no cross possible yet
      this.prevRelations.set(timeframe, result.relation);
      return;
    }

    const crossType = detectCross(prev, result.relation);
    if (result.relation !== 'equal') {
      this.prevRelations.set(timeframe, result.relation);
    }

    if (!crossType)                                   return;
    if (this.bootstrapping.get(timeframe) === true)   return; // suppress historical crosses

    // ── Signal dispatch ───────────────────────────────────────────────────────
    const signal = composeCrossSignal(
      this.symbol, timeframe, crossType,
      candle.openTime, candle.closeTime,
      candle.close, result.fast, result.slow,
    );

    logger.info(`[AssetEngine] ${this.symbol} ${timeframe} cross detected: ${signal.eventKey}`);

    let isNew: boolean;
    try {
      isNew = await markEventIfNew(signal.eventKey);
    } catch {
      isNew = true; // Redis down — assume new, don't suppress
    }
    if (!isNew) {
      logger.warn(`[AssetEngine] ${this.symbol} ${timeframe} duplicate skipped: ${signal.eventKey}`);
      return;
    }

    appStatus.lastSignalKey = signal.eventKey;
    status.lastSignalKey    = signal.eventKey;

    try {
      await dispatchAlert(signal, rule.emaFast, rule.emaSlow);
    } catch (err) {
      logger.error(`[AssetEngine] ${this.symbol} ${timeframe} alert dispatch failed:`, err);
    }
  }
}
