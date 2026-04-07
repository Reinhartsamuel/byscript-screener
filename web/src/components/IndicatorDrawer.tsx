'use client';

import React, { useState, useRef, useEffect } from 'react';
import type { ActiveIndicators, IndicatorConfig } from '@/lib/indicators';

// ─── Catalog ──────────────────────────────────────────────────────────────────

const CATALOG = [
  { type: 'ema'    as const, name: 'Moving Average Exponential',        abbr: 'EMA'   },
  { type: 'sma'    as const, name: 'Simple Moving Average',             abbr: 'SMA'   },
  { type: 'wma'    as const, name: 'Moving Average Weighted',           abbr: 'WMA'   },
  { type: 'bb'     as const, name: 'Bollinger Bands',                   abbr: 'BB'    },
  { type: 'rsi'    as const, name: 'Relative Strength Index',           abbr: 'RSI'   },
  { type: 'macd'   as const, name: 'Moving Avg Convergence Divergence', abbr: 'MACD'  },
  { type: 'stoch'  as const, name: 'Stochastic',                        abbr: 'Stoch' },
  { type: 'atr'    as const, name: 'Average True Range',                abbr: 'ATR'   },
  { type: 'obv'    as const, name: 'On Balance Volume',                 abbr: 'OBV'   },
  { type: 'volume' as const, name: 'Volume',                            abbr: 'Vol'   },
];

const STYLE_COLORS = ['#f6c90e', '#00e5c3', '#38bdf8', '#a78bfa', '#f87171', '#34d399', '#fb923c', '#e879f9'];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getIndColor(ind: IndicatorConfig): string {
  if (ind.type === 'ema' || ind.type === 'sma' || ind.type === 'wma') return ind.color;
  const MAP: Partial<Record<IndicatorConfig['type'], string>> = {
    bb: '#f59e0b', rsi: '#a78bfa', macd: '#38bdf8',
    stoch: '#34d399', atr: '#fb923c', obv: '#22d3ee', volume: '#64748b',
  };
  return MAP[ind.type] ?? '#7d8590';
}

function getIndLabel(ind: IndicatorConfig): string {
  switch (ind.type) {
    case 'ema':    return `EMA(${ind.period})`;
    case 'sma':    return `SMA(${ind.period})`;
    case 'wma':    return `WMA(${ind.period})`;
    case 'bb':     return `BB(${ind.period},${ind.stdDev})`;
    case 'rsi':    return `RSI(${ind.period})`;
    case 'macd':   return `MACD(${ind.fast},${ind.slow},${ind.signal})`;
    case 'stoch':  return `Stoch(${ind.kPeriod},${ind.dPeriod})`;
    case 'atr':    return `ATR(${ind.period})`;
    case 'obv':    return 'OBV';
    case 'volume': return 'Vol';
  }
}

// ─── Shared style tokens ──────────────────────────────────────────────────────

const SL: React.CSSProperties = {
  display: 'block', fontSize: '10px', fontWeight: 700, color: '#3d444d',
  letterSpacing: '0.6px', textTransform: 'uppercase', marginBottom: '4px',
};
const FL: React.CSSProperties = {
  display: 'block', fontSize: '11px', color: '#7d8590',
  fontWeight: 500, marginBottom: '4px',
};
const FI: React.CSSProperties = {
  background: '#0d1117', border: '1px solid #21262d', borderRadius: '5px',
  padding: '5px 8px', fontSize: '12px', color: '#e6edf3',
  fontFamily: 'monospace', outline: 'none', boxSizing: 'border-box',
};

// ─── NumberSliderRow ──────────────────────────────────────────────────────────

function NumberSliderRow({
  value, min, max, step = 1, color, onChange,
}: {
  value: number; min: number; max: number; step?: number;
  color?: string; onChange: (v: number) => void;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
      <input
        type="number" value={value} min={min} max={max} step={step}
        onChange={(e) => onChange(Math.min(max, Math.max(min, Number(e.target.value))))}
        style={{ ...FI, width: '72px' }}
        onFocus={(e) => { (e.target as HTMLInputElement).style.borderColor = '#00e5c3'; }}
        onBlur={(e)  => { (e.target as HTMLInputElement).style.borderColor = '#21262d'; }}
      />
      <input
        type="range" value={value} min={min} max={max} step={step}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ flex: 1, accentColor: color ?? '#00e5c3', cursor: 'pointer' }}
      />
    </div>
  );
}

// ─── Toggle ───────────────────────────────────────────────────────────────────

function Toggle({ on, onChange }: { on: boolean; onChange: () => void }) {
  return (
    <button
      onClick={onChange}
      style={{
        width: '30px', height: '16px', borderRadius: '99px',
        background: on ? '#00e5c3' : '#30363d',
        border: 'none', cursor: 'pointer', position: 'relative', flexShrink: 0,
      }}
    >
      <span style={{
        position: 'absolute', top: '2.5px',
        width: '11px', height: '11px', borderRadius: '50%', background: '#fff',
        transition: 'left 0.15s, right 0.15s',
        ...(on ? { right: '2.5px' } : { left: '2.5px' }),
      }} />
    </button>
  );
}

// ─── Field wrapper ────────────────────────────────────────────────────────────

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: '10px' }}>
      <span style={FL}>{label}</span>
      {children}
    </div>
  );
}

// ─── LiveValueRow ─────────────────────────────────────────────────────────────

function LiveValueRow({
  ind, seriesMapRef,
}: {
  ind: IndicatorConfig;
  seriesMapRef?: { current: Record<string, any> };
}) {
  const color = getIndColor(ind);

  const readLastVal = (key: string): string => {
    const series = seriesMapRef?.current[key];
    if (!series) return '—';
    try {
      const data = (series.data() as Array<{ value: number }>);
      const last  = data[data.length - 1];
      if (last && typeof last.value === 'number') return last.value.toFixed(2);
    } catch { /* ignore */ }
    return '—';
  };

  type RowDef = { label: string; domId: string; val: string };
  let rows: RowDef[];

  switch (ind.type) {
    case 'bb':
      rows = [
        { label: 'Upper', domId: `chart-drawer-val-${ind.id}-upper`,  val: readLastVal(`${ind.id}-upper`) },
        { label: 'Mid',   domId: `chart-drawer-val-${ind.id}-middle`, val: readLastVal(ind.id) },
        { label: 'Lower', domId: `chart-drawer-val-${ind.id}-lower`,  val: readLastVal(`${ind.id}-lower`) },
      ];
      break;
    case 'macd':
      rows = [
        { label: 'MACD',   domId: `chart-drawer-val-${ind.id}`,        val: '—' },
        { label: 'Signal', domId: `chart-drawer-val-${ind.id}-signal`, val: '—' },
        { label: 'Hist',   domId: `chart-drawer-val-${ind.id}-hist`,   val: '—' },
      ];
      break;
    case 'stoch':
      rows = [
        { label: 'K', domId: `chart-drawer-val-${ind.id}`,   val: readLastVal(ind.id) },
        { label: 'D', domId: `chart-drawer-val-${ind.id}-d`, val: readLastVal(`${ind.id}-d`) },
      ];
      break;
    default:
      rows = [{ label: getIndLabel(ind), domId: `chart-drawer-val-${ind.id}`, val: readLastVal(ind.id) }];
  }

  return (
    <div style={{ marginTop: '14px' }}>
      <span style={SL}>Live value</span>
      <div style={{ background: '#0d1117', border: '1px solid #21262d', borderRadius: '6px', overflow: 'hidden' }}>
        {rows.map((row, i) => (
          <div key={row.label} style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '6px 8px',
            borderTop: i > 0 ? '1px solid #161b22' : 'none',
          }}>
            <span style={{ fontSize: '11px', color: '#7d8590', fontFamily: 'monospace' }}>{row.label}</span>
            <span id={row.domId} style={{ fontSize: '12px', fontWeight: 600, fontFamily: 'monospace', color }}>
              {row.val}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── NumInput helper ──────────────────────────────────────────────────────────

function NumInput({ value, min, onChange }: { value: number; min?: number; onChange: (v: number) => void }) {
  return (
    <input
      type="number" value={value} min={min ?? 1}
      onChange={(e) => onChange(Number(e.target.value))}
      style={{ ...FI, width: '72px' }}
      onFocus={(e) => { (e.target as HTMLInputElement).style.borderColor = '#00e5c3'; }}
      onBlur={(e)  => { (e.target as HTMLInputElement).style.borderColor = '#21262d'; }}
    />
  );
}

// ─── SettingsTab ──────────────────────────────────────────────────────────────

function SettingsTab({ ind, onUpdate, seriesMapRef }: {
  ind: IndicatorConfig;
  onUpdate: (u: IndicatorConfig) => void;
  seriesMapRef?: { current: Record<string, any> };
}) {
  const color = getIndColor(ind);
  const patch = (key: string, val: unknown) => onUpdate({ ...ind, [key]: val } as IndicatorConfig);

  return (
    <div style={{ padding: '12px', overflowY: 'auto', flex: 1 }}>
      <span style={SL}>Parameters</span>

      {(ind.type === 'ema' || ind.type === 'sma' || ind.type === 'wma') && (
        <Field label="Length">
          <NumberSliderRow value={ind.period} min={1} max={500} color={color}
            onChange={(v) => patch('period', v)} />
        </Field>
      )}

      {ind.type === 'rsi' && (
        <Field label="Length">
          <NumberSliderRow value={ind.period} min={1} max={100} color={color}
            onChange={(v) => patch('period', v)} />
        </Field>
      )}

      {ind.type === 'atr' && (
        <Field label="Length">
          <NumberSliderRow value={ind.period} min={1} max={100} color={color}
            onChange={(v) => patch('period', v)} />
        </Field>
      )}

      {ind.type === 'bb' && (<>
        <Field label="Length">
          <NumberSliderRow value={ind.period} min={1} max={500} color={color}
            onChange={(v) => patch('period', v)} />
        </Field>
        <Field label="Multiplier">
          <NumInput value={ind.stdDev} min={0.1} onChange={(v) => patch('stdDev', v)} />
        </Field>
      </>)}

      {ind.type === 'macd' && (<>
        <Field label="Fast length"><NumInput value={ind.fast}   onChange={(v) => patch('fast',   v)} /></Field>
        <Field label="Slow length"><NumInput value={ind.slow}   onChange={(v) => patch('slow',   v)} /></Field>
        <Field label="Signal length"><NumInput value={ind.signal} onChange={(v) => patch('signal', v)} /></Field>
      </>)}

      {ind.type === 'stoch' && (<>
        <Field label="K length"><NumInput value={ind.kPeriod} onChange={(v) => patch('kPeriod', v)} /></Field>
        <Field label="D length"><NumInput value={ind.dPeriod} onChange={(v) => patch('dPeriod', v)} /></Field>
      </>)}

      {(ind.type === 'obv' || ind.type === 'volume') && (
        <p style={{ fontSize: '11px', color: '#484f58', fontStyle: 'italic', marginBottom: '10px' }}>
          No configurable parameters.
        </p>
      )}

      <LiveValueRow ind={ind} seriesMapRef={seriesMapRef} />
    </div>
  );
}

// ─── StyleTab ─────────────────────────────────────────────────────────────────

function StyleTab({ ind, onUpdate, visibility, onToggleVisibility, seriesMapRef }: {
  ind:                IndicatorConfig;
  onUpdate:           (u: IndicatorConfig) => void;
  visibility:         Record<string, boolean>;
  onToggleVisibility: (id: string) => void;
  seriesMapRef?:      { current: Record<string, any> };
}) {
  const [lineWidth, setLineWidth] = useState((ind as { lineWidth?: number }).lineWidth ?? 1);
  const hasColor  = ind.type === 'ema' || ind.type === 'sma' || ind.type === 'wma';
  const lineColor = getIndColor(ind);
  const isVisible = visibility[ind.id] !== false;

  return (
    <div style={{ padding: '12px', overflowY: 'auto', flex: 1 }}>

      {/* Color swatches */}
      <div style={{ marginBottom: '14px' }}>
        <span style={SL}>Line color</span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
          {STYLE_COLORS.map((c) => (
            <button
              key={c}
              onClick={() => {
                if (hasColor) {
                  onUpdate({ ...ind, color: c } as IndicatorConfig);
                  seriesMapRef?.current[ind.id]?.applyOptions({ color: c });
                }
              }}
              style={{
                width: '20px', height: '20px', borderRadius: '50%', background: c,
                border: lineColor === c ? '2px solid #e6edf3' : '2px solid transparent',
                cursor: hasColor ? 'pointer' : 'not-allowed',
                padding: 0, opacity: hasColor ? 1 : 0.35,
              }}
            />
          ))}
        </div>
        {!hasColor && (
          <p style={{ fontSize: '10px', color: '#3d444d', marginTop: '6px' }}>
            Color is fixed for this indicator type.
          </p>
        )}
      </div>

      {/* Line width */}
      <div style={{ marginBottom: '14px' }}>
        <span style={SL}>Line width</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <input
            type="range" min={1} max={4} step={1} value={lineWidth}
            onChange={(e) => {
              const v = Number(e.target.value);
              setLineWidth(v);
              onUpdate({ ...ind, lineWidth: v } as IndicatorConfig);
              seriesMapRef?.current[ind.id]?.applyOptions({ lineWidth: v });
            }}
            style={{ flex: 1, accentColor: lineColor, cursor: 'pointer' }}
          />
          <span style={{ fontSize: '12px', fontFamily: 'monospace', color: '#e6edf3', minWidth: '12px' }}>
            {lineWidth}
          </span>
        </div>
      </div>

      {/* Visibility */}
      <div>
        <span style={SL}>Display</span>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={FL}>Show on chart</span>
          <Toggle on={isVisible} onChange={() => onToggleVisibility(ind.id)} />
        </div>
      </div>
    </div>
  );
}

// ─── EditBody ─────────────────────────────────────────────────────────────────

function EditBody({ ind, onUpdate, visibility, onToggleVisibility, seriesMapRef }: {
  ind:                IndicatorConfig;
  onUpdate:           (u: IndicatorConfig) => void;
  visibility:         Record<string, boolean>;
  onToggleVisibility: (id: string) => void;
  seriesMapRef?:      { current: Record<string, any> };
}) {
  const [tab, setTab] = useState<'settings' | 'style'>('settings');

  return (<>
    {/* Tab bar */}
    <div style={{ display: 'flex', borderBottom: '1px solid #21262d', flexShrink: 0 }}>
      {(['settings', 'style'] as const).map((t) => (
        <button
          key={t}
          onClick={() => setTab(t)}
          style={{
            flex: 1, padding: '8px 0', fontSize: '11px', fontWeight: 500,
            color: tab === t ? '#00e5c3' : '#7d8590',
            background: 'transparent', border: 'none',
            borderBottom: `2px solid ${tab === t ? '#00e5c3' : 'transparent'}`,
            cursor: 'pointer', textTransform: 'capitalize',
            transition: 'color 0.12s, border-color 0.12s',
          }}
        >
          {t.charAt(0).toUpperCase() + t.slice(1)}
        </button>
      ))}
    </div>

    {tab === 'settings'
      ? <SettingsTab ind={ind} onUpdate={onUpdate} seriesMapRef={seriesMapRef} />
      : <StyleTab ind={ind} onUpdate={onUpdate} visibility={visibility} onToggleVisibility={onToggleVisibility} seriesMapRef={seriesMapRef} />
    }
  </>);
}

// ─── PickerBody ───────────────────────────────────────────────────────────────

function PickerBody({
  onAdd, onClose,
}: {
  onAdd:    (type: IndicatorConfig['type']) => void;
  onClose:  () => void;
}) {
  const [search,   setSearch]   = useState('');
  const [selected, setSelected] = useState<IndicatorConfig['type'] | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => searchRef.current?.focus(), 50);
    return () => clearTimeout(t);
  }, []);

  const q        = search.trim().toLowerCase();
  const filtered = q
    ? CATALOG.filter((c) => c.name.toLowerCase().includes(q) || c.abbr.toLowerCase().includes(q))
    : CATALOG;

  return (<>
    {/* Search */}
    <div style={{
      display: 'flex', alignItems: 'center', gap: '8px',
      background: '#0d1117', borderBottom: '1px solid #21262d',
      padding: '8px 10px', flexShrink: 0,
    }}>
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#484f58" strokeWidth="2">
        <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
      </svg>
      <input
        ref={searchRef}
        type="text" value={search}
        onChange={(e) => { setSearch(e.target.value); setSelected(null); }}
        placeholder="Search..."
        style={{
          flex: 1, background: 'transparent', border: 'none', outline: 'none',
          fontSize: '12px', color: '#e6edf3',
        }}
      />
    </div>

    {/* List */}
    <div style={{ flex: 1, overflowY: 'auto' }}>
      {filtered.map((item) => {
        const isSel = selected === item.type;
        return (
          <div key={item.type} style={{ borderBottom: '1px solid #21262d' }}>
            <button
              onClick={() => setSelected(item.type)}
              style={{
                width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '8px 12px',
                background: isSel ? '#0d2420' : 'transparent',
                border: 'none', cursor: 'pointer', textAlign: 'left',
              }}
              onMouseEnter={(e) => {
                if (!isSel) (e.currentTarget as HTMLButtonElement).style.background = '#1c2128';
              }}
              onMouseLeave={(e) => {
                if (!isSel) (e.currentTarget as HTMLButtonElement).style.background = 'transparent';
              }}
            >
              <span style={{ fontSize: '12px', color: isSel ? '#00e5c3' : '#e6edf3' }}>
                {item.name}
              </span>
              <span style={{
                fontSize: '11px', fontFamily: 'monospace',
                background: isSel ? '#0a3530' : '#1c2128',
                padding: '2px 6px', borderRadius: '3px',
                color: isSel ? '#00e5c3' : '#3d444d',
                flexShrink: 0, marginLeft: '8px',
              }}>
                {item.abbr}
              </span>
            </button>
          </div>
        );
      })}
    </div>

    {/* Footer */}
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px',
      padding: '10px 12px', borderTop: '1px solid #21262d', flexShrink: 0,
    }}>
      <button
        onClick={onClose}
        style={{
          fontSize: '12px', color: '#7d8590', background: 'transparent',
          border: '1px solid #21262d', borderRadius: '5px',
          padding: '5px 14px', cursor: 'pointer',
        }}
      >
        Cancel
      </button>
      <button
        onClick={() => { if (selected) onAdd(selected); }}
        disabled={!selected}
        style={{
          fontSize: '12px', fontWeight: 600,
          color: selected ? '#0d1117' : '#484f58',
          background: selected ? '#00e5c3' : '#1c2128',
          border: 'none', borderRadius: '5px',
          padding: '5px 14px', cursor: selected ? 'pointer' : 'not-allowed',
          transition: 'background 0.12s, color 0.12s',
        }}
      >
        Add
      </button>
    </div>
  </>);
}

// ─── IndicatorDrawer (main export) ────────────────────────────────────────────

export interface IndicatorDrawerProps {
  open:               boolean;
  mode:               'picker' | 'edit';
  activeIndicatorId:  string | null;
  indicators:         ActiveIndicators;
  visibility:         Record<string, boolean>;
  onClose:            () => void;
  onAdd:              (type: IndicatorConfig['type']) => void;
  onUpdate:           (updated: IndicatorConfig) => void;
  onToggleVisibility: (id: string) => void;
  seriesMapRef?:      { current: Record<string, any> };
}

export function IndicatorDrawer({
  open, mode, activeIndicatorId, indicators, visibility,
  onClose, onAdd, onUpdate, onToggleVisibility, seriesMapRef,
}: IndicatorDrawerProps) {
  if (!open) return null;

  const activeInd  = activeIndicatorId ? indicators.find((i) => i.id === activeIndicatorId) ?? null : null;
  const editEntry  = activeInd ? CATALOG.find((c) => c.type === activeInd.type) : null;

  return (
    <div style={{
      width: '260px', flexShrink: 0,
      background: '#161b22', borderLeft: '1px solid #21262d',
      display: 'flex', flexDirection: 'column', height: '100%',
      overflow: 'hidden',
    }}>
      {/* Header */}
      <div style={{
        display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
        padding: '12px 12px 10px', borderBottom: '1px solid #21262d', flexShrink: 0,
      }}>
        <div>
          <div style={{ fontSize: '13px', fontWeight: 600, color: '#e6edf3' }}>
            {mode === 'picker' ? 'Add indicator' : (editEntry?.name ?? 'Indicator')}
          </div>
          {mode === 'edit' && editEntry && (
            <div style={{ fontSize: '10px', fontFamily: 'monospace', color: '#3d444d', marginTop: '2px' }}>
              {editEntry.abbr}
            </div>
          )}
        </div>
        <button
          onClick={onClose}
          style={{
            width: '22px', height: '22px', display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'transparent', border: '1px solid #21262d', borderRadius: '4px',
            color: '#7d8590', cursor: 'pointer',
          }}
        >
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
      </div>

      {/* Body */}
      {mode === 'picker' && (
        <PickerBody onAdd={onAdd} onClose={onClose} />
      )}
      {mode === 'edit' && activeInd && (
        <EditBody
          key={activeInd.id}
          ind={activeInd}
          onUpdate={onUpdate}
          visibility={visibility}
          onToggleVisibility={onToggleVisibility}
          seriesMapRef={seriesMapRef}
        />
      )}
    </div>
  );
}
