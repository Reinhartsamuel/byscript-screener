'use client';

import React, { useState, useEffect, useRef } from 'react';
import type { ActiveIndicators, IndicatorConfig } from '@/lib/indicators';
import { EMA_COLORS } from '@/lib/indicators';

// ─── Catalog ──────────────────────────────────────────────────────────────────

const BUILTIN_INDICATORS = [
  { id: 'ema',    name: 'Moving Average Exponential',             shortName: 'EMA'   },
  { id: 'sma',    name: 'Simple Moving Average',                  shortName: 'SMA'   },
  { id: 'wma',    name: 'Moving Average Weighted',                shortName: 'WMA'   },
  { id: 'bb',     name: 'Bollinger Bands',                        shortName: 'BB'    },
  { id: 'rsi',    name: 'Relative Strength Index',                shortName: 'RSI'   },
  { id: 'macd',   name: 'Moving Average Convergence Divergence',  shortName: 'MACD'  },
  { id: 'stoch',  name: 'Stochastic',                             shortName: 'Stoch' },
  { id: 'atr',    name: 'Average True Range',                     shortName: 'ATR'   },
  { id: 'obv',    name: 'On Balance Volume',                      shortName: 'OBV'   },
  { id: 'volume', name: 'Volume',                                 shortName: 'Vol'   },
] as const;

type BuiltinId = typeof BUILTIN_INDICATORS[number]['id'];

// ─── Defaults ─────────────────────────────────────────────────────────────────

function makeIndicator(type: BuiltinId, existing: ActiveIndicators): IndicatorConfig {
  const uid = `${type}-${Date.now()}`;
  const colorIdx = (t: string) =>
    EMA_COLORS[existing.filter((i) => i.type === t).length % EMA_COLORS.length]!;

  switch (type) {
    case 'ema':    return { type: 'ema',    id: uid, period: 9,  color: colorIdx('ema') };
    case 'sma':    return { type: 'sma',    id: uid, period: 20, color: colorIdx('sma') };
    case 'wma':    return { type: 'wma',    id: uid, period: 20, color: colorIdx('wma') };
    case 'bb':     return { type: 'bb',     id: uid, period: 20, stdDev: 2 };
    case 'rsi':    return { type: 'rsi',    id: uid, period: 14 };
    case 'macd':   return { type: 'macd',   id: uid, fast: 12, slow: 26, signal: 9 };
    case 'stoch':  return { type: 'stoch',  id: uid, kPeriod: 14, dPeriod: 3 };
    case 'atr':    return { type: 'atr',    id: uid, period: 14 };
    case 'obv':    return { type: 'obv',    id: uid };
    case 'volume': return { type: 'volume', id: uid };
  }
}

// ─── Highlight matched text ───────────────────────────────────────────────────

function Highlight({ text, query }: { text: string; query: string }) {
  if (!query) return <>{text}</>;
  const lo  = text.toLowerCase();
  const idx = lo.indexOf(query.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <span className="text-indigo-400 font-semibold">
        {text.slice(idx, idx + query.length)}
      </span>
      {text.slice(idx + query.length)}
    </>
  );
}

// ─── Sidebar helpers ──────────────────────────────────────────────────────────

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-2 pt-3 pb-1 text-[10px] font-semibold tracking-wider uppercase text-[#475569]">
      {children}
    </p>
  );
}

function DisabledItem({ icon, label }: { icon: string; label: string }) {
  return (
    <div
      title="Coming soon"
      className="flex items-center gap-2 px-2 py-1.5 rounded-md opacity-40 cursor-not-allowed select-none"
    >
      <span className="text-sm leading-none">{icon}</span>
      <span className="flex-1 text-xs text-[#64748b]">{label}</span>
      <span className="text-[9px] font-semibold text-[#475569] bg-[#1a1d2e] border border-[#252840] rounded px-1 py-px leading-none tracking-wide">
        Soon
      </span>
    </div>
  );
}

function ActiveItem({ icon, label }: { icon: string; label: string }) {
  return (
    <div className="flex items-center gap-2 px-2 py-1.5 rounded-md bg-[#1e2240] cursor-default select-none">
      <span className="text-sm leading-none">{icon}</span>
      <span className="flex-1 text-xs font-medium text-indigo-300">{label}</span>
    </div>
  );
}

// ─── Star icon ────────────────────────────────────────────────────────────────

function StarIcon() {
  return (
    <svg
      className="w-3.5 h-3.5 text-[#2d3550] shrink-0"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}

// ─── Main modal ───────────────────────────────────────────────────────────────

interface Props {
  open:       boolean;
  onClose:    () => void;
  indicators: ActiveIndicators;
  onChange:   (v: ActiveIndicators) => void;
}

export function IndicatorModal({ open, onClose, indicators, onChange }: Props) {
  const [search,  setSearch]  = useState('');
  const [pending, setPending] = useState<BuiltinId | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // Reset state and focus search on open/close
  useEffect(() => {
    if (open) {
      const t = setTimeout(() => searchRef.current?.focus(), 60);
      return () => clearTimeout(t);
    } else {
      setSearch('');
      setPending(null);
    }
  }, [open]);

  // Escape key closes modal (but not while duplicate banner is showing)
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (pending) {
          setPending(null);
        } else {
          onClose();
        }
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, pending, onClose]);

  // Filtered indicator list
  const query    = search.trim();
  const filtered = query
    ? BUILTIN_INDICATORS.filter(
        (ind) =>
          ind.name.toLowerCase().includes(query.toLowerCase()) ||
          ind.shortName.toLowerCase().includes(query.toLowerCase()),
      )
    : BUILTIN_INDICATORS;

  // Try to add — show banner if duplicate type already on chart
  function tryAdd(type: BuiltinId) {
    const exists = indicators.some((i) => i.type === type);
    if (exists) {
      setPending(type);
    } else {
      onChange([...indicators, makeIndicator(type, indicators)]);
    }
  }

  function confirmAdd() {
    if (!pending) return;
    onChange([...indicators, makeIndicator(pending, indicators)]);
    setPending(null);
  }

  if (!open) return null;

  const pendingInfo = pending
    ? BUILTIN_INDICATORS.find((i) => i.id === pending)
    : null;

  return (
    /* Full-screen backdrop */
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Modal card */}
      <div
        className="relative flex flex-col w-[740px] max-w-[96vw] h-[560px] max-h-[92vh] rounded-2xl bg-[#0d0e18] border border-[#1c1f33] shadow-[0_32px_80px_rgba(0,0,0,0.7)] overflow-hidden"
        onMouseDown={(e) => e.stopPropagation()}
      >

        {/* ── Header ───────────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between px-6 pt-5 pb-4 shrink-0">
          <h2 className="text-sm font-semibold text-[#dde1f0]">
            Indicators, metrics, and strategies
          </h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-7 h-7 flex items-center justify-center rounded-md text-[#4a5578] hover:text-[#dde1f0] hover:bg-white/5 transition-colors"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* ── Search bar ───────────────────────────────────────────────────── */}
        <div className="px-6 pb-3 shrink-0">
          <div className="relative">
            <svg
              className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#4a5578] pointer-events-none"
              viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            >
              <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
            </svg>
            <input
              ref={searchRef}
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPending(null); }}
              placeholder="Search"
              className="w-full bg-[#161827] border border-[#232640] rounded-lg pl-9 pr-9 py-2 text-sm text-[#dde1f0] placeholder:text-[#4a5578] focus:outline-none focus:border-indigo-500/70 transition-colors"
            />
            {search && (
              <button
                onClick={() => { setSearch(''); setPending(null); searchRef.current?.focus(); }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#4a5578] hover:text-[#dde1f0] transition-colors"
                aria-label="Clear search"
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>
        </div>

        {/* ── Duplicate confirmation banner ─────────────────────────────────── */}
        {pending && pendingInfo && (
          <div className="mx-6 mb-3 flex items-center gap-3 px-4 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/25 shrink-0">
            <svg className="w-4 h-4 text-amber-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
              <line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
            <span className="flex-1 text-xs text-[#94a3b8]">
              <span className="font-semibold text-amber-300">{pendingInfo.shortName}</span>
              {' '}is already on the chart. Add another?
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setPending(null)}
                className="px-2.5 py-1 rounded text-xs font-medium text-[#64748b] hover:text-[#dde1f0] hover:bg-white/5 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={confirmAdd}
                className="px-2.5 py-1 rounded text-xs font-medium bg-indigo-600 text-white hover:bg-indigo-500 transition-colors"
              >
                Add
              </button>
            </div>
          </div>
        )}

        {/* ── Body ─────────────────────────────────────────────────────────── */}
        <div className="flex flex-1 min-h-0 border-t border-[#1c1f33]">

          {/* Left — categories */}
          <div className="w-44 shrink-0 border-r border-[#1c1f33] py-2 px-2 overflow-y-auto">
            <SectionLabel>Personal</SectionLabel>
            <DisabledItem icon="☆" label="Favorites"    />
            <DisabledItem icon="👤" label="My scripts"  />
            <DisabledItem icon="👥" label="Invite-only" />

            <SectionLabel>Built-in</SectionLabel>
            <ActiveItem   icon="📊" label="Technicals"  />
          </div>

          {/* Right — indicator list */}
          <div className="flex-1 overflow-y-auto">

            {/* Sticky column header */}
            <div className="sticky top-0 z-10 bg-[#0d0e18] px-5 py-2.5 border-b border-[#1c1f33]">
              <span className="text-[10px] font-semibold tracking-wider uppercase text-[#3a4060]">
                {query ? 'Technicals' : 'Script Name'}
              </span>
            </div>

            {filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-28 gap-1.5">
                <svg className="w-5 h-5 text-[#2d3550]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
                </svg>
                <p className="text-xs text-[#4a5578]">No results for &ldquo;{query}&rdquo;</p>
              </div>
            ) : (
              <ul>
                {filtered.map((ind) => (
                  <li key={ind.id}>
                    <button
                      onClick={() => tryAdd(ind.id as BuiltinId)}
                      className="w-full flex items-center gap-3 px-5 py-2.5 text-left
                                 hover:bg-white/[0.035] active:bg-white/[0.06]
                                 transition-colors group"
                    >
                      <StarIcon />
                      <span className="flex-1 text-sm text-[#b0bbd4] group-hover:text-[#dde1f0] transition-colors leading-snug">
                        <Highlight text={ind.name} query={query} />
                      </span>
                      <span className="text-[11px] font-mono text-[#3a4060] shrink-0 group-hover:text-[#5a6080] transition-colors">
                        {ind.shortName}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
