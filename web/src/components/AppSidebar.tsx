'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { useRouter } from 'next/navigation';
import { useIndicators } from '@/contexts/IndicatorContext';
import { IndicatorModal } from '@/components/IndicatorModal';
import type { IndicatorConfig } from '@/lib/indicators';

// ─── Nav items ────────────────────────────────────────────────────────────────

const NAV_ITEMS = [
  {
    label: 'Screener',
    href:  '/app/screener',
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    label: 'Signals',
    href:  '/app/signals',
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    label: 'Chart',
    href:  '/app/chart',
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="2" y="7" width="4" height="10" rx="0.5" />
        <rect x="10" y="3" width="4" height="14" rx="0.5" />
        <rect x="18" y="10" width="4" height="7" rx="0.5" />
      </svg>
    ),
  },
  {
    label: 'Settings',
    href:  '/app/settings',
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" />
      </svg>
    ),
  },
];

// ─── Indicator label formatter ────────────────────────────────────────────────

function formatLabel(ind: IndicatorConfig): string {
  switch (ind.type) {
    case 'ema':    return `EMA ${ind.period}`;
    case 'sma':    return `SMA ${ind.period}`;
    case 'wma':    return `WMA ${ind.period}`;
    case 'bb':     return `BB (${ind.period},${ind.stdDev})`;
    case 'rsi':    return `RSI (${ind.period})`;
    case 'macd':   return `MACD (${ind.fast},${ind.slow},${ind.signal})`;
    case 'stoch':  return `Stoch (${ind.kPeriod},${ind.dPeriod})`;
    case 'atr':    return `ATR (${ind.period})`;
    case 'obv':    return 'OBV';
    case 'volume': return 'Vol';
  }
}

function formatColor(ind: IndicatorConfig): string {
  switch (ind.type) {
    case 'ema':    return ind.color;
    case 'sma':    return ind.color;
    case 'wma':    return ind.color;
    case 'bb':     return '#f59e0b';
    case 'rsi':    return '#a78bfa';
    case 'macd':   return '#38bdf8';
    case 'stoch':  return '#34d399';
    case 'atr':    return '#fb923c';
    case 'obv':    return '#22d3ee';
    case 'volume': return '#64748b';
  }
}

// ─── Sidebar ──────────────────────────────────────────────────────────────────

export function AppSidebar() {
  const { user, logout }                             = useAuth();
  const router                                       = useRouter();
  const pathname                                     = usePathname();
  const { indicators, setIndicators,
          visibility, toggleVisibility,
          modalOpen, setModalOpen }                  = useIndicators();

  const handleLogout = () => { logout(); router.push('/login'); };

  return (
    <>
      <aside className="w-60 shrink-0 h-full flex flex-col bg-[var(--surface)] border-r border-[var(--border)]">

        {/* ── Logo / Title ────────────────────────────────────────────── */}
        <div className="px-5 h-16 flex items-center border-b border-[var(--border)] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center shrink-0 shadow-[0_2px_8px_rgba(99,102,241,0.4)]">
              <svg className="w-4 h-4 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div>
              <p className="text-sm font-semibold text-[var(--text)] leading-tight tracking-tight">Screener</p>
              <p className="text-[10px] text-[var(--text-muted)] leading-tight mt-0.5">EMA Cross Monitor</p>
            </div>
          </div>
        </div>

        {/* ── Nav ─────────────────────────────────────────────────────── */}
        <nav className="px-3 pt-4 pb-2 space-y-0.5 shrink-0">
          {NAV_ITEMS.map((item) => {
            const active =
              pathname === item.href ||
              (item.href !== '/app/screener' && pathname.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={[
                  'flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-all duration-150 border-l-2 pl-[10px]',
                  active
                    ? 'bg-indigo-600/15 text-indigo-300 font-medium border-indigo-500'
                    : 'text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] border-transparent',
                ].join(' ')}
              >
                <span className={active ? 'text-indigo-400' : 'text-[var(--text-muted)]'}>
                  {item.icon}
                </span>
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* ── INDICATORS section ───────────────────────────────────────── */}
        <div className="flex-1 overflow-y-auto px-3 pb-3">
          <div className="border-t border-[var(--border)] pt-3 mt-1">

            {/* Section header */}
            <div className="flex items-center justify-between px-1 mb-2">
              <span className="text-[10px] font-semibold tracking-wider uppercase text-[var(--text-muted)]">
                Indicators
              </span>
              <button
                onClick={() => setModalOpen(true)}
                className="flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium text-indigo-400 hover:text-indigo-300 hover:bg-indigo-600/10 transition-colors"
              >
                <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                Add
              </button>
            </div>

            {/* Indicator rows */}
            {indicators.length === 0 ? (
              <p className="px-1 text-[11px] text-[var(--text-muted)] italic">
                No indicators added
              </p>
            ) : (
              <ul className="space-y-0.5">
                {indicators.map((ind) => {
                  const hidden  = visibility[ind.id] === false;
                  const color   = formatColor(ind);
                  const label   = formatLabel(ind);
                  return (
                    <li
                      key={ind.id}
                      className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-[var(--surface-2)] group transition-colors"
                    >
                      {/* Color dot */}
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 transition-opacity ${hidden ? 'opacity-25' : ''}`}
                        style={{ background: color }}
                      />
                      {/* Label */}
                      <span
                        className={`flex-1 text-xs truncate transition-colors ${
                          hidden ? 'text-[var(--text-muted)] line-through' : 'text-[var(--text)]'
                        }`}
                      >
                        {label}
                      </span>
                      {/* Action buttons — show on hover */}
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                        {/* Visibility toggle */}
                        <button
                          onClick={() => toggleVisibility(ind.id)}
                          title={hidden ? 'Show' : 'Hide'}
                          className={`p-0.5 rounded transition-colors ${
                            hidden
                              ? 'text-[var(--text-muted)] hover:text-[var(--text)]'
                              : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                          }`}
                        >
                          {hidden ? (
                            /* Eye-off */
                            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                              <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                              <line x1="1" y1="1" x2="23" y2="23" />
                            </svg>
                          ) : (
                            /* Eye */
                            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                              <circle cx="12" cy="12" r="3" />
                            </svg>
                          )}
                        </button>
                        {/* Settings (no-op placeholder) */}
                        <button
                          title="Settings (coming soon)"
                          className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text)] transition-colors cursor-default"
                        >
                          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <circle cx="12" cy="12" r="3" />
                            <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" />
                          </svg>
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* ── Footer (user info + logout) ──────────────────────────────── */}
        <div className="px-3 py-4 border-t border-[var(--border)] shrink-0">
          <div className="flex items-center gap-2 px-1">
            <div className="w-7 h-7 rounded-full bg-indigo-600/30 border border-indigo-500/30 flex items-center justify-center shrink-0">
              <span className="text-xs font-semibold text-indigo-400">
                {user?.name?.charAt(0).toUpperCase()}
              </span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-[var(--text)] truncate">{user?.name}</p>
              <p className="text-[10px] text-[var(--text-muted)] truncate">{user?.email}</p>
            </div>
            <button
              onClick={handleLogout}
              title="Sign out"
              className="text-[var(--text-muted)] hover:text-red-400 transition-colors p-1 rounded"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
        </div>
      </aside>

      {/* Indicator picker modal — fixed overlay, rendered outside aside */}
      <IndicatorModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        indicators={indicators}
        onChange={setIndicators}
      />
    </>
  );
}
