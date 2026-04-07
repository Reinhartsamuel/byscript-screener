'use client';

import React, { useRef, useState, useEffect } from 'react';
import { Card } from './ui/Card';
import { Badge, StatusDot } from './ui/Badge';
import type { Screener, ScreenerValues } from '@/lib/api';

type NotifSettings = {
  notifications_enabled?: boolean;
  show_indicators?:       boolean;
  show_ohlcv?:            boolean;
  show_conditions?:       boolean;
  custom_message?:        string | null;
};

interface ScreenerCardProps {
  screener:          Screener;
  values?:           ScreenerValues | null;
  onEdit:            (s: Screener) => void;
  onToggle:          (id: number) => void;
  onDelete:          (id: number) => void;
  onUpdateSettings:  (id: number, settings: NotifSettings) => void;
}

function formatTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('en-US', {
    month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
    hour12: false,
  });
}

const SYMBOL_COLORS: Record<string, string> = {
  BTCUSDT: 'text-amber-400',
  ETHUSDT: 'text-sky-400',
  SOLUSDT: 'text-purple-400',
};

const SYMBOL_STRIPE: Record<string, string> = {
  BTCUSDT: 'bg-amber-500',
  ETHUSDT: 'bg-sky-500',
  SOLUSDT: 'bg-purple-500',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function operatorLabel(conditionType: string): string {
  switch (conditionType) {
    case 'cross_above':      return 'crossover';
    case 'cross_below':      return 'crossunder';
    case 'gt':
    case 'above_indicator':
    case 'above_level':      return '>';
    case 'gte':              return '>=';
    case 'lt':
    case 'below_indicator':
    case 'below_level':      return '<';
    case 'lte':              return '<=';
    case 'equal':            return '==';
    default:                 return conditionType;
  }
}

function operandLabel(op: { indicator?: string; output?: string; value?: number; ohlcv?: string }): string {
  if (op.ohlcv)              return op.ohlcv.toUpperCase();
  if (op.value !== undefined) return String(op.value);
  if (op.indicator) {
    const [type, paramsStr] = op.indicator.split(':') as [string, string | undefined];
    const paramPairs = (paramsStr ?? '').split(',').filter(Boolean);
    const params = Object.fromEntries(paramPairs.map((p) => p.split('=') as [string, string]));
    const label  = (type ?? '').toUpperCase();
    const keyParam = params['length'] ?? params['periodK'] ?? params['fast'] ?? '';
    const outputSuffix = op.output && op.output !== 'value' ? `·${op.output}` : '';
    return keyParam ? `${label}(${keyParam})${outputSuffix}` : label;
  }
  return '?';
}

function indicatorKeyLabel(key: string): string {
  const [type, paramsStr] = key.split(':') as [string, string | undefined];
  const params = Object.fromEntries(
    (paramsStr ?? '').split(',').filter(Boolean).map((p) => {
      const [k, ...rest] = p.split('=') as [string, ...string[]];
      return [k ?? '', rest.join('=')];
    }),
  );
  const t      = (type ?? '').toUpperCase();
  const length = params['length'] ?? params['periodK'] ?? params['fast'] ?? '';
  return length ? `${t}(${length})` : t;
}

function formatVal(v: number): string {
  return v.toLocaleString('en-US', { maximumFractionDigits: 4 });
}

function availableVars(screener: Screener): string {
  const base = ['symbol', 'timeframe', 'open', 'high', 'low', 'close', 'volume'];
  const indVars: string[] = [];
  for (const ind of screener.indicators) {
    const t = ind.indicator_type;
    const p = ind.params as Record<string, number | string>;
    if (t === 'ema' || t === 'sma' || t === 'rsi' || t === 'atr') {
      const len = p['length'] ?? '';
      if (len) indVars.push(`${t}_${len}`);
    } else if (t === 'macd') {
      indVars.push('macd_macd', 'macd_signal', 'macd_histogram');
    } else if (t === 'bb') {
      indVars.push('bb_upper', 'bb_middle', 'bb_lower');
    } else if (t === 'stochastic') {
      indVars.push('stochastic_k', 'stochastic_d');
    }
  }
  return [...base, ...indVars].map((v) => `{{${v}}}`).join(' ');
}

// ─── 3-dot dropdown menu ─────────────────────────────────────────────────────

function ActionMenu({
  screener,
  onEdit,
  onToggle,
  onDelete,
}: Omit<ScreenerCardProps, 'screener' | 'onUpdateSettings'> & { screener: Screener }) {
  const [open,    setOpen]    = useState(false);
  const menuRef               = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const isActive = screener.enabled;

  return (
    <div ref={menuRef} className="relative">
      <button
        onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}
        className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)] transition-colors"
      >
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="12" cy="5"  r="1.5" />
          <circle cx="12" cy="12" r="1.5" />
          <circle cx="12" cy="19" r="1.5" />
        </svg>
      </button>

      {open && (
        <div className="absolute right-0 top-8 z-20 w-40 bg-[var(--surface)] border border-[var(--border)] rounded-xl shadow-2xl overflow-hidden">
          <button
            onClick={() => { setOpen(false); onEdit(screener); }}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs text-[var(--text)] hover:bg-[var(--surface-2)] transition-colors text-left"
          >
            <svg className="w-3.5 h-3.5 text-[var(--text-muted)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Edit
          </button>
          <button
            onClick={() => { setOpen(false); onToggle(screener.id); }}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs text-[var(--text)] hover:bg-[var(--surface-2)] transition-colors text-left"
          >
            {isActive ? (
              <>
                <svg className="w-3.5 h-3.5 text-[var(--text-muted)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" />
                </svg>
                Pause
              </>
            ) : (
              <>
                <svg className="w-3.5 h-3.5 text-[var(--text-muted)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polygon points="5 3 19 12 5 21 5 3" />
                </svg>
                Resume
              </>
            )}
          </button>
          <div className="border-t border-[var(--border)]" />
          <button
            onClick={() => { setOpen(false); onDelete(screener.id); }}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs text-red-400 hover:bg-red-900/20 transition-colors text-left"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="3 6 5 6 21 6" strokeLinecap="round" /><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6M10 11v6M14 11v6" strokeLinecap="round" strokeLinejoin="round" /><path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2" strokeLinecap="round" />
            </svg>
            Delete
          </button>
        </div>
      )}
    </div>
  );
}

// ─── ScreenerCard ─────────────────────────────────────────────────────────────

export function ScreenerCard({ screener, values, onEdit, onToggle, onDelete, onUpdateSettings }: ScreenerCardProps) {
  const symbolColor   = SYMBOL_COLORS[screener.symbol] ?? 'text-[var(--text)]';
  const stripeColor   = SYMBOL_STRIPE[screener.symbol] ?? 'bg-indigo-500';
  const isActive      = screener.enabled;
  const ticker        = screener.symbol.replace('USDT', '');
  const notificationsOn = screener.notificationsEnabled !== false;

  const [settingsOpen,  setSettingsOpen]  = useState(false);
  const [localMessage,  setLocalMessage]  = useState(screener.customMessage ?? '');
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { setLocalMessage(screener.customMessage ?? ''); }, [screener.customMessage]);

  return (
    <Card className="overflow-hidden !p-0">
      {/* Colored top stripe */}
      <div className={['h-0.5 w-full', stripeColor].join(' ')} />
      <div className="p-5">
        {/* ── Row 1: status + actions ── */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <StatusDot active={isActive} />
            <Badge variant={isActive ? 'success' : 'neutral'}>
              {isActive ? 'Active' : 'Paused'}
            </Badge>
          </div>
          <ActionMenu
            screener={screener}
            onEdit={onEdit}
            onToggle={onToggle}
            onDelete={onDelete}
          />
        </div>

        {/* ── Row 2: asset + timeframe ── */}
        <div className="flex items-baseline justify-between mb-1">
          <span className={['text-xl font-bold tracking-tight', symbolColor].join(' ')}>
            {ticker}
            <span className="text-[var(--text-muted)] font-normal text-sm">/USDT</span>
          </span>
          <span className="font-mono text-sm font-semibold bg-[var(--surface-2)] border border-[var(--border-light)] text-[var(--text-muted)] px-2 py-0.5 rounded-lg">
            {screener.timeframe}
          </span>
        </div>

        {/* ── Row 3: screener name ── */}
        <p className="text-xs text-[var(--text-muted)] mb-4 truncate">{screener.name}</p>

        {/* ── Row 4: condition summary ── */}
        <div className="mb-4 space-y-1">
          {screener.conditions.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] italic">No conditions</p>
          ) : screener.conditions.map((cond, i) => (
            <div key={cond.id} className="flex items-center gap-1 flex-wrap text-xs">
              {i > 0 && (
                <span className={[
                  'text-[10px] font-semibold px-1 py-0.5 rounded',
                  cond.logic_operator === 'OR'
                    ? 'text-amber-400 bg-amber-400/10'
                    : 'text-indigo-400 bg-indigo-400/10',
                ].join(' ')}>
                  {cond.logic_operator}
                </span>
              )}
              <span className="text-[var(--text-muted)]">
                {operandLabel(cond.left_operand as { indicator?: string; output?: string; value?: number; ohlcv?: string })}
              </span>
              <span className="text-indigo-400 font-medium">{operatorLabel(cond.condition_type)}</span>
              <span className="text-[var(--text-muted)]">
                {operandLabel(cond.right_operand as { indicator?: string; output?: string; value?: number; ohlcv?: string })}
              </span>
            </div>
          ))}
        </div>

        {/* ── Indicator values ── */}
        {values && Object.keys(values.indicators).length > 0 && (
          <div className="mt-3 pt-3 border-t border-[var(--border)] space-y-1.5">
            {Object.entries(values.indicators).map(([key, val]) => {
              if (val === null) return null;
              if (typeof val === 'object') {
                return Object.entries(val).map(([outKey, outVal]) => (
                  <div key={`${key}-${outKey}`} className="flex items-center justify-between">
                    <span className="text-[10px] text-[var(--text-muted)]">
                      {indicatorKeyLabel(key)}
                      <span className="opacity-60"> · {outKey}</span>
                    </span>
                    <span className="text-[10px] font-mono text-[var(--text)]">
                      {formatVal(outVal)}
                    </span>
                  </div>
                ));
              }
              return (
                <div key={key} className="flex items-center justify-between">
                  <span className="text-[10px] text-[var(--text-muted)]">{indicatorKeyLabel(key)}</span>
                  <span className="text-[10px] font-mono text-[var(--text)]">{formatVal(val)}</span>
                </div>
              );
            })}
            {values.candle && (
              <div className="flex items-center justify-between pt-1.5 border-t border-[var(--border-light)]">
                <span className="text-[10px] text-[var(--text-muted)]">Close</span>
                <span className="text-[10px] font-mono font-semibold text-[var(--text)]">
                  {values.candle.close.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                </span>
              </div>
            )}
          </div>
        )}

        {/* ── Divider ── */}
        <div className="border-t border-[var(--border)] mb-3" />

        {/* ── Row 5: indicator count ── */}
        <div className="flex items-center justify-between">
          <span className="text-xs text-[var(--text-muted)]">
            {screener.indicators.length} indicator{screener.indicators.length !== 1 ? 's' : ''}
            {screener.conditions.length > 0 && ` · ${screener.conditions.length} condition${screener.conditions.length !== 1 ? 's' : ''}`}
          </span>
          <span className="text-[10px] text-[var(--text-muted)]">
            {formatTime(screener.createdAt)}
          </span>
        </div>

        {/* ── Row 6: notification settings ── */}
        <div className="pt-2 border-t border-[var(--border)] mt-2">
          {/* Header row */}
          <div className="flex items-center justify-between">
            <button
              onClick={() => setSettingsOpen((v) => !v)}
              className="flex items-center gap-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 01-3.46 0" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
              <span>Notifications</span>
              <svg
                className={['w-3 h-3 transition-transform', settingsOpen ? 'rotate-180' : ''].join(' ')}
                viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
            <button
              onClick={() => onUpdateSettings(screener.id, { notifications_enabled: !notificationsOn })}
              className={[
                'relative w-9 h-5 rounded-full transition-colors duration-200 focus:outline-none shrink-0',
                notificationsOn ? 'bg-indigo-600' : 'bg-[var(--border)]',
              ].join(' ')}
              aria-label={notificationsOn ? 'Disable notifications' : 'Enable notifications'}
            >
              <span className={[
                'absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform duration-200',
                notificationsOn ? 'translate-x-4' : 'translate-x-0',
              ].join(' ')} />
            </button>
          </div>

          {/* Expandable settings panel */}
          {settingsOpen && (
            <div className="mt-3 space-y-2.5">
              {/* Checkboxes */}
              {([
                ['show_indicators', 'Indicator Values', screener.showIndicators],
                ['show_ohlcv',      'OHLCV Values',     screener.showOhlcv],
                ['show_conditions', 'Conditions',       screener.showConditions],
              ] as [keyof NotifSettings, string, boolean][]).map(([key, label, val]) => (
                <label key={key} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={val !== false}
                    onChange={(e) => onUpdateSettings(screener.id, { [key]: e.target.checked })}
                    className="w-3 h-3 rounded accent-indigo-500"
                  />
                  <span className="text-xs text-[var(--text-muted)]">{label}</span>
                </label>
              ))}

              {/* Custom message */}
              <div>
                <p className="text-[10px] text-[var(--text-muted)] mb-1">Custom message</p>
                <textarea
                  rows={2}
                  value={localMessage}
                  placeholder="{{symbol}} signal at {{close}}…"
                  onChange={(e) => {
                    setLocalMessage(e.target.value);
                    if (debounceRef.current) clearTimeout(debounceRef.current);
                    debounceRef.current = setTimeout(() => {
                      onUpdateSettings(screener.id, { custom_message: e.target.value || null });
                    }, 1000);
                  }}
                  className="w-full text-[10px] bg-[var(--surface)] border border-[var(--border)] rounded-md px-2 py-1.5 text-[var(--text)] resize-none focus:outline-none focus:border-indigo-500"
                />
                <p className="text-[9px] text-[var(--text-muted)] mt-1 leading-relaxed break-all">
                  {availableVars(screener)}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
