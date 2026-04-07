'use client';

import React, { useRef, useState, useEffect } from 'react';
import { Card } from './ui/Card';
import { Badge, StatusDot } from './ui/Badge';
import type { Screener } from '@/lib/api';

interface ScreenerCardProps {
  screener:               Screener;
  onEdit:                 (s: Screener) => void;
  onToggle:               (id: number) => void;
  onDelete:               (id: number) => void;
  onToggleNotifications:  (id: number, enabled: boolean) => void;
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

function operandLabel(op: Record<string, unknown>): string {
  if (op['ohlcv'])     return String(op['ohlcv']).toUpperCase();
  if (op['value'] !== undefined) return String(op['value']);
  if (op['indicator']) {
    // "ema:length=9,source=close" → "EMA(9)"
    const raw = String(op['indicator']);
    const [type, rest] = raw.split(':') as [string, string | undefined];
    if (!rest) return type.toUpperCase();
    const params = rest.split(',')
      .filter((p) => !p.startsWith('source='))
      .map((p) => p.split('=')[1] ?? p)
      .join(', ');
    return `${type.toUpperCase()}(${params})`;
  }
  return '?';
}

function conditionSummary(screener: Screener): string {
  if (screener.conditions.length === 0) return 'No conditions';
  const lines = screener.conditions.map((c, i) => {
    const left  = operandLabel(c.left_operand);
    const right = operandLabel(c.right_operand);
    const op    = c.condition_type.replace(/_/g, ' ');
    const prefix = i === 0 ? '' : `${c.logic_operator} `;
    return `${prefix}${left} ${op} ${right}`;
  });
  return lines.join(' · ');
}

// ─── 3-dot dropdown menu ─────────────────────────────────────────────────────

function ActionMenu({
  screener,
  onEdit,
  onToggle,
  onDelete,
}: Omit<ScreenerCardProps, 'screener' | 'onToggleNotifications'> & { screener: Screener }) {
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

export function ScreenerCard({ screener, onEdit, onToggle, onDelete, onToggleNotifications }: ScreenerCardProps) {
  const symbolColor = SYMBOL_COLORS[screener.symbol] ?? 'text-[var(--text)]';
  const stripeColor = SYMBOL_STRIPE[screener.symbol] ?? 'bg-indigo-500';
  const isActive    = screener.enabled;
  const ticker      = screener.symbol.replace('USDT', '');
  const summary     = conditionSummary(screener);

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
        <div className="mb-4">
          <p className="text-xs text-[var(--text-muted)] line-clamp-2 leading-relaxed">
            {summary}
          </p>
        </div>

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

        {/* ── Row 6: notification toggle ── */}
        <div className="flex items-center justify-between pt-2 border-t border-[var(--border)] mt-2">
          <div className="flex items-center gap-1.5">
            <svg className="w-3.5 h-3.5 text-[var(--text-muted)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 01-3.46 0" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            <span className="text-xs text-[var(--text-muted)]">Notifications</span>
          </div>
          <button
            onClick={() => onToggleNotifications(screener.id, !screener.notificationsEnabled)}
            className={[
              'relative w-9 h-5 rounded-full transition-colors duration-200 focus:outline-none',
              screener.notificationsEnabled ? 'bg-indigo-600' : 'bg-[var(--border)]',
            ].join(' ')}
            aria-label={screener.notificationsEnabled ? 'Disable notifications' : 'Enable notifications'}
          >
            <span className={[
              'absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform duration-200',
              screener.notificationsEnabled ? 'translate-x-4' : 'translate-x-0',
            ].join(' ')} />
          </button>
        </div>
      </div>
    </Card>
  );
}
