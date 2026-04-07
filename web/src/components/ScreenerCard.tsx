'use client';

import React from 'react';
import type { Screener } from '@/lib/api';

const SYMBOL_COLORS: Record<string, string> = {
  BTCUSDT: 'text-amber-400',
  ETHUSDT: 'text-sky-400',
  SOLUSDT: 'text-purple-400',
};

const SYMBOL_STRIPE: Record<string, string> = {
  BTCUSDT: 'from-amber-500/20 to-transparent',
  ETHUSDT: 'from-sky-500/20 to-transparent',
  SOLUSDT: 'from-purple-500/20 to-transparent',
};

const SYMBOL_DOT: Record<string, string> = {
  BTCUSDT: 'bg-amber-500',
  ETHUSDT: 'bg-sky-500',
  SOLUSDT: 'bg-purple-500',
};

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

interface ScreenerCardProps {
  screener:              Screener;
  notificationsOn:       boolean;
  onToggleNotifications: (id: number, enabled: boolean) => void;
  onClick:               (screener: Screener) => void;
}

export function ScreenerCard({
  screener,
  notificationsOn,
  onToggleNotifications,
  onClick,
}: ScreenerCardProps) {
  const symbolColor = SYMBOL_COLORS[screener.symbol] ?? 'text-[var(--text)]';
  const stripeGrad  = SYMBOL_STRIPE[screener.symbol] ?? 'from-indigo-500/20 to-transparent';
  const dotColor    = SYMBOL_DOT[screener.symbol]    ?? 'bg-indigo-500';
  const isActive    = screener.enabled;
  const ticker      = screener.symbol.replace('USDT', '');

  return (
    <div
      onClick={() => onClick(screener)}
      className="relative bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden cursor-pointer hover:border-[var(--border-light)] hover:shadow-lg hover:shadow-black/20 transition-all duration-200 group"
    >
      {/* Gradient background from symbol color */}
      <div className={`absolute inset-0 bg-gradient-to-br ${stripeGrad} pointer-events-none`} />

      <div className="relative p-4">
        {/* ── Row 1: status dot + active badge + notification toggle ── */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className={[
              'w-1.5 h-1.5 rounded-full',
              isActive ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.6)]' : 'bg-[var(--text-muted)]',
            ].join(' ')} />
            <span className={[
              'text-[10px] font-semibold tracking-wide uppercase',
              isActive ? 'text-emerald-400' : 'text-[var(--text-muted)]',
            ].join(' ')}>
              {isActive ? 'Active' : 'Paused'}
            </span>
          </div>

          {/* Notification toggle — stop propagation so card click doesn't fire */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onToggleNotifications(screener.id, !notificationsOn);
            }}
            className={[
              'relative w-8 h-4 rounded-full transition-colors duration-200',
              notificationsOn ? 'bg-[var(--accent)]' : 'bg-[var(--border)]',
            ].join(' ')}
            title={notificationsOn ? 'Notifications ON' : 'Notifications OFF'}
          >
            <span className={[
              'absolute top-0.5 left-0.5 w-3 h-3 rounded-full bg-white shadow transition-transform duration-200',
              notificationsOn ? 'translate-x-4' : 'translate-x-0',
            ].join(' ')} />
          </button>
        </div>

        {/* ── Row 2: ticker + timeframe ── */}
        <div className="flex items-baseline justify-between mb-0.5">
          <span className={['text-2xl font-bold tracking-tight', symbolColor].join(' ')}>
            {ticker}
            <span className="text-[var(--text-muted)] font-normal text-sm ml-0.5">/USDT</span>
          </span>
          <span className="font-mono text-xs font-semibold bg-[var(--bg)] border border-[var(--border)] text-[var(--text-muted)] px-2 py-0.5 rounded-lg">
            {screener.timeframe}
          </span>
        </div>

        {/* ── Row 3: screener name ── */}
        {screener.name && screener.name !== `${screener.symbol} ${screener.timeframe}` && (
          <p className="text-[11px] text-[var(--text-muted)] mb-3 truncate">{screener.name}</p>
        )}

        {/* ── Divider ── */}
        <div className="border-t border-[var(--border)] my-3" />

        {/* ── Row 4: conditions summary (max 2 lines) ── */}
        <div className="space-y-1">
          {screener.conditions.length === 0 ? (
            <p className="text-[11px] text-[var(--text-muted)] italic">No conditions</p>
          ) : screener.conditions.slice(0, 2).map((cond, i) => (
            <div key={cond.id} className="flex items-center gap-1 flex-wrap">
              {i > 0 && (
                <span className={[
                  'text-[9px] font-bold px-1 py-0.5 rounded uppercase tracking-wide',
                  cond.logic_operator === 'OR'
                    ? 'text-amber-400 bg-amber-400/10'
                    : 'text-[var(--accent)] bg-[var(--accent-dim)]',
                ].join(' ')}>
                  {cond.logic_operator}
                </span>
              )}
              <span className="text-[11px] text-[var(--text-muted)]">
                {operandLabel(cond.left_operand as { indicator?: string; output?: string; value?: number; ohlcv?: string })}
              </span>
              <span className="text-[11px] text-[var(--accent)] font-medium">
                {operatorLabel(cond.condition_type)}
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">
                {operandLabel(cond.right_operand as { indicator?: string; output?: string; value?: number; ohlcv?: string })}
              </span>
            </div>
          ))}
          {screener.conditions.length > 2 && (
            <p className="text-[10px] text-[var(--text-muted)] italic">
              +{screener.conditions.length - 2} more condition{screener.conditions.length - 2 > 1 ? 's' : ''}
            </p>
          )}
        </div>
      </div>

      {/* Symbol accent dot bottom-right */}
      <div className={[
        'absolute bottom-3 right-3 w-1 h-1 rounded-full opacity-40',
        dotColor,
      ].join(' ')} />
    </div>
  );
}
