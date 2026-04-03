'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import { getCandles, getBackendStatus, type CandleBar } from '@/lib/api';
import type { ActiveIndicators, IndicatorConfig } from '@/lib/indicators';
import type { SignalMarker, HoverData } from '@/components/CandleChart';
import { IndicatorPanel } from '@/components/IndicatorPanel';

const CandleChart = dynamic(
  () => import('@/components/CandleChart').then((m) => m.CandleChart),
  { ssr: false, loading: () => <ChartSkeleton /> },
);

// ─── Config ───────────────────────────────────────────────────────────────────

const SYMBOLS = [
  { label: 'BTC', value: 'BTCUSDT' },
  { label: 'ETH', value: 'ETHUSDT' },
  { label: 'SOL', value: 'SOLUSDT' },
];

const TIMEFRAMES = ['1m', '5m', '15m', '30m', '1h', '4h', '1d', '1w'];

const CANDLE_LIMIT: Record<string, number> = {
  '1m': 300, '5m': 300, '15m': 200, '30m': 200,
  '1h': 200, '4h': 200, '1d': 365,  '1w': 104,
};

const TIMEZONES = [
  { label: 'UTC',      value: 'UTC' },
  { label: 'UTC+7',    value: 'Asia/Bangkok' },
  { label: 'UTC+8',    value: 'Asia/Singapore' },
  { label: 'UTC+9',    value: 'Asia/Tokyo' },
  { label: 'UTC+5:30', value: 'Asia/Kolkata' },
  { label: 'UTC+1',    value: 'Europe/London' },
  { label: 'UTC-5',    value: 'America/New_York' },
  { label: 'UTC-8',    value: 'America/Los_Angeles' },
];

const RANGE_PRESETS = ['1D', '5D', '1M', '3M', '6M', 'YTD', '1Y', '5Y', 'All'] as const;
type RangePreset = typeof RANGE_PRESETS[number];

// ─── Drawing tools sidebar ────────────────────────────────────────────────────

const DRAW_TOOLS = [
  { id: 'cursor', title: 'Cursor',
    icon: <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4"><path d="M4 0l16 12.279-6.78 1.5L18.5 24l-2.5 1L11 13.5 5.5 18z"/></svg> },
  { id: 'line', title: 'Trend Line',
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4"><line x1="4" y1="20" x2="20" y2="4"/><circle cx="4" cy="20" r="1.5" fill="currentColor"/><circle cx="20" cy="4" r="1.5" fill="currentColor"/></svg> },
  { id: 'hline', title: 'Horizontal Line',
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4"><line x1="2" y1="12" x2="22" y2="12"/><circle cx="22" cy="12" r="1.5" fill="currentColor"/></svg> },
  { id: 'vline', title: 'Vertical Line',
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4"><line x1="12" y1="2" x2="12" y2="22"/></svg> },
  { id: 'rect', title: 'Rectangle',
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4"><rect x="3" y="6" width="18" height="12" rx="1"/></svg> },
  { id: 'fib', title: 'Fibonacci',
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="21" y2="18"/></svg> },
  { id: 'text', title: 'Text',
    icon: <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4"><path d="M3 6h18v2H13v11h-2V8H3z"/></svg> },
  null, // divider
  { id: 'measure', title: 'Measure',
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4"><path d="M2 12h20M2 12l3-3M2 12l3 3M22 12l-3-3M22 12l-3 3"/></svg> },
  { id: 'eraser', title: 'Remove Objects',
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4"><path d="M20 20H7L3 16l10-10 7 7-2.5 2.5"/><path d="M6.0 11.0 l7 7"/></svg> },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(price: number): string {
  return price >= 100
    ? price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : price.toFixed(4);
}

function fmtVol(v: number): string {
  if (v >= 1e9) return (v / 1e9).toFixed(2) + 'B';
  if (v >= 1e6) return (v / 1e6).toFixed(2) + 'M';
  if (v >= 1e3) return (v / 1e3).toFixed(2) + 'K';
  return v.toFixed(2);
}

function ChartSkeleton() {
  return (
    <div className="w-full h-full flex items-center justify-center bg-[#0d0d14]">
      <div className="w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

function rangePresetToSec(preset: RangePreset): { from: number; to: number } | null {
  const now = Math.floor(Date.now() / 1000);
  const DAY = 86400;
  const days: Partial<Record<RangePreset, number>> = {
    '1D': 1, '5D': 5, '1M': 30, '3M': 90, '6M': 180, '1Y': 365, '5Y': 1825,
  };
  if (preset === 'All') return null;
  if (preset === 'YTD') {
    const jan1 = Math.floor(new Date(new Date().getFullYear(), 0, 1).getTime() / 1000);
    return { from: jan1, to: now };
  }
  const d = days[preset];
  return d !== undefined ? { from: now - d * DAY, to: now } : null;
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function ChartPage() {
  const [symbol,     setSymbol]     = useState('BTCUSDT');
  const [timeframe,  setTimeframe]  = useState('1h');
  const [candles,    setCandles]    = useState<CandleBar[]>([]);
  const [signals,    setSignals]    = useState<SignalMarker[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [error,      setError]      = useState<string | null>(null);
  const [indicators, setIndicators] = useState<ActiveIndicators>([]);
  const [panelOpen,  setPanelOpen]  = useState(false);
  const [timezone,   setTimezone]   = useState('UTC');
  const [fitTrigger, setFitTrigger] = useState(0);
  const [hoverData,  setHoverData]  = useState<HoverData | null>(null);
  const [selectedTool, setSelectedTool] = useState('cursor');
  const [rangePreset,  setRangePreset]  = useState<RangePreset | null>(null);
  const [visibleRangeSec, setVisibleRangeSec] = useState<{ from: number; to: number } | null>(null);
  const [nowStr, setNowStr] = useState('');

  const indicatorWrapperRef = useRef<HTMLDivElement>(null);

  // Live clock
  useEffect(() => {
    function tick() {
      setNowStr(new Date().toLocaleTimeString('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }));
    }
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [timezone]);

  // Close indicator panel on outside click
  useEffect(() => {
    if (!panelOpen) return;
    function handler(e: MouseEvent) {
      if (!indicatorWrapperRef.current?.contains(e.target as Node)) setPanelOpen(false);
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [panelOpen]);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [bars, status] = await Promise.all([
        getCandles(symbol, timeframe, CANDLE_LIMIT[timeframe] ?? 200),
        getBackendStatus().catch(() => null),
      ]);
      setCandles(bars);
      const scanner = status?.scanners[`${symbol}:${timeframe}`];
      const markers: SignalMarker[] = [];
      if (scanner?.lastSignalKey) {
        const parts = scanner.lastSignalKey.split(':');
        const tsMs  = parseInt(parts[3] ?? '0', 10);
        const type  = parts[4];
        if (tsMs && (type === 'bullish_cross' || type === 'bearish_cross')) markers.push({ time: tsMs, type });
      }
      setSignals(markers);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load candles');
    } finally {
      setLoading(false);
    }
  }, [symbol, timeframe]);

  useEffect(() => { void load(); }, [load]);

  function handleRangePreset(p: RangePreset) {
    setRangePreset(p);
    if (p === 'All') { setFitTrigger((n) => n + 1); setVisibleRangeSec(null); return; }
    const range = rangePresetToSec(p);
    setVisibleRangeSec(range);
  }

  // Derived
  const displayBar  = hoverData?.bar ?? candles[candles.length - 1];
  const ticker      = symbol.replace('USDT', '');
  const tzLabel     = TIMEZONES.find((t) => t.value === timezone)?.label ?? 'UTC';
  const priceUp     = displayBar ? displayBar.close >= displayBar.open : true;
  const priceChange = displayBar ? displayBar.close - displayBar.open : 0;
  const pricePct    = displayBar && displayBar.open !== 0 ? (priceChange / displayBar.open) * 100 : 0;

  const emaEntries = indicators.filter((i): i is Extract<IndicatorConfig, { type: 'ema' }> => i.type === 'ema');
  const hasVolume  = indicators.some((i) => i.type === 'volume');
  const rsiEntry   = indicators.find((i): i is Extract<IndicatorConfig, { type: 'rsi' }> => i.type === 'rsi');
  const bbEntry    = indicators.find((i): i is Extract<IndicatorConfig, { type: 'bb' }> => i.type === 'bb');

  return (
    <div className="flex flex-col h-full bg-[var(--bg)] text-[var(--text)] overflow-hidden">

      {/* ── TOP TOOLBAR ─────────────────────────────────────────────────── */}
      <div className="flex items-center gap-0 px-2 py-1.5 border-b border-[var(--border)] shrink-0 text-xs">

        {/* Symbol */}
        <div className="flex gap-0.5 pr-2 mr-2 border-r border-[var(--border)]">
          {SYMBOLS.map((s) => (
            <button key={s.value} onClick={() => setSymbol(s.value)}
              className={`px-2.5 py-1 rounded font-semibold transition-colors ${symbol === s.value ? 'bg-indigo-600 text-white' : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-white/5'}`}>
              {s.label}
            </button>
          ))}
        </div>

        {/* Timeframes */}
        <div className="flex gap-0 pr-2 mr-2 border-r border-[var(--border)]">
          {TIMEFRAMES.map((tf) => (
            <button key={tf} onClick={() => setTimeframe(tf)}
              className={`px-2 py-1 rounded font-medium transition-colors ${timeframe === tf ? 'bg-white/10 text-[var(--text)]' : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-white/5'}`}>
              {tf}
            </button>
          ))}
        </div>

        {/* Indicators panel */}
        <div ref={indicatorWrapperRef} className="relative pr-2 mr-2 border-r border-[var(--border)]">
          <button onClick={() => setPanelOpen((v) => !v)}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded font-medium transition-colors ${panelOpen || indicators.length > 0 ? 'text-indigo-400' : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-white/5'}`}>
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>
            </svg>
            Indicators
            {indicators.length > 0 && (
              <span className="px-1 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] leading-none">{indicators.length}</span>
            )}
          </button>
          {panelOpen && <IndicatorPanel indicators={indicators} onChange={setIndicators} />}
        </div>

        {/* Right side: timezone + fit + refresh */}
        <div className="ml-auto flex items-center gap-1">
          <select value={timezone} onChange={(e) => setTimezone(e.target.value)}
            className="px-1.5 py-1 rounded text-[10px] bg-transparent border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] focus:outline-none focus:border-indigo-500 cursor-pointer">
            {TIMEZONES.map((tz) => <option key={tz.value} value={tz.value} className="bg-[#0d0d14]">{tz.label}</option>)}
          </select>
          <button onClick={() => setFitTrigger((n) => n + 1)} title="Fit to screen"
            className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-white/5 transition-colors">
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/>
            </svg>
          </button>
          <button onClick={() => void load()} title="Refresh"
            className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-white/5 transition-colors">
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/>
              <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/>
            </svg>
          </button>
        </div>
      </div>

      {/* ── MIDDLE: SIDEBAR + CHART ──────────────────────────────────────── */}
      <div className="flex flex-1 min-h-0">

        {/* Left drawing toolbar */}
        <div className="w-10 flex flex-col items-center pt-2 pb-2 border-r border-[var(--border)] shrink-0 gap-0.5">
          {DRAW_TOOLS.map((tool, i) =>
            tool === null
              ? <div key={`sep-${i}`} className="w-6 h-px bg-[var(--border)] my-1" />
              : (
                <button key={tool.id} title={tool.title} onClick={() => setSelectedTool(tool.id)}
                  className={`w-8 h-8 flex items-center justify-center rounded transition-colors ${selectedTool === tool.id ? 'bg-indigo-600/20 text-indigo-400' : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-white/5'}`}>
                  {tool.icon}
                </button>
              )
          )}
        </div>

        {/* Chart area */}
        <div className="flex-1 relative min-h-0">

          {/* OHLC legend overlay */}
          {displayBar && (
            <div className="absolute top-2 left-2 z-10 pointer-events-none select-none space-y-0.5">
              <p className="text-[11px] font-semibold text-[var(--text)]">
                {ticker}/USDT · {timeframe}
              </p>
              <p className="text-[11px] font-mono space-x-2">
                <span className="text-[var(--text-muted)]">O</span>
                <span className={priceUp ? 'text-green-400' : 'text-red-400'}>{fmt(displayBar.open)}</span>
                <span className="text-[var(--text-muted)]">H</span>
                <span className="text-green-400">{fmt(displayBar.high)}</span>
                <span className="text-[var(--text-muted)]">L</span>
                <span className="text-red-400">{fmt(displayBar.low)}</span>
                <span className="text-[var(--text-muted)]">C</span>
                <span className={priceUp ? 'text-green-400' : 'text-red-400'}>{fmt(displayBar.close)}</span>
                <span className={priceUp ? 'text-green-400' : 'text-red-400'}>
                  {priceChange >= 0 ? '+' : ''}{fmt(priceChange)} ({pricePct >= 0 ? '+' : ''}{pricePct.toFixed(2)}%)
                </span>
              </p>
              {/* Volume (if indicator active) */}
              {hasVolume && (
                <p className="text-[11px]">
                  <span className="text-[var(--text-muted)]">Vol </span>
                  <span className={priceUp ? 'text-green-400' : 'text-red-400'}>{fmtVol(displayBar.volume)}</span>
                </p>
              )}
              {/* EMA values */}
              {(hoverData?.emas ?? []).map((e) => (
                <p key={e.period} className="text-[11px] font-mono" style={{ color: e.color }}>
                  EMA {e.period}{'  '}{e.value !== null ? fmt(e.value) : '—'}
                </p>
              ))}
              {/* EMA legend when not hovering */}
              {!hoverData && emaEntries.map((e) => (
                <p key={e.period} className="text-[11px] font-mono" style={{ color: e.color }}>
                  EMA {e.period}
                </p>
              ))}
              {/* RSI */}
              {rsiEntry && hoverData?.rsi !== undefined && (
                <p className="text-[11px] font-mono text-purple-400">
                  RSI {rsiEntry.period}{'  '}{hoverData.rsi !== null ? hoverData.rsi.toFixed(2) : '—'}
                </p>
              )}
              {rsiEntry && !hoverData && (
                <p className="text-[11px] font-mono text-purple-400">RSI {rsiEntry.period}</p>
              )}
              {/* BB */}
              {bbEntry && hoverData?.bb && (
                <p className="text-[11px] font-mono text-amber-400/70">
                  BB({bbEntry.period},{bbEntry.stdDev}){'  '}{hoverData.bb.upper !== null ? fmt(hoverData.bb.upper) : '—'}
                </p>
              )}
              {bbEntry && !hoverData && (
                <p className="text-[11px] font-mono text-amber-400/70">BB({bbEntry.period},{bbEntry.stdDev})</p>
              )}
              {/* Signal markers legend */}
              <p className="text-[11px] text-[var(--text-muted)] flex items-center gap-2 mt-0.5">
                <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-green-400 inline-block"/>Bull cross</span>
                <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-red-400 inline-block"/>Bear cross</span>
              </p>
            </div>
          )}

          {/* Error / loading states */}
          {error && (
            <div className="absolute inset-0 flex items-center justify-center z-10">
              <div className="text-center space-y-2">
                <p className="text-red-400 text-sm">{error}</p>
                <button onClick={() => void load()} className="text-xs text-indigo-400 hover:text-indigo-300 underline">Retry</button>
              </div>
            </div>
          )}
          {loading && !error && (
            <div className="absolute inset-0 flex items-center justify-center z-10 bg-[var(--bg)]/80">
              <div className="w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
            </div>
          )}
          {!loading && !error && candles.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center">
              <p className="text-[var(--text-muted)] text-sm">No candle data yet — backfill may still be running</p>
            </div>
          )}

          {!error && candles.length > 0 && (
            <CandleChart
              candles={candles}
              indicators={indicators}
              signals={signals}
              timezone={timezone}
              fitTrigger={fitTrigger}
              visibleRangeSec={visibleRangeSec}
              onCrosshairMove={setHoverData}
            />
          )}
        </div>
      </div>

      {/* ── BOTTOM BAR ──────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between px-3 py-1 border-t border-[var(--border)] shrink-0">
        {/* Range presets */}
        <div className="flex gap-0.5">
          {RANGE_PRESETS.map((p) => (
            <button key={p} onClick={() => handleRangePreset(p)}
              className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors ${rangePreset === p ? 'bg-indigo-600 text-white' : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-white/5'}`}>
              {p}
            </button>
          ))}
        </div>

        {/* Live clock + timezone */}
        <div className="flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
          <span className="font-mono">{nowStr}</span>
          <span>{tzLabel}</span>
        </div>
      </div>
    </div>
  );
}
