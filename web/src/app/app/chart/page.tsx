'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import { getCandles, type CandleBar } from '@/lib/api';
import { useIndicators } from '@/contexts/IndicatorContext';
import { IndicatorModal } from '@/components/IndicatorModal';
import type { IndicatorConfig } from '@/lib/indicators';

// Lazy-load chart — browser-only (no SSR)
const CandleChart = dynamic(
  () => import('@/components/CandleChart').then((m) => m.CandleChart),
  { ssr: false, loading: () => <ChartSkeleton /> },
);

// ─── Config ───────────────────────────────────────────────────────────────────

const TIMEZONES = [
  { label: 'UTC',                            value: 'UTC' },
  { label: '(UTC-10) Honolulu',              value: 'Pacific/Honolulu' },
  { label: '(UTC-8) Anchorage',              value: 'America/Anchorage' },
  { label: '(UTC-7) Los Angeles',            value: 'America/Los_Angeles' },
  { label: '(UTC-7) Phoenix',                value: 'America/Phoenix' },
  { label: '(UTC-7) Vancouver',              value: 'America/Vancouver' },
  { label: '(UTC-6) Denver',                 value: 'America/Denver' },
  { label: '(UTC-6) Mexico City',            value: 'America/Mexico_City' },
  { label: '(UTC-5) Bogota',                 value: 'America/Bogota' },
  { label: '(UTC-5) Chicago',                value: 'America/Chicago' },
  { label: '(UTC-5) Lima',                   value: 'America/Lima' },
  { label: '(UTC-4) Caracas',                value: 'America/Caracas' },
  { label: '(UTC-4) New York',               value: 'America/New_York' },
  { label: '(UTC-4) Toronto',                value: 'America/Toronto' },
  { label: '(UTC-3) Buenos Aires',           value: 'America/Argentina/Buenos_Aires' },
  { label: '(UTC-3) Halifax',                value: 'America/Halifax' },
  { label: '(UTC-3) Santiago',               value: 'America/Santiago' },
  { label: '(UTC-3) Sao Paulo',              value: 'America/Sao_Paulo' },
  { label: '(UTC) Azores',                   value: 'Atlantic/Azores' },
  { label: '(UTC) Reykjavik',                value: 'Atlantic/Reykjavik' },
  { label: '(UTC+1) Casablanca',             value: 'Africa/Casablanca' },
  { label: '(UTC+1) Dublin',                 value: 'Europe/Dublin' },
  { label: '(UTC+1) Lagos',                  value: 'Africa/Lagos' },
  { label: '(UTC+1) Lisbon',                 value: 'Europe/Lisbon' },
  { label: '(UTC+1) London',                 value: 'Europe/London' },
  { label: '(UTC+1) Tunis',                  value: 'Africa/Tunis' },
  { label: '(UTC+2) Amsterdam',              value: 'Europe/Amsterdam' },
  { label: '(UTC+2) Athens',                 value: 'Europe/Athens' },
  { label: '(UTC+2) Berlin',                 value: 'Europe/Berlin' },
  { label: '(UTC+2) Cairo',                  value: 'Africa/Cairo' },
  { label: '(UTC+2) Helsinki',               value: 'Europe/Helsinki' },
  { label: '(UTC+2) Jerusalem',              value: 'Asia/Jerusalem' },
  { label: '(UTC+2) Johannesburg',           value: 'Africa/Johannesburg' },
  { label: '(UTC+2) Paris',                  value: 'Europe/Paris' },
  { label: '(UTC+2) Rome',                   value: 'Europe/Rome' },
  { label: '(UTC+2) Stockholm',              value: 'Europe/Stockholm' },
  { label: '(UTC+3) Baghdad',                value: 'Asia/Baghdad' },
  { label: '(UTC+3) Istanbul',               value: 'Europe/Istanbul' },
  { label: '(UTC+3) Kuwait',                 value: 'Asia/Kuwait' },
  { label: '(UTC+3) Moscow',                 value: 'Europe/Moscow' },
  { label: '(UTC+3) Nairobi',                value: 'Africa/Nairobi' },
  { label: '(UTC+3) Riyadh',                 value: 'Asia/Riyadh' },
  { label: '(UTC+4) Abu Dhabi',              value: 'Asia/Dubai' },
  { label: '(UTC+4) Baku',                   value: 'Asia/Baku' },
  { label: '(UTC+4) Dubai',                  value: 'Asia/Dubai' },
  { label: '(UTC+4) Muscat',                 value: 'Asia/Muscat' },
  { label: '(UTC+4:30) Kabul',               value: 'Asia/Kabul' },
  { label: '(UTC+5) Islamabad',              value: 'Asia/Karachi' },
  { label: '(UTC+5) Karachi',                value: 'Asia/Karachi' },
  { label: '(UTC+5:30) Chennai',             value: 'Asia/Kolkata' },
  { label: '(UTC+5:30) Mumbai',              value: 'Asia/Kolkata' },
  { label: '(UTC+5:30) New Delhi',           value: 'Asia/Kolkata' },
  { label: '(UTC+5:45) Kathmandu',           value: 'Asia/Kathmandu' },
  { label: '(UTC+6) Almaty',                 value: 'Asia/Almaty' },
  { label: '(UTC+6) Dhaka',                  value: 'Asia/Dhaka' },
  { label: '(UTC+6:30) Yangon',              value: 'Asia/Yangon' },
  { label: '(UTC+7) Bangkok',                value: 'Asia/Bangkok' },
  { label: '(UTC+7) Hanoi',                  value: 'Asia/Bangkok' },
  { label: '(UTC+7) Jakarta',                value: 'Asia/Jakarta' },
  { label: '(UTC+8) Beijing',                value: 'Asia/Shanghai' },
  { label: '(UTC+8) Chongqing',              value: 'Asia/Shanghai' },
  { label: '(UTC+8) Hong Kong',              value: 'Asia/Hong_Kong' },
  { label: '(UTC+8) Kuala Lumpur',           value: 'Asia/Kuala_Lumpur' },
  { label: '(UTC+8) Perth',                  value: 'Australia/Perth' },
  { label: '(UTC+8) Singapore',              value: 'Asia/Singapore' },
  { label: '(UTC+8) Taipei',                 value: 'Asia/Taipei' },
  { label: '(UTC+8) Ulaanbaatar',            value: 'Asia/Ulaanbaatar' },
  { label: '(UTC+9) Osaka',                  value: 'Asia/Tokyo' },
  { label: '(UTC+9) Seoul',                  value: 'Asia/Seoul' },
  { label: '(UTC+9) Tokyo',                  value: 'Asia/Tokyo' },
  { label: '(UTC+9:30) Adelaide',            value: 'Australia/Adelaide' },
  { label: '(UTC+9:30) Darwin',              value: 'Australia/Darwin' },
  { label: '(UTC+10) Brisbane',              value: 'Australia/Brisbane' },
  { label: '(UTC+10) Canberra',              value: 'Australia/Sydney' },
  { label: '(UTC+10) Melbourne',             value: 'Australia/Melbourne' },
  { label: '(UTC+10) Sydney',                value: 'Australia/Sydney' },
  { label: '(UTC+12) Auckland',              value: 'Pacific/Auckland' },
  { label: '(UTC+12) Fiji',                  value: 'Pacific/Fiji' },
];

const PAIRS = [
  { symbol: 'BTCUSDT', label: 'BTC/USDT', name: 'Bitcoin',  dot: 'bg-amber-400'  },
  { symbol: 'ETHUSDT', label: 'ETH/USDT', name: 'Ethereum', dot: 'bg-sky-400'    },
  { symbol: 'SOLUSDT', label: 'SOL/USDT', name: 'Solana',   dot: 'bg-purple-400' },
];

const TIMEFRAMES = ['1h', '4h', '1d', '1w'];

const CANDLE_LIMIT = 5000;

// ─── Indicator helpers ────────────────────────────────────────────────────────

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

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Format a price value with comma separators and 2 decimal places. */
function fmt(v: number): string {
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Format a volume value with K / M / B abbreviation. */
function fmtVol(v: number): string {
  if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(2)}B`;
  if (v >= 1_000_000)     return `${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000)         return `${(v / 1_000).toFixed(2)}K`;
  return v.toFixed(2);
}

function ChartSkeleton() {
  return (
    <div className="w-full h-full flex items-center justify-center">
      <div className="w-6 h-6 border-2 border-[var(--accent)] border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function ChartPage() {
  const [symbol,     setSymbol]     = useState('BTCUSDT');
  const [timeframe,  setTimeframe]  = useState('1h');
  const [candles,    setCandles]    = useState<CandleBar[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [error,      setError]      = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [timezone,   setTimezone]   = useState<string>(() => {
    // Detect browser timezone and match to IANA value in our list; fall back to UTC
    if (typeof window === 'undefined') return 'UTC';
    const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return TIMEZONES.find((tz) => tz.value === browserTz)?.value ?? 'UTC';
  });
  const [fitTrigger,    setFitTrigger]    = useState(0);
  const [hoveredCandle, setHoveredCandle] = useState<CandleBar | null>(null);
  const [tzOpen,        setTzOpen]        = useState(false);

  const pickerWrapperRef = useRef<HTMLDivElement>(null);
  const tzWrapperRef     = useRef<HTMLDivElement>(null);

  // Indicator state lives in context (shared with sidebar)
  const { indicators, setIndicators, visibility, toggleVisibility, modalOpen, setModalOpen } = useIndicators();

  // Derive visible indicators — filtered by visibility map
  const visibleIndicators = indicators.filter((i) => visibility[i.id] !== false);

  const lastCandle    = candles[candles.length - 1] ?? null;
  // OHLCV display: prefer hovered candle; fall back to latest
  const displayCandle = hoveredCandle ?? lastCandle;

  // Close asset picker on outside click or Escape
  useEffect(() => {
    if (!pickerOpen) return;
    function onMouse(e: MouseEvent) {
      if (!pickerWrapperRef.current?.contains(e.target as Node)) setPickerOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setPickerOpen(false);
    }
    document.addEventListener('mousedown', onMouse);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onMouse);
      document.removeEventListener('keydown', onKey);
    };
  }, [pickerOpen]);

  // Close timezone dropdown on outside click or Escape
  useEffect(() => {
    if (!tzOpen) return;
    function onMouse(e: MouseEvent) {
      if (!tzWrapperRef.current?.contains(e.target as Node)) setTzOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setTzOpen(false);
    }
    document.addEventListener('mousedown', onMouse);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onMouse);
      document.removeEventListener('keydown', onKey);
    };
  }, [tzOpen]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const bars = await getCandles(symbol, timeframe, CANDLE_LIMIT);
      setCandles(bars);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load candles');
    } finally {
      setLoading(false);
    }
  }, [symbol, timeframe]);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="flex flex-col h-full bg-[var(--bg)] text-[var(--text)]">

      {/* ── Toolbar ──────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--border)] shrink-0 flex-wrap">

        {/* Asset picker */}
        <div ref={pickerWrapperRef} className="relative">
          <button
            onClick={() => setPickerOpen((v) => !v)}
            className={`flex items-center gap-2 px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
              pickerOpen ? 'bg-white/10 text-[var(--text)]' : 'text-[var(--text)] hover:bg-white/5'
            }`}
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${PAIRS.find((p) => p.symbol === symbol)?.dot ?? 'bg-slate-400'}`} />
            {PAIRS.find((p) => p.symbol === symbol)?.label ?? symbol}
            <svg
              className={`w-3 h-3 text-[var(--text-muted)] transition-transform ${pickerOpen ? 'rotate-180' : ''}`}
              viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>

          {pickerOpen && (
            <div className="absolute left-0 top-full mt-1 z-30 w-44 rounded-lg border border-[var(--border)] bg-[#111118] shadow-xl py-1">
              {PAIRS.map((p) => (
                <button
                  key={p.symbol}
                  onClick={() => { setSymbol(p.symbol); setPickerOpen(false); }}
                  className={`w-full flex items-center gap-3 px-3 py-2 text-left transition-colors ${
                    symbol === p.symbol
                      ? 'bg-[var(--accent-dim)] text-[var(--text)]'
                      : 'text-[var(--text-muted)] hover:bg-white/5 hover:text-[var(--text)]'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full shrink-0 ${p.dot}`} />
                  <div>
                    <div className="text-xs font-semibold leading-tight">{p.label}</div>
                    <div className="text-[10px] text-[var(--text-muted)] leading-tight">{p.name}</div>
                  </div>
                  {symbol === p.symbol && (
                    <svg className="ml-auto w-3 h-3 text-[var(--accent)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="w-px h-5 bg-[var(--border)]" />

        {/* Timeframe picker */}
        <div className="flex gap-1">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              onClick={() => setTimeframe(tf)}
              className={`px-2.5 py-1.5 rounded text-xs font-medium transition-colors ${
                timeframe === tf
                  ? 'bg-white/10 text-[var(--text)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-white/5'
              }`}
            >
              {tf}
            </button>
          ))}
        </div>

        <div className="w-px h-5 bg-[var(--border)]" />

        {/* Timezone selector */}
        <div ref={tzWrapperRef} className="relative">
          <button
            onClick={() => setTzOpen((v) => !v)}
            className={`flex items-center gap-1.5 px-2 py-1.5 rounded text-xs font-medium border transition-colors ${
              tzOpen
                ? 'border-[var(--accent)] text-[var(--text)] bg-white/5'
                : 'border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-white/5'
            }`}
          >
            <svg className="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
              <path d="M2 12h20" />
            </svg>
            <span className="max-w-[120px] truncate">
              {TIMEZONES.find((tz) => tz.value === timezone)?.label ?? timezone}
            </span>
            <svg
              className={`w-3 h-3 text-[var(--text-muted)] transition-transform shrink-0 ${tzOpen ? 'rotate-180' : ''}`}
              viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>

          {tzOpen && (
            <div
              className="absolute left-0 top-full mt-1 z-40 rounded-lg border border-[var(--border)] bg-[#111118] shadow-xl py-1"
              style={{ minWidth: '200px', maxHeight: '320px', overflowY: 'auto' }}
            >
              {TIMEZONES.map((tz) => (
                <button
                  key={tz.label}
                  onClick={() => { setTimezone(tz.value); setTzOpen(false); }}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-left text-xs transition-colors ${
                    timezone === tz.value && TIMEZONES.find((t) => t.value === timezone)?.label === tz.label
                      ? 'bg-[var(--accent-dim)] text-[var(--text)]'
                      : timezone === tz.value
                        ? 'bg-[var(--accent-dim)] text-[var(--text-muted)]'
                        : 'text-[var(--text-muted)] hover:bg-white/5 hover:text-[var(--text)]'
                  }`}
                >
                  <span className="truncate">{tz.label}</span>
                  {timezone === tz.value && (
                    <svg className="w-3 h-3 text-[var(--accent)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Fit to screen */}
        <button
          onClick={() => setFitTrigger((n) => n + 1)}
          title="Fit all data to screen"
          className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-white/5 transition-colors"
        >
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
          </svg>
        </button>

        {/* OHLCV display */}
        {displayCandle && (() => {
          const { open, high, low, close, volume } = displayCandle;
          const change    = close - open;
          const changePct = open !== 0 ? (change / open) * 100 : 0;
          const isUp      = close >= open;
          const sign      = isUp ? '+' : '';
          const clrC      = isUp ? 'text-green-400' : 'text-red-400';
          const clrChg    = isUp ? 'text-green-400' : 'text-red-400';
          return (
            <div className="flex items-center gap-3 text-xs tabular-nums text-[var(--text)]">
              <span>
                <span className="text-[var(--text-muted)] mr-0.5">O</span>{fmt(open)}
              </span>
              <span>
                <span className="text-[var(--text-muted)] mr-0.5">H</span>
                <span className="text-green-400">{fmt(high)}</span>
              </span>
              <span>
                <span className="text-[var(--text-muted)] mr-0.5">L</span>
                <span className="text-red-400">{fmt(low)}</span>
              </span>
              <span>
                <span className="text-[var(--text-muted)] mr-0.5">C</span>
                <span className={clrC}>{fmt(close)}</span>
              </span>
              <span>
                <span className="text-[var(--text-muted)] mr-0.5">V</span>{fmtVol(volume)}
              </span>
              <span className={clrChg}>
                {sign}{fmt(change)}&nbsp;({sign}{changePct.toFixed(2)}%)
              </span>
            </div>
          );
        })()}

        {/* Refresh — ml-auto to push right */}
        <button
          onClick={() => void load()}
          className="ml-auto p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-white/5 transition-colors"
          title="Refresh"
        >
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <polyline points="23 4 23 10 17 10" /><polyline points="1 20 1 14 7 14" />
            <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" />
          </svg>
        </button>
      </div>

      {/* ── Main row: left panel + chart ──────────────────────────────── */}
      <div className="flex flex-1 overflow-hidden min-h-0">

        {/* Left indicators panel */}
        <div className="w-44 shrink-0 border-r border-[var(--border)] flex flex-col bg-[var(--surface)] overflow-hidden">
          <div className="px-3 pt-4 pb-2">
            <div className="flex items-center justify-between mb-2">
              <span className="font-mono text-[10px] font-bold tracking-widest uppercase text-[var(--text-muted)]">
                Indicators
              </span>
              <button
                onClick={() => setModalOpen(true)}
                className="flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium text-[var(--accent)] hover:bg-[var(--accent-dim)] transition-colors"
              >
                <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                Add
              </button>
            </div>

            {indicators.length === 0 ? (
              <p className="font-mono text-[11px] text-[var(--text-muted)] italic px-1">No indicators</p>
            ) : (
              <ul className="space-y-0.5">
                {indicators.map((ind) => {
                  const hidden = visibility[ind.id] === false;
                  const color  = formatColor(ind);
                  const label  = formatLabel(ind);
                  return (
                    <li
                      key={ind.id}
                      className="flex items-center gap-2 px-1 py-1.5 rounded hover:bg-[var(--surface-2)] group transition-colors"
                    >
                      <span
                        className={['w-2 h-2 rounded-full shrink-0 transition-opacity', hidden ? 'opacity-25' : ''].join(' ')}
                        style={{ background: color }}
                      />
                      <span className={['flex-1 text-xs truncate transition-colors', hidden ? 'text-[var(--text-muted)] line-through' : 'text-[var(--text)]'].join(' ')}>
                        {label}
                      </span>
                      <button
                        onClick={() => toggleVisibility(ind.id)}
                        className="opacity-0 group-hover:opacity-100 p-0.5 text-[var(--text-muted)] hover:text-[var(--text)] transition-all"
                      >
                        {hidden ? (
                          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                            <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                            <line x1="1" y1="1" x2="23" y2="23" />
                          </svg>
                        ) : (
                          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                            <circle cx="12" cy="12" r="3" />
                          </svg>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Chart area */}
        <div className="flex-1 relative min-h-0">
          {error && (
            <div className="absolute inset-0 flex items-center justify-center z-10">
              <div className="text-center space-y-2">
                <p className="text-red-400 text-sm">{error}</p>
                <button
                  onClick={() => void load()}
                  className="text-xs text-[var(--accent)] hover:underline"
                >
                  Retry
                </button>
              </div>
            </div>
          )}

          {loading && !error && (
            <div className="absolute inset-0 flex items-center justify-center z-10 bg-[var(--bg)]/80">
              <div className="w-6 h-6 border-2 border-[var(--accent)] border-t-transparent rounded-full animate-spin" />
            </div>
          )}

          {!error && candles.length > 0 && (
            <CandleChart
              candles={candles}
              indicators={visibleIndicators}
              timezone={timezone}
              fitTrigger={fitTrigger}
              onCrosshairMove={setHoveredCandle}
            />
          )}

          {!loading && !error && candles.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center">
              <p className="text-[var(--text-muted)] text-sm">
                No candle data yet — backfill may still be running
              </p>
            </div>
          )}
        </div>
      </div>

      <IndicatorModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        indicators={indicators}
        onChange={setIndicators}
      />
    </div>
  );
}
