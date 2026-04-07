'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createScreener, updateScreener, type Screener, type CreateScreenerPayload } from '@/lib/api';

// ─── Styles ───────────────────────────────────────────────────────────────────

const S = {
  overlay: {
    position:        'fixed' as const,
    inset:           0,
    zIndex:          100,
    display:         'flex',
    alignItems:      'center',
    justifyContent:  'center',
    background:      'rgba(1,4,9,0.75)',
    backdropFilter:  'blur(4px)',
    padding:         '16px',
  },
  dialog: {
    width:        '100%',
    maxWidth:     '560px',
    maxHeight:    'calc(100vh - 32px)',
    display:      'flex',
    flexDirection: 'column' as const,
    background:   '#161b22',
    border:       '1px solid #30363d',
    borderRadius: '12px',
    boxShadow:    '0 24px 64px rgba(0,0,0,0.7)',
    overflow:     'hidden',
  },
  header: {
    display:        'flex',
    alignItems:     'center',
    justifyContent: 'space-between',
    padding:        '16px 20px',
    borderBottom:   '1px solid #21262d',
    flexShrink:     0,
  },
  title: {
    fontFamily:    'monospace',
    fontSize:      '12px',
    fontWeight:    700,
    letterSpacing: '0.12em',
    textTransform: 'uppercase' as const,
    color:         '#e6edf3',
  },
  closeBtn: {
    width:      '28px',
    height:     '28px',
    display:    'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'transparent',
    border:     'none',
    cursor:     'pointer',
    color:      '#7d8590',
    borderRadius: '6px',
  },
  body: {
    flex:       1,
    overflowY:  'auto' as const,
    padding:    '20px',
    display:    'flex',
    flexDirection: 'column' as const,
    gap:        '16px',
  },
  footer: {
    display:        'flex',
    alignItems:     'center',
    justifyContent: 'flex-end',
    gap:            '8px',
    padding:        '14px 20px',
    borderTop:      '1px solid #21262d',
    flexShrink:     0,
  },
  // Form elements
  fieldGroup: {
    display:       'flex',
    flexDirection: 'column' as const,
    gap:           '4px',
  },
  label: {
    fontFamily:    'monospace',
    fontSize:      '10px',
    fontWeight:    700,
    letterSpacing: '0.1em',
    textTransform: 'uppercase' as const,
    color:         '#7d8590',
  },
  input: {
    width:        '100%',
    background:   '#0d1117',
    border:       '1px solid #30363d',
    borderRadius: '6px',
    padding:      '8px 10px',
    fontSize:     '13px',
    color:        '#e6edf3',
    outline:      'none',
    boxSizing:    'border-box' as const,
  },
  select: {
    width:        '100%',
    background:   '#0d1117',
    border:       '1px solid #30363d',
    borderRadius: '6px',
    padding:      '8px 10px',
    fontSize:     '13px',
    color:        '#e6edf3',
    outline:      'none',
    cursor:       'pointer',
    boxSizing:    'border-box' as const,
  },
  selectDisabled: {
    opacity: 0.5,
    cursor:  'not-allowed' as const,
  },
  grid2: {
    display:             'grid',
    gridTemplateColumns: '1fr 1fr',
    gap:                 '12px',
  },
  // Section headers
  sectionHeader: {
    display:        'flex',
    alignItems:     'center',
    justifyContent: 'space-between',
    marginBottom:   '8px',
  },
  sectionTitle: {
    fontFamily:    'monospace',
    fontSize:      '10px',
    fontWeight:    700,
    letterSpacing: '0.1em',
    textTransform: 'uppercase' as const,
    color:         '#7d8590',
  },
  // Card / row containers
  card: {
    background:   '#0d1117',
    border:       '1px solid #21262d',
    borderRadius: '8px',
    padding:      '12px',
  },
  // Indicator chip
  chip: {
    display:      'flex',
    alignItems:   'center',
    gap:          '6px',
    background:   '#1c2128',
    border:       '1px solid #30363d',
    borderRadius: '6px',
    padding:      '4px 8px',
    fontSize:     '11px',
    fontFamily:   'monospace',
    color:        '#e6edf3',
    marginBottom: '6px',
  },
  chipRemove: {
    background:  'transparent',
    border:      'none',
    cursor:      'pointer',
    color:       '#7d8590',
    display:     'flex',
    alignItems:  'center',
    padding:     '0',
    marginLeft:  'auto',
  },
  // Buttons
  btnPrimary: {
    display:       'flex',
    alignItems:    'center',
    gap:           '6px',
    padding:       '8px 16px',
    background:    'transparent',
    border:        '1px solid #00e5c3',
    borderRadius:  '6px',
    color:         '#00e5c3',
    fontSize:      '11px',
    fontFamily:    'monospace',
    fontWeight:    700,
    letterSpacing: '0.1em',
    textTransform: 'uppercase' as const,
    cursor:        'pointer',
  },
  btnGhost: {
    display:       'flex',
    alignItems:    'center',
    gap:           '6px',
    padding:       '8px 14px',
    background:    'transparent',
    border:        '1px solid #30363d',
    borderRadius:  '6px',
    color:         '#7d8590',
    fontSize:      '11px',
    fontFamily:    'monospace',
    fontWeight:    700,
    letterSpacing: '0.1em',
    textTransform: 'uppercase' as const,
    cursor:        'pointer',
  },
  btnSmall: {
    padding:       '3px 8px',
    background:    'transparent',
    border:        '1px solid #30363d',
    borderRadius:  '4px',
    color:         '#7d8590',
    fontSize:      '10px',
    fontFamily:    'monospace',
    cursor:        'pointer',
  },
  btnAndOr: (active: boolean, isOr: boolean) => ({
    padding:      '2px 7px',
    borderRadius: '4px',
    border:       `1px solid ${isOr ? 'rgba(245,158,11,0.4)' : 'rgba(0,229,195,0.3)'}`,
    background:   isOr ? 'rgba(245,158,11,0.1)' : 'rgba(0,229,195,0.08)',
    color:        isOr ? '#f59e0b' : '#00e5c3',
    fontSize:     '9px',
    fontFamily:   'monospace',
    fontWeight:   700,
    letterSpacing: '0.1em',
    cursor:       'pointer',
  }),
  // Error
  errorBox: {
    background:   'rgba(248,81,73,0.1)',
    border:       '1px solid rgba(248,81,73,0.3)',
    borderRadius: '6px',
    padding:      '10px 12px',
    fontSize:     '12px',
    color:        '#f85149',
  },
  // Empty state
  empty: {
    textAlign:  'center' as const,
    fontSize:   '11px',
    fontFamily: 'monospace',
    color:      '#3d444d',
    padding:    '12px 0',
  },
  // Operand row
  operandRow: {
    display: 'flex',
    gap:     '6px',
    alignItems: 'center',
  },
  operandSelect: {
    background:   '#0d1117',
    border:       '1px solid #30363d',
    borderRadius: '5px',
    padding:      '5px 8px',
    fontSize:     '11px',
    color:        '#e6edf3',
    cursor:       'pointer',
    outline:      'none',
  },
  condCard: {
    background:   '#0d1117',
    border:       '1px solid #21262d',
    borderRadius: '8px',
    padding:      '10px 12px',
    display:      'flex',
    flexDirection: 'column' as const,
    gap:          '8px',
    marginBottom: '6px',
  },
  // Hint text
  hint: {
    fontSize:   '10px',
    fontFamily: 'monospace',
    color:      '#3d444d',
    marginTop:  '2px',
  },
} as const;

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

interface IndicatorRow {
  id:     string;
  type:   string;
  params: Record<string, string>;
}

type OperandType = 'indicator' | 'ohlcv' | 'value';

interface ConditionOperand {
  type:       OperandType;
  indicator?: string;
  output?:    string;
  ohlcv?:     string;
  value?:     string;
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
  { value: 'cross_above', label: 'Cross Above' },
  { value: 'cross_below', label: 'Cross Below' },
  { value: 'above_indicator', label: 'Above Indicator' },
  { value: 'below_indicator', label: 'Below Indicator' },
  { value: 'above_level',  label: 'Above Level' },
  { value: 'below_level',  label: 'Below Level' },
  { value: 'gt',  label: '>'  },
  { value: 'gte', label: '>=' },
  { value: 'lt',  label: '<'  },
  { value: 'lte', label: '<=' },
  { value: 'equal', label: '==' },
];

const OHLCV_OPTIONS = ['open', 'high', 'low', 'close', 'volume'];

function uid(): string {
  return Math.random().toString(36).slice(2, 9);
}

function defaultParams(def: IndicatorDef): Record<string, string> {
  const p: Record<string, string> = {};
  for (const inp of def.inputs) p[inp.key] = String(inp.default);
  return p;
}

function indLabel(row: IndicatorRow, defs: IndicatorDef[]): string {
  const def = defs.find((d) => d.type === row.type);
  if (!def) return row.type.toUpperCase();
  const paramStr = def.inputs
    .filter((i) => i.type !== 'source')
    .map((i) => row.params[i.key] ?? i.default)
    .join(', ');
  const src = row.params['source'];
  return `${def.label}(${paramStr}${src && src !== 'close' ? `, ${src}` : ''})`;
}

// ─── OperandSelector ──────────────────────────────────────────────────────────

function OperandSelector({
  operand, onChange, indicators, defs, label,
}: {
  operand:    ConditionOperand;
  onChange:   (o: ConditionOperand) => void;
  indicators: IndicatorRow[];
  defs:       IndicatorDef[];
  label:      string;
}) {
  const selInd = indicators.find((i) => i.id === operand.indicator);
  const selDef = selInd ? defs.find((d) => d.type === selInd.type) : undefined;
  const outputs = selDef?.outputs ?? [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
      <span style={{ fontFamily: 'monospace', fontSize: '9px', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#3d444d' }}>
        {label}
      </span>
      <div style={S.operandRow}>
        {/* Type */}
        <select
          value={operand.type}
          onChange={(e) => {
            const t = e.target.value as OperandType;
            onChange({ type: t, ohlcv: 'close', value: '0' });
          }}
          style={{ ...S.operandSelect, width: '96px', flexShrink: 0 }}
        >
          <option value="indicator">Indicator</option>
          <option value="ohlcv">OHLCV</option>
          <option value="value">Value</option>
        </select>

        {operand.type === 'indicator' && (
          <>
            <select
              value={operand.indicator ?? ''}
              onChange={(e) => onChange({ ...operand, indicator: e.target.value, output: undefined })}
              style={{ ...S.operandSelect, flex: 1, minWidth: 0 }}
            >
              <option value="">— pick indicator —</option>
              {indicators.map((ind) => (
                <option key={ind.id} value={ind.id}>{indLabel(ind, defs)}</option>
              ))}
            </select>
            {outputs.length > 1 && (
              <select
                value={operand.output ?? outputs[0] ?? ''}
                onChange={(e) => onChange({ ...operand, output: e.target.value })}
                style={{ ...S.operandSelect, width: '80px', flexShrink: 0 }}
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
            style={{ ...S.operandSelect, flex: 1 }}
          >
            {OHLCV_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        )}

        {operand.type === 'value' && (
          <input
            type="number"
            value={operand.value ?? '0'}
            onChange={(e) => onChange({ ...operand, value: e.target.value })}
            style={{ ...S.operandSelect, flex: 1 }}
          />
        )}
      </div>
    </div>
  );
}

// ─── Props ────────────────────────────────────────────────────────────────────

interface CreateScreenerModalProps {
  open:         boolean;
  onClose:      () => void;
  initialData?: Screener;
  onCreated:    (s: Screener) => void;
  onUpdated:    (s: Screener) => void;
  nextId?:      number;
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function CreateScreenerModal({
  open, onClose, initialData, onCreated, onUpdated,
}: CreateScreenerModalProps) {
  const isEdit = Boolean(initialData);

  const [symbol,     setSymbol]     = useState('BTCUSDT');
  const [timeframe,  setTimeframe]  = useState('1h');
  const [name,       setName]       = useState('');
  const [loading,    setLoading]    = useState(false);
  const [apiError,   setApiError]   = useState('');
  const [defs,       setDefs]       = useState<IndicatorDef[]>([]);
  const [indicators, setIndicators] = useState<IndicatorRow[]>([]);
  const [conditions, setConditions] = useState<ConditionRow[]>([]);
  const [addIndOpen, setAddIndOpen] = useState(false);
  const addIndRef = useRef<HTMLDivElement>(null);

  // ── Close add-indicator dropdown on outside click ────────────────────────────
  useEffect(() => {
    if (!addIndOpen) return;
    const handler = (e: MouseEvent) => {
      if (addIndRef.current && !addIndRef.current.contains(e.target as Node)) {
        setAddIndOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [addIndOpen]);

  // ── Fetch indicator definitions once ────────────────────────────────────────
  useEffect(() => {
    fetch('/api/backend/admin-api/indicator-definitions')
      .then((r) => r.json())
      .then((data) => setDefs(data as IndicatorDef[]))
      .catch(() => {/* no-op */});
  }, []);

  // ── Default indicators for new screener ─────────────────────────────────────
  const buildDefaults = useCallback((defList: IndicatorDef[]) => {
    const emaDef = defList.find((d) => d.type === 'ema');
    if (!emaDef) return;
    const fastId = uid();
    const slowId = uid();
    setIndicators([
      { id: fastId, type: 'ema', params: { ...defaultParams(emaDef), length: '9' } },
      { id: slowId, type: 'ema', params: { ...defaultParams(emaDef), length: '21' } },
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
    setAddIndOpen(false);

    if (isEdit && initialData) {
      setSymbol(initialData.symbol);
      setTimeframe(initialData.timeframe);
      setName(initialData.name ?? '');
      const indRows: IndicatorRow[] = initialData.indicators.map((ind, idx) => ({
        id:     String(idx),
        type:   ind.indicator_type,       // snake_case: indicator_type
        params: Object.fromEntries(Object.entries(ind.params).map(([k, v]) => [k, String(v)])),
      }));
      setIndicators(indRows);
      // Build condition rows from initialData
      const condRows: ConditionRow[] = initialData.conditions.map((cond) => {
        // snake_case fields from API: left_operand, right_operand, condition_type, logic_operator
        const lo = cond.left_operand as { indicator?: string; output?: string; ohlcv?: string; value?: number };
        const ro = cond.right_operand as { indicator?: string; output?: string; ohlcv?: string; value?: number };

        const mapOp = (op: typeof lo, indRows: IndicatorRow[]): ConditionOperand => {
          if (op.ohlcv)             return { type: 'ohlcv', ohlcv: op.ohlcv };
          if (op.value !== undefined) return { type: 'value', value: String(op.value) };
          if (op.indicator) {
            // Find matching indicator row by registry key
            const matchRow = indRows.find((r) => {
              const def = initialData.indicators.find((d) => d.indicator_type === r.type);
              if (!def) return false;
              const sortedKey = r.type + ':' + Object.entries(def.params)
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([k, v]) => `${k}=${v}`)
                .join(',');
              return sortedKey === op.indicator;
            });
            return { type: 'indicator', indicator: matchRow?.id, output: op.output };
          }
          return { type: 'indicator' };
        };

        return {
          id:             uid(),
          condition_type: cond.condition_type,       // snake_case
          left:           mapOp(lo, indRows),
          right:          mapOp(ro, indRows),
          logic_operator: cond.logic_operator as 'AND' | 'OR',  // snake_case
        };
      });
      setConditions(condRows);
    } else {
      setSymbol('BTCUSDT');
      setTimeframe('1h');
      setName('');
      if (defs.length > 0) buildDefaults(defs);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // ── Load defaults when defs arrive after modal open ─────────────────────────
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
    setAddIndOpen(false);
  };

  const removeIndicator = (id: string) => {
    setIndicators((prev) => prev.filter((i) => i.id !== id));
    setConditions((prev) => prev.filter(
      (c) => c.left.indicator !== id && c.right.indicator !== id,
    ));
  };

  const updateParam = (id: string, key: string, val: string) => {
    setIndicators((prev) =>
      prev.map((i) => i.id === id ? { ...i, params: { ...i.params, [key]: val } } : i)
    );
  };

  // ── Condition management ─────────────────────────────────────────────────────

  const addCondition = () => {
    setConditions((prev) => [...prev, {
      id:             uid(),
      condition_type: 'cross_above',
      left:           { type: 'indicator', indicator: indicators[0]?.id },
      right:          { type: 'indicator', indicator: indicators[1]?.id ?? indicators[0]?.id },
      logic_operator: 'AND',
    }]);
  };

  const removeCondition = (id: string) => setConditions((prev) => prev.filter((c) => c.id !== id));

  const updateCondition = (id: string, patch: Partial<ConditionRow>) =>
    setConditions((prev) => prev.map((c) => c.id === id ? { ...c, ...patch } : c));

  // ── Build payload ─────────────────────────────────────────────────────────────

  const buildPayload = (): CreateScreenerPayload | null => {
    if (indicators.length === 0) return null;

    const indKeyMap = new Map<string, string>();
    const deduped   = new Map<string, { type: string; params: Record<string, number | string>; display_order: number }>();

    indicators.forEach((ind, idx) => {
      const def = defs.find((d) => d.type === ind.type);
      if (!def) return;
      const parsed: Record<string, number | string> = {};
      for (const inp of def.inputs) {
        const raw = ind.params[inp.key] ?? String(inp.default);
        parsed[inp.key] = (inp.type === 'int' || inp.type === 'float')
          ? (inp.type === 'int' ? parseInt(raw, 10) : parseFloat(raw))
          : raw;
      }
      const sortedKey = ind.type + ':' + Object.entries(parsed)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `${k}=${v}`)
        .join(',');
      indKeyMap.set(ind.id, sortedKey);
      if (!deduped.has(sortedKey)) {
        deduped.set(sortedKey, { type: ind.type, params: parsed, display_order: idx });
      }
    });

    const conditionPayload = conditions.map((cond) => {
      const mapOp = (op: ConditionOperand) => {
        if (op.type === 'value') return { value: parseFloat(op.value ?? '0') };
        if (op.type === 'ohlcv') return { ohlcv: op.ohlcv ?? 'close' };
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
        left_operand:   mapOp(cond.left),
        right_operand:  mapOp(cond.right),
        logic_operator: cond.logic_operator,
      };
    });

    return {
      name:       name.trim() || `${symbol.replace('USDT', '')} ${timeframe}`,
      symbol,
      timeframe,
      indicators: Array.from(deduped.values()),
      conditions: conditionPayload,
    };
  };

  // ── Submit ───────────────────────────────────────────────────────────────────

  const handleSubmit = async () => {
    setApiError('');
    setLoading(true);
    try {
      if (isEdit && initialData) {
        const resolvedName = name.trim() || `${initialData.symbol.replace('USDT', '')} ${initialData.timeframe}`;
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

  // ── Escape to close ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!open) return null;

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <div style={S.overlay} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={S.dialog}>

        {/* Header */}
        <div style={S.header}>
          <span style={S.title}>
            {isEdit ? 'Edit Screener' : 'New Screener'}
          </span>
          <button
            style={S.closeBtn}
            onClick={onClose}
            onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#e6edf3'; (e.currentTarget as HTMLButtonElement).style.background = '#1c2128'; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#7d8590'; (e.currentTarget as HTMLButtonElement).style.background = 'transparent'; }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round"/>
            </svg>
          </button>
        </div>

        {/* Body */}
        <div style={S.body}>

          {/* Name */}
          <div style={S.fieldGroup}>
            <label style={S.label}>Name (optional)</label>
            <input
              style={S.input}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={`${symbol.replace('USDT', '')} ${timeframe}`}
            />
            <span style={S.hint}>Leave blank to auto-generate</span>
          </div>

          {/* Asset + Timeframe */}
          <div style={S.grid2}>
            <div style={S.fieldGroup}>
              <label style={S.label}>Asset</label>
              <select
                style={{ ...S.select, ...(isEdit ? S.selectDisabled : {}) }}
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                disabled={isEdit}
              >
                {ASSETS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
              </select>
            </div>
            <div style={S.fieldGroup}>
              <label style={S.label}>Timeframe</label>
              <select
                style={{ ...S.select, ...(isEdit ? S.selectDisabled : {}) }}
                value={timeframe}
                onChange={(e) => setTimeframe(e.target.value)}
                disabled={isEdit}
              >
                {TIMEFRAMES.map((tf) => <option key={tf} value={tf}>{tf}</option>)}
              </select>
            </div>
          </div>

          {/* Indicators */}
          <div>
            <div style={S.sectionHeader}>
              <span style={S.sectionTitle}>Indicators</span>
              {defs.length > 0 && (
                <div ref={addIndRef} style={{ position: 'relative' }}>
                  <button
                    style={S.btnSmall}
                    onClick={() => setAddIndOpen((v) => !v)}
                    onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#e6edf3'; (e.currentTarget as HTMLButtonElement).style.borderColor = '#7d8590'; }}
                    onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#7d8590'; (e.currentTarget as HTMLButtonElement).style.borderColor = '#30363d'; }}
                  >
                    + Add
                  </button>
                  {addIndOpen && (
                    <div style={{
                      position: 'absolute', right: 0, top: '28px', zIndex: 50,
                      background: '#161b22', border: '1px solid #30363d',
                      borderRadius: '8px', boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
                      overflow: 'hidden', padding: '4px 0', minWidth: '160px',
                    }}>
                      {defs.map((d) => (
                        <button
                          key={d.type}
                          onClick={() => addIndicator(d.type)}
                          style={{
                            width: '100%', textAlign: 'left', padding: '7px 12px',
                            background: 'transparent', border: 'none', cursor: 'pointer',
                            fontFamily: 'monospace', fontSize: '11px', color: '#e6edf3',
                          }}
                          onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = '#1c2128'; }}
                          onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'transparent'; }}
                        >
                          {d.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {indicators.length === 0 && (
              <p style={S.empty}>No indicators — click + Add</p>
            )}

            {indicators.map((ind) => {
              const def = defs.find((d) => d.type === ind.type);
              return (
                <div key={ind.id} style={S.card}>
                  {/* Indicator header */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                    <span style={{
                      fontFamily: 'monospace', fontSize: '11px', fontWeight: 700,
                      letterSpacing: '0.08em', textTransform: 'uppercase',
                      color: '#00e5c3',
                    }}>
                      {def?.label ?? ind.type.toUpperCase()}
                    </span>
                    <button
                      onClick={() => removeIndicator(ind.id)}
                      style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#7d8590', fontSize: '10px', fontFamily: 'monospace' }}
                      onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#f85149'; }}
                      onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#7d8590'; }}
                    >
                      remove
                    </button>
                  </div>
                  {/* Params grid */}
                  <div style={S.grid2}>
                    {def?.inputs.map((inp) => (
                      <div key={inp.key} style={S.fieldGroup}>
                        <label style={{ ...S.label, fontSize: '9px' }}>{inp.label}</label>
                        {(inp.type === 'source' || inp.type === 'select') ? (
                          <select
                            value={ind.params[inp.key] ?? String(inp.default)}
                            onChange={(e) => updateParam(ind.id, inp.key, e.target.value)}
                            style={{ ...S.select, fontSize: '11px', padding: '5px 8px' }}
                          >
                            {(inp.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
                          </select>
                        ) : (
                          <input
                            type="number"
                            value={ind.params[inp.key] ?? String(inp.default)}
                            min={inp.min}
                            max={inp.max}
                            step={inp.type === 'float' ? 0.1 : 1}
                            onChange={(e) => updateParam(ind.id, inp.key, e.target.value)}
                            style={{ ...S.input, fontSize: '11px', padding: '5px 8px' }}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Conditions */}
          <div>
            <div style={S.sectionHeader}>
              <span style={S.sectionTitle}>Conditions</span>
              <button
                style={S.btnSmall}
                onClick={addCondition}
                onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#e6edf3'; (e.currentTarget as HTMLButtonElement).style.borderColor = '#7d8590'; }}
                onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#7d8590'; (e.currentTarget as HTMLButtonElement).style.borderColor = '#30363d'; }}
              >
                + Add
              </button>
            </div>

            {conditions.length === 0 && (
              <p style={S.empty}>No conditions — screener will not fire</p>
            )}

            {conditions.map((cond, idx) => (
              <div key={cond.id} style={S.condCard}>
                {/* Logic operator / IF label */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  {idx > 0 ? (
                    <button
                      style={S.btnAndOr(true, cond.logic_operator === 'OR')}
                      onClick={() => updateCondition(cond.id, {
                        logic_operator: cond.logic_operator === 'AND' ? 'OR' : 'AND',
                      })}
                    >
                      {cond.logic_operator}
                    </button>
                  ) : (
                    <span style={{ fontFamily: 'monospace', fontSize: '9px', fontWeight: 700, letterSpacing: '0.1em', color: '#3d444d' }}>IF</span>
                  )}
                  <button
                    onClick={() => removeCondition(cond.id)}
                    style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#7d8590', fontSize: '10px', fontFamily: 'monospace' }}
                    onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#f85149'; }}
                    onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#7d8590'; }}
                  >
                    remove
                  </button>
                </div>

                {/* Left operand */}
                <OperandSelector
                  label="Left"
                  operand={cond.left}
                  onChange={(o) => updateCondition(cond.id, { left: o })}
                  indicators={indicators}
                  defs={defs}
                />

                {/* Operator */}
                <div style={S.fieldGroup}>
                  <span style={{ fontFamily: 'monospace', fontSize: '9px', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#3d444d' }}>Operator</span>
                  <select
                    value={cond.condition_type}
                    onChange={(e) => updateCondition(cond.id, { condition_type: e.target.value })}
                    style={S.operandSelect}
                  >
                    {CONDITION_TYPES.map((ct) => (
                      <option key={ct.value} value={ct.value}>{ct.label}</option>
                    ))}
                  </select>
                </div>

                {/* Right operand */}
                <OperandSelector
                  label="Right"
                  operand={cond.right}
                  onChange={(o) => updateCondition(cond.id, { right: o })}
                  indicators={indicators}
                  defs={defs}
                />
              </div>
            ))}
          </div>

          {/* Edit mode: indicator summary (read-only) */}
          {isEdit && initialData && initialData.indicators.length > 0 && (
            <div style={{ ...S.card, borderColor: '#30363d' }}>
              <p style={{ fontFamily: 'monospace', fontSize: '10px', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#7d8590', marginBottom: '8px' }}>
                Indicators
              </p>
              {initialData.indicators.map((ind) => (
                <p key={ind.id} style={{ fontFamily: 'monospace', fontSize: '11px', color: '#e6edf3', marginBottom: '4px' }}>
                  <span style={{ color: '#00e5c3' }}>{ind.indicator_type.toUpperCase()}</span>
                  {' '}
                  <span style={{ color: '#7d8590' }}>
                    {Object.entries(ind.params).map(([k, v]) => `${k}=${v}`).join('  ')}
                  </span>
                </p>
              ))}
            </div>
          )}

          {/* Error */}
          {apiError && (
            <div style={S.errorBox}>{apiError}</div>
          )}

        </div>

        {/* Footer */}
        <div style={S.footer}>
          <button
            style={S.btnGhost}
            onClick={onClose}
            disabled={loading}
            onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#e6edf3'; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#7d8590'; }}
          >
            Cancel
          </button>
          <button
            style={{ ...S.btnPrimary, opacity: loading ? 0.6 : 1 }}
            onClick={() => void handleSubmit()}
            disabled={loading}
            onMouseEnter={(e) => { if (!loading) (e.currentTarget as HTMLButtonElement).style.background = 'rgba(0,229,195,0.08)'; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'transparent'; }}
          >
            {loading ? (
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" style={{ animation: 'spin 0.8s linear infinite' }}>
                <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" strokeLinecap="round"/>
              </svg>
            ) : null}
            {isEdit ? 'Save Changes' : 'Create Screener'}
          </button>
        </div>

      </div>

      {/* Spin keyframes */}
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
