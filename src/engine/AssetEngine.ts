import { Candle } from '../feed/types';
import { CandleBuffer, timeframeMs } from './CandleBuffer';
import { CandleInput, Indicator } from './indicators/IndicatorBase';
import { EmaIndicator } from './EmaIndicator';
import { IndicatorRegistry } from './indicators/IndicatorRegistry';
import { ConditionEvaluator, ScreenerCondition } from './ConditionEvaluator';
import { fetchCandles } from '../persistence/repositories/candleRepo';
import { markEventIfNew } from '../persistence/redis';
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
  id:                   number;
  timeframe:            string;
  name:                 string | null;
  user_id:              number;
  notifications_enabled: boolean;
  show_indicators:      boolean;
  show_ohlcv:           boolean;
  show_conditions:      boolean;
  custom_message:       string | null;
  indicators:           Map<string, Indicator>;
  conditions:           ScreenerCondition[];
  bootstrapping:        boolean;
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

      // Instantiate and seed each indicator
      for (const row of indRows) {
        try {
          const params = row.params as Record<string, number | string>;
          const ind    = IndicatorRegistry.create(row.indicator_type, params);
          const key    = IndicatorRegistry.key(row.indicator_type, params);

          // Seed from DB historical candles
          try {
            const candles = await fetchCandles(this.symbol, cfg.timeframe, ind.warmupPeriod() + 50);
            const seeded  = ind.seed(candles);
            if (!seeded) {
              logger.warn(`[AssetEngine] ${this.symbol} ${cfg.timeframe} not enough data to seed ${row.indicator_type}`);
            }
          } catch (e) {
            logger.warn(`[AssetEngine] ${this.symbol} ${cfg.timeframe} seed failed for ${row.indicator_type}:`, e instanceof Error ? e.message : e);
          }

          indicatorMap.set(key, ind);
        } catch (e) {
          logger.warn(`[AssetEngine] ${this.symbol} unknown indicator type '${row.indicator_type}':`, e instanceof Error ? e.message : e);
        }
      }

      // Map condition operands — indicator registry key is stored directly in JSONB
      const mapOperand = (op: { indicator?: string; output?: string; value?: number; ohlcv?: string }) => {
        const res: { indicator?: string; output?: string; value?: number; ohlcv?: string } = {};
        if (op.value !== undefined) res.value = op.value;
        if (op.ohlcv)               res.ohlcv = op.ohlcv;
        if (op.indicator)           { res.indicator = op.indicator; if (op.output) res.output = op.output; }
        return res;
      };

      const conditions: ScreenerCondition[] = condRows.map((row) => ({
        condition_type: row.condition_type,
        left_operand:   mapOperand(row.left_operand),
        right_operand:  mapOperand(row.right_operand),
        logic_operator: row.logic_operator,
      }));

      result.push({
        id:                   cfg.id,
        timeframe:            cfg.timeframe,
        name:                 cfg.name,
        user_id:              cfg.user_id,
        notifications_enabled: cfg.notifications_enabled ?? true,
        show_indicators:      cfg.show_indicators ?? true,
        show_ohlcv:           cfg.show_ohlcv ?? true,
        show_conditions:      cfg.show_conditions ?? true,
        custom_message:       cfg.custom_message ?? null,
        indicators:           indicatorMap,
        conditions,
        bootstrapping:        true,
      });
    }

    return result;
  }

  // ─── Build from scan_config defaults ────────────────────────────────────────

  private async _buildFromDefaults(): Promise<RuntimeScreener[]> {
    // scan_config.json fallback — no active screener configs in DB.
    // Creates a default EMA(9) screener for each timeframe rule.
    // No cross detection — just seeds indicators so pipeline stays warm.
    const result: RuntimeScreener[] = [];

    for (const rule of this.fallbackRules) {
      const ema    = new EmaIndicator({ length: rule.emaFast, source: 'close' });
      const key    = IndicatorRegistry.key('ema', { length: rule.emaFast, source: 'close' });
      const indMap = new Map<string, Indicator>([[key, ema]]);

      try {
        const candles = await fetchCandles(this.symbol, rule.timeframe, ema.warmupPeriod() + 50);
        ema.seed(candles);
        logger.info(`[AssetEngine] ${this.symbol} ${rule.timeframe} EMA(${rule.emaFast}) seeded from DB`);
      } catch (err) {
        logger.warn(`[AssetEngine] ${this.symbol} ${rule.timeframe} seed error:`,
          err instanceof Error ? err.message : err);
      }

      result.push({
        id:                   0,
        timeframe:            rule.timeframe,
        name:                 null,
        user_id:              0,
        notifications_enabled: true,
        show_indicators:      true,
        show_ohlcv:           true,
        show_conditions:      true,
        custom_message:       null,
        indicators:           indMap,
        conditions:           [],
        bootstrapping:        true,
      });
    }

    return result;
  }

  // ─── Pipeline ─────────────────────────────────────────────────────────────────

  private async _processPipeline(screener: RuntimeScreener, candle: Candle): Promise<void> {
    appStatus.wsConnected = true;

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

    if (screener.bootstrapping) return;

    // Config-file fallback screeners have no conditions — keep indicators warm only.
    if (screener.id === 0) return;

    // Evaluate all conditions together
    if (!this.evaluator.evaluate(screener.conditions, screener.indicators, candleInput)) {
      return;
    }

    logger.info(`[AssetEngine] ${this.symbol} ${screener.timeframe} conditions triggered`);

    // Collect indicator values
    const indicatorValues: Record<string, number | Record<string, number>> = {};
    for (const [key, ind] of screener.indicators) {
      const val = ind.getValue();
      if (val !== null) {
        indicatorValues[key] = val as number | Record<string, number>;
      }
    }

    // Collect OHLCV fields used in conditions
    const usedOhlcv = new Set<string>();
    for (const cond of screener.conditions) {
      const lo = cond.left_operand as { ohlcv?: string };
      const ro = cond.right_operand as { ohlcv?: string };
      if (lo.ohlcv) usedOhlcv.add(lo.ohlcv);
      if (ro.ohlcv) usedOhlcv.add(ro.ohlcv);
    }

    const eventKey = `signal:${screener.id}:${this.symbol}:${screener.timeframe}:${candle.closeTime}`;
    let isNew = true;
    try { isNew = await markEventIfNew(eventKey); } catch { isNew = true; }
    if (!isNew) {
      logger.warn(`[AssetEngine] Duplicate signal skipped: ${eventKey}`);
      return;
    }

    try {
      await dispatchAlert({
        screenerId:           screener.id,
        screenerName:         screener.name ?? `${this.symbol} ${screener.timeframe}`,
        symbol:               this.symbol,
        timeframe:            screener.timeframe,
        candleOpenTime:       candle.openTime,
        candleCloseTime:      candle.closeTime,
        price:                candle.close,
        indicatorValues,
        ohlcvValues: {
          open:   candle.open,
          high:   candle.high,
          low:    candle.low,
          close:  candle.close,
          volume: candle.volume,
        },
        usedOhlcv,
        conditions:           screener.conditions,
        notificationsEnabled: screener.notifications_enabled,
        showIndicators:       screener.show_indicators,
        showOhlcv:            screener.show_ohlcv,
        showConditions:       screener.show_conditions,
        customMessage:        screener.custom_message,
        userId:               screener.user_id,
      });
    } catch (err) {
      logger.error(`[AssetEngine] ${this.symbol} ${screener.timeframe} dispatch failed:`, err);
    }
  }
}
