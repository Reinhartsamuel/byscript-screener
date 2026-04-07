import { Indicator, IndicatorValue } from './indicators/IndicatorBase';
import { CandleInput } from './indicators/IndicatorBase';

export interface ConditionOperand {
  indicator?: string;   // indicator registry key, e.g. 'ema:length=9,source=close'
  output?:    string;   // which output field to read, e.g. 'k', 'd', 'macd'
  value?:     number;   // static numeric threshold
  ohlcv?:     string;   // 'open' | 'high' | 'low' | 'close' | 'volume'
}

export interface ScreenerCondition {
  condition_type: string;   // 'cross_above' | 'cross_below' | 'above_indicator' | 'below_indicator'
                             // | 'above_level' | 'below_level' | 'gt' | 'gte' | 'lt' | 'lte' | 'equal'
  left_operand:   ConditionOperand;
  right_operand:  ConditionOperand;
  logic_operator: 'AND' | 'OR';
}

/**
 * Evaluates screener conditions against current indicator values and the current candle.
 *
 * Condition types:
 *   cross_above     — left crossed above right this bar
 *   cross_below     — left crossed below right this bar
 *   above_level     — left > right.value (alias: gt)
 *   below_level     — left < right.value (alias: lt)
 *   above_indicator — left > right indicator output (alias: gt when right is indicator)
 *   below_indicator — left < right indicator output (alias: lt when right is indicator)
 *   gt              — left > right
 *   gte             — left >= right
 *   lt              — left < right
 *   lte             — left <= right
 *   equal           — left === right (within float epsilon)
 *
 * Logic: evaluated left-to-right with AND/OR as prefix on each condition (first condition is AND baseline).
 */
export class ConditionEvaluator {
  evaluate(
    conditions: ScreenerCondition[],
    indicators: Map<string, Indicator>,
    candle?: CandleInput,
  ): boolean {
    if (conditions.length === 0) return false;

    let result = true;

    for (let i = 0; i < conditions.length; i++) {
      const cond = conditions[i]!;
      const met  = this._evaluateOne(cond, indicators, candle);

      if (i === 0) {
        result = met;
      } else if (cond.logic_operator === 'OR') {
        if (result) return true; // short-circuit: previous AND chain passed
        result = met;
      } else {
        result = result && met;
      }
    }

    return result;
  }

  private _evaluateOne(
    cond:       ScreenerCondition,
    indicators: Map<string, Indicator>,
    candle?:    CandleInput,
  ): boolean {
    const leftCurr  = this._resolve(cond.left_operand,  indicators, 'current', candle);
    const rightCurr = this._resolve(cond.right_operand, indicators, 'current', candle);

    if (leftCurr === null || rightCurr === null) return false;

    switch (cond.condition_type) {
      case 'above_level':
      case 'above_indicator':
      case 'gt':
        return leftCurr > rightCurr;

      case 'gte':
        return leftCurr >= rightCurr;

      case 'below_level':
      case 'below_indicator':
      case 'lt':
        return leftCurr < rightCurr;

      case 'lte':
        return leftCurr <= rightCurr;

      case 'equal':
        return Math.abs(leftCurr - rightCurr) < 1e-10;

      case 'cross_above': {
        const leftPrev  = this._resolve(cond.left_operand,  indicators, 'prev', candle);
        const rightPrev = this._resolve(cond.right_operand, indicators, 'prev', candle);
        if (leftPrev === null || rightPrev === null) return false;
        return leftPrev <= rightPrev && leftCurr > rightCurr;
      }

      case 'cross_below': {
        const leftPrev  = this._resolve(cond.left_operand,  indicators, 'prev', candle);
        const rightPrev = this._resolve(cond.right_operand, indicators, 'prev', candle);
        if (leftPrev === null || rightPrev === null) return false;
        return leftPrev >= rightPrev && leftCurr < rightCurr;
      }

      default:
        return false;
    }
  }

  private _resolve(
    operand:    ConditionOperand,
    indicators: Map<string, Indicator>,
    which:      'current' | 'prev',
    candle?:    CandleInput,
  ): number | null {
    // Static value
    if (operand.value !== undefined) return operand.value;

    // OHLCV field from current candle (only available for 'current')
    if (operand.ohlcv !== undefined) {
      if (!candle || which === 'prev') return null;
      const field = operand.ohlcv as keyof CandleInput;
      const v = candle[field];
      return typeof v === 'number' ? v : null;
    }

    // Indicator output
    if (!operand.indicator) return null;
    const ind = indicators.get(operand.indicator);
    if (!ind) return null;

    const val: IndicatorValue | null = which === 'current' ? ind.getValue() : ind.getPrevValue();
    if (val === null) return null;

    if (typeof val === 'number') return val;

    const output = operand.output ?? Object.keys(val)[0];
    if (!output) return null;
    return (val as Record<string, number>)[output] ?? null;
  }
}
