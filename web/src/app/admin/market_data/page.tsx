'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Topbar } from '@/components/Topbar';
import { Card } from '@/components/ui/Card';

interface InventoryRow {
  symbol:    string;
  category:  string;
  provider:  string;
  market:    string;
  timeframe: string;
  count:     number;
  oldest:    number | null;
  newest:    number | null;
}

function fmtDate(ms: number | null): string {
  if (!ms) return '—';
  return new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
}

function fmtCount(n: number): string {
  return n.toLocaleString();
}

export default function MarketDataPage() {
  const [rows,     setRows]     = useState<InventoryRow[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('screener_token');
      const res = await fetch('/api/backend/candles/inventory', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json() as { data: InventoryRow[] };
      setRows(data.data ?? []);
    } catch {
      setError('Failed to load inventory');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const handleDelete = async (row: InventoryRow) => {
    const key = `${row.symbol}-${row.provider}-${row.category}-${row.market}`;
    if (!confirm(`Delete all ${row.count.toLocaleString()} candles for ${row.symbol} (${row.provider}/${row.category}/${row.market})?`)) return;
    setDeleting(key);
    try {
      const token = localStorage.getItem('screener_token');
      const res = await fetch('/api/backend/candles/symbol', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          symbol:   row.symbol,
          category: row.category,
          provider: row.provider,
          market:   row.market,
        }),
      });
      if (!res.ok) throw new Error('Delete failed');
      await load();
    } catch {
      alert('Delete failed');
    } finally {
      setDeleting(null);
    }
  };

  // Group rows by symbol for display
  const grouped = rows.reduce<Record<string, InventoryRow[]>>((acc, r) => {
    if (!acc[r.symbol]) acc[r.symbol] = [];
    acc[r.symbol]!.push(r);
    return acc;
  }, {});

  const importButton = (
    <a
      href="/admin/market_data/import"
      style={{
        padding: '6px 14px',
        borderRadius: '6px',
        fontSize: '12px',
        fontWeight: 600,
        background: '#4f46e5',
        color: '#fff',
        textDecoration: 'none',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
      }}
    >
      + Import Data
    </a>
  );

  return (
    <>
      <Topbar
        title="Market Data"
        subtitle={`${rows.length} dataset${rows.length !== 1 ? 's' : ''} in database`}
        actions={importButton}
      />

      <div className="p-6">
        {loading && (
          <div className="text-sm text-[var(--text-muted)]">Loading…</div>
        )}

        {error && (
          <div className="rounded-lg bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-red-400 mb-4">
            {error}
          </div>
        )}

        {!loading && rows.length === 0 && !error && (
          <Card>
            <div className="text-center py-8">
              <p className="text-sm text-[var(--text-muted)] mb-4">No candle data in database yet.</p>
              <a
                href="/admin/market_data/import"
                className="px-4 py-2 rounded-lg text-sm font-medium bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
              >
                + Import Data
              </a>
            </div>
          </Card>
        )}

        {!loading && Object.entries(grouped).map(([symbol, symbolRows]) => {
          const totalCount = symbolRows.reduce((s, r) => s + r.count, 0);
          const oldest = symbolRows.reduce<number | null>(
            (m, r) => r.oldest !== null ? (m === null ? r.oldest : Math.min(m, r.oldest)) : m, null,
          );
          const newest = symbolRows.reduce<number | null>(
            (m, r) => r.newest !== null ? (m === null ? r.newest : Math.max(m, r.newest)) : m, null,
          );
          const firstRow = symbolRows[0]!;
          const deleteKey = `${firstRow.symbol}-${firstRow.provider}-${firstRow.category}-${firstRow.market}`;

          return (
            <Card key={symbol} className="mb-4">
              {/* Header row */}
              <div className="flex items-start justify-between mb-3">
                <div>
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className="font-mono text-base font-semibold text-[var(--text)]">{symbol}</span>
                    <span className="text-xs bg-[var(--surface)] border border-[var(--border)] rounded px-2 py-0.5 text-[var(--text-muted)] font-mono">
                      {firstRow.provider}
                    </span>
                    <span className="text-xs bg-[var(--surface)] border border-[var(--border)] rounded px-2 py-0.5 text-[var(--text-muted)]">
                      {firstRow.category}
                    </span>
                    <span className="text-xs bg-[var(--surface)] border border-[var(--border)] rounded px-2 py-0.5 text-[var(--text-muted)]">
                      {firstRow.market}
                    </span>
                  </div>
                  <div className="text-xs text-[var(--text-muted)]">
                    {fmtDate(oldest)} → {fmtDate(newest)}
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0 ml-4">
                  <div className="text-right">
                    <div className="text-lg font-semibold tabular-nums text-[var(--text)]">{fmtCount(totalCount)}</div>
                    <div className="text-xs text-[var(--text-muted)]">candles</div>
                  </div>
                  <button
                    onClick={() => void handleDelete(firstRow)}
                    disabled={deleting === deleteKey}
                    className="p-2 rounded-lg text-[var(--text-muted)] hover:text-red-400 hover:bg-red-500/10 transition-colors border border-transparent hover:border-red-500/20"
                    title={`Delete all ${symbol} candles`}
                  >
                    {deleting === deleteKey ? (
                      <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M21 12a9 9 0 11-6.219-8.56" strokeLinecap="round"/>
                      </svg>
                    ) : (
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <polyline points="3 6 5 6 21 6"/>
                        <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/>
                        <path d="M10 11v6M14 11v6"/>
                        <path d="M9 6V4h6v2" strokeLinecap="round" strokeLinejoin="round"/>
                      </svg>
                    )}
                  </button>
                </div>
              </div>

              {/* Timeframe breakdown */}
              <div className="flex gap-2 flex-wrap">
                {symbolRows.map((r) => (
                  <div
                    key={r.timeframe}
                    className="flex items-center gap-1.5 bg-[var(--bg)] border border-[var(--border)] rounded px-3 py-1.5"
                  >
                    <span className="text-xs font-mono font-semibold text-indigo-400">{r.timeframe}</span>
                    <span className="text-xs text-[var(--text-muted)] tabular-nums">{fmtCount(r.count)} bars</span>
                  </div>
                ))}
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
