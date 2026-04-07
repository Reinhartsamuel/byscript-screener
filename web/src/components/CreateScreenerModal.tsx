'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  createScreener, updateScreener,
  type Screener, type CreateScreenerPayload,
} from '@/lib/api';

// ── Constants ─────────────────────────────────────────────────────────────────

const ASSETS = [
  { value: 'BTCUSDT', label: 'BTC/USDT' },
  { value: 'ETHUSDT', label: 'ETH/USDT' },
  { value: 'SOLUSDT', label: 'SOL/USDT' },
];
const TIMEFRAMES = ['1h', '4h', '1d', '1w'];

const INDICATOR_DEFS: Record<string, {
  label:   string;
  params:  Array<{ key: string; label: string; type: 'int' | 'float' | 'source'; default: string | number }>;
  outputs: string[];
}> = {
  ema:        { label: 'EMA',             params: [{ key: 'length', label: 'Length', type: 'int', default: 9 }, { key: 'source', label: 'Source', type: 'source', default: 'close' }], outputs: [] },
  sma:        { label: 'SMA',             params: [{ key: 'length', label: 'Length', type: 'int', default: 20 }, { key: 'source', label: 'Source', type: 'source', default: 'close' }], outputs: [] },
  rsi:        { label: 'RSI',             params: [{ key: 'length', label: 'Length', type: 'int', default: 14 }, { key: 'source', label: 'Source', type: 'source', default: 'close' }], outputs: [] },
  macd:       { label: 'MACD',            params: [{ key: 'fast', label: 'Fast', type: 'int', default: 12 }, { key: 'slow', label: 'Slow', type: 'int', default: 26 }, { key: 'signal', label: 'Signal', type: 'int', default: 9 }, { key: 'source', label: 'Source', type: 'source', default: 'close' }], outputs: ['macd', 'signal', 'histogram'] },
  bb:         { label: 'Bollinger Bands', params: [{ key: 'length', label: 'Length', type: 'int', default: 20 }, { key: 'stdDev', label: 'Std Dev', type: 'float', default: 2.0 }, { key: 'source', label: 'Source', type: 'source', default: 'close' }], outputs: ['upper', 'middle', 'lower'] },
  atr:        { label: 'ATR',             params: [{ key: 'length', label: 'Length', type: 'int', default: 14 }], outputs: [] },
  stochastic: { label: 'Stochastic',      params: [{ key: 'periodK', label: '%K', type: 'int', default: 14 }, { key: 'smoothK', label: 'Smooth K', type: 'int', default: 3 }, { key: 'periodD', label: '%D', type: 'int', default: 3 }], outputs: ['k', 'd'] },
};

const SOURCES = ['close', 'open', 'high', 'low', 'hl2', 'hlc3', 'ohlc4'];
const OHLCV_SOURCES = ['open', 'high', 'low', 'close', 'volume'];

const OPERATORS = [
  { value: 'cross_above', label: 'crossover'  },
  { value: 'cross_below', label: 'crossunder' },
  { value: 'gt',          label: '>'          },
  { value: 'gte',         label: '>='         },
  { value: 'lt',          label: '<'          },
  { value: 'lte',         label: '<='         },
  { value: 'equal',       label: '=='         },
];

// ── Types ─────────────────────────────────────────────────────────────────────

interface IndicatorRow {
  id:     string;
  type:   string;
  params: Record<string, string>;
}

interface OperandState {
  type:      'indicator' | 'ohlcv' | 'value';
  indId:     string;
  indOutput: string;
  ohlcv:     string;
  value:     string;
}

interface ConditionChip {
  id:            string;
  logicOperator: 'AND' | 'OR';
  left:          OperandState;
  operator:      string;
  right:         OperandState;
}

interface PendingCondition {
  logicOperator: 'AND' | 'OR';
  left:          OperandState;
  operator:      string;
  right:         OperandState;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function uid(): string { return Math.random().toString(36).slice(2, 9); }

function defaultOperand(indId = ''): OperandState {
  return { type: 'indicator', indId, indOutput: '', ohlcv: 'close', value: '0' };
}

function indicatorChipLabel(ind: IndicatorRow): string {
  const def = INDICATOR_DEFS[ind.type];
  if (!def) return ind.type.toUpperCase();
  const length = ind.params['length'] ?? ind.params['periodK'] ?? ind.params['fast'] ?? '';
  const slow   = ind.params['slow']   ?? '';
  const signal = ind.params['signal'] ?? '';
  if (ind.type === 'macd') return `MACD (${length}, ${slow}, ${signal})`;
  return length ? `${def.label} ${length}` : def.label;
}

function matchIndicatorId(indKey: string | undefined, indRows: IndicatorRow[]): string {
  if (!indKey) return '';
  for (const row of indRows) {
    const rowKey = row.type + ':' + Object.entries(row.params)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join(',');
    if (rowKey === indKey) return row.id;
  }
  return '';
}

function indicatorKey(ind: IndicatorRow): string {
  return ind.type + ':' + Object.entries(ind.params)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join(',');
}

function conditionChipLabel(cond: ConditionChip | PendingCondition, indicators: IndicatorRow[]): string {
  const operandLabel = (op: OperandState): string => {
    if (op.type === 'ohlcv') return op.ohlcv.toUpperCase();
    if (op.type === 'value') return op.value;
    const ind = indicators.find((i) => i.id === op.indId);
    if (!ind) return '?';
    const def = INDICATOR_DEFS[ind.type];
    const label = def?.label ?? ind.type.toUpperCase();
    const length = ind.params['length'] ?? ind.params['periodK'] ?? ind.params['fast'] ?? '';
    const base = length ? `${label}(${length})` : label;
    return op.indOutput ? `${base}·${op.indOutput}` : base;
  };
  const opLabel = OPERATORS.find((o) => o.value === cond.operator)?.label ?? cond.operator;
  return `${operandLabel(cond.left)} ${opLabel} ${operandLabel(cond.right)}`;
}

function buildConditionSummary(chips: ConditionChip[], indicators: IndicatorRow[]): string {
  if (chips.length === 0) return 'No conditions set yet.';
  const operandHuman = (op: OperandState): string => {
    if (op.type === 'ohlcv') return op.ohlcv.toUpperCase();
    if (op.type === 'value') return op.value;
    const ind = indicators.find((i) => i.id === op.indId);
    if (!ind) return '(not set)';
    const def = INDICATOR_DEFS[ind.type];
    const label = def?.label ?? ind.type.toUpperCase();
    const length = ind.params['length'] ?? ind.params['periodK'] ?? ind.params['fast'] ?? '';
    const base = length ? `${label}(${length})` : label;
    return op.indOutput ? `${base}·${op.indOutput}` : base;
  };
  const operatorHuman = (op: string): string => {
    switch (op) {
      case 'cross_above': return 'crosses above';
      case 'cross_below': return 'crosses below';
      case 'gt':    return 'is greater than';
      case 'gte':   return 'is greater than or equal to';
      case 'lt':    return 'is less than';
      case 'lte':   return 'is less than or equal to';
      case 'equal': return 'equals';
      default:      return op;
    }
  };
  return 'Alert triggers when:\n' + chips.map((chip, i) => {
    const prefix = i === 0 ? 'IF' : chip.logicOperator;
    return `${prefix} ${operandHuman(chip.left)} ${operatorHuman(chip.operator)} ${operandHuman(chip.right)}`;
  }).join('\n');
}

// ── Styles ────────────────────────────────────────────────────────────────────

const S = {
  overlay:    { position: 'fixed' as const, inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' },
  modal:      { background: '#161b22', border: '1px solid #21262d', borderRadius: '8px', width: '100%', maxWidth: '680px', maxHeight: '88vh', display: 'flex', flexDirection: 'column' as const, overflow: 'hidden' },
  header:     { padding: '18px 24px 14px', borderBottom: '1px solid #21262d', flexShrink: 0 },
  title:      { fontSize: '16px', fontWeight: 600, color: '#e6edf3' },
  subtitle:   { fontSize: '12px', color: '#7d8590', marginTop: '2px' },
  body:       { padding: '18px 24px', overflowY: 'auto' as const, flex: 1, display: 'flex', flexDirection: 'column' as const, gap: '18px' },
  footer:     { padding: '14px 24px', borderTop: '1px solid #21262d', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '10px', flexShrink: 0 },
  label:      { fontSize: '10px', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase' as const, color: '#7d8590', marginBottom: '7px', display: 'block' },
  input:      { width: '100%', background: '#0d1117', border: '1px solid #21262d', borderRadius: '4px', color: '#e6edf3', fontSize: '13px', padding: '8px 10px', outline: 'none', fontFamily: 'inherit' },
  select:     { background: '#0d1117', border: '1px solid #21262d', borderRadius: '4px', color: '#e6edf3', fontSize: '12px', padding: '6px 8px', outline: 'none', cursor: 'pointer', fontFamily: 'inherit' },
  chip:       { display: 'inline-flex', alignItems: 'center', gap: '5px', background: '#1c2128', border: '1px solid #30363d', borderRadius: '4px', padding: '4px 8px', fontSize: '12px', color: '#e6edf3' },
  chipX:      { background: 'none', border: 'none', color: '#7d8590', cursor: 'pointer', fontSize: '14px', lineHeight: 1, padding: 0, display: 'flex', alignItems: 'center' },
  addChipBtn: { display: 'inline-flex', alignItems: 'center', gap: '4px', background: 'transparent', border: '1px dashed #30363d', borderRadius: '4px', padding: '4px 10px', fontSize: '12px', color: '#00e5c3', cursor: 'pointer' },
  miniPanel:  { background: '#0d1117', border: '1px solid #00e5c3', borderRadius: '6px', padding: '12px 14px', marginTop: '8px' },
  btnAdd:     { background: '#00e5c3', border: 'none', borderRadius: '4px', color: '#0d1117', fontSize: '11px', fontWeight: 700, padding: '5px 14px', cursor: 'pointer', letterSpacing: '0.06em', textTransform: 'uppercase' as const },
  btnCancel:  { background: 'transparent', border: '1px solid #21262d', borderRadius: '4px', color: '#7d8590', fontSize: '12px', padding: '7px 16px', cursor: 'pointer' },
  btnCreate:  { background: '#00e5c3', border: 'none', borderRadius: '4px', color: '#0d1117', fontSize: '12px', fontWeight: 700, padding: '7px 18px', cursor: 'pointer', letterSpacing: '0.06em', textTransform: 'uppercase' as const },
} as const;

// ── AddIndicatorPanel ─────────────────────────────────────────────────────────

function AddIndicatorPanel({ onAdd, onCancel }: { onAdd: (ind: IndicatorRow) => void; onCancel: () => void }) {
  const [type,   setType]   = useState('ema');
  const [params, setParams] = useState<Record<string, string>>(() =>
    Object.fromEntries(INDICATOR_DEFS['ema']!.params.map((p) => [p.key, String(p.default)]))
  );

  const handleTypeChange = (t: string) => {
    setType(t);
    const def = INDICATOR_DEFS[t];
    if (def) setParams(Object.fromEntries(def.params.map((p) => [p.key, String(p.default)])));
  };

  const def = INDICATOR_DEFS[type];

  return (
    <div style={S.miniPanel}>
      <div style={{ marginBottom: '10px' }}>
        <span style={S.label}>Indicator type</span>
        <select value={type} onChange={(e) => handleTypeChange(e.target.value)} style={{ ...S.select, width: '100%' }}>
          {Object.entries(INDICATOR_DEFS).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}
        </select>
      </div>

      {def && (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' as const, marginBottom: '10px' }}>
          {def.params.map((p) => (
            <div key={p.key}>
              <span style={{ ...S.label, marginBottom: '4px' }}>{p.label}</span>
              {p.type === 'source' ? (
                <select value={params[p.key] ?? String(p.default)} onChange={(e) => setParams((prev) => ({ ...prev, [p.key]: e.target.value }))} style={S.select}>
                  {SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              ) : (
                <input type="number" value={params[p.key] ?? String(p.default)} onChange={(e) => setParams((prev) => ({ ...prev, [p.key]: e.target.value }))} style={{ ...S.input, width: '70px', padding: '5px 8px', fontSize: '12px' }} />
              )}
            </div>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', gap: '8px' }}>
        <button onClick={() => onAdd({ id: uid(), type, params })} style={S.btnAdd}>Add</button>
        <button onClick={onCancel} style={{ ...S.btnCancel, fontSize: '11px', padding: '5px 12px' }}>Cancel</button>
      </div>
    </div>
  );
}

// ── OperandSelector ───────────────────────────────────────────────────────────

function OperandSelector({ operand, onChange, indicators, label }: {
  operand:    OperandState;
  onChange:   (o: OperandState) => void;
  indicators: IndicatorRow[];
  label:      string;
}) {
  const ind = indicators.find((i) => i.id === operand.indId);
  const def = ind ? INDICATOR_DEFS[ind.type] : null;
  const hasOutputs = def && def.outputs.length > 0;

  return (
    <div>
      <span style={{ ...S.label, color: '#484f58', fontSize: '9px', marginBottom: '5px' }}>{label}</span>
      <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' as const }}>
        <select
          value={operand.type}
          onChange={(e) => onChange({ ...operand, type: e.target.value as OperandState['type'], indId: '', indOutput: '' })}
          style={{ ...S.select, fontSize: '11px', padding: '5px 6px' }}
        >
          <option value="indicator">Indicator</option>
          <option value="ohlcv">OHLCV</option>
          <option value="value">Value</option>
        </select>

        {operand.type === 'indicator' && (
          <>
            <select
              value={operand.indId}
              onChange={(e) => onChange({ ...operand, indId: e.target.value, indOutput: '' })}
              style={{ ...S.select, fontSize: '11px', padding: '5px 6px', flex: 1, minWidth: '100px' }}
            >
              <option value="">— select —</option>
              {indicators.map((i) => <option key={i.id} value={i.id}>{indicatorChipLabel(i)}</option>)}
            </select>
            {hasOutputs && (
              <select
                value={operand.indOutput || (def!.outputs[0] ?? '')}
                onChange={(e) => onChange({ ...operand, indOutput: e.target.value })}
                style={{ ...S.select, fontSize: '11px', padding: '5px 6px' }}
              >
                {def!.outputs.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            )}
          </>
        )}

        {operand.type === 'ohlcv' && (
          <select
            value={operand.ohlcv}
            onChange={(e) => onChange({ ...operand, ohlcv: e.target.value })}
            style={{ ...S.select, fontSize: '11px', padding: '5px 6px', flex: 1 }}
          >
            {OHLCV_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        )}

        {operand.type === 'value' && (
          <input
            type="number"
            value={operand.value}
            onChange={(e) => onChange({ ...operand, value: e.target.value })}
            style={{ ...S.input, width: '80px', padding: '5px 8px', fontSize: '12px' }}
          />
        )}
      </div>
    </div>
  );
}

// ── AddConditionPanel ─────────────────────────────────────────────────────────

function AddConditionPanel({ indicators, onAdd, onCancel, isFirst }: {
  indicators: IndicatorRow[];
  onAdd:      (cond: PendingCondition) => void;
  onCancel:   () => void;
  isFirst:    boolean;
}) {
  const [logic,    setLogic]    = useState<'AND' | 'OR'>('AND');
  const [left,     setLeft]     = useState<OperandState>(defaultOperand(indicators[0]?.id ?? ''));
  const [operator, setOperator] = useState('cross_above');
  const [right,    setRight]    = useState<OperandState>(defaultOperand(indicators[1]?.id ?? indicators[0]?.id ?? ''));

  return (
    <div>
      {!isFirst && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', margin: '8px 0 4px' }}>
          {(['AND', 'OR'] as const).map((op) => (
            <button
              key={op}
              onClick={() => setLogic(op)}
              style={{
                padding: '3px 14px', borderRadius: '99px',
                fontSize: '10px', fontWeight: 700, letterSpacing: '0.08em',
                background: logic === op ? '#00e5c3' : 'transparent',
                color:      logic === op ? '#0d1117' : '#7d8590',
                border:     logic === op ? 'none' : '1px solid #30363d',
                cursor: 'pointer',
              }}
            >
              {op}
            </button>
          ))}
          <span style={{ fontSize: '10px', color: '#484f58', marginLeft: '4px' }}>Click to toggle</span>
        </div>
      )}

      <div style={S.miniPanel}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <OperandSelector operand={left} onChange={setLeft} indicators={indicators} label="When this..." />

          <div>
            <span style={{ ...S.label, color: '#484f58', fontSize: '9px', marginBottom: '5px' }}>...meets this condition...</span>
            <select
              value={operator}
              onChange={(e) => setOperator(e.target.value)}
              style={{ ...S.select, width: '100%', color: '#00e5c3', borderColor: '#00e5c3', fontWeight: 700 }}
            >
              {OPERATORS.map((op) => <option key={op.value} value={op.value}>{op.label}</option>)}
            </select>
          </div>

          <OperandSelector operand={right} onChange={setRight} indicators={indicators} label="...compared to this" />
        </div>

        <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
          <button onClick={() => onAdd({ logicOperator: logic, left, operator, right })} style={S.btnAdd}>Add</button>
          <button onClick={onCancel} style={{ ...S.btnCancel, fontSize: '11px', padding: '5px 12px' }}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

// ── ConditionSummaryPopup ─────────────────────────────────────────────────────

function ConditionSummaryPopup({ chips, indicators }: { chips: ConditionChip[]; indicators: IndicatorRow[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  return (
    <div ref={ref} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        onClick={() => setOpen((v) => !v)}
        style={{
          width: '16px', height: '16px', borderRadius: '50%',
          background: open ? '#00e5c3' : '#21262d',
          border: 'none', cursor: 'pointer',
          color: open ? '#0d1117' : '#7d8590',
          fontSize: '10px', fontWeight: 700,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
        title="Show condition summary"
      >
        ?
      </button>
      {open && (
        <div style={{
          position: 'absolute', bottom: '22px', left: '50%', transform: 'translateX(-50%)',
          zIndex: 20, background: '#0d1117', border: '1px solid #00e5c3',
          borderRadius: '6px', padding: '12px 14px', width: '300px',
          boxShadow: '0 8px 24px rgba(0,0,0,0.6)',
        }}>
          <p style={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#00e5c3', marginBottom: '8px' }}>
            Condition Summary
          </p>
          <pre style={{ fontSize: '12px', color: '#e6edf3', fontFamily: 'monospace', whiteSpace: 'pre-wrap', lineHeight: '1.6', margin: 0 }}>
            {buildConditionSummary(chips, indicators)}
          </pre>
        </div>
      )}
    </div>
  );
}

// ── Main Modal ────────────────────────────────────────────────────────────────

interface CreateScreenerModalProps {
  open:         boolean;
  onClose:      () => void;
  initialData?: Screener;
  onCreated:    (s: Screener) => void;
  onUpdated:    (s: Screener) => void;
  nextId?:      number;
}

export function CreateScreenerModal({ open, onClose, initialData, onCreated, onUpdated }: CreateScreenerModalProps) {
  const isEdit = Boolean(initialData);

  const [name,       setName]       = useState('');
  const [symbol,     setSymbol]     = useState('BTCUSDT');
  const [timeframe,  setTimeframe]  = useState('1h');
  const [indicators, setIndicators] = useState<IndicatorRow[]>([]);
  const [chips,      setChips]      = useState<ConditionChip[]>([]);
  const [showAddInd, setShowAddInd] = useState(false);
  const [addingCond, setAddingCond] = useState(false);
  const [loading,    setLoading]    = useState(false);
  const [apiError,   setApiError]   = useState('');

  const defaultInds = (): IndicatorRow[] => [
    { id: uid(), type: 'ema', params: { length: '9',  source: 'close' } },
    { id: uid(), type: 'ema', params: { length: '21', source: 'close' } },
  ];

  // ── Sync state when modal opens ────────────────────────────────────────────
  useEffect(() => {
    if (!open) return;
    setApiError('');
    setShowAddInd(false);
    setAddingCond(false);

    if (initialData) {
      setName(initialData.name ?? '');
      setSymbol(initialData.symbol);
      setTimeframe(initialData.timeframe);

      // snake_case: ind.indicator_type
      const inds: IndicatorRow[] = initialData.indicators.map((ind) => ({
        id:     uid(),
        type:   ind.indicator_type,   // ← snake_case (not ind.indicatorType)
        params: Object.fromEntries(Object.entries(ind.params).map(([k, v]) => [k, String(v)])),
      }));
      setIndicators(inds);

      // snake_case: cond.condition_type, cond.logic_operator, cond.left_operand, cond.right_operand
      setChips(initialData.conditions.map((cond) => {
        const lo = cond.left_operand  as { indicator?: string; output?: string; ohlcv?: string; value?: number };
        const ro = cond.right_operand as { indicator?: string; output?: string; ohlcv?: string; value?: number };

        const mapOp = (op: typeof lo): OperandState => ({
          type:      op.ohlcv ? 'ohlcv' : op.value !== undefined ? 'value' : 'indicator',
          indId:     (!op.ohlcv && op.value === undefined)
                       ? matchIndicatorId(op.indicator, inds)
                       : '',
          indOutput: op.output ?? '',
          ohlcv:     op.ohlcv  ?? 'close',
          value:     String(op.value ?? '0'),
        });

        return {
          id:            uid(),
          logicOperator: cond.logic_operator as 'AND' | 'OR',  // ← snake_case
          operator:      cond.condition_type,                    // ← snake_case
          left:          mapOp(lo),
          right:         mapOp(ro),
        };
      }));
    } else {
      setName('');
      setSymbol('BTCUSDT');
      setTimeframe('1h');
      const inds = defaultInds();
      setIndicators(inds);
      setChips([{
        id: uid(), logicOperator: 'AND',
        left:     defaultOperand(inds[0]?.id ?? ''),
        operator: 'cross_above',
        right:    defaultOperand(inds[1]?.id ?? ''),
      }]);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // ── Indicator helpers ──────────────────────────────────────────────────────

  const handleAddIndicator = (ind: IndicatorRow) => {
    setIndicators((prev) => [...prev, ind]);
    setShowAddInd(false);
  };

  const removeIndicator = (id: string) => {
    setIndicators((prev) => prev.filter((i) => i.id !== id));
    setChips((prev) => prev.map((chip) => ({
      ...chip,
      left:  chip.left.indId  === id ? { ...chip.left,  indId: '' } : chip.left,
      right: chip.right.indId === id ? { ...chip.right, indId: '' } : chip.right,
    })));
  };

  // ── Condition chip helpers ─────────────────────────────────────────────────

  const handleAddCondition = (pending: PendingCondition) => {
    setChips((prev) => [...prev, { id: uid(), ...pending }]);
    setAddingCond(false);
  };

  const removeChip = (id: string) => {
    setChips((prev) => prev.filter((c) => c.id !== id));
  };

  // ── Build payload ──────────────────────────────────────────────────────────

  const buildPayload = (): CreateScreenerPayload => {
    const indList = indicators.map((ind, i) => ({
      type: ind.type,
      params: Object.fromEntries(
        Object.entries(ind.params).map(([k, v]) => {
          const pDef = INDICATOR_DEFS[ind.type]?.params.find((p) => p.key === k);
          return [k, pDef?.type === 'int' ? parseInt(v, 10) : pDef?.type === 'float' ? parseFloat(v) : v];
        })
      ),
      display_order: i,
    }));

    const buildOp = (op: OperandState): Record<string, unknown> => {
      if (op.type === 'ohlcv') return { ohlcv: op.ohlcv };
      if (op.type === 'value') return { value: parseFloat(op.value) };
      const ind = indicators.find((i) => i.id === op.indId);
      if (!ind) return { value: 0 };
      const def = INDICATOR_DEFS[ind.type];
      const hasOut = def && def.outputs.length > 0;
      return { indicator: indicatorKey(ind), ...(hasOut && op.indOutput ? { output: op.indOutput } : {}) };
    };

    return {
      name: name.trim() || undefined,
      symbol, timeframe,
      indicators: indList,
      conditions: chips.map((chip, i) => ({
        condition_type: chip.operator,
        left_operand:   buildOp(chip.left),
        right_operand:  buildOp(chip.right),
        logic_operator: (i === 0 ? 'AND' : chip.logicOperator) as 'AND' | 'OR',
      })),
    };
  };

  // ── Submit ─────────────────────────────────────────────────────────────────

  const handleSubmit = async () => {
    if (!isEdit && indicators.length === 0) { setApiError('Add at least one indicator.'); return; }
    if (!isEdit && chips.length === 0)       { setApiError('Add at least one condition.'); return; }
    setApiError('');
    setLoading(true);
    try {
      if (isEdit && initialData) {
        const updated = await updateScreener(initialData.id, { name: name.trim() || undefined });
        onUpdated(updated);
      } else {
        const created = await createScreener(buildPayload());
        onCreated(created);
      }
      onClose();
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setLoading(false);
    }
  };

  if (!open) return null;

  const autoName = `${symbol.replace('USDT', '')} ${timeframe}`;

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div style={S.overlay} onClick={onClose}>
      <div style={S.modal} onClick={(e) => e.stopPropagation()}>

        {/* Header */}
        <div style={S.header}>
          <p style={S.title}>{isEdit ? 'Edit Screener' : 'New Screener'}</p>
          <p style={S.subtitle}>Configure your custom algorithmic alerts and filters.</p>
        </div>

        {/* Body */}
        <div style={S.body}>

          {/* Name + Asset + Timeframe */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 170px 120px', gap: '12px' }}>
            <div>
              <span style={S.label}>Screener name (optional)</span>
              <input style={S.input} placeholder={autoName} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <span style={S.label}>Asset pair</span>
              <select style={{ ...S.select, width: '100%' }} value={symbol} disabled={isEdit} onChange={(e) => setSymbol(e.target.value)}>
                {ASSETS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
              </select>
            </div>
            <div>
              <span style={S.label}>Timeframe</span>
              <select style={{ ...S.select, width: '100%' }} value={timeframe} disabled={isEdit} onChange={(e) => setTimeframe(e.target.value)}>
                {TIMEFRAMES.map((tf) => <option key={tf} value={tf}>{tf}</option>)}
              </select>
            </div>
          </div>

          {/* Active Indicators */}
          {!isEdit && (
            <div>
              <span style={S.label}>Active indicators</span>
              <div style={{ display: 'flex', flexWrap: 'wrap' as const, gap: '6px', alignItems: 'center' }}>
                {indicators.map((ind) => (
                  <div key={ind.id} style={S.chip}>
                    <span>{indicatorChipLabel(ind)}</span>
                    <button
                      style={S.chipX}
                      onClick={() => removeIndicator(ind.id)}
                      onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#f85149'; }}
                      onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#7d8590'; }}
                    >×</button>
                  </div>
                ))}
                {!showAddInd && (
                  <button
                    style={S.addChipBtn}
                    onClick={() => setShowAddInd(true)}
                    onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.borderColor = '#00e5c3'; }}
                    onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.borderColor = '#30363d'; }}
                  >
                    + Add indicator
                  </button>
                )}
              </div>
              {showAddInd && (
                <AddIndicatorPanel onAdd={handleAddIndicator} onCancel={() => setShowAddInd(false)} />
              )}
            </div>
          )}

          {/* Conditions */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
              <span style={{ ...S.label, margin: 0 }}>Logic conditions</span>
              <ConditionSummaryPopup chips={chips} indicators={indicators} />
            </div>

            {/* Chips row */}
            <div style={{ display: 'flex', flexWrap: 'wrap' as const, gap: '6px', alignItems: 'center', marginBottom: chips.length > 0 ? '8px' : 0 }}>
              {chips.map((chip, i) => (
                <React.Fragment key={chip.id}>
                  {i > 0 && (
                    <span style={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.08em', color: '#00e5c3', padding: '0 2px' }}>
                      {chip.logicOperator}
                    </span>
                  )}
                  <div style={S.chip}>
                    <span style={{ fontFamily: 'monospace', fontSize: '11px' }}>
                      {conditionChipLabel(chip, indicators)}
                    </span>
                    <button
                      style={S.chipX}
                      onClick={() => removeChip(chip.id)}
                      onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#f85149'; }}
                      onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#7d8590'; }}
                    >×</button>
                  </div>
                </React.Fragment>
              ))}

              {!addingCond && (
                <button
                  style={S.addChipBtn}
                  onClick={() => setAddingCond(true)}
                  onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.borderColor = '#00e5c3'; }}
                  onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.borderColor = '#30363d'; }}
                >
                  + Add condition
                </button>
              )}
            </div>

            {addingCond && (
              <AddConditionPanel
                indicators={indicators}
                onAdd={handleAddCondition}
                onCancel={() => setAddingCond(false)}
                isFirst={chips.length === 0}
              />
            )}
          </div>

          {/* Error */}
          {apiError && (
            <div style={{ background: 'rgba(248,81,73,0.1)', border: '1px solid rgba(248,81,73,0.3)', borderRadius: '4px', padding: '10px 14px', fontSize: '12px', color: '#f85149' }}>
              {apiError}
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={S.footer}>
          <button style={S.btnCancel} onClick={onClose} disabled={loading}>Cancel</button>
          <button
            style={{ ...S.btnCreate, opacity: loading ? 0.6 : 1 }}
            onClick={() => void handleSubmit()}
            disabled={loading}
          >
            {loading ? 'Saving…' : isEdit ? 'Save Changes' : 'Create Screener'}
          </button>
        </div>
      </div>
    </div>
  );
}
