'use client';

import React, { useRef, useState, useEffect } from 'react';
import type { Screener } from '@/lib/api';

// ── Asset colors ──────────────────────────────────────────────────────────────

const ASSET_COLOR: Record<string, string> = {
  BTCUSDT: '#f7931a',
  ETHUSDT: '#627eea',
  SOLUSDT: '#9945ff',
};

const LOGIC_BG: Record<string, string> = {
  BTCUSDT: 'rgba(247,147,26,0.12)',
  ETHUSDT: 'rgba(98,126,234,0.12)',
  SOLUSDT: 'rgba(153,69,255,0.12)',
};

// ── Abbreviation helpers ──────────────────────────────────────────────────────

type Operand = { indicator?: string; output?: string; value?: number; ohlcv?: string };

function abbrIndicator(key: string): string {
  const [type, paramsStr] = key.split(':');
  const params = Object.fromEntries(
    (paramsStr ?? '').split(',').filter(Boolean).map((p) => p.split('=') as [string, string])
  );
  const t      = (type ?? '').toLowerCase();
  const length = params['length'] ?? params['periodK'] ?? params['fast'] ?? '';

  switch (t) {
    case 'ema':        return `EMA(${length})`;
    case 'sma':        return `SMA(${length})`;
    case 'rsi':        return `RSI(${length})`;
    case 'atr':        return `ATR(${length})`;
    case 'macd':       return `MACD(${params['fast'] ?? 12})`;
    case 'bb':         return `BB(${length})`;
    case 'stochastic': return `Stoch(${length})`;
    default:           return (type ?? '').toUpperCase();
  }
}

function abbrOperator(condType: string): string {
  switch (condType) {
    case 'cross_above':      return 'cross.o';
    case 'cross_below':      return 'cross.u';
    case 'gt':
    case 'above_indicator':
    case 'above_level':      return '>';
    case 'gte':              return '>=';
    case 'lt':
    case 'below_indicator':
    case 'below_level':      return '<';
    case 'lte':              return '<=';
    case 'equal':            return '==';
    default:                 return condType;
  }
}

function abbrOperand(op: Operand): string {
  if (op.ohlcv)               return op.ohlcv.charAt(0).toUpperCase() + op.ohlcv.slice(1);
  if (op.value !== undefined)  return String(op.value);
  if (op.indicator)            return abbrIndicator(op.indicator);
  return '?';
}

// ── ActionMenu ────────────────────────────────────────────────────────────────

interface ActionMenuProps {
  screener:    Screener;
  onEdit:      (s: Screener) => void;
  onToggle:    (id: number) => void;
  onDuplicate: (id: number) => void;
  onDelete:    (id: number) => void;
}

function ActionMenu({ screener, onEdit, onToggle, onDuplicate, onDelete }: ActionMenuProps) {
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

  const item = (label: string, icon: React.ReactNode, onClick: () => void, danger = false) => (
    <button
      onClick={() => { setOpen(false); onClick(); }}
      className={[
        'w-full flex items-center gap-2.5 px-3 py-2 text-xs transition-colors text-left',
        danger
          ? 'text-[var(--danger)] hover:bg-red-900/20'
          : 'text-[var(--text)] hover:bg-[var(--surface-2)]',
      ].join(' ')}
    >
      <span className={danger ? 'text-[var(--danger)]' : 'text-[var(--text-muted)]'}>{icon}</span>
      {label}
    </button>
  );

  const iconEdit = (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
  const iconDupe = (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" strokeLinecap="round"/>
    </svg>
  );
  const iconPause = (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>
    </svg>
  );
  const iconResume = (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <polygon points="5 3 19 12 5 21 5 3"/>
    </svg>
  );
  const iconDelete = (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <polyline points="3 6 5 6 21 6" strokeLinecap="round"/>
      <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6M10 11v6M14 11v6" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2" strokeLinecap="round"/>
    </svg>
  );

  return (
    <div ref={ref} className="relative">
      <button
        onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}
        className="w-6 h-6 flex flex-col items-center justify-center gap-[3px] text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
      >
        <span className="w-[3px] h-[3px] rounded-full bg-current" />
        <span className="w-[3px] h-[3px] rounded-full bg-current" />
        <span className="w-[3px] h-[3px] rounded-full bg-current" />
      </button>

      {open && (
        <div className="absolute right-0 bottom-8 z-20 w-40 bg-[var(--surface)] border border-[var(--border)] rounded-lg shadow-2xl overflow-hidden py-1">
          {item('Edit', iconEdit, () => onEdit(screener))}
          {item('Duplicate', iconDupe, () => onDuplicate(screener.id))}
          {item(
            screener.enabled ? 'Pause' : 'Resume',
            screener.enabled ? iconPause : iconResume,
            () => onToggle(screener.id),
          )}
          <div className="border-t border-[var(--border)] my-1" />
          {item('Delete', iconDelete, () => onDelete(screener.id), true)}
        </div>
      )}
    </div>
  );
}

// ── ScreenerCard ──────────────────────────────────────────────────────────────

interface ScreenerCardProps {
  screener:       Screener;
  onEdit:         (s: Screener) => void;
  onToggle:       (id: number) => void;
  onDuplicate:    (id: number) => void;
  onDelete:       (id: number) => void;
  onToggleAlerts: (id: number, enabled: boolean) => void;
  onClick:        (s: Screener) => void;
}

export function ScreenerCard({
  screener,
  onEdit,
  onToggle,
  onDuplicate,
  onDelete,
  onToggleAlerts,
  onClick,
}: ScreenerCardProps) {
  const color   = ASSET_COLOR[screener.symbol] ?? '#00e5c3';
  const logicBg = LOGIC_BG[screener.symbol]   ?? 'rgba(0,229,195,0.12)';
  const ticker  = screener.symbol.replace('USDT', '');
  const alertsOn = screener.notificationsEnabled !== false;

  const visibleConds = screener.conditions.slice(0, 2);
  const extraCount   = screener.conditions.length - 2;

  return (
    <div
      onClick={() => onClick(screener)}
      className="h-[180px] flex flex-col bg-[var(--surface)] border border-[var(--border)] rounded-lg overflow-hidden cursor-pointer transition-shadow duration-150 hover:shadow-[0_4px_16px_rgba(0,0,0,0.4)]"
      style={{
        boxShadow:  '0 2px 4px rgba(0,0,0,0.4), 0 4px 12px rgba(0,0,0,0.3)',
        borderLeft: `3px solid ${color}`,
      }}
    >
      {/* Body */}
      <div className="flex-1 flex flex-col gap-1.5 px-3 pt-3 min-h-0 overflow-hidden">
        {/* Name */}
        <p className="text-sm font-semibold text-[var(--text)] truncate leading-tight">
          {screener.name || `${ticker} ${screener.timeframe}`}
        </p>

        {/* Ticker + timeframe */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-bold tracking-wide" style={{ color }}>
            {ticker}/USDT
          </span>
          <span className="font-mono text-[10px] text-[var(--text-muted)] bg-[var(--bg)] border border-[var(--border)] px-1.5 py-px rounded-sm">
            {screener.timeframe}
          </span>
        </div>

        {/* Conditions */}
        <div className="flex-1 flex flex-col gap-1 justify-center min-h-0 overflow-hidden">
          {screener.conditions.length === 0 ? (
            <p className="font-mono text-[10px] text-[var(--text-faint)] italic">No conditions</p>
          ) : (
            <>
              {visibleConds.map((cond, i) => (
                <div key={cond.id} className="flex items-center gap-1 font-mono text-[11px] text-[var(--text-muted)] overflow-hidden">
                  {i > 0 && (
                    <span
                      className="text-[9px] font-bold tracking-wide px-1 py-px rounded-sm shrink-0"
                      style={{ color, backgroundColor: logicBg }}
                    >
                      {cond.logic_operator}
                    </span>
                  )}
                  <span className="truncate">
                    {abbrOperand(cond.left_operand as Operand)}
                    {' '}
                    <span style={{ color: 'var(--accent)', fontWeight: 600 }}>
                      {abbrOperator(cond.condition_type)}
                    </span>
                    {' '}
                    {abbrOperand(cond.right_operand as Operand)}
                  </span>
                </div>
              ))}
              {extraCount > 0 && (
                <p className="text-[10px] text-[var(--text-faint)] font-mono">
                  +{extraCount} more condition{extraCount > 1 ? 's' : ''}
                </p>
              )}
            </>
          )}
        </div>
      </div>

      {/* Footer */}
      <div
        className="flex items-center justify-between px-3 py-2 border-t border-[var(--border)] shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] font-bold tracking-widest uppercase text-[var(--text-muted)]">
            Alerts
          </span>
          <button
            onClick={() => onToggleAlerts(screener.id, !alertsOn)}
            className={[
              'relative w-7 h-[15px] rounded-full transition-colors duration-200 shrink-0',
              alertsOn ? 'bg-[var(--accent)]' : 'bg-[var(--border-light)]',
            ].join(' ')}
          >
            <span className={[
              'absolute top-[2px] w-[11px] h-[11px] rounded-full bg-white transition-all duration-200',
              alertsOn ? 'right-[2px]' : 'left-[2px]',
            ].join(' ')} />
          </button>
        </div>

        <ActionMenu
          screener={screener}
          onEdit={onEdit}
          onToggle={onToggle}
          onDuplicate={onDuplicate}
          onDelete={onDelete}
        />
      </div>
    </div>
  );
}
