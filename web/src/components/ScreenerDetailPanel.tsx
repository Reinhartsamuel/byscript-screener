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

function buildAvailableVarsList(screener: Screener): string[] {
  const vars = ['{{symbol}}', '{{timeframe}}', '{{open}}', '{{high}}', '{{low}}', '{{close}}', '{{volume}}'];
  for (const ind of screener.indicators) {
    const t = ind.indicator_type;                                    // ← snake_case
    const p = ind.params as Record<string, number | string>;
    const length = p['length'] ?? p['periodK'] ?? p['fast'] ?? '';
    if (['ema', 'sma', 'rsi', 'atr'].includes(t) && length) {
      vars.push(`{{${t}_${length}}}`);
    } else if (t === 'macd') {
      vars.push('{{macd_macd}}', '{{macd_signal}}', '{{macd_histogram}}');
    } else if (t === 'bb') {
      vars.push('{{bb_upper}}', '{{bb_middle}}', '{{bb_lower}}');
    } else if (t === 'stochastic') {
      vars.push('{{stoch_k}}', '{{stoch_d}}');
    }
  }
  return vars;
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

  if (!screener) return null;

  const ticker       = screener.symbol.replace('USDT', '');
  const isActive     = screener.enabled;
  const previewVars = buildPreviewVars(screener, values);
  const availVars   = buildAvailableVarsList(screener);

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
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                <span style={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#484f58' }}>
                  Custom message
                </span>
                {savingMsg && <span style={{ fontSize: '10px', color: '#484f58' }}>Saving…</span>}
              </div>
              <textarea
                value={customMsg}
                onChange={(e) => handleCustomMsg(e.target.value)}
                placeholder="{{symbol}} signal at {{close}}…"
                rows={3}
                style={{
                  width: '100%', background: '#0d1117',
                  border: '1px solid #21262d', borderRadius: '5px',
                  padding: '8px 10px', fontSize: '12px',
                  fontFamily: 'monospace', color: '#00e5c3',
                  lineHeight: '1.5', resize: 'none', outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
              <p style={{ fontSize: '10px', color: '#3d444d', marginTop: '4px', lineHeight: '1.6' }}>
                {availVars.slice(0, 5).join(' ')}
                {availVars.length > 5 && ` +${availVars.length - 5} more`}
              </p>
              {customMsg.trim() && (
                <div style={{ marginTop: '10px' }}>
                  <button
                    onClick={() => setShowPreview((v) => !v)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: '5px',
                      background: 'transparent',
                      border: '1px solid #30363d',
                      borderRadius: '5px',
                      color: '#7d8590',
                      fontSize: '11px',
                      fontWeight: 500,
                      padding: '5px 10px',
                      cursor: 'pointer',
                      marginBottom: showPreview ? '8px' : 0,
                    }}
                  >
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                      <circle cx="12" cy="12" r="3"/>
                    </svg>
                    {showPreview ? 'Hide preview' : 'Preview message'}
                  </button>

                  {showPreview && (
                    <div style={{
                      background: '#0d1117',
                      border: '1px solid #21262d',
                      borderRadius: '5px',
                      padding: '8px 10px',
                      fontSize: '12px',
                      lineHeight: '1.7',
                      fontFamily: 'monospace',
                    }}>
                      {interpolatePreview(customMsg, previewVars)}
                    </div>
                  )}
                </div>
              )}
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
