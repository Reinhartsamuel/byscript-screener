'use client';

import React, { useState, useEffect, useRef } from 'react';
import type { ActiveIndicators, IndicatorConfig } from '@/lib/indicators';
import { EMA_COLORS } from '@/lib/indicators';

// ─── Catalog ──────────────────────────────────────────────────────────────────

const BUILTIN_INDICATORS = [
  { id: 'ema',    name: 'Moving Average Exponential',           shortName: 'EMA'   },
  { id: 'sma',    name: 'Simple Moving Average',                shortName: 'SMA'   },
  { id: 'wma',    name: 'Moving Average Weighted',              shortName: 'WMA'   },
  { id: 'bb',     name: 'Bollinger Bands',                      shortName: 'BB'    },
  { id: 'rsi',    name: 'Relative Strength Index',              shortName: 'RSI'   },
  { id: 'macd',   name: 'Moving Average Convergence Divergence', shortName: 'MACD' },
  { id: 'stoch',  name: 'Stochastic',                           shortName: 'Stoch' },
  { id: 'atr',    name: 'Average True Range',                   shortName: 'ATR'   },
  { id: 'obv',    name: 'On Balance Volume',                    shortName: 'OBV'   },
  { id: 'volume', name: 'Volume',                               shortName: 'Vol'   },
] as const;

type BuiltinId = typeof BUILTIN_INDICATORS[number]['id'];

// ─── Default indicator factory ────────────────────────────────────────────────

function makeIndicator(type: BuiltinId, existing: ActiveIndicators): IndicatorConfig {
  const uid      = `${type}-${Date.now()}`;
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
  const idx = text.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <span className="text-indigo-400 font-semibold">{text.slice(idx, idx + query.length)}</span>
      {text.slice(idx + query.length)}
    </>
  );
}

// ─── Modal ────────────────────────────────────────────────────────────────────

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

  // Reset & focus on open/close
  useEffect(() => {
    if (open) {
      const t = setTimeout(() => searchRef.current?.focus(), 50);
      return () => clearTimeout(t);
    } else {
      setSearch('');
      setPending(null);
    }
  }, [open]);

  // Escape key
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (pending) setPending(null);
        else onClose();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, pending, onClose]);

  const query    = search.trim();
  const filtered = query
    ? BUILTIN_INDICATORS.filter(
        (ind) =>
          ind.name.toLowerCase().includes(query.toLowerCase()) ||
          ind.shortName.toLowerCase().includes(query.toLowerCase()),
      )
    : BUILTIN_INDICATORS;

  function tryAdd(type: BuiltinId) {
    if (indicators.some((i) => i.type === type)) {
      setPending(type);
    } else {
      onChange([...indicators, makeIndicator(type, indicators)]);
      onClose();
    }
  }

  function confirmAdd() {
    if (!pending) return;
    onChange([...indicators, makeIndicator(pending, indicators)]);
    setPending(null);
    onClose();
  }

  if (!open) return null;

  const pendingInfo = pending ? BUILTIN_INDICATORS.find((i) => i.id === pending) : null;

  return (
    /* Backdrop */
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      {/* Card — fixed size as specified */}
      <div
        className="flex flex-col w-[420px] h-[520px] rounded-xl bg-[#0d0e18] border border-[#1c1f33] shadow-[0_24px_64px_rgba(0,0,0,0.7)] overflow-hidden"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Search bar */}
        <div className="flex items-center gap-2 px-4 py-3 border-b border-[#1c1f33] shrink-0">
          <svg
            className="w-4 h-4 text-[#4a5578] shrink-0"
            viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
          >
            <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
          </svg>
          <input
            ref={searchRef}
            type="text"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPending(null); }}
            placeholder="Search..."
            className="flex-1 bg-transparent text-sm text-[#dde1f0] placeholder:text-[#4a5578] focus:outline-none"
          />
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-6 h-6 flex items-center justify-center rounded text-[#4a5578] hover:text-[#dde1f0] hover:bg-white/5 transition-colors shrink-0"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Duplicate confirmation */}
        {pending && pendingInfo && (
          <div className="mx-3 mt-2.5 mb-0.5 flex items-center gap-3 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/25 shrink-0">
            <svg className="w-4 h-4 text-amber-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
              <line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
            <span className="flex-1 text-xs text-[#94a3b8]">
              <span className="font-semibold text-amber-300">{pendingInfo.shortName}</span>
              {' '}is already on chart. Add another?
            </span>
            <div className="flex gap-1.5 shrink-0">
              <button
                onClick={() => setPending(null)}
                className="px-2 py-1 rounded text-xs text-[#64748b] hover:text-[#dde1f0] hover:bg-white/5 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={confirmAdd}
                className="px-2 py-1 rounded text-xs bg-indigo-600 text-white hover:bg-indigo-500 transition-colors"
              >
                Add
              </button>
            </div>
          </div>
        )}

        {/* Indicator list */}
        <div className="flex-1 overflow-y-auto py-1">
          {filtered.length === 0 ? (
            <div className="flex items-center justify-center h-20 text-xs text-[#4a5578]">
              No results for &ldquo;{query}&rdquo;
            </div>
          ) : (
            <ul>
              {filtered.map((ind) => (
                <li key={ind.id}>
                  <button
                    onClick={() => tryAdd(ind.id as BuiltinId)}
                    className="w-full flex items-center justify-between px-4 py-2.5 text-left hover:bg-white/[0.04] active:bg-white/[0.07] transition-colors group"
                  >
                    <span className="text-sm text-[#b0bbd4] group-hover:text-[#dde1f0] transition-colors leading-snug">
                      <Highlight text={ind.name} query={query} />
                    </span>
                    <span className="text-[11px] font-mono text-[#3a4060] group-hover:text-[#5a6080] transition-colors shrink-0 ml-3">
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
  );
}
