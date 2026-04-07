'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import type { Screener, ScreenerValues } from '@/lib/api';
import { updateScreener } from '@/lib/api';

// ── Helpers ──────────────────────────────────────────────────────────────────

function operandLabel(op: { indicator?: string; output?: string; value?: number; ohlcv?: string }): string {
  if (op.ohlcv)               return op.ohlcv.charAt(0).toUpperCase() + op.ohlcv.slice(1);
  if (op.value !== undefined)  return String(op.value);
  if (op.indicator) {
    const [type, paramsStr] = op.indicator.split(':');
    const params = Object.fromEntries(
      (paramsStr ?? '').split(',').filter(Boolean).map((p) => p.split('=') as [string, string])
    );
    const t      = (type ?? '').toUpperCase();
    const length = params['length'] ?? params['periodK'] ?? params['fast'] ?? '';
    const suffix = op.output && op.output !== 'value' ? `·${op.output}` : '';
    return length ? `${t}(${length})${suffix}` : t;
  }
  return '?';
}

function operatorLabel(condType: string): string {
  switch (condType) {
    case 'cross_above': return 'crossover';
    case 'cross_below': return 'crossunder';
    case 'gt':          return '>';
    case 'gte':         return '>=';
    case 'lt':          return '<';
    case 'lte':         return '<=';
    case 'equal':       return '==';
    default:            return condType;
  }
}

function indicatorKeyLabel(key: string): string {
  const [type, paramsStr] = key.split(':');
  const params = Object.fromEntries(
    (paramsStr ?? '').split(',').filter(Boolean).map((p) => p.split('=') as [string, string])
  );
  const t      = (type ?? '').toUpperCase();
  const length = params['length'] ?? params['periodK'] ?? params['fast'] ?? '';
  return length ? `${t}(${length})` : t;
}

function buildAvailableVars(screener: Screener): string[] {
  const vars = ['{{symbol}}', '{{timeframe}}', '{{open}}', '{{high}}', '{{low}}', '{{close}}', '{{volume}}'];
  for (const ind of screener.indicators) {
    const t = ind.indicator_type;
    const p = ind.params as Record<string, number | string>;
    const length = p['length'] ?? p['periodK'] ?? p['fast'] ?? '';
    if (['ema', 'sma', 'rsi', 'atr'].includes(t)) {
      if (length) vars.push(`{{${t}_${length}}}`);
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

// ── Section header ────────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-6">
      <p className="text-[10px] font-semibold text-[var(--text-muted)] uppercase tracking-widest mb-2">
        {title}
      </p>
      {children}
    </div>
  );
}

// ── Toggle row ────────────────────────────────────────────────────────────────

function ToggleRow({
  label, checked, onChange,
}: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between py-2">
      <span className="text-xs text-[var(--text)]">{label}</span>
      <button
        onClick={() => onChange(!checked)}
        className={[
          'relative w-8 h-4 rounded-full transition-colors duration-200',
          checked ? 'bg-indigo-600' : 'bg-[var(--border)]',
        ].join(' ')}
      >
        <span className={[
          'absolute top-0.5 left-0.5 w-3 h-3 rounded-full bg-white shadow transition-transform duration-200',
          checked ? 'translate-x-4' : 'translate-x-0',
        ].join(' ')} />
      </button>
    </div>
  );
}

// ── Main panel ────────────────────────────────────────────────────────────────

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
  screener,
  values,
  onClose,
  onEdit,
  onToggle,
  onDelete,
  onUpdated,
}: ScreenerDetailPanelProps) {
  const panelRef    = useRef<HTMLDivElement>(null);
  const [customMsg,  setCustomMsg]  = useState('');
  const [savingMsg,  setSavingMsg]  = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync local state when screener changes
  useEffect(() => {
    if (screener) setCustomMsg(screener.customMessage ?? '');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screener?.id]);

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) onClose();
    };
    if (screener) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [screener, onClose]);

  const handleSetting = useCallback(async (
    patch: Parameters<typeof updateScreener>[1]
  ) => {
    if (!screener) return;
    try {
      const updated = await updateScreener(screener.id, patch);
      onUpdated(updated);
    } catch { /* ignore */ }
  }, [screener, onUpdated]);

  const handleCustomMsg = (val: string) => {
    setCustomMsg(val);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      if (!screener) return;
      setSavingMsg(true);
      await handleSetting({ custom_message: val || null });
      setSavingMsg(false);
    }, 1000);
  };

  if (!screener) return null;

  const ticker   = screener.symbol.replace('USDT', '');
  const isActive = screener.enabled;
  const availVars = buildAvailableVars(screener);

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/40 z-40" />

      {/* Panel */}
      <div
        ref={panelRef}
        className="fixed right-0 top-0 h-full w-full max-w-sm bg-[var(--bg)] border-l border-[var(--border)] z-50 flex flex-col shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)] shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-bold text-[var(--text)]">
                {ticker}<span className="text-[var(--text-muted)] font-normal text-sm">/USDT</span>
              </span>
              <span className="font-mono text-xs bg-[var(--surface)] border border-[var(--border)] text-[var(--text-muted)] px-1.5 py-0.5 rounded">
                {screener.timeframe}
              </span>
            </div>
            {screener.name && (
              <p className="text-xs text-[var(--text-muted)] mt-0.5">{screener.name}</p>
            )}
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface)] transition-colors"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto px-5 py-5">

          {/* Status */}
          <Section title="Status">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className={[
                  'w-1.5 h-1.5 rounded-full',
                  isActive
                    ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.6)]'
                    : 'bg-[var(--text-muted)]',
                ].join(' ')} />
                <span className={[
                  'text-sm font-medium',
                  isActive ? 'text-emerald-400' : 'text-[var(--text-muted)]',
                ].join(' ')}>
                  {isActive ? 'Active' : 'Paused'}
                </span>
              </div>
              <button
                onClick={() => onToggle(screener.id)}
                className="text-xs px-3 py-1 rounded-lg border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
              >
                {isActive ? 'Pause' : 'Resume'}
              </button>
            </div>
          </Section>

          {/* Conditions */}
          <Section title="Conditions">
            <div className="space-y-2">
              {screener.conditions.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] italic">No conditions</p>
              ) : screener.conditions.map((cond, i) => (
                <div key={cond.id} className="flex items-center gap-1.5 flex-wrap">
                  {i > 0 && (
                    <span className={[
                      'text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wide',
                      cond.logic_operator === 'OR'
                        ? 'text-amber-400 bg-amber-400/10'
                        : 'text-indigo-400 bg-indigo-400/10',
                    ].join(' ')}>
                      {cond.logic_operator}
                    </span>
                  )}
                  <span className="text-xs text-[var(--text)]">
                    {operandLabel(cond.left_operand as { indicator?: string; output?: string; value?: number; ohlcv?: string })}
                  </span>
                  <span className="text-xs text-indigo-400 font-medium">
                    {operatorLabel(cond.condition_type)}
                  </span>
                  <span className="text-xs text-[var(--text)]">
                    {operandLabel(cond.right_operand as { indicator?: string; output?: string; value?: number; ohlcv?: string })}
                  </span>
                </div>
              ))}
            </div>
          </Section>

          {/* Indicator Values */}
          {values && Object.keys(values.indicators).length > 0 && (
            <Section title="Indicator Values">
              <div className="space-y-1.5">
                {Object.entries(values.indicators).map(([key, val]) => {
                  if (val === null) return null;
                  if (typeof val === 'object') {
                    return Object.entries(val).map(([outKey, outVal]) => (
                      <div key={`${key}-${outKey}`} className="flex justify-between">
                        <span className="text-xs text-[var(--text-muted)]">
                          {indicatorKeyLabel(key)}
                          <span className="opacity-60"> · {outKey}</span>
                        </span>
                        <span className="text-xs font-mono text-[var(--text)]">
                          {(outVal as number).toLocaleString('en-US', { maximumFractionDigits: 4 })}
                        </span>
                      </div>
                    ));
                  }
                  return (
                    <div key={key} className="flex justify-between">
                      <span className="text-xs text-[var(--text-muted)]">{indicatorKeyLabel(key)}</span>
                      <span className="text-xs font-mono text-[var(--text)]">
                        {(val as number).toLocaleString('en-US', { maximumFractionDigits: 4 })}
                      </span>
                    </div>
                  );
                })}
                {values.candle && (
                  <div className="flex justify-between pt-2 border-t border-[var(--border)]">
                    <span className="text-xs text-[var(--text-muted)]">Close</span>
                    <span className="text-xs font-mono font-semibold text-[var(--text)]">
                      {values.candle.close.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                    </span>
                  </div>
                )}
              </div>
            </Section>
          )}

          {/* Notification Settings */}
          <Section title="Notifications">
            <ToggleRow
              label="Enabled"
              checked={screener.notificationsEnabled !== false}
              onChange={(v) => void handleSetting({ notifications_enabled: v })}
            />
            <div className="border-t border-[var(--border)] my-1" />
            <ToggleRow
              label="Indicator Values"
              checked={screener.showIndicators !== false}
              onChange={(v) => void handleSetting({ show_indicators: v })}
            />
            <ToggleRow
              label="OHLCV Values"
              checked={screener.showOhlcv !== false}
              onChange={(v) => void handleSetting({ show_ohlcv: v })}
            />
            <ToggleRow
              label="Conditions"
              checked={screener.showConditions !== false}
              onChange={(v) => void handleSetting({ show_conditions: v })}
            />

            {/* Custom message */}
            <div className="mt-3">
              <div className="flex items-center justify-between mb-1">
                <p className="text-xs text-[var(--text-muted)]">Custom message</p>
                {savingMsg && <span className="text-[10px] text-[var(--text-muted)]">Saving…</span>}
              </div>
              <textarea
                value={customMsg}
                onChange={(e) => handleCustomMsg(e.target.value)}
                placeholder={`{{symbol}} signal at {{close}}…`}
                rows={3}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-indigo-500 outline-none resize-none"
              />
              <p className="text-[10px] text-[var(--text-muted)] mt-1 leading-relaxed">
                {availVars.slice(0, 6).join(' ')}
                {availVars.length > 6 && ` +${availVars.length - 6} more`}
              </p>
            </div>
          </Section>
        </div>

        {/* Footer actions */}
        <div className="shrink-0 border-t border-[var(--border)] px-5 py-4 flex items-center justify-between">
          <button
            onClick={() => { onDelete(screener.id); onClose(); }}
            className="text-xs text-red-400 hover:text-red-300 transition-colors"
          >
            Delete screener
          </button>
          <button
            onClick={() => { onEdit(screener); onClose(); }}
            className="text-xs px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
          >
            Edit screener
          </button>
        </div>
      </div>
    </>
  );
}
