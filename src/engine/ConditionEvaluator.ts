import { Indicator, IndicatorValue } from './indicators/IndicatorBase';

export interface ConditionOperand {
  indicator?: string;           // indicator type key, e.g. 'ema:fast=9,slow=21'
  output?:    string;           // which output field to read, e.g. 'fast', 'slow', 'macd'
  value?:     number;           // static value for above_level / below_level
}

export interface ScreenerCondition {
  condition_type:  string;        // 'cross_above' | 'cross_below' | 'above_level' | 'below_level' | 'above_indicator' | 'below_indicator'
  left_operand:    ConditionOperand;
  right_operand:   ConditionOperand;
  logic_operator:  'AND' | 'OR';
}

/**
 * Evaluates screener conditions against current indicator values.
 *
 * Condition types:
 *   cross_above     — left crossed above right (prev: left ≤ right, curr: left > right)
 *   cross_below     — left crossed below right (prev: left ≥ right, curr: left < right)
 *   above_level     — left > right.value (static threshold)
 *   below_level     — left < right.value
 *   above_indicator — left > right indicator output
 *   below_indicator — left < right indicator output
 *
 * Logic: conditions are evaluated in order.
 *   - 'AND' conditions: ALL must be true
 *   - 'OR'  conditions: ANY group must be true
 *
 * The indicators map key must match IndicatorRegistry.key(type, params).
 */
export class ConditionEvaluator {
  evaluate(
    conditions: ScreenerCondition[],
    indicators: Map<string, Indicator>,
  ): boolean {
    if (conditions.length === 0) return false;

    // Split into AND/OR groups: evaluate each condition, combine with its logic_operator
    // Simple left-to-right evaluation: start with AND chain, OR resets
    let result = true;
    let hasOr  = false;

    for (let i = 0; i < conditions.length; i++) {
      const cond = conditions[i]!;
      const met  = this._evaluateOne(cond, indicators);

      if (i === 0) {
        result = met;
      } else if (cond.logic_operator === 'OR') {
        if (result) return true; // short-circuit: previous AND chain passed
        result = met;
        hasOr  = true;
      } else {
        result = result && met;
      }
    }

    // Suppress unused variable warning
    void hasOr;

    return result;
  }

  private _evaluateOne(cond: ScreenerCondition, indicators: Map<string, Indicator>): boolean {
    const leftCurr  = this._resolve(cond.left_operand,  indicators, 'current');
    const rightCurr = this._resolve(cond.right_operand, indicators, 'current');

    if (leftCurr === null || rightCurr === null) return false;

    switch (cond.condition_type) {
      case 'above_level':
      case 'above_indicator':
        return leftCurr > rightCurr;

      case 'below_level':
      case 'below_indicator':
        return leftCurr < rightCurr;

      case 'cross_above': {
        const leftPrev  = this._resolve(cond.left_operand,  indicators, 'prev');
        const rightPrev = this._resolve(cond.right_operand, indicators, 'prev');
        if (leftPrev === null || rightPrev === null) return false;
        return leftPrev <= rightPrev && leftCurr > rightCurr;
      }

      case 'cross_below': {
        const leftPrev  = this._resolve(cond.left_operand,  indicators, 'prev');
        const rightPrev = this._resolve(cond.right_operand, indicators, 'prev');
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
  ): number | null {
    // Static value operand (for above_level / below_level)
    if (operand.value !== undefined) return operand.value;

    if (!operand.indicator) return null;
    const ind = indicators.get(operand.indicator);
    if (!ind) return null;

    const val: IndicatorValue | null = which === 'current' ? ind.getValue() : ind.getPrevValue();
    if (val === null) return null;

    // Single number
    if (typeof val === 'number') return val;

    // Named output (e.g. 'fast', 'slow', 'macd', 'signal', 'upper', 'lower')
    const output = operand.output ?? Object.keys(val)[0];
    if (!output) return null;
    return (val as Record<string, number>)[output] ?? null;
  }
}
