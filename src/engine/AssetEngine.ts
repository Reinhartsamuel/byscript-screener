import { Candle } from '../feed/types';
import { CandleBuffer, timeframeMs } from './CandleBuffer';
import { CandleInput } from './indicators/IndicatorBase';
import { EmaIndicator } from './EmaIndicator';
import { Indicator } from './indicators/IndicatorBase';
import { IndicatorRegistry } from './indicators/IndicatorRegistry';
import { ConditionEvaluator, ScreenerCondition } from './ConditionEvaluator';
import { composeCrossSignal } from '../detector/crossDetector';
import { fetchCandles } from '../persistence/repositories/candleRepo';
import { markEventIfNew, getEmaState, setEmaState } from '../persistence/redis';
import { dispatchAlert } from '../dispatcher/alertDispatcher';
import { loadScreenersForSymbol, LoadedScreener } from '../persistence/repositories/screenerV2Repo';
import { appStatus } from '../server/app';
import { logger } from '../utils/logger';

export interface TimeframeRule {
  timeframe: string;
  emaFast:   number;
  emaSlow:   number;
}

// Internal representation of a fully-loaded screener
interface RuntimeScreener {
  id:           number;           // screener_configs.id (0 for config-file defaults)
  timeframe:    string;
  indicators:   Map<string, Indicator>;  // key = IndicatorRegistry.key(type, params)
  conditions:   ScreenerCondition[];
  emaFast:      number;  // from EMA indicator params (for signal dispatch compat)
  emaSlow:      number;
  bootstrapping: boolean;
}

/**
 * AssetEngine — one instance per symbol.
 *
 * Pipeline:
 *   BinanceMultiFeed (1h WS)  →  onCandle()
 *       ↓
 *   CandleBuffer  →  pass-through 1h candles
 *       ↓ per completed TF candle
 *   For each matching RuntimeScreener:
 *     IndicatorRegistry.update()  →  ConditionEvaluator.evaluate()
 *       ↓ if triggered
 *     dispatchAlert()
 *
 * Startup priority:
 *   1. Load screeners from DB (new multi-indicator schema)
 *   2. Fall back to scan_config.json EMA defaults if DB empty/unavailable
 */
export class AssetEngine {
  readonly symbol: string;

  private buffer!:   CandleBuffer;
  private screeners: RuntimeScreener[] = [];
  private readonly evaluator = new ConditionEvaluator();
  private readonly fallbackRules: TimeframeRule[];
  private stopped = false;

  constructor(symbol: string, fallbackRules: TimeframeRule[]) {
    this.symbol        = symbol;
    this.fallbackRules = fallbackRules;
  }

  // ─── Lifecycle ───────────────────────────────────────────────────────────────

  async start(): Promise<void> {
    logger.info(`[AssetEngine] Starting ${this.symbol}`);

    // 1. Try loading screeners from new DB schema
    let loaded: LoadedScreener[] = [];
    try {
      loaded = await loadScreenersForSymbol(this.symbol);
    } catch (err) {
      logger.warn(`[AssetEngine] ${this.symbol} DB load failed:`, err instanceof Error ? err.message : err);
    }

    if (loaded.length > 0) {
      logger.info(`[AssetEngine] ${this.symbol} loaded ${loaded.length} screener(s) from DB`);
      this.screeners = await this._buildFromDb(loaded);
    } else {
      // 2. Fall back to scan_config.json EMA defaults
      logger.info(`[AssetEngine] ${this.symbol} no DB screeners — using config-file EMA defaults`);
      this.screeners = await this._buildFromDefaults();
    }

    const timeframes = [...new Set(this.screeners.map((s) => s.timeframe))];
    this.buffer = new CandleBuffer(this.symbol, timeframes);

    logger.info(
      `[AssetEngine] ${this.symbol} ready — ` +
      `${this.screeners.length} screener(s), timeframe: ${timeframes.join(', ')} (1h WS pass-through)`,
    );
  }

  stop(): void {
    this.stopped = true;
    for (const s of this.screeners) {
      const status = appStatus.scannerStatus[`${this.symbol}:${s.timeframe}`];
      if (status) status.wsConnected = false;
    }
  }

  // ─── Main entry ──────────────────────────────────────────────────────────────

  async onCandle(candle: Candle): Promise<void> {
    if (this.stopped) return;
    appStatus.wsConnected = true;

    const completed = this.buffer.add(candle);
    for (const [tf, tfCandle] of completed) {
      const matching = this.screeners.filter((s) => s.timeframe === tf);
      for (const screener of matching) {
        await this._processPipeline(screener, tfCandle);
      }
    }
  }

  // ─── Build from DB ────────────────────────────────────────────────────────────

  private async _buildFromDb(loaded: LoadedScreener[]): Promise<RuntimeScreener[]> {
    const result: RuntimeScreener[] = [];

    for (const { config: cfg, indicators: indRows, conditions: condRows } of loaded) {
      const indicatorMap = new Map<string, Indicator>();

      // Find EMA params for signal dispatch compat
      let emaFast = 9, emaSlow = 21;
      const emaRow = indRows.find((r) => r.indicator_type === 'ema');
      if (emaRow) {
        emaFast = (emaRow.params as Record<string, number>)['length'] ?? 9;
        emaSlow = (emaRow.params as Record<string, number>)['length'] ?? 21;
      }

      // Instantiate and seed each indicator
      for (const row of indRows) {
        try {
          const params = row.params as Record<string, number | string>;
          const ind    = IndicatorRegistry.create(row.indicator_type, params);
          const key    = IndicatorRegistry.key(row.indicator_type, params);

          // Seed from DB historical candles
          try {
            const closes = await fetchCandles(this.symbol, cfg.timeframe, ind.warmupPeriod() + 50);
            const seeded = ind.seed(closes);
            if (!seeded && row.indicator_type === 'ema' && ind instanceof EmaIndicator) {
              // Try Redis fallback for EMA
              const cached = await getEmaState(this.symbol, cfg.timeframe);
              if (cached) ind.restore(cached.fast);
            }
          } catch (e) {
            logger.warn(`[AssetEngine] ${this.symbol} ${cfg.timeframe} seed failed for ${row.indicator_type}:`, e instanceof Error ? e.message : e);
          }

          indicatorMap.set(key, ind);
        } catch (e) {
          logger.warn(`[AssetEngine] ${this.symbol} unknown indicator type '${row.indicator_type}':`, e instanceof Error ? e.message : e);
        }
      }

      // Map condition operands to indicator keys
      const conditions: ScreenerCondition[] = condRows.map((row) => {
        const mapOperand = (op: typeof row.left_operand) => {
          if (op.value !== undefined) return { value: op.value };
          if (op.indicator && op.params) {
            return {
              indicator: IndicatorRegistry.key(op.indicator, op.params as Record<string, number | string>),
              output:    op.output,
            };
          }
          return {};
        };
        return {
          condition_type: row.condition_type,
          left_operand:   mapOperand(row.left_operand),
          right_operand:  mapOperand(row.right_operand),
          logic_operator: row.logic_operator,
        };
      });

      result.push({
        id:           cfg.id,
        timeframe:    cfg.timeframe,
        indicators:   indicatorMap,
        conditions,
        emaFast,
        emaSlow,
        bootstrapping: true,
      });
    }

    return result;
  }

  // ─── Build from scan_config defaults ────────────────────────────────────────

  private async _buildFromDefaults(): Promise<RuntimeScreener[]> {
    const result: RuntimeScreener[] = [];

    for (const rule of this.fallbackRules) {
      const emaFastKey = IndicatorRegistry.key('ema', { length: rule.emaFast, source: 'close' });
      const emaSlowKey = IndicatorRegistry.key('ema', { length: rule.emaSlow, source: 'close' });
      const emaFastInd = new EmaIndicator({ length: rule.emaFast });
      const emaSlowInd = new EmaIndicator({ length: rule.emaSlow });
      const indMap     = new Map<string, Indicator>([
        [emaFastKey, emaFastInd],
        [emaSlowKey, emaSlowInd],
      ]);

      // Seed EMA: DB → Redis → cold-start
      for (const [, ind] of indMap) {
        const emaInd = ind as EmaIndicator;
        try {
          const closes = await fetchCandles(this.symbol, rule.timeframe, emaInd.warmupPeriod() + 50);
          if (!emaInd.seed(closes)) {
            const cached = await getEmaState(this.symbol, rule.timeframe);
            if (cached) emaInd.restore(cached.fast);
          } else {
            logger.info(`[AssetEngine] ${this.symbol} ${rule.timeframe} EMA(${emaInd.params['length']}) seeded from DB`);
          }
        } catch (err) {
          logger.warn(`[AssetEngine] ${this.symbol} ${rule.timeframe} seed error:`, err instanceof Error ? err.message : err);
        }
      }

      result.push({
        id:           0,
        timeframe:    rule.timeframe,
        indicators:   indMap,
        conditions:   [],  // Default screeners use EmaIndicator directly
        emaFast:      rule.emaFast,
        emaSlow:      rule.emaSlow,
        bootstrapping: true,
      });
    }

    return result;
  }

  // ─── Pipeline ─────────────────────────────────────────────────────────────────

  private async _processPipeline(screener: RuntimeScreener, candle: Candle): Promise<void> {
    const pk = `${this.symbol}:${screener.timeframe}`;

    // Status update
    if (!appStatus.scannerStatus[pk]) {
      appStatus.scannerStatus[pk] = {
        wsConnected:         false,
        lastCandleCloseTime: null,
        lastSignalKey:       null,
        emaFast:             screener.emaFast,
        emaSlow:             screener.emaSlow,
      };
    }
    const status = appStatus.scannerStatus[pk]!;
    status.wsConnected         = true;
    status.lastCandleCloseTime = candle.closeTime;

    const candleInput: CandleInput = {
      openTime: candle.openTime,
      open:     candle.open,
      high:     candle.high,
      low:      candle.low,
      close:    candle.close,
      volume:   candle.volume,
    };

    // Bootstrap detection
    if (screener.bootstrapping) {
      if (Date.now() - candle.closeTime <= timeframeMs(screener.timeframe) * 2) {
        screener.bootstrapping = false;
        logger.info(`[AssetEngine] ${this.symbol} ${screener.timeframe} bootstrap done`);
      }
    }

    // Update all indicators
    let anyResult = false;
    for (const [, ind] of screener.indicators) {
      const r = ind.update(candleInput);
      if (r !== null) anyResult = true;
    }
    if (!anyResult) return; // indicators not ready

    // Persist EMA state to Redis
    for (const [, ind] of screener.indicators) {
      if (ind instanceof EmaIndicator && ind.isReady) {
        setEmaState(this.symbol, screener.timeframe, ind.value!, ind.value!).catch(() => {});
      }
    }

    if (screener.bootstrapping) return;

    // Determine signal type
    let signalType: 'bullish_cross' | 'bearish_cross' | null = null;

    if (screener.id === 0) {
      // Default config-file EMA screener: compare fast vs slow EMA
      const emaFastKey = IndicatorRegistry.key('ema', { length: screener.emaFast, source: 'close' });
      const emaSlowKey = IndicatorRegistry.key('ema', { length: screener.emaSlow, source: 'close' });
      const emaFastInd = screener.indicators.get(emaFastKey) as EmaIndicator | undefined;
      const emaSlowInd = screener.indicators.get(emaSlowKey) as EmaIndicator | undefined;
      if (!emaFastInd?.isReady || !emaSlowInd?.isReady) return;
      const fv = emaFastInd.value!,  fp = emaFastInd.prevValue;
      const sv = emaSlowInd.value!,  sp = emaSlowInd.prevValue;
      if (fp === null || sp === null) return;
      if (fp <= sp && fv > sv) signalType = 'bullish_cross';
      else if (fp >= sp && fv < sv) signalType = 'bearish_cross';
      else return;
    } else {
      // DB screener: use ConditionEvaluator
      const bullishConditions = screener.conditions.filter(
        (c) => c.condition_type === 'cross_above' || c.condition_type === 'above_indicator' || c.condition_type === 'above_level',
      );
      const bearishConditions = screener.conditions.filter(
        (c) => c.condition_type === 'cross_below' || c.condition_type === 'below_indicator' || c.condition_type === 'below_level',
      );

      if (bullishConditions.length > 0 && this.evaluator.evaluate(bullishConditions, screener.indicators)) {
        signalType = 'bullish_cross';
      } else if (bearishConditions.length > 0 && this.evaluator.evaluate(bearishConditions, screener.indicators)) {
        signalType = 'bearish_cross';
      } else {
        return;
      }
    }

    if (!signalType) return;

    // Signal dispatch
    const emaFastKey = IndicatorRegistry.key('ema', { length: screener.emaFast, source: 'close' });
    const emaSlowKey = IndicatorRegistry.key('ema', { length: screener.emaSlow, source: 'close' });
    const emaFastInd = screener.indicators.get(emaFastKey) as EmaIndicator | undefined;
    const emaSlowInd = screener.indicators.get(emaSlowKey) as EmaIndicator | undefined;

    const signal = composeCrossSignal(
      this.symbol, screener.timeframe, signalType,
      candle.openTime, candle.closeTime,
      candle.close, emaFastInd?.value ?? 0, emaSlowInd?.value ?? 0,
    );

    logger.info(`[AssetEngine] ${this.symbol} ${screener.timeframe} signal: ${signal.eventKey}`);

    let isNew: boolean;
    try { isNew = await markEventIfNew(signal.eventKey); } catch { isNew = true; }
    if (!isNew) {
      logger.warn(`[AssetEngine] duplicate skipped: ${signal.eventKey}`);
      return;
    }

    appStatus.lastSignalKey = signal.eventKey;
    status.lastSignalKey    = signal.eventKey;

    try {
      await dispatchAlert(signal, screener.emaFast, screener.emaSlow);
    } catch (err) {
      logger.error(`[AssetEngine] ${this.symbol} ${screener.timeframe} dispatch failed:`, err);
    }
  }
}
