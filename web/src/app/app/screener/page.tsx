'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Topbar } from '@/components/Topbar';
import { ScreenerCard } from '@/components/ScreenerCard';
import { ScreenerDetailPanel } from '@/components/ScreenerDetailPanel';
import { CreateScreenerModal } from '@/components/CreateScreenerModal';
import {
  getScreeners,
  getScreenerValues,
  updateScreener,
  deleteScreener,
  duplicateScreener,
  subscribeToCandles,
  type Screener,
  type ScreenerValues,
} from '@/lib/api';
import { SignalHistoryDrawer } from '@/components/SignalHistoryDrawer';

type FilterTab = 'all' | 'active' | 'paused';

export default function ScreenerPage() {
  const [screeners,        setScreeners]        = useState<Screener[]>([]);
  const [values,           setValues]           = useState<Record<number, ScreenerValues>>({});
  const [loading,          setLoading]          = useState(true);
  const [error,            setError]            = useState<string | null>(null);
  const [lastUpdated,      setLastUpdated]      = useState<Date | null>(null);
  const [showModal,        setShowModal]        = useState(false);
  const [editingScreener,  setEditingScreener]  = useState<Screener | undefined>(undefined);
  const [selectedScreener, setSelectedScreener] = useState<Screener | null>(null);
  const [showHistory,      setShowHistory]      = useState(false);
  const [filter,           setFilter]           = useState<FilterTab>('all');

  // ── Data fetching ──────────────────────────────────────────────────────────

  const fetchValues = useCallback(async (list: Screener[]) => {
    const active = list.filter((s) => s.enabled);
    const results = await Promise.allSettled(
      active.map((s) => getScreenerValues(s.id).then((v) => ({ id: s.id, v }))),
    );
    setValues((prev) => {
      const next = { ...prev };
      for (const r of results) {
        if (r.status === 'fulfilled') next[r.value.id] = r.value.v;
      }
      return next;
    });
  }, []);

  const fetchScreeners = useCallback(async () => {
    try {
      const data = await getScreeners();
      setScreeners(data);
      setLastUpdated(new Date());
      setError(null);
      void fetchValues(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reach backend');
    } finally {
      setLoading(false);
    }
  }, [fetchValues]);

  useEffect(() => { void fetchScreeners(); }, [fetchScreeners]);

  // SSE — refresh values on every candle close
  useEffect(() => {
    const unsub = subscribeToCandles(() => void fetchScreeners());
    return unsub;
  }, [fetchScreeners]);

  // ── Derived ───────────────────────────────────────────────────────────────

  const activeCount = screeners.filter((s) => s.enabled).length;
  const filtered    = screeners.filter(
    (s) => filter === 'all' || (filter === 'active' ? s.enabled : !s.enabled),
  );

  // ── Handlers ──────────────────────────────────────────────────────────────

  const handleCreated = (s: Screener) => {
    setScreeners((prev) => [s, ...prev]);
    void getScreenerValues(s.id).then((v) =>
      setValues((prev) => ({ ...prev, [s.id]: v }))
    );
  };

  const handleUpdated = (s: Screener) => {
    setScreeners((prev) => prev.map((x) => (x.id === s.id ? s : x)));
    setSelectedScreener((prev) => (prev?.id === s.id ? s : prev));
  };

  const handleEdit = (s: Screener) => {
    setEditingScreener(s);
    setShowModal(true);
    setSelectedScreener(null);
  };

  const handleToggle = async (id: number) => {
    const current = screeners.find((s) => s.id === id);
    if (!current) return;
    const newEnabled = !current.enabled;
    setScreeners((prev) =>
      prev.map((s) => s.id === id ? { ...s, enabled: newEnabled } : s),
    );
    setSelectedScreener((prev) =>
      prev?.id === id ? { ...prev, enabled: newEnabled } : prev
    );
    try {
      await updateScreener(id, { enabled: newEnabled });
    } catch {
      setScreeners((prev) =>
        prev.map((s) => s.id === id ? { ...s, enabled: current.enabled } : s),
      );
    }
  };

  const handleDelete = async (id: number) => {
    setScreeners((prev) => prev.filter((s) => s.id !== id));
    setSelectedScreener(null);
    setValues((prev) => { const n = { ...prev }; delete n[id]; return n; });
    try { await deleteScreener(id); } catch { void fetchScreeners(); }
  };

  const handleToggleAlerts = async (id: number, enabled: boolean) => {
    setScreeners((prev) =>
      prev.map((s) => s.id === id ? { ...s, notificationsEnabled: enabled } : s),
    );
    try {
      await updateScreener(id, { notifications_enabled: enabled });
    } catch {
      setScreeners((prev) =>
        prev.map((s) => s.id === id ? { ...s, notificationsEnabled: !enabled } : s),
      );
    }
  };

  const handleDuplicate = async (id: number) => {
    try {
      const copy = await duplicateScreener(id);
      setScreeners((prev) => [...prev, copy]);
      void getScreenerValues(copy.id).then((v) =>
        setValues((prev) => ({ ...prev, [copy.id]: v }))
      );
    } catch {
      // silent fail
    }
  };

  const handleOpenCreate = () => {
    setEditingScreener(undefined);
    setShowModal(true);
  };

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <>
      <Topbar
        title="Screener"
        subtitle={
          loading ? 'Loading…'
          : error   ? 'Backend offline'
          : `${activeCount} active · ${screeners.length} total`
        }
        actions={
          <div className="flex items-center gap-3">
            {!loading && !error && (
              <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                {lastUpdated && (
                  <span>
                    {lastUpdated.toLocaleTimeString('id-ID', {
                      hour: '2-digit', minute: '2-digit', second: '2-digit',
                    })}
                  </span>
                )}
              </div>
            )}
            <button
              onClick={() => setShowHistory(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 font-mono text-[10px] font-bold tracking-widest uppercase text-[var(--text-muted)] border border-[var(--border)] hover:text-[var(--accent)] hover:border-[var(--accent)] transition-colors"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              History
            </button>
            <button
              onClick={handleOpenCreate}
              style={{
                background: '#3fb950',
                border: 'none',
                borderRadius: '6px',
                color: '#0d1117',
                fontSize: '12px',
                fontWeight: 700,
                padding: '6px 14px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M12 5v14M5 12h14" strokeLinecap="round"/>
              </svg>
              New Screener
            </button>
          </div>
        }
      />

      <div className="p-6">
        {/* Filter tabs */}
        <div style={{ display: 'flex', gap: '6px', marginBottom: '16px' }}>
          {(['all', 'active', 'paused'] as FilterTab[]).map((tab) => {
            const count = tab === 'all'
              ? screeners.length
              : tab === 'active'
                ? activeCount
                : screeners.length - activeCount;
            const isActive = filter === tab;
            return (
              <button
                key={tab}
                onClick={() => setFilter(tab)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 14px',
                  borderRadius: '6px',
                  fontSize: '12px',
                  fontWeight: 500,
                  cursor: 'pointer',
                  border: isActive ? '1px solid #30363d' : '1px solid transparent',
                  background: isActive ? '#1c2128' : 'transparent',
                  color: isActive ? '#e6edf3' : '#7d8590',
                  textTransform: 'capitalize',
                }}
              >
                {tab}
                <span style={{
                  fontSize: '10px',
                  fontWeight: 700,
                  padding: '1px 6px',
                  borderRadius: '99px',
                  background: isActive ? '#00e5c3' : '#21262d',
                  color: isActive ? '#0d1117' : '#7d8590',
                }}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Error */}
        {error && (
          <div className="mb-6 bg-red-900/20 border border-red-800/40 rounded-xl px-4 py-3">
            <p className="text-sm text-red-400">
              {error.includes('401') ? 'Session expired — please sign in again.' : `Backend unreachable — ${error}`}
            </p>
          </div>
        )}

        {/* Loading skeleton */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-44 bg-[var(--surface)] border border-[var(--border)] rounded-2xl animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          filter !== 'all' ? (
            <div className="flex flex-col items-center justify-center py-24 text-center">
              <p className="text-sm font-medium text-[var(--text)] mb-1">No {filter} screeners</p>
              <p className="text-xs text-[var(--text-muted)]">Change the filter to see other screeners</p>
            </div>
          ) : (
            <div style={{ position: 'relative' }}>
              {/* Ghost cards grid */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
                gap: '10px',
              }}>
                {[
                  { name: 'Moving Average Cross', ticker: 'BTC', color: '#f7931a', tf: '1H', cond: 'EMA(9) crossover EMA(21)', opacity: 0.18 },
                  { name: 'RSI Oversold',         ticker: 'ETH', color: '#627eea', tf: '4H', cond: 'RSI(14) < 30',             opacity: 0.11 },
                  { name: 'MACD Momentum',        ticker: 'SOL', color: '#9945ff', tf: '1H', cond: 'MACD crossover Signal',    opacity: 0.06 },
                ].map((ghost) => (
                  <div
                    key={ghost.name}
                    style={{
                      height: '160px',
                      background: '#161b22',
                      border: '1px solid #21262d',
                      borderLeft: `3px solid ${ghost.color}`,
                      borderRadius: '8px',
                      padding: '14px',
                      opacity: ghost.opacity,
                      pointerEvents: 'none',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px',
                    }}
                  >
                    <p style={{ fontSize: '14px', fontWeight: 600, color: '#e6edf3' }}>{ghost.name}</p>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <span style={{ fontSize: '11px', fontWeight: 700, color: ghost.color }}>
                        {ghost.ticker}/USDT
                      </span>
                      <span style={{
                        fontSize: '10px', color: '#7d8590',
                        background: '#0d1117', border: '1px solid #21262d',
                        padding: '1px 5px', borderRadius: '3px', fontFamily: 'monospace',
                      }}>
                        {ghost.tf}
                      </span>
                    </div>
                    <div style={{ height: '1px', background: '#21262d', margin: '2px 0' }} />
                    <p style={{ fontSize: '11px', color: '#7d8590', fontFamily: 'monospace' }}>
                      {ghost.cond}
                    </p>
                    <div style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '10px', color: '#7d8590', fontWeight: 700, letterSpacing: '0.1em' }}>ALERTS</span>
                      <div style={{ width: '28px', height: '15px', borderRadius: '99px', background: '#00e5c3', position: 'relative' }}>
                        <span style={{ position: 'absolute', top: '2px', right: '2px', width: '11px', height: '11px', borderRadius: '50%', background: '#0d1117', display: 'block' }} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* CTA overlay */}
              <div style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '10px',
              }}>
                <button
                  onClick={handleOpenCreate}
                  style={{
                    background: '#3fb950',
                    border: 'none',
                    borderRadius: '8px',
                    color: '#0d1117',
                    fontSize: '13px',
                    fontWeight: 700,
                    padding: '10px 22px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '7px',
                    boxShadow: '0 4px 16px rgba(63,185,80,0.3)',
                  }}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path d="M12 5v14M5 12h14" strokeLinecap="round"/>
                  </svg>
                  New Screener
                </button>
                <span style={{ fontSize: '11px', color: '#484f58' }}>
                  Create your first screener to start monitoring signals
                </span>
              </div>
            </div>
          )
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filtered.map((s) => (
              <ScreenerCard
                key={s.id}
                screener={s}
                onEdit={handleEdit}
                onToggle={handleToggle}
                onDuplicate={handleDuplicate}
                onDelete={handleDelete}
                onToggleAlerts={handleToggleAlerts}
                onClick={setSelectedScreener}
              />
            ))}
          </div>
        )}
      </div>

      {/* Slide-over detail panel */}
      {selectedScreener && (
        <ScreenerDetailPanel
          screener={selectedScreener}
          values={values[selectedScreener.id] ?? null}
          onClose={() => setSelectedScreener(null)}
          onEdit={handleEdit}
          onToggle={handleToggle}
          onDelete={handleDelete}
          onUpdated={handleUpdated}
        />
      )}

      <SignalHistoryDrawer
        open={showHistory}
        onClose={() => setShowHistory(false)}
      />

      <CreateScreenerModal
        open={showModal}
        onClose={() => { setShowModal(false); setEditingScreener(undefined); }}
        initialData={editingScreener}
        onCreated={handleCreated}
        onUpdated={handleUpdated}
        nextId={screeners.length + 1}
      />
    </>
  );
}
