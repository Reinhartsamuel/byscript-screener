'use client';

import React, { useState, useEffect, useRef } from 'react';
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

function indicatorKeyLabel(key: string): string {
  const [type, paramsStr] = key.split(':');
  const params = Object.fromEntries(
    (paramsStr ?? '').split(',').filter(Boolean).map((p) => p.split('=') as [string, string])
  );
  const t      = (type ?? '').toUpperCase();
  const length = params['length'] ?? params['periodK'] ?? params['fast'] ?? '';
  return length ? `${t}(${length})` : t;
}

interface SignalHistoryDrawerProps {
  open:    boolean;
  onClose: () => void;
}

export function SignalHistoryDrawer({ open, onClose }: SignalHistoryDrawerProps) {
  const [signals, setSignals] = useState<SignalEvent[]>([]);
  const [total,   setTotal]   = useState(0);
  const [loading, setLoading] = useState(false);
  const [page,    setPage]    = useState(0);
  const panelRef = useRef<HTMLDivElement>(null);
  const PAGE_SIZE = 20;

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setPage(0);
    getSignals(PAGE_SIZE, 0)
      .then((r) => { setSignals(r.data); setTotal(r.total); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [open]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) onClose();
    };
    if (open) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open, onClose]);

  if (!open) return null;

  const totalPages = Math.ceil(total / PAGE_SIZE);

  const loadPage = (newPage: number) => {
    setPage(newPage);
    setLoading(true);
    getSignals(PAGE_SIZE, newPage * PAGE_SIZE)
      .then((r) => { setSignals(r.data); setTotal(r.total); })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  return (
    <>
      <div className="fixed inset-0 bg-black/40 z-40" />
      <div
        ref={panelRef}
        className="fixed right-0 top-0 h-full w-full max-w-md bg-[var(--bg)] border-l border-[var(--border)] z-50 flex flex-col shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)] shrink-0">
          <div>
            <p className="font-mono text-[10px] font-bold tracking-widest uppercase text-[var(--text-muted)]">
              All Screeners
            </p>
            <p className="font-mono text-sm font-bold tracking-tight text-[var(--text)] mt-0.5">Signal History</p>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Stats bar */}
        <div className="px-5 py-2.5 border-b border-[var(--border)] shrink-0">
          <span className="font-mono text-[10px] text-[var(--text-muted)]">
            {total} signal{total !== 1 ? 's' : ''} total
          </span>
        </div>

        {/* Signal list */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <div className="w-5 h-5 border-2 border-[var(--accent)] border-t-transparent rounded-full animate-spin" />
            </div>
          ) : signals.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-24 text-center px-6">
              <svg className="w-8 h-8 text-[var(--text-muted)] mb-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <p className="text-sm font-medium text-[var(--text)] mb-1">No signals yet</p>
              <p className="text-xs text-[var(--text-muted)]">
                Signals appear here when screener conditions trigger
              </p>
            </div>
          ) : (
            signals.map((sig) => (
              <div
                key={sig.id}
                className="px-5 py-4 border-b border-[var(--border)] hover:bg-[var(--surface)] transition-colors"
              >
                {/* Top row */}
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[var(--accent)]">
                      {sig.symbol.replace('USDT', '')}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--text-muted)] bg-[var(--surface)] border border-[var(--border)] px-1.5 py-0.5">
                      {sig.timeframe}
                    </span>
                    {sig.screenerName && (
                      <span className="font-mono text-[10px] text-[var(--text-muted)] truncate max-w-[120px]">
                        {sig.screenerName}
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-xs font-semibold text-[var(--text)]">
                    {sig.price.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                  </span>
                </div>

                {/* Indicator values */}
                {Object.keys(sig.indicatorValues).length > 0 && (
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 mb-2">
                    {Object.entries(sig.indicatorValues).slice(0, 4).map(([key, val]) => {
                      if (typeof val === 'object' && val !== null) {
                        return Object.entries(val).slice(0, 2).map(([outKey, outVal]) => (
                          <span key={`${key}-${outKey}`} className="font-mono text-[10px] text-[var(--text-muted)]">
                            {indicatorKeyLabel(key)}·{outKey}{' '}
                            <span className="text-[var(--text)]">{(outVal as number).toFixed(2)}</span>
                          </span>
                        ));
                      }
                      return (
                        <span key={key} className="font-mono text-[10px] text-[var(--text-muted)]">
                          {indicatorKeyLabel(key)}{' '}
                          <span className="text-[var(--text)]">{(val as number).toFixed(2)}</span>
                        </span>
                      );
                    })}
                  </div>
                )}

                {/* Time */}
                <p className="font-mono text-[10px] text-[var(--text-muted)]">
                  {formatTime(sig.candleCloseTime)}
                </p>
              </div>
            ))
          )}
        </div>

        {/* Pagination */}
        {total > PAGE_SIZE && (
          <div className="shrink-0 border-t border-[var(--border)] px-5 py-3 flex items-center justify-between">
            <button
              onClick={() => loadPage(Math.max(0, page - 1))}
              disabled={page === 0}
              className="font-mono text-[10px] uppercase tracking-widest text-[var(--text-muted)] hover:text-[var(--accent)] disabled:opacity-30 transition-colors"
            >
              ← Prev
            </button>
            <span className="font-mono text-[10px] text-[var(--text-muted)]">
              {page + 1} / {totalPages}
            </span>
            <button
              onClick={() => loadPage(page + 1)}
              disabled={(page + 1) * PAGE_SIZE >= total}
              className="font-mono text-[10px] uppercase tracking-widest text-[var(--text-muted)] hover:text-[var(--accent)] disabled:opacity-30 transition-colors"
            >
              Next →
            </button>
          </div>
        )}
      </div>
    </>
  );
}
