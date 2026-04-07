'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';
import { Input, Select } from './ui/Input';
import { createScreener, updateScreener, type Screener, type CreateScreenerPayload } from '@/lib/api';

// ─── Types ────────────────────────────────────────────────────────────────────

interface InputDef {
  key:      string;
  label:    string;
  type:     'int' | 'float' | 'source' | 'select';
  default:  number | string;
  min?:     number;
  max?:     number;
  options?: string[];
}

interface IndicatorDef {
  type:    string;
  label:   string;
  inputs:  InputDef[];
  outputs: string[];
}

/** An indicator row in the builder — type + its current param values. */
interface IndicatorRow {
  id:     string;           // local UI id (crypto uuid or index-based)
  type:   string;
  params: Record<string, string>;   // string for input binding; cast to number on submit
}

type OperandType = 'indicator' | 'ohlcv' | 'value';

interface ConditionOperand {
  type:       OperandType;
  indicator?: string;       // IndicatorRow.id (local)
  output?:    string;
  ohlcv?:     string;
  value?:     string;       // string for input binding
}

interface ConditionRow {
  id:             string;
  condition_type: string;
  left:           ConditionOperand;
  right:          ConditionOperand;
  logic_operator: 'AND' | 'OR';
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ASSETS = [
  { value: 'BTCUSDT', label: 'BTC/USDT — Bitcoin' },
  { value: 'ETHUSDT', label: 'ETH/USDT — Ethereum' },
  { value: 'SOLUSDT', label: 'SOL/USDT — Solana' },
];

const TIMEFRAMES = ['1h', '4h', '1d', '1w'];

const CONDITION_TYPES = [
  { value: 'cross_above',     label: 'Cross Above' },
  { value: 'cross_below',     label: 'Cross Below' },
  { value: 'gt',              label: '>' },
  { value: 'gte',             label: '>=' },
  { value: 'lt',              label: '<' },
  { value: 'lte',             label: '<=' },
  { value: 'equal',           label: '==' },
  { value: 'above_indicator', label: 'Above Indicator' },
  { value: 'below_indicator', label: 'Below Indicator' },
  { value: 'above_level',     label: 'Above Level' },
  { value: 'below_level',     label: 'Below Level' },
];

const OHLCV_OPTIONS = ['open', 'high', 'low', 'close', 'volume'];

function uid(): string {
  return Math.random().toString(36).slice(2, 9);
}

function defaultParams(def: IndicatorDef): Record<string, string> {
  const p: Record<string, string> = {};
  for (const inp of def.inputs) {
    p[inp.key] = String(inp.default);
  }
  return p;
}

/** Build a display label for an indicator row, e.g. "EMA (9, close)". */
function indLabel(row: IndicatorRow, defs: IndicatorDef[]): string {
  const def = defs.find((d) => d.type === row.type);
  if (!def) return row.type.toUpperCase();
  const paramStr = def.inputs
    .filter((i) => i.type !== 'source')
    .map((i) => row.params[i.key] ?? i.default)
    .join(', ');
  const src = row.params['source'];
  return `${def.label} (${paramStr}${src && src !== 'close' ? `, ${src}` : ''})`;
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function OperandEditor({
  operand,
  onChange,
  indicators,
  defs,
  label,
}: {
  operand:    ConditionOperand;
  onChange:   (o: ConditionOperand) => void;
  indicators: IndicatorRow[];
  defs:       IndicatorDef[];
  label:      string;
}) {
  const selectedInd = indicators.find((i) => i.id === operand.indicator);
  const selectedDef = selectedInd ? defs.find((d) => d.type === selectedInd.type) : undefined;
  const outputs = selectedDef?.outputs ?? [];

  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-[10px] text-[var(--text-muted)] uppercase tracking-wide">{label}</label>
      <div className="flex gap-1.5">
        {/* Type selector */}
        <select
          value={operand.type}
          onChange={(e) => {
            const t = e.target.value as OperandType;
            onChange({ type: t, indicator: undefined, output: undefined, ohlcv: 'close', value: '0' });
          }}
          className="text-xs bg-[var(--surface-2)] border border-[var(--border)] rounded-lg px-2 py-1.5 text-[var(--text)] w-28 shrink-0"
        >
          <option value="indicator">Indicator</option>
          <option value="ohlcv">OHLCV</option>
          <option value="value">Value</option>
        </select>

        {/* Conditional fields */}
        {operand.type === 'indicator' && (
          <>
            <select
              value={operand.indicator ?? ''}
              onChange={(e) => onChange({ ...operand, indicator: e.target.value, output: undefined })}
              className="text-xs bg-[var(--surface-2)] border border-[var(--border)] rounded-lg px-2 py-1.5 text-[var(--text)] flex-1 min-w-0"
            >
              <option value="">— choose indicator —</option>
              {indicators.map((ind) => (
                <option key={ind.id} value={ind.id}>{indLabel(ind, defs)}</option>
              ))}
            </select>
            {outputs.length > 1 && (
              <select
                value={operand.output ?? outputs[0]}
                onChange={(e) => onChange({ ...operand, output: e.target.value })}
                className="text-xs bg-[var(--surface-2)] border border-[var(--border)] rounded-lg px-2 py-1.5 text-[var(--text)] w-24 shrink-0"
              >
                {outputs.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            )}
          </>
        )}

        {operand.type === 'ohlcv' && (
          <select
            value={operand.ohlcv ?? 'close'}
            onChange={(e) => onChange({ ...operand, ohlcv: e.target.value })}
            className="text-xs bg-[var(--surface-2)] border border-[var(--border)] rounded-lg px-2 py-1.5 text-[var(--text)] flex-1"
          >
            {OHLCV_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        )}

        {operand.type === 'value' && (
          <input
            type="number"
            value={operand.value ?? '0'}
            onChange={(e) => onChange({ ...operand, value: e.target.value })}
            className="text-xs bg-[var(--surface-2)] border border-[var(--border)] rounded-lg px-2 py-1.5 text-[var(--text)] flex-1"
          />
        )}
      </div>
    </div>
  );
}

// ─── Modal props ──────────────────────────────────────────────────────────────

interface ScreenerModalProps {
  open:         boolean;
  onClose:      () => void;
  initialData?: Screener;
  onCreated:    (s: Screener) => void;
  onUpdated:    (s: Screener) => void;
  nextId?:      number;
}

// ─── Main component ───────────────────────────────────────────────────────────

export function CreateScreenerModal({
  open,
  onClose,
  initialData,
  onCreated,
  onUpdated,
}: ScreenerModalProps) {
  const isEdit = Boolean(initialData);

  const [symbol,     setSymbol]     = useState('BTCUSDT');
  const [timeframe,  setTimeframe]  = useState('1h');
  const [name,       setName]       = useState('');
  const [loading,    setLoading]    = useState(false);
  const [apiError,   setApiError]   = useState('');
  const [defs,       setDefs]       = useState<IndicatorDef[]>([]);
  const [indicators, setIndicators] = useState<IndicatorRow[]>([]);
  const [conditions, setConditions] = useState<ConditionRow[]>([]);

  // ── Fetch indicator definitions once ────────────────────────────────────────
  useEffect(() => {
    fetch('/api/backend/admin-api/indicator-definitions')
      .then((r) => r.json())
      .then((data) => setDefs(data as IndicatorDef[]))
      .catch(() => {/* no-op */});
  }, []);

  // ── Default indicators when defs are ready and modal opens fresh ─────────────
  const buildDefaults = useCallback((defList: IndicatorDef[]) => {
    const emaDef = defList.find((d) => d.type === 'ema');
    if (!emaDef) return;

    const fastId = uid();
    const slowId = uid();
    const fastParams = { ...defaultParams(emaDef), length: '9' };
    const slowParams = { ...defaultParams(emaDef), length: '21' };

    setIndicators([
      { id: fastId, type: 'ema', params: fastParams },
      { id: slowId, type: 'ema', params: slowParams },
    ]);

    setConditions([{
      id:             uid(),
      condition_type: 'cross_above',
      left:           { type: 'indicator', indicator: fastId, output: 'value' },
      right:          { type: 'indicator', indicator: slowId, output: 'value' },
      logic_operator: 'AND',
    }]);
  }, []);

  // ── Sync state when modal opens ─────────────────────────────────────────────
  useEffect(() => {
    if (!open) return;
    setApiError('');

    if (isEdit && initialData) {
      setSymbol(initialData.symbol);
      setTimeframe(initialData.timeframe);
      setName(initialData.name ?? '');
      // Build indicator rows from initialData
      const indRows: IndicatorRow[] = initialData.indicators.map((ind, idx) => ({
        id:     String(idx),
        type:   ind.indicator_type,
        params: Object.fromEntries(Object.entries(ind.params).map(([k, v]) => [k, String(v)])),
      }));
      setIndicators(indRows);
      setConditions([]); // conditions shown as read-only in edit mode (name-only edit)
    } else {
      setSymbol('BTCUSDT');
      setTimeframe('1h');
      setName('');
      if (defs.length > 0) {
        buildDefaults(defs);
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // ── When defs load after modal is already open (create mode) ─────────────────
  useEffect(() => {
    if (open && !isEdit && defs.length > 0 && indicators.length === 0) {
      buildDefaults(defs);
    }
  }, [defs, open, isEdit, indicators.length, buildDefaults]);

  // ── Indicator management ────────────────────────────────────────────────────

  const addIndicator = (type: string) => {
    const def = defs.find((d) => d.type === type);
    if (!def) return;
    setIndicators((prev) => [...prev, { id: uid(), type, params: defaultParams(def) }]);
  };

  const removeIndicator = (id: string) => {
    setIndicators((prev) => prev.filter((i) => i.id !== id));
    // Remove conditions that reference this indicator
    setConditions((prev) => prev.filter(
      (c) => c.left.indicator !== id && c.right.indicator !== id,
    ));
  };

  const updateIndicatorParam = (id: string, key: string, val: string) => {
    setIndicators((prev) => prev.map((i) => i.id === id ? { ...i, params: { ...i.params, [key]: val } } : i));
  };

  // ── Condition management ─────────────────────────────────────────────────────

  const addCondition = () => {
    setConditions((prev) => [...prev, {
      id:             uid(),
      condition_type: 'cross_above',
      left:           { type: 'indicator', indicator: indicators[0]?.id },
      right:          { type: 'indicator', indicator: indicators[1]?.id ?? indicators[0]?.id },
      logic_operator: prev.length === 0 ? 'AND' : 'AND',
    }]);
  };

  const removeCondition = (id: string) => {
    setConditions((prev) => prev.filter((c) => c.id !== id));
  };

  const updateCondition = (id: string, patch: Partial<ConditionRow>) => {
    setConditions((prev) => prev.map((c) => c.id === id ? { ...c, ...patch } : c));
  };

  // ── Build and submit payload ─────────────────────────────────────────────────

  const buildPayload = (): CreateScreenerPayload | null => {
    if (indicators.length === 0) return null;

    // Build a local-id → registry-key map, deduplicating by type+params
    const indKeyMap = new Map<string, string>(); // localId → registry key

    const deduped = new Map<string, { type: string; params: Record<string, number | string>; display_order: number }>();
    indicators.forEach((ind, idx) => {
      const def = defs.find((d) => d.type === ind.type);
      if (!def) return;
      const parsedParams: Record<string, number | string> = {};
      for (const inp of def.inputs) {
        const raw = ind.params[inp.key] ?? String(inp.default);
        if (inp.type === 'int' || inp.type === 'float') {
          parsedParams[inp.key] = inp.type === 'int' ? parseInt(raw, 10) : parseFloat(raw);
        } else {
          parsedParams[inp.key] = raw;
        }
      }
      // Build registry key (sorted params)
      const sortedKey = ind.type + ':' + Object.entries(parsedParams)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `${k}=${v}`)
        .join(',');
      indKeyMap.set(ind.id, sortedKey);
      if (!deduped.has(sortedKey)) {
        deduped.set(sortedKey, { type: ind.type, params: parsedParams, display_order: idx });
      }
    });

    const indicatorPayload = Array.from(deduped.values());

    const conditionPayload = conditions.map((cond) => {
      const mapOperand = (op: ConditionOperand) => {
        if (op.type === 'value')   return { value: parseFloat(op.value ?? '0') };
        if (op.type === 'ohlcv')   return { ohlcv: op.ohlcv ?? 'close' };
        // indicator
        const regKey = indKeyMap.get(op.indicator ?? '');
        if (!regKey) return {};
        const indDef = defs.find((d) => d.type === indicators.find((i) => i.id === op.indicator)?.type);
        const resolvedOutput = (indDef?.outputs.length ?? 0) > 1
          ? (op.output ?? indDef?.outputs[0])
          : undefined;
        return { indicator: regKey, ...(resolvedOutput ? { output: resolvedOutput } : {}) };
      };

      return {
        condition_type: cond.condition_type,
        left_operand:   mapOperand(cond.left),
        right_operand:  mapOperand(cond.right),
        logic_operator: cond.logic_operator,
      };
    });

    const resolvedName = name.trim() || `${symbol.replace('USDT', '')} ${timeframe}`;

    return {
      name:       resolvedName,
      symbol,
      timeframe,
      indicators: indicatorPayload,
      conditions: conditionPayload,
    };
  };

  const handleSubmit = async () => {
    setApiError('');
    setLoading(true);

    try {
      if (isEdit && initialData) {
        const resolvedName = name.trim() || `${symbol.replace('USDT', '')} ${timeframe}`;
        const updated = await updateScreener(initialData.id, { name: resolvedName });
        onUpdated({ ...initialData, name: updated.name });
      } else {
        const payload = buildPayload();
        if (!payload) { setApiError('Add at least one indicator'); setLoading(false); return; }
        const created = await createScreener(payload);
        onCreated(created);
      }
      onClose();
    } catch (err: unknown) {
      setApiError(err instanceof Error ? err.message : 'Failed to save screener');
    } finally {
      setLoading(false);
    }
  };

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit Screener' : 'New Screener'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={loading}>Cancel</Button>
          <Button onClick={() => void handleSubmit()} loading={loading}>
            {isEdit ? 'Save Changes' : 'Create Screener'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">

        {/* ── Basic fields ── */}
        <Input
          label="Name (optional)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={`${symbol.replace('USDT', '')} ${timeframe}`}
          hint="Leave blank to auto-generate"
        />

        <div className="grid grid-cols-2 gap-3">
          <Select label="Asset" value={symbol} onChange={(e) => setSymbol(e.target.value)} disabled={isEdit}>
            {ASSETS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
          </Select>
          <Select label="Timeframe" value={timeframe} onChange={(e) => setTimeframe(e.target.value)} disabled={isEdit}>
            {TIMEFRAMES.map((tf) => <option key={tf} value={tf}>{tf}</option>)}
          </Select>
        </div>

        {/* ── Indicators ── */}
        {!isEdit && (
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-[var(--text)]">Indicators</span>
              {defs.length > 0 && (
                <select
                  defaultValue=""
                  onChange={(e) => { if (e.target.value) { addIndicator(e.target.value); e.target.value = ''; } }}
                  className="text-xs bg-[var(--surface-2)] border border-[var(--border)] rounded-lg px-2 py-1 text-[var(--text)]"
                >
                  <option value="">+ Add indicator</option>
                  {defs.map((d) => <option key={d.type} value={d.type}>{d.label}</option>)}
                </select>
              )}
            </div>

            <div className="space-y-2">
              {indicators.map((ind) => {
                const def = defs.find((d) => d.type === ind.type);
                return (
                  <div key={ind.id} className="bg-[var(--surface-2)] border border-[var(--border)] rounded-lg p-3">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-semibold text-indigo-400">
                        {def?.label ?? ind.type.toUpperCase()}
                      </span>
                      <button
                        onClick={() => removeIndicator(ind.id)}
                        className="text-[10px] text-red-400 hover:text-red-300 transition-colors"
                      >
                        remove
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {def?.inputs.map((inp) => {
                        if (inp.type === 'source' || inp.type === 'select') {
                          return (
                            <div key={inp.key}>
                              <label className="text-[10px] text-[var(--text-muted)] block mb-0.5">{inp.label}</label>
                              <select
                                value={ind.params[inp.key] ?? String(inp.default)}
                                onChange={(e) => updateIndicatorParam(ind.id, inp.key, e.target.value)}
                                className="w-full text-xs bg-[var(--surface)] border border-[var(--border)] rounded-md px-2 py-1 text-[var(--text)]"
                              >
                                {(inp.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
                              </select>
                            </div>
                          );
                        }
                        return (
                          <div key={inp.key}>
                            <label className="text-[10px] text-[var(--text-muted)] block mb-0.5">{inp.label}</label>
                            <input
                              type="number"
                              value={ind.params[inp.key] ?? String(inp.default)}
                              min={inp.min}
                              max={inp.max}
                              step={inp.type === 'float' ? 0.1 : 1}
                              onChange={(e) => updateIndicatorParam(ind.id, inp.key, e.target.value)}
                              className="w-full text-xs bg-[var(--surface)] border border-[var(--border)] rounded-md px-2 py-1 text-[var(--text)]"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              {indicators.length === 0 && (
                <p className="text-xs text-[var(--text-muted)] italic text-center py-2">
                  No indicators — add one above
                </p>
              )}
            </div>
          </div>
        )}

        {/* ── Conditions ── */}
        {!isEdit && (
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-[var(--text)]">Conditions</span>
              <button
                onClick={addCondition}
                className="text-xs text-indigo-400 hover:text-indigo-300 transition-colors"
              >
                + Add condition
              </button>
            </div>

            <div className="space-y-2">
              {conditions.map((cond, idx) => (
                <div key={cond.id} className="bg-[var(--surface-2)] border border-[var(--border)] rounded-lg p-3 space-y-2">
                  {/* Logic operator + remove */}
                  <div className="flex items-center justify-between">
                    {idx > 0 ? (
                      <button
                        onClick={() => updateCondition(cond.id, {
                          logic_operator: cond.logic_operator === 'AND' ? 'OR' : 'AND',
                        })}
                        className={[
                          'text-[10px] font-bold px-2 py-0.5 rounded-md border transition-colors',
                          cond.logic_operator === 'OR'
                            ? 'border-amber-500/50 text-amber-400 bg-amber-900/20'
                            : 'border-indigo-500/50 text-indigo-400 bg-indigo-900/20',
                        ].join(' ')}
                      >
                        {cond.logic_operator}
                      </button>
                    ) : (
                      <span className="text-[10px] text-[var(--text-muted)]">IF</span>
                    )}
                    <button
                      onClick={() => removeCondition(cond.id)}
                      className="text-[10px] text-red-400 hover:text-red-300 transition-colors"
                    >
                      remove
                    </button>
                  </div>

                  {/* Left operand */}
                  <OperandEditor
                    label="Left"
                    operand={cond.left}
                    onChange={(o) => updateCondition(cond.id, { left: o })}
                    indicators={indicators}
                    defs={defs}
                  />

                  {/* Operator */}
                  <div>
                    <label className="text-[10px] text-[var(--text-muted)] uppercase tracking-wide block mb-1">Operator</label>
                    <select
                      value={cond.condition_type}
                      onChange={(e) => updateCondition(cond.id, { condition_type: e.target.value })}
                      className="w-full text-xs bg-[var(--surface-2)] border border-[var(--border)] rounded-lg px-2 py-1.5 text-[var(--text)]"
                    >
                      {CONDITION_TYPES.map((ct) => (
                        <option key={ct.value} value={ct.value}>{ct.label}</option>
                      ))}
                    </select>
                  </div>

                  {/* Right operand */}
                  <OperandEditor
                    label="Right"
                    operand={cond.right}
                    onChange={(o) => updateCondition(cond.id, { right: o })}
                    indicators={indicators}
                    defs={defs}
                  />
                </div>
              ))}
              {conditions.length === 0 && (
                <p className="text-xs text-[var(--text-muted)] italic text-center py-2">
                  No conditions — screener will not fire
                </p>
              )}
            </div>
          </div>
        )}

        {/* ── Edit mode indicator summary ── */}
        {isEdit && initialData && (
          <div className="bg-[var(--surface-2)] border border-[var(--border)] rounded-lg p-3 text-xs text-[var(--text-muted)]">
            <p className="font-medium text-[var(--text)] mb-1">Indicators (read-only in edit mode)</p>
            {initialData.indicators.map((ind) => (
              <p key={ind.id}>
                {ind.indicator_type.toUpperCase()}{' '}
                {Object.entries(ind.params).map(([k, v]) => `${k}=${v}`).join(', ')}
              </p>
            ))}
          </div>
        )}

        {apiError && (
          <div className="bg-red-900/20 border border-red-800/40 rounded-lg px-3 py-2 text-sm text-red-400">
            {apiError}
          </div>
        )}
      </div>
    </Modal>
  );
}
