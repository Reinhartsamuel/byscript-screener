'use client';

import React, { useState } from 'react';
import { Topbar } from '@/components/Topbar';
import { Card } from '@/components/ui/Card';

const PROVIDERS  = [{ value: 'twelvedata', label: 'Twelve Data' }];
const CATEGORIES = ['crypto', 'stocks', 'forex', 'commodities'];
const MARKETS    = ['spot', 'futures', 'margin', 'cfd'];
const INTERVALS  = ['1h'];

const SYMBOL_EXAMPLES:    Record<string, string> = { twelvedata: 'XAU/USD' };
const DB_SYMBOL_EXAMPLES: Record<string, string> = { twelvedata: 'XAUUSD' };

export default function AdminFetchPage() {
  const [provider,  setProvider]  = useState('twelvedata');
  const [symbol,    setSymbol]    = useState('XAU/USD');
  const [dbSymbol,  setDbSymbol]  = useState('XAUUSD');
  const [interval,  setInterval]  = useState('1h');
  const [from,      setFrom]      = useState('');
  const [to,        setTo]        = useState('');
  const [category,  setCategory]  = useState('commodities');
  const [market,    setMarket]    = useState('spot');

  const [status,   setStatus]   = useState<'idle' | 'fetching' | 'done' | 'error'>('idle');
  const [result,   setResult]   = useState<{ inserted: number; skipped: number; total: number } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canFetch = symbol.trim() !== '' && dbSymbol.trim() !== '' && from !== '' && to !== '' && status !== 'fetching';

  const handleFetch = async () => {
    setStatus('fetching');
    setResult(null);
    setErrorMsg(null);

    try {
      const token = localStorage.getItem('screener_token');
      const res = await fetch('/api/backend/candles/fetch-from-provider', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          provider_name: provider,
          symbol:        symbol.trim(),
          db_symbol:     dbSymbol.trim(),
          interval,
          from,
          to,
          category,
          market,
        }),
      });

      const data = await res.json() as {
        inserted?: number;
        skipped?:  number;
        total?:    number;
        error?:    string;
        detail?:   string;
      };

      if (!res.ok) throw new Error(data.error ?? data.detail ?? res.statusText);

      setResult({ inserted: data.inserted ?? 0, skipped: data.skipped ?? 0, total: data.total ?? 0 });
      setStatus('done');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Fetch failed');
      setStatus('error');
    }
  };

  return (
    <>
      <Topbar
        title="Fetch from Provider"
        subtitle="Pull historical candle data from external data providers"
      />

      <div className="p-6 max-w-2xl">
        <Card className="mb-5">
          <div className="grid grid-cols-2 gap-4">

            {/* Provider */}
            <div className="col-span-2">
              <label className="block text-xs text-[var(--text-muted)] mb-1.5 font-medium uppercase tracking-wide">
                Provider
              </label>
              <select
                value={provider}
                onChange={(e) => {
                  setProvider(e.target.value);
                  setSymbol(SYMBOL_EXAMPLES[e.target.value] ?? '');
                  setDbSymbol(DB_SYMBOL_EXAMPLES[e.target.value] ?? '');
                }}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] focus:border-indigo-500 outline-none"
              >
                {PROVIDERS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
              </select>
            </div>

            {/* Symbol (provider format) */}
            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1.5 font-medium uppercase tracking-wide">
                Symbol <span className="normal-case text-[var(--text-muted)]">(provider format)</span>
              </label>
              <input
                type="text"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                placeholder="XAU/USD"
                className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] focus:border-indigo-500 outline-none font-mono"
              />
            </div>

            {/* DB Symbol */}
            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1.5 font-medium uppercase tracking-wide">
                DB Symbol <span className="normal-case text-[var(--text-muted)]">(stored as)</span>
              </label>
              <input
                type="text"
                value={dbSymbol}
                onChange={(e) => setDbSymbol(e.target.value.toUpperCase())}
                placeholder="XAUUSD"
                className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] focus:border-indigo-500 outline-none font-mono"
              />
            </div>

            {/* From */}
            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1.5 font-medium uppercase tracking-wide">
                From
              </label>
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] focus:border-indigo-500 outline-none"
              />
            </div>

            {/* To */}
            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1.5 font-medium uppercase tracking-wide">
                To
              </label>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] focus:border-indigo-500 outline-none"
              />
            </div>

            {/* Interval */}
            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1.5 font-medium uppercase tracking-wide">
                Interval
              </label>
              <select
                value={interval}
                onChange={(e) => setInterval(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] focus:border-indigo-500 outline-none"
              >
                {INTERVALS.map((i) => <option key={i} value={i}>{i}</option>)}
              </select>
            </div>

            {/* Category */}
            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1.5 font-medium uppercase tracking-wide">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] focus:border-indigo-500 outline-none"
              >
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>

            {/* Market */}
            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1.5 font-medium uppercase tracking-wide">
                Market
              </label>
              <select
                value={market}
                onChange={(e) => setMarket(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] focus:border-indigo-500 outline-none"
              >
                {MARKETS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>

          </div>
        </Card>

        {/* Fetch button */}
        <button
          onClick={() => void handleFetch()}
          disabled={!canFetch}
          className={[
            'px-5 py-2.5 rounded-lg text-sm font-medium transition-colors mb-5',
            canFetch
              ? 'bg-indigo-600 hover:bg-indigo-500 text-white'
              : 'bg-[var(--surface)] text-[var(--text-muted)] cursor-not-allowed border border-[var(--border)]',
          ].join(' ')}
        >
          {status === 'fetching' ? 'Fetching…' : 'Fetch & Import'}
        </button>

        {/* Result */}
        {status === 'done' && result && (
          <Card className="mb-5">
            <div className="flex items-center gap-6 text-sm">
              <span className="flex items-center gap-1.5 text-green-400">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="20 6 9 17 4 12"/>
                </svg>
                Inserted: <strong className="tabular-nums">{result.inserted.toLocaleString()}</strong>
              </span>
              <span className="flex items-center gap-1.5 text-[var(--text-muted)]">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10"/><line x1="8" y1="12" x2="16" y2="12"/>
                </svg>
                Skipped: <strong className="tabular-nums">{result.skipped.toLocaleString()}</strong>
              </span>
              <span className="text-[var(--text-muted)]">
                Total: <strong className="tabular-nums">{result.total.toLocaleString()}</strong>
              </span>
            </div>
          </Card>
        )}

        {/* Error */}
        {status === 'error' && errorMsg && (
          <div className="rounded-lg bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-red-400">
            {errorMsg}
          </div>
        )}
      </div>
    </>
  );
}
