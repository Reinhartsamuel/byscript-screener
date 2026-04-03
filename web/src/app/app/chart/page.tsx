'use client';

import React, { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { getCandles, getBackendStatus, type CandleBar } from '@/lib/api';
import type { SignalMarker } from '@/components/CandleChart';

// Lazy-load chart — browser-only (no SSR)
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
  '1h': 200, '4h': 200, '1d': 365, '1w': 104,
};

const EMA_FAST = 9;
const EMA_SLOW = 21;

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
  const [symbol,    setSymbol]    = useState('BTCUSDT');
  const [timeframe, setTimeframe] = useState('1h');
  const [candles,   setCandles]   = useState<CandleBar[]>([]);
  const [signals,   setSignals]   = useState<SignalMarker[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [error,     setError]     = useState<string | null>(null);

  const lastCandle = candles[candles.length - 1];

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [bars, status] = await Promise.all([
        getCandles(symbol, timeframe, CANDLE_LIMIT[timeframe] ?? 200),
        getBackendStatus().catch(() => null),
      ]);
      setCandles(bars);

      // Extract signal markers from scanner status for this symbol+timeframe
      const key = `${symbol}:${timeframe}`;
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

  // Compute current EMA values from last candle's position
  const ticker   = symbol.replace('USDT', '');
  const lastPrice = lastCandle?.close ?? 0;
  const priceUp   = lastCandle ? lastCandle.close >= lastCandle.open : true;

  return (
    <div className="flex flex-col h-full bg-[var(--bg)] text-[var(--text)]">

      {/* ── Toolbar ──────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-4 px-4 py-3 border-b border-[var(--border)] shrink-0">

        {/* Symbol picker */}
        <div className="flex gap-1">
          {SYMBOLS.map((s) => (
            <button
              key={s.value}
              onClick={() => setSymbol(s.value)}
              className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                symbol === s.value
                  ? 'bg-indigo-600 text-white'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-white/5'
              }`}
            >
              {s.label}
            </button>
          ))}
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

        {/* Live price */}
        {lastCandle && (
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-semibold text-[var(--text)]">{ticker}/USDT</span>
            <span className={`text-sm font-bold tabular-nums ${priceUp ? 'text-green-400' : 'text-red-400'}`}>
              {formatPrice(lastPrice)}
            </span>
          </div>
        )}

        {/* EMA legend */}
        <div className="flex items-center gap-3 ml-auto text-xs text-[var(--text-muted)]">
          <span className="flex items-center gap-1.5">
            <span className="w-4 h-0.5 bg-indigo-400 inline-block rounded" />
            EMA {EMA_FAST}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-4 h-0.5 bg-amber-400 inline-block rounded" />
            EMA {EMA_SLOW}
          </span>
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
            className="ml-2 p-1.5 rounded hover:bg-white/5 transition-colors"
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
            emaFast={EMA_FAST}
            emaSlow={EMA_SLOW}
            signals={signals}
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
  );
}
