'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  updateScreener,
  getScreenerSignals,
  type Screener,
  type ScreenerValues,
  type SignalEvent,
} from '@/lib/api';

// ── Helpers ───────────────────────────────────────────────────────────────────

function indicatorKeyLabel(key: string, withOutput?: string): string {
  const [type, paramsStr] = key.split(':');
  const params = Object.fromEntries(
    (paramsStr ?? '').split(',').filter(Boolean).map((p) => p.split('=') as [string, string])
  );
  const t      = (type ?? '').toUpperCase();
  const length = params['length'] ?? params['periodK'] ?? params['fast'] ?? '';
  const base   = length ? `${t}(${length})` : t;
  return withOutput ? `${base} · ${withOutput}` : base;
}

type OperandObj = { indicator?: string; output?: string; value?: number; ohlcv?: string };

function operandLabel(op: OperandObj): string {
  if (op.ohlcv)               return op.ohlcv.charAt(0).toUpperCase() + op.ohlcv.slice(1);
  if (op.value !== undefined)  return String(op.value);
  if (op.indicator) {
    const [type, paramsStr] = op.indicator.split(':');
    const params = Object.fromEntries(
      (paramsStr ?? '').split(',').filter(Boolean).map((p) => p.split('=') as [string, string])
    );
    const t      = (type ?? '').toUpperCase();
    const length = params['length'] ?? params['periodK'] ?? params['fast'] ?? '';
    const base   = length ? `${t}(${length})` : t;
    return op.output && op.output !== 'value' ? `${base} · ${op.output}` : base;
  }
  return '?';
}

function operatorLabel(condType: string): string {
  switch (condType) {
    case 'cross_above': return 'crossover';
    case 'cross_below': return 'crossunder';
    case 'gt':    return '>';
    case 'gte':   return '>=';
    case 'lt':    return '<';
    case 'lte':   return '<=';
    case 'equal': return '==';
    default:      return condType;
  }
}

function formatTime(ms: number): string {
  return new Date(ms).toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit', month: 'short',
    hour: '2-digit', minute: '2-digit',
    hour12: false,
  });
}

function buildPreviewVars(screener: Screener, values: ScreenerValues | null): Record<string, string> {
  const vars: Record<string, string> = {
    '{{symbol}}':    screener.symbol,
    '{{timeframe}}': screener.timeframe,
    '{{open}}':   values?.candle?.open.toFixed(2)   ?? '—',
    '{{high}}':   values?.candle?.high.toFixed(2)   ?? '—',
    '{{low}}':    values?.candle?.low.toFixed(2)    ?? '—',
    '{{close}}':  values?.candle?.close.toFixed(2)  ?? '—',
    '{{volume}}': values?.candle?.volume.toFixed(4) ?? '—',
  };
  if (values?.indicators) {
    for (const [key, val] of Object.entries(values.indicators)) {
      const [type, paramsStr] = key.split(':');
      const params = Object.fromEntries(
        (paramsStr ?? '').split(',').filter(Boolean).map((p) => p.split('=') as [string, string])
      );
      const t = type ?? '';
      if (typeof val === 'number') {
        const length = params['length'] ?? params['periodK'] ?? params['fast'] ?? '';
        if (length) vars[`{{${t}_${length}}}`] = val.toFixed(4);
      } else if (val && typeof val === 'object') {
        for (const [outKey, outVal] of Object.entries(val)) {
          vars[`{{${t}_${outKey}}}`] = (outVal as number).toFixed(4);
        }
      }
    }
  }
  return vars;
}

function interpolatePreview(template: string, vars: Record<string, string>): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  let i = 0;
  let k = 0;
  while (i < template.length) {
    if (template[i] === '{' && template[i + 1] === '{') {
      const end = template.indexOf('}}', i);
      if (end !== -1) {
        const varKey = template.slice(i, end + 2);
        const val    = vars[varKey];
        parts.push(
          val && val !== '—'
            ? <span key={k++} style={{ color: '#00e5c3', fontWeight: 600 }}>{val}</span>
            : <span key={k++} style={{ color: '#f85149' }}>{varKey}</span>
        );
        i = end + 2;
        continue;
      }
    }
    if (template[i] === '\n') {
      parts.push(<br key={k++} />);
      i++;
    } else {
      let text = '';
      while (
        i < template.length &&
        template[i] !== '\n' &&
        !(template[i] === '{' && template[i + 1] === '{')
      ) {
        text += template[i++];
      }
      if (text) parts.push(<span key={k++} style={{ color: '#e6edf3' }}>{text}</span>);
    }
  }
  return parts;
}

function buildAvailableVarsWithDesc(screener: Screener): Array<{ key: string; desc: string }> {
  const vars: Array<{ key: string; desc: string }> = [
    { key: '{{symbol}}',    desc: 'Asset symbol (e.g. BTCUSDT)'  },
    { key: '{{timeframe}}', desc: 'Screener timeframe (e.g. 1h)' },
    { key: '{{close}}',     desc: 'Candle close price'           },
    { key: '{{open}}',      desc: 'Candle open price'            },
    { key: '{{high}}',      desc: 'Candle high price'            },
    { key: '{{low}}',       desc: 'Candle low price'             },
    { key: '{{volume}}',    desc: 'Candle volume'                },
  ];

  for (const ind of screener.indicators) {
    const t = ind.indicator_type;
    const p = ind.params as Record<string, number | string>;
    const length = p['length'] ?? p['periodK'] ?? p['fast'] ?? '';

    if (['ema', 'sma', 'rsi', 'atr'].includes(t) && length) {
      vars.push({
        key:  `{{${t}_${length}}}`,
        desc: `${t.toUpperCase()} value, length ${length}`,
      });
    } else if (t === 'macd') {
      vars.push(
        { key: '{{macd_macd}}',      desc: 'MACD line value'      },
        { key: '{{macd_signal}}',    desc: 'MACD signal line'     },
        { key: '{{macd_histogram}}', desc: 'MACD histogram value' },
      );
    } else if (t === 'bb') {
      vars.push(
        { key: '{{bb_upper}}',  desc: 'Bollinger upper band'  },
        { key: '{{bb_middle}}', desc: 'Bollinger middle band' },
        { key: '{{bb_lower}}',  desc: 'Bollinger lower band'  },
      );
    } else if (t === 'stochastic') {
      vars.push(
        { key: '{{stoch_k}}', desc: 'Stochastic %K value' },
        { key: '{{stoch_d}}', desc: 'Stochastic %D value' },
      );
    }
  }
  return vars;
}

// ── InsertVariableDropdown ────────────────────────────────────────────────────

function InsertVariableDropdown({
  vars,
  onInsert,
}: {
  vars:     Array<{ key: string; desc: string }>;
  onInsert: (key: string) => void;
}) {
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
          display: 'flex', alignItems: 'center', gap: '5px',
          background: 'transparent',
          border: `1px solid ${open ? '#00e5c3' : '#30363d'}`,
          borderRadius: '5px',
          color: open ? '#00e5c3' : '#7d8590',
          fontSize: '11px', fontWeight: 500,
          padding: '5px 10px', cursor: 'pointer',
        }}
      >
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
        </svg>
        Insert variable
        <svg
          width="10" height="10" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="2"
          style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}
        >
          <polyline points="6 9 12 15 18 9"/>
        </svg>
      </button>

      {open && (
        <div style={{
          position: 'absolute', top: 'calc(100% + 4px)', left: 0,
          zIndex: 30, background: '#161b22',
          border: '1px solid #21262d', borderRadius: '6px',
          overflow: 'hidden', minWidth: '260px',
          boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
        }}>
          {vars.map(({ key, desc }) => (
            <button
              key={key}
              onClick={() => { onInsert(key); setOpen(false); }}
              style={{
                width: '100%', display: 'flex',
                alignItems: 'center', justifyContent: 'space-between',
                padding: '8px 12px', gap: '12px',
                background: 'transparent', border: 'none',
                cursor: 'pointer', textAlign: 'left',
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLButtonElement).style.background = '#1c2128';
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLButtonElement).style.background = 'transparent';
              }}
            >
              <span style={{
                fontSize: '11px', fontFamily: 'monospace',
                color: '#00e5c3', fontWeight: 600,
                whiteSpace: 'nowrap', flexShrink: 0,
              }}>
                {key}
              </span>
              <span style={{
                fontSize: '11px', color: '#484f58',
                textAlign: 'right', lineHeight: '1.3',
              }}>
                {desc}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Toggle component ──────────────────────────────────────────────────────────

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!on)}
      style={{
        width: '30px', height: '16px', borderRadius: '99px',
        background: on ? '#00e5c3' : '#30363d',
        border: 'none', cursor: 'pointer', position: 'relative',
        flexShrink: 0, transition: 'background 0.2s',
      }}
    >
      <span style={{
        position: 'absolute', top: '2.5px',
        width: '11px', height: '11px', borderRadius: '50%',
        background: '#fff', transition: 'left 0.2s, right 0.2s',
        ...(on ? { right: '2.5px' } : { left: '2.5px' }),
      }} />
    </button>
  );
}

// ── Section component ─────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ padding: '16px 20px', borderBottom: '1px solid #21262d' }}>
      <p style={{
        fontSize: '10px', fontWeight: 700, letterSpacing: '0.12em',
        textTransform: 'uppercase', color: '#484f58', marginBottom: '12px',
      }}>
        {title}
      </p>
      {children}
    </div>
  );
}

// ── buildFullPreview ──────────────────────────────────────────────────────────

function buildFullPreview(
  screener:  Screener,
  customMsg: string,
  vars:      Record<string, string>,
  values:    ScreenerValues | null,
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let k = 0;

  const line = (content: React.ReactNode) =>
    nodes.push(<div key={k++} style={{ marginBottom: '2px' }}>{content}</div>);

  const blank = () =>
    nodes.push(<div key={k++} style={{ height: '6px' }} />);

  const sectionLabel = (text: string) =>
    nodes.push(
      <div key={k++} style={{
        fontSize: '10px', fontWeight: 700, letterSpacing: '0.1em',
        color: '#484f58', marginBottom: '3px', marginTop: '2px',
      }}>
        {text}
      </div>
    );

  const mono = (text: string, color = '#c9d1d9') =>
    <span style={{ fontFamily: 'monospace', color }}>{text}</span>;

  // ── 1. Screener name (always) ────────────────────────────────────────────
  line(
    <span style={{ fontSize: '13px', fontWeight: 700, color: '#e6edf3' }}>
      🔔 {screener.name}
    </span>
  );
  blank();

  // ── 2. Indicator values ──────────────────────────────────────────────────
  if (screener.showIndicators !== false && values && Object.keys(values.indicators).length > 0) {
    sectionLabel('INDICATORS');
    for (const [key, val] of Object.entries(values.indicators)) {
      if (val === null) continue;
      if (typeof val === 'object') {
        for (const [outKey, outVal] of Object.entries(val)) {
          line(
            <span>
              {mono(`${indicatorKeyLabel(key, outKey)}: `, '#7d8590')}
              {mono((outVal as number).toFixed(4), '#00e5c3')}
            </span>
          );
        }
      } else {
        line(
          <span>
            {mono(`${indicatorKeyLabel(key)}: `, '#7d8590')}
            {mono((val as number).toFixed(4), '#00e5c3')}
          </span>
        );
      }
    }
    blank();
  }

  // ── 3. OHLCV values ──────────────────────────────────────────────────────
  if (screener.showOhlcv !== false && values?.candle) {
    // Collect OHLCV fields referenced in conditions; fall back to close only
    const usedSet = new Set<string>();
    for (const cond of screener.conditions) {
      const lo = cond.left_operand  as OperandObj;
      const ro = cond.right_operand as OperandObj;
      if (lo.ohlcv) usedSet.add(lo.ohlcv);
      if (ro.ohlcv) usedSet.add(ro.ohlcv);
    }
    const fieldOrder = ['open', 'high', 'low', 'close', 'volume'];
    const toShow = usedSet.size > 0
      ? fieldOrder.filter((f) => usedSet.has(f))
      : ['close'];

    sectionLabel('OHLCV');
    const candle = values.candle;
    const candleMap: Record<string, number> = {
      open: candle.open, high: candle.high,
      low:  candle.low,  close: candle.close, volume: candle.volume,
    };
    for (const field of toShow) {
      const v = candleMap[field];
      if (v !== undefined) {
        line(
          <span>
            {mono(`${field.charAt(0).toUpperCase() + field.slice(1)}: `, '#7d8590')}
            {mono(v.toFixed(field === 'volume' ? 4 : 2), '#e6edf3')}
          </span>
        );
      }
    }
    blank();
  }

  // ── 4. Conditions ────────────────────────────────────────────────────────
  if (screener.showConditions !== false) {
    sectionLabel('CONDITIONS');
    screener.conditions.forEach((cond, i) => {
      const lo = cond.left_operand  as OperandObj;
      const ro = cond.right_operand as OperandObj;
      line(
        <span>
          {i > 0 && (
            <span style={{
              fontSize: '9px', fontWeight: 700, marginRight: '5px',
              color: cond.logic_operator === 'OR' ? '#f7931a' : '#00e5c3',
            }}>
              {cond.logic_operator}
            </span>
          )}
          {mono(operandLabel(lo), '#c9d1d9')}
          {' '}
          <span style={{ color: '#00e5c3', fontWeight: 600 }}>
            {operatorLabel(cond.condition_type)}
          </span>
          {' '}
          {mono(operandLabel(ro), '#c9d1d9')}
        </span>
      );
    });
    blank();
  }

  // ── 5. Custom message ────────────────────────────────────────────────────
  if (customMsg.trim()) {
    line(<span>{interpolatePreview(customMsg, vars)}</span>);
    blank();
  }

  // ── 6. Timestamp + branding ──────────────────────────────────────────────
  const now = new Date().toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit', month: 'short',
    hour: '2-digit', minute: '2-digit',
    hour12: false,
  });
  line(mono(now,                  '#484f58'));
  line(mono('byScript Screener',  '#3d444d'));

  return nodes;
}

// ── Main component ────────────────────────────────────────────────────────────

interface ScreenerDetailPanelProps {
  screener:  Screener | null;
  values:    ScreenerValues | null;
  onClose:   () => void;
  onEdit:    (s: Screener) => void;
  onToggle:  (id: number) => void;
  onDelete:  (id: number) => void;
  onUpdated: (s: Screener) => void;
}

export function ScreenerDetailPanel({
  screener, values, onClose, onEdit, onToggle, onDelete, onUpdated,
}: ScreenerDetailPanelProps) {
  const panelRef    = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [customMsg,   setCustomMsg]   = useState('');
  const [savingMsg,   setSavingMsg]   = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [signals,     setSignals]     = useState<SignalEvent[]>([]);
  const [loadingSig,  setLoadingSig]  = useState(false);

  // Sync when screener changes
  useEffect(() => {
    if (!screener) return;
    setCustomMsg(screener.customMessage ?? '');
    setLoadingSig(true);
    getScreenerSignals(screener.id, 5)
      .then((r) => setSignals(r.data))
      .catch(() => setSignals([]))
      .finally(() => setLoadingSig(false));
  }, [screener?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  // Close on outside click
  useEffect(() => {
    if (!screener) return;
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [screener, onClose]);

  const handleSetting = useCallback(async (patch: Parameters<typeof updateScreener>[1]) => {
    if (!screener) return;
    try {
      const updated = await updateScreener(screener.id, patch);
      onUpdated(updated);
    } catch { /* ignore */ }
  }, [screener, onUpdated]);

  const handleCustomMsg = (val: string) => {
    setCustomMsg(val);
    setShowPreview(false);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      if (!screener) return;
      setSavingMsg(true);
      await handleSetting({ custom_message: val.trim() || null });
      setSavingMsg(false);
    }, 1000);
  };

  const handleInsertVariable = (varKey: string) => {
    const el = textareaRef.current;
    if (!el) {
      const newVal = customMsg + varKey;
      setCustomMsg(newVal);
      handleCustomMsg(newVal);
      return;
    }

    const start  = el.selectionStart ?? customMsg.length;
    const end    = el.selectionEnd   ?? customMsg.length;
    const newVal = customMsg.slice(0, start) + varKey + customMsg.slice(end);

    setCustomMsg(newVal);
    handleCustomMsg(newVal);

    requestAnimationFrame(() => {
      el.focus();
      const pos = start + varKey.length;
      el.setSelectionRange(pos, pos);
    });
  };

  if (!screener) return null;

  const ticker      = screener.symbol.replace('USDT', '');
  const isActive    = screener.enabled;
  const previewVars = buildPreviewVars(screener, values);

  return (
    <>
      {/* Backdrop */}
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 40 }} />

      {/* Panel */}
      <div
        ref={panelRef}
        style={{
          position: 'fixed', right: 0, top: 0,
          height: '100%', width: '100%', maxWidth: '360px',
          background: '#161b22', borderLeft: '1px solid #21262d',
          zIndex: 50, display: 'flex', flexDirection: 'column',
          boxShadow: '-8px 0 32px rgba(0,0,0,0.4)',
        }}
      >
        {/* Header */}
        <div style={{ padding: '18px 20px 16px', borderBottom: '1px solid #21262d', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ fontSize: '20px', fontWeight: 700, color: '#e6edf3', letterSpacing: '-0.01em' }}>
                  {ticker}
                  <span style={{ color: '#7d8590', fontWeight: 400, fontSize: '14px' }}>/USDT</span>
                </span>
                <span style={{
                  fontSize: '10px', color: '#7d8590',
                  background: '#0d1117', border: '1px solid #21262d',
                  padding: '2px 7px', borderRadius: '4px', fontFamily: 'monospace',
                }}>
                  {screener.timeframe}
                </span>
              </div>
              <p style={{ fontSize: '12px', color: '#7d8590', marginTop: '3px' }}>{screener.name}</p>
            </div>
            <button
              onClick={onClose}
              style={{
                width: '26px', height: '26px', borderRadius: '6px',
                background: 'transparent', border: '1px solid #21262d',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: '#7d8590', cursor: 'pointer',
              }}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="18" y1="6" x2="6" y2="18"/>
                <line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div style={{ flex: 1, overflowY: 'auto' }}>

          {/* Status */}
          <Section title="Status">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                <span style={{
                  width: '7px', height: '7px', borderRadius: '50%',
                  background: isActive ? '#3fb950' : '#7d8590', display: 'inline-block',
                }} />
                <span style={{ fontSize: '13px', fontWeight: 500, color: isActive ? '#3fb950' : '#7d8590' }}>
                  {isActive ? 'Active' : 'Paused'}
                </span>
              </div>
              <button
                onClick={() => onToggle(screener.id)}
                style={{
                  fontSize: '11px', color: '#7d8590',
                  background: 'transparent', border: '1px solid #21262d',
                  borderRadius: '5px', padding: '4px 12px', cursor: 'pointer',
                }}
              >
                {isActive ? 'Pause' : 'Resume'}
              </button>
            </div>
          </Section>

          {/* Conditions */}
          <Section title="Conditions">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {screener.conditions.map((cond, i) => {
                // snake_case: left_operand, right_operand, logic_operator, condition_type
                const lo = cond.left_operand  as OperandObj;
                const ro = cond.right_operand as OperandObj;
                return (
                  <div key={cond.id}>
                    {i > 0 && (
                      <span style={{
                        display: 'inline-block',
                        fontSize: '9px', fontWeight: 700, letterSpacing: '0.08em',
                        padding: '2px 6px', borderRadius: '3px', marginBottom: '4px',
                        background: cond.logic_operator === 'OR'
                          ? 'rgba(247,147,26,0.1)' : 'rgba(0,229,195,0.08)',
                        color: cond.logic_operator === 'OR' ? '#f7931a' : '#00e5c3',
                      }}>
                        {cond.logic_operator}
                      </span>
                    )}
                    <div style={{ fontSize: '12px', fontFamily: 'monospace', color: '#c9d1d9' }}>
                      {operandLabel(lo)}
                      {' '}
                      <span style={{ color: '#00e5c3', fontWeight: 600 }}>
                        {operatorLabel(cond.condition_type)}
                      </span>
                      {' '}
                      {operandLabel(ro)}
                    </div>
                  </div>
                );
              })}
            </div>
          </Section>

          {/* Indicator Values */}
          {values && Object.keys(values.indicators).length > 0 && (
            <Section title="Indicator Values">
              <div>
                {Object.entries(values.indicators).map(([key, val]) => {
                  if (val === null) return null;
                  if (typeof val === 'object') {
                    return Object.entries(val).map(([outKey, outVal]) => (
                      <div key={`${key}-${outKey}`} style={{
                        display: 'flex', justifyContent: 'space-between',
                        padding: '5px 0', borderBottom: '1px solid rgba(33,38,45,0.6)',
                      }}>
                        <span style={{ fontSize: '12px', color: '#7d8590' }}>
                          {indicatorKeyLabel(key, outKey)}
                        </span>
                        <span style={{ fontSize: '12px', fontFamily: 'monospace', color: '#e6edf3', fontWeight: 500 }}>
                          {(outVal as number).toLocaleString('en-US', { maximumFractionDigits: 4 })}
                        </span>
                      </div>
                    ));
                  }
                  return (
                    <div key={key} style={{
                      display: 'flex', justifyContent: 'space-between',
                      padding: '5px 0', borderBottom: '1px solid rgba(33,38,45,0.6)',
                    }}>
                      <span style={{ fontSize: '12px', color: '#7d8590' }}>
                        {indicatorKeyLabel(key)}
                      </span>
                      <span style={{ fontSize: '12px', fontFamily: 'monospace', color: '#e6edf3', fontWeight: 500 }}>
                        {(val as number).toLocaleString('en-US', { maximumFractionDigits: 4 })}
                      </span>
                    </div>
                  );
                })}
                {values.candle && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0' }}>
                    <span style={{ fontSize: '12px', color: '#e6edf3' }}>Close</span>
                    <span style={{ fontSize: '12px', fontFamily: 'monospace', color: '#00e5c3', fontWeight: 600 }}>
                      {values.candle.close.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                    </span>
                  </div>
                )}
              </div>
            </Section>
          )}

          {/* Notifications */}
          <Section title="Notifications">
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              paddingBottom: '10px', marginBottom: '10px', borderBottom: '1px solid #21262d',
            }}>
              <span style={{ fontSize: '13px', color: '#c9d1d9' }}>Enabled</span>
              <Toggle
                on={screener.notificationsEnabled !== false}
                onChange={(v) => void handleSetting({ notifications_enabled: v })}
              />
            </div>

            {/* Sub-toggles */}
            {([
              { label: 'Indicator Values', key: 'show_indicators', val: screener.showIndicators !== false },
              { label: 'OHLCV Values',     key: 'show_ohlcv',      val: screener.showOhlcv     !== false },
              { label: 'Conditions',       key: 'show_conditions', val: screener.showConditions !== false },
            ] as { label: string; key: string; val: boolean }[]).map(({ label, key, val }) => (
              <div key={key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '5px 0' }}>
                <span style={{ fontSize: '12px', color: '#7d8590' }}>{label}</span>
                <Toggle
                  on={val}
                  onChange={(v) => void handleSetting({ [key]: v } as Parameters<typeof updateScreener>[1])}
                />
              </div>
            ))}

            {/* Custom message */}
            <div style={{ marginTop: '14px' }}>
              {/* Label + saving indicator */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                <span style={{
                  fontSize: '10px', fontWeight: 700,
                  letterSpacing: '0.1em', textTransform: 'uppercase',
                  color: '#484f58',
                }}>
                  Custom message
                </span>
                {savingMsg && (
                  <span style={{ fontSize: '10px', color: '#484f58' }}>Saving…</span>
                )}
              </div>

              {/* Textarea with ref */}
              <textarea
                ref={textareaRef}
                value={customMsg}
                onChange={(e) => handleCustomMsg(e.target.value)}
                placeholder={`{{symbol}} signal at {{close}}…`}
                rows={3}
                style={{
                  width: '100%', background: '#0d1117',
                  border: '1px solid #21262d', borderRadius: '5px',
                  padding: '8px 10px', fontSize: '12px',
                  fontFamily: 'monospace', color: '#00e5c3',
                  lineHeight: '1.5', resize: 'none', outline: 'none',
                  display: 'block', marginBottom: '8px',
                  boxSizing: 'border-box',
                }}
              />

              {/* Insert variable dropdown */}
              <InsertVariableDropdown
                vars={buildAvailableVarsWithDesc(screener)}
                onInsert={handleInsertVariable}
              />

              {/* Preview button + result */}
              <div style={{ marginTop: '10px' }}>
                <button
                  onClick={() => setShowPreview((v) => !v)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '5px',
                    background: 'transparent',
                    border: '1px solid #30363d',
                    borderRadius: '5px',
                    color: '#7d8590', fontSize: '11px', fontWeight: 500,
                    padding: '5px 10px', cursor: 'pointer',
                    marginBottom: showPreview ? '8px' : 0,
                  }}
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                    <circle cx="12" cy="12" r="3"/>
                  </svg>
                  {showPreview ? 'Hide preview' : 'Preview alert'}
                </button>

                {showPreview && (
                  <div style={{
                    background: '#0d1117', border: '1px solid #21262d',
                    borderRadius: '5px', padding: '8px 10px',
                    fontSize: '12px', lineHeight: '1.7',
                    fontFamily: 'monospace',
                  }}>
                    {buildFullPreview(screener, customMsg, previewVars, values)}
                  </div>
                )}
              </div>
            </div>
          </Section>

          {/* Signal History */}
          <Section title="Signal History">
            {loadingSig ? (
              <p style={{ fontSize: '11px', color: '#484f58', fontFamily: 'monospace' }}>Loading…</p>
            ) : signals.length === 0 ? (
              <p style={{ fontSize: '12px', color: '#484f58', fontStyle: 'italic' }}>No signals yet</p>
            ) : (
              <div>
                {signals.map((sig) => (
                  <div key={sig.id} style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '7px 0', borderBottom: '1px solid rgba(33,38,45,0.5)',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{
                        width: '5px', height: '5px', borderRadius: '50%',
                        background: '#00e5c3', display: 'inline-block', flexShrink: 0,
                      }} />
                      <span style={{ fontSize: '11px', fontFamily: 'monospace', color: '#7d8590' }}>
                        {formatTime(sig.candleCloseTime)}
                      </span>
                    </div>
                    <span style={{ fontSize: '11px', fontFamily: 'monospace', color: '#e6edf3', fontWeight: 500 }}>
                      {sig.price.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Section>

        </div>

        {/* Footer */}
        <div style={{
          padding: '14px 20px', borderTop: '1px solid #21262d',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          background: '#0d1117', flexShrink: 0,
        }}>
          <button
            onClick={() => { onDelete(screener.id); onClose(); }}
            style={{ fontSize: '12px', color: '#f85149', background: 'transparent', border: 'none', cursor: 'pointer', fontWeight: 500 }}
          >
            Delete screener
          </button>
          <button
            onClick={() => { onEdit(screener); onClose(); }}
            style={{
              fontSize: '12px', color: '#0d1117', background: '#00e5c3',
              border: 'none', borderRadius: '6px', padding: '7px 16px',
              cursor: 'pointer', fontWeight: 700, letterSpacing: '0.04em',
            }}
          >
            Edit Screener
          </button>
        </div>
      </div>
    </>
  );
}
