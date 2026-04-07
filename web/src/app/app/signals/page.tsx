'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Topbar } from '@/components/Topbar';
import { getSignals, type SignalEvent } from '@/lib/api';

function formatTime(ms: number): string {
  return new Date(ms).toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day:      '2-digit',
    month:    'short',
    year:     'numeric',
    hour:     '2-digit',
    minute:   '2-digit',
    hour12:   false,
  });
}

function formatPrice(price: number): string {
  return price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function indicatorKeyLabel(key: string): string {
  const [type, paramsStr] = key.split(':');
  const params = Object.fromEntries(
    (paramsStr ?? '').split(',').filter(Boolean).map((p) => {
      const [k, ...rest] = p.split('=');
      return [k ?? '', rest.join('=')];
    })
  );
  const t      = (type ?? '').toUpperCase();
  const length = params['length'] ?? params['periodK'] ?? params['fast'] ?? '';
  return length ? `${t}(${length})` : t;
}

export default function SignalsPage() {
  const [signals, setSignals] = useState<SignalEvent[]>([]);
  const [total,   setTotal]   = useState(0);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);
  const [page,    setPage]    = useState(0);
  const PAGE_SIZE = 50;

  const fetchSignals = useCallback(async (p: number) => {
    setLoading(true);
    try {
      const result = await getSignals(PAGE_SIZE, p * PAGE_SIZE);
      setSignals(result.data);
      setTotal(result.total);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch signals');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void fetchSignals(page); }, [fetchSignals, page]);

  const totalPages = Math.ceil(total / PAGE_SIZE);

  return (
    <>
      <Topbar
        title="Signal History"
        subtitle={loading ? 'Loading…' : `${total} signals total`}
      />

      <div className="p-6">
        {error && (
          <div className="mb-4 bg-red-900/20 border border-red-800/40 rounded-xl px-4 py-3 text-sm text-red-400">
            {error}
          </div>
        )}

        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-16 bg-[var(--surface)] border border-[var(--border)] rounded-xl animate-pulse" />
            ))}
          </div>
        ) : signals.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="w-14 h-14 rounded-2xl bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center mb-4">
              <svg className="w-7 h-7 text-[var(--text-muted)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <p className="text-sm font-medium text-[var(--text)] mb-1">No signals yet</p>
            <p className="text-xs text-[var(--text-muted)]">
              Signals will appear here when your screener conditions are triggered
            </p>
          </div>
        ) : (
          <>
            <div className="space-y-2">
              {signals.map((signal) => (
                <div
                  key={signal.id}
                  className="bg-[var(--surface)] border border-[var(--border)] rounded-xl px-5 py-4"
                >
                  <div className="flex items-start justify-between gap-4">
                    {/* Left: symbol + screener name + indicator values */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-sm font-bold text-amber-400">
                          {signal.symbol.replace('USDT', '')}
                          <span className="text-[var(--text-muted)] font-normal">/USDT</span>
                        </span>
                        <span className="font-mono text-xs bg-[var(--surface-2)] border border-[var(--border-light)] text-[var(--text-muted)] px-1.5 py-0.5 rounded">
                          {signal.timeframe}
                        </span>
                        {signal.screenerName && (
                          <span className="text-xs text-[var(--text-muted)] truncate">
                            {signal.screenerName}
                          </span>
                        )}
                      </div>

                      {/* Indicator values */}
                      {Object.keys(signal.indicatorValues).length > 0 && (
                        <div className="flex flex-wrap gap-x-4 gap-y-0.5 mt-1.5">
                          {Object.entries(signal.indicatorValues).map(([key, val]) => {
                            if (typeof val === 'object' && val !== null) {
                              return Object.entries(val).map(([outKey, outVal]) => (
                                <span key={`${key}-${outKey}`} className="text-[10px] text-[var(--text-muted)]">
                                  {indicatorKeyLabel(key)}·{outKey}{' '}
                                  <span className="font-mono text-[var(--text)]">
                                    {(outVal as number).toFixed(4)}
                                  </span>
                                </span>
                              ));
                            }
                            return (
                              <span key={key} className="text-[10px] text-[var(--text-muted)]">
                                {indicatorKeyLabel(key)}{' '}
                                <span className="font-mono text-[var(--text)]">
                                  {(val as number).toFixed(4)}
                                </span>
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Right: price + time */}
                    <div className="text-right shrink-0">
                      <p className="text-sm font-mono font-semibold text-[var(--text)]">
                        {formatPrice(signal.price)}
                      </p>
                      <p className="text-[10px] text-[var(--text-muted)] mt-0.5">
                        {formatTime(signal.candleCloseTime)}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-3 mt-6">
                <button
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  disabled={page === 0}
                  className="px-3 py-1.5 text-xs rounded-lg border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Previous
                </button>
                <span className="text-xs text-[var(--text-muted)]">
                  {page + 1} / {totalPages}
                </span>
                <button
                  onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  disabled={page >= totalPages - 1}
                  className="px-3 py-1.5 text-xs rounded-lg border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
