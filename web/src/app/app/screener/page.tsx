'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Topbar } from '@/components/Topbar';
import { Button } from '@/components/ui/Button';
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
            <Button size="sm" onClick={() => { setEditingScreener(undefined); setShowModal(true); }}>
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M12 5v14M5 12h14" strokeLinecap="round" />
              </svg>
              New Screener
            </Button>
          </div>
        }
      />

      <div className="p-6">
        {/* Filter tabs */}
        <div className="flex gap-1 bg-[var(--surface)] border border-[var(--border)] rounded-lg p-1 w-fit mb-6">
          {(['all', 'active', 'paused'] as FilterTab[]).map((tab) => (
            <button
              key={tab}
              onClick={() => setFilter(tab)}
              className={[
                'px-3 py-1.5 rounded-md text-xs font-medium transition-colors capitalize',
                filter === tab
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)]',
              ].join(' ')}
            >
              {tab === 'all'     ? `All (${screeners.length})`
               : tab === 'active' ? `Active (${activeCount})`
               : `Paused (${screeners.length - activeCount})`}
            </button>
          ))}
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
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <p className="text-sm font-medium text-[var(--text)] mb-1">
              {filter === 'all' ? 'No screeners yet' : `No ${filter} screeners`}
            </p>
            <p className="text-xs text-[var(--text-muted)] mb-5">
              {filter === 'all'
                ? 'Create a screener to start monitoring signals'
                : 'Change the filter to see other screeners'}
            </p>
            {filter === 'all' && (
              <Button size="sm" onClick={() => { setEditingScreener(undefined); setShowModal(true); }}>
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M12 5v14M5 12h14" strokeLinecap="round" />
                </svg>
                New Screener
              </Button>
            )}
          </div>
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
