'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import { getCandles, getBackendStatus, type CandleBar } from '@/lib/api';
import type { ActiveIndicators, IndicatorConfig } from '@/lib/indicators';
import type { SignalMarker } from '@/components/CandleChart';
import { IndicatorModal } from '@/components/IndicatorModal';

// Lazy-load chart — browser-only (no SSR)
const CandleChart = dynamic(
  () => import('@/components/CandleChart').then((m) => m.CandleChart),
  { ssr: false, loading: () => <ChartSkeleton /> },
);

// ─── Config ───────────────────────────────────────────────────────────────────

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

const PAIRS = [
  { symbol: 'BTCUSDT', label: 'BTC/USDT', name: 'Bitcoin',  dot: 'bg-amber-400'  },
  { symbol: 'ETHUSDT', label: 'ETH/USDT', name: 'Ethereum', dot: 'bg-sky-400'    },
  { symbol: 'SOLUSDT', label: 'SOL/USDT', name: 'Solana',   dot: 'bg-purple-400' },
];

const TIMEFRAMES = ['1m', '5m', '15m', '30m', '1h', '4h', '1d', '1w'];

const CANDLE_LIMIT: Record<string, number> = {
  '1m': 300, '5m': 300, '15m': 200, '30m': 200,
  '1h': 200, '4h': 200, '1d': 365, '1w': 104,
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatPrice(price: number): string {
  return price >= 100
    ? price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : price.toFixed(4);
}

function ChartSkeleton() {
  return (
    <div className="w-full h-full flex items-center justify-center">
      <div className="w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function ChartPage() {
  const [symbol,      setSymbol]      = useState('BTCUSDT');
  const [timeframe,   setTimeframe]   = useState('1h');
  const [candles,     setCandles]     = useState<CandleBar[]>([]);
  const [signals,     setSignals]     = useState<SignalMarker[]>([]);
  const [loading,     setLoading]     = useState(true);
  const [error,       setError]       = useState<string | null>(null);
  const [indicators,  setIndicators]  = useState<ActiveIndicators>([]);
  const [modalOpen,   setModalOpen]   = useState(false);
  const [pickerOpen,  setPickerOpen]  = useState(false);
  const [timezone,    setTimezone]    = useState('UTC');
  const [fitTrigger,  setFitTrigger]  = useState(0);

  const pickerWrapperRef = useRef<HTMLDivElement>(null);

  const lastCandle = candles[candles.length - 1];
  const ticker     = symbol.replace('USDT', '');
  const lastPrice  = lastCandle?.close ?? 0;
  const priceUp    = lastCandle ? lastCandle.close >= lastCandle.open : true;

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

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [bars, status] = await Promise.all([
        getCandles(symbol, timeframe, CANDLE_LIMIT[timeframe] ?? 200),
        getBackendStatus().catch(() => null),
      ]);
      setCandles(bars);

      const key     = `${symbol}:${timeframe}`;
      const scanner = status?.scanners[key];
      const markers: SignalMarker[] = [];
      if (scanner?.lastSignalKey) {
        const parts = scanner.lastSignalKey.split(':');
        const tsMs  = parseInt(parts[3] ?? '0', 10);
        const type  = parts[4];
        if (tsMs && (type === 'bullish_cross' || type === 'bearish_cross')) {
          markers.push({ time: tsMs, type });
        }
      }
      setSignals(markers);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load candles');
    } finally {
      setLoading(false);
    }
  }, [symbol, timeframe]);

  useEffect(() => { void load(); }, [load]);

  // ── Dynamic legend entries ─────────────────────────────────────────────────
  const emaEntries = indicators.filter(
    (i): i is Extract<IndicatorConfig, { type: 'ema' }> => i.type === 'ema',
  );
  const smaEntries = indicators.filter(
    (i): i is Extract<IndicatorConfig, { type: 'sma' }> => i.type === 'sma',
  );
  const wmaEntries = indicators.filter(
    (i): i is Extract<IndicatorConfig, { type: 'wma' }> => i.type === 'wma',
  );
  const hasVolume = indicators.some((i) => i.type === 'volume');
  const rsiEntry  = indicators.find(
    (i): i is Extract<IndicatorConfig, { type: 'rsi' }> => i.type === 'rsi',
  );
  const bbEntry = indicators.find(
    (i): i is Extract<IndicatorConfig, { type: 'bb' }> => i.type === 'bb',
  );

  return (
    <div className="flex flex-col h-full bg-[var(--bg)] text-[var(--text)]">

      {/* ── Toolbar ──────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--border)] shrink-0 flex-wrap">

        {/* Asset picker */}
        <div ref={pickerWrapperRef} className="relative">
          <button
            onClick={() => setPickerOpen((v) => !v)}
            className={`flex items-center gap-2 px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
              pickerOpen
                ? 'bg-white/10 text-[var(--text)]'
                : 'text-[var(--text)] hover:bg-white/5'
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
                      ? 'bg-indigo-600/20 text-[var(--text)]'
                      : 'text-[var(--text-muted)] hover:bg-white/5 hover:text-[var(--text)]'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full shrink-0 ${p.dot}`} />
                  <div>
                    <div className="text-xs font-semibold leading-tight">{p.label}</div>
                    <div className="text-[10px] text-[var(--text-muted)] leading-tight">{p.name}</div>
                  </div>
                  {symbol === p.symbol && (
                    <svg className="ml-auto w-3 h-3 text-indigo-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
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
        <select
          value={timezone}
          onChange={(e) => setTimezone(e.target.value)}
          className="px-2 py-1.5 rounded text-xs font-medium bg-transparent border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] focus:outline-none focus:border-indigo-500 cursor-pointer"
        >
          {TIMEZONES.map((tz) => (
            <option key={tz.value} value={tz.value} className="bg-[#0d0d14]">
              {tz.label}
            </option>
          ))}
        </select>

        {/* Fit to screen */}
        <button
          onClick={() => setFitTrigger((n) => n + 1)}
          title="Fit all data to screen"
          className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-white/5 transition-colors border border-transparent"
        >
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
          </svg>
        </button>

        {/* Indicators — opens modal */}
        <button
          onClick={() => setModalOpen(true)}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors ${
            indicators.length > 0
              ? 'bg-indigo-600/20 text-indigo-400 border border-indigo-500/40'
              : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-white/5 border border-transparent'
          }`}
        >
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="18" y1="20" x2="18" y2="10" />
            <line x1="12" y1="20" x2="12" y2="4" />
            <line x1="6"  y1="20" x2="6"  y2="14" />
          </svg>
          Indicators
          {indicators.length > 0 && (
            <span className="ml-0.5 px-1 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] leading-none">
              {indicators.length}
            </span>
          )}
        </button>

        {/* Live price */}
        {lastCandle && (
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-semibold text-[var(--text)]">{ticker}/USDT</span>
            <span className={`text-sm font-bold tabular-nums ${priceUp ? 'text-green-400' : 'text-red-400'}`}>
              {formatPrice(lastPrice)}
            </span>
          </div>
        )}

        {/* Dynamic legend */}
        <div className="flex items-center gap-3 ml-auto text-xs text-[var(--text-muted)] flex-wrap">
          {emaEntries.map((e) => (
            <span key={e.id} className="flex items-center gap-1.5">
              <span className="w-4 h-0.5 inline-block rounded" style={{ background: e.color }} />
              EMA {e.period}
            </span>
          ))}
          {smaEntries.map((e) => (
            <span key={e.id} className="flex items-center gap-1.5">
              <span className="w-4 h-0.5 inline-block rounded" style={{ background: e.color }} />
              SMA {e.period}
            </span>
          ))}
          {wmaEntries.map((e) => (
            <span key={e.id} className="flex items-center gap-1.5">
              <span className="w-4 h-0.5 inline-block rounded" style={{ background: e.color }} />
              WMA {e.period}
            </span>
          ))}
          {hasVolume && (
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 bg-slate-500/60 inline-block rounded-sm" />
              Vol
            </span>
          )}
          {rsiEntry && (
            <span className="flex items-center gap-1.5">
              <span className="w-4 h-0.5 bg-purple-400 inline-block rounded" />
              RSI {rsiEntry.period}
            </span>
          )}
          {bbEntry && (
            <span className="flex items-center gap-1.5">
              <span className="w-4 h-0.5 bg-amber-400/60 inline-block rounded" />
              BB({bbEntry.period},{bbEntry.stdDev})
            </span>
          )}
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-green-400 inline-block" />
            Bull cross
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-red-400 inline-block" />
            Bear cross
          </span>
          <button
            onClick={() => void load()}
            className="ml-1 p-1.5 rounded hover:bg-white/5 transition-colors"
            title="Refresh"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="23 4 23 10 17 10" /><polyline points="1 20 1 14 7 14" />
              <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" />
            </svg>
          </button>
        </div>
      </div>

      {/* ── Chart area ───────────────────────────────────────────────────── */}
      <div className="flex-1 relative min-h-0">
        {error && (
          <div className="absolute inset-0 flex items-center justify-center z-10">
            <div className="text-center space-y-2">
              <p className="text-red-400 text-sm">{error}</p>
              <button
                onClick={() => void load()}
                className="text-xs text-indigo-400 hover:text-indigo-300 underline"
              >
                Retry
              </button>
            </div>
          </div>
        )}

        {loading && !error && (
          <div className="absolute inset-0 flex items-center justify-center z-10 bg-[var(--bg)]/80">
            <div className="w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {!error && candles.length > 0 && (
          <CandleChart
            candles={candles}
            indicators={indicators}
            signals={signals}
            timezone={timezone}
            fitTrigger={fitTrigger}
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

      {/* ── Indicator modal (portal-style, renders over everything) ──────── */}
      <IndicatorModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        indicators={indicators}
        onChange={setIndicators}
      />
    </div>
  );
}
