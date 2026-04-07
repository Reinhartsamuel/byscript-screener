'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Topbar } from '@/components/Topbar';
import { Button } from '@/components/ui/Button';
import { ScreenerCard } from '@/components/ScreenerCard';
import { CreateScreenerModal } from '@/components/CreateScreenerModal';
import {
  getScreeners,
  getScreenerValues,
  updateScreener,
  deleteScreener,
  subscribeToCandles,
  type Screener,
  type ScreenerValues,
} from '@/lib/api';

type FilterTab = 'all' | 'active' | 'paused';

export default function ScreenerPage() {
  const [screeners,       setScreeners]       = useState<Screener[]>([]);
  const [values,          setValues]          = useState<Record<number, ScreenerValues>>({});
  const [loading,         setLoading]         = useState(true);
  const [error,           setError]           = useState<string | null>(null);
  const [lastUpdated,     setLastUpdated]     = useState<Date | null>(null);
  const [showModal,       setShowModal]       = useState(false);
  const [editingScreener, setEditingScreener] = useState<Screener | undefined>(undefined);
  const [filter,          setFilter]          = useState<FilterTab>('all');
  const screenersRef = useRef<Screener[]>([]);

  // ── Fetch indicator values for active screeners ────────────────────────────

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

  // ── Fetch screeners + their values ─────────────────────────────────────────

  const fetchScreeners = useCallback(async () => {
    try {
      const data = await getScreeners();
      setScreeners(data);
      screenersRef.current = data;
      setLastUpdated(new Date());
      setError(null);
      void fetchValues(data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to reach backend';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [fetchValues]);

  // ── Initial load ───────────────────────────────────────────────────────────

  useEffect(() => {
    void fetchScreeners();
  }, [fetchScreeners]);

  // ── SSE subscription — refresh values when a candle closes ────────────────

  useEffect(() => {
    const unsub = subscribeToCandles(() => {
      void fetchValues(screenersRef.current);
    });
    return unsub;
  }, [fetchValues]);

  // ── Derived ───────────────────────────────────────────────────────────────

  const activeCount = screeners.filter((s) => s.enabled).length;
  const filtered    = screeners.filter(
    (s) => filter === 'all' || (filter === 'active' ? s.enabled : !s.enabled),
  );

  // ── Handlers ──────────────────────────────────────────────────────────────

  const handleCreated = (s: Screener) => {
    setScreeners((prev) => [s, ...prev]);
    screenersRef.current = [s, ...screenersRef.current];
    void getScreenerValues(s.id)
      .then((v) => setValues((prev) => ({ ...prev, [s.id]: v })))
      .catch(() => {/* no-op */});
  };

  const handleUpdated = (s: Screener) => {
    setScreeners((prev) => prev.map((x) => (x.id === s.id ? s : x)));
    screenersRef.current = screenersRef.current.map((x) => (x.id === s.id ? s : x));
  };

  const handleEdit = (s: Screener) => {
    setEditingScreener(s);
    setShowModal(true);
  };

  const handleToggle = async (id: number) => {
    const current = screeners.find((s) => s.id === id);
    if (!current) return;
    const newEnabled = !current.enabled;
    setScreeners((prev) =>
      prev.map((s) => s.id === id ? { ...s, enabled: newEnabled } : s),
    );
    screenersRef.current = screenersRef.current.map((s) =>
      s.id === id ? { ...s, enabled: newEnabled } : s,
    );
    try {
      await updateScreener(id, { enabled: newEnabled });
    } catch {
      setScreeners((prev) =>
        prev.map((s) => s.id === id ? { ...s, enabled: current.enabled } : s),
      );
      screenersRef.current = screenersRef.current.map((s) =>
        s.id === id ? { ...s, enabled: current.enabled } : s,
      );
    }
  };

  const handleDelete = async (id: number) => {
    setScreeners((prev) => prev.filter((s) => s.id !== id));
    screenersRef.current = screenersRef.current.filter((s) => s.id !== id);
    setValues((prev) => { const n = { ...prev }; delete n[id]; return n; });
    try {
      await deleteScreener(id);
    } catch {
      void fetchScreeners();
    }
  };

  const handleUpdateSettings = async (id: number, settings: {
    notifications_enabled?: boolean;
    show_indicators?:       boolean;
    show_ohlcv?:            boolean;
    show_conditions?:       boolean;
    custom_message?:        string | null;
  }) => {
    setScreeners((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        return {
          ...s,
          ...(settings.notifications_enabled !== undefined && { notificationsEnabled: settings.notifications_enabled }),
          ...(settings.show_indicators !== undefined && { showIndicators: settings.show_indicators }),
          ...(settings.show_ohlcv !== undefined && { showOhlcv: settings.show_ohlcv }),
          ...(settings.show_conditions !== undefined && { showConditions: settings.show_conditions }),
          ...(settings.custom_message !== undefined && { customMessage: settings.custom_message }),
        };
      }),
    );
    try {
      await updateScreener(id, settings);
    } catch {
      void fetchScreeners(); // rollback
    }
  };

  const handleOpenCreate = () => {
    setEditingScreener(undefined);
    setShowModal(true);
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setEditingScreener(undefined);
  };

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <>
      <Topbar
        title="Screener"
        subtitle={
          loading
            ? 'Loading…'
            : error
              ? 'Backend offline'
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
            <Button size="sm" onClick={handleOpenCreate}>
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
        <div className="flex items-center gap-3 mb-6">
          <div className="flex gap-1 bg-[var(--surface)] border border-[var(--border)] rounded-lg p-1">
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
                {tab === 'all'
                  ? `All (${screeners.length})`
                  : tab === 'active'
                    ? `Active (${activeCount})`
                    : `Paused (${screeners.length - activeCount})`}
              </button>
            ))}
          </div>
        </div>

        {/* Error banner */}
        {error && (
          <div className="mb-6 flex items-center gap-3 bg-red-900/20 border border-red-800/40 rounded-xl px-4 py-3">
            <svg className="w-4 h-4 text-red-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <p className="text-sm text-red-400">
              {error.includes('401')
                ? 'Session expired — please sign in again.'
                : `Backend unreachable — ${error}`}
            </p>
          </div>
        )}

        {/* Loading skeleton */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 animate-pulse">
                <div className="h-3 bg-[var(--border-light)] rounded w-1/3 mb-4" />
                <div className="h-6 bg-[var(--border-light)] rounded w-1/2 mb-2" />
                <div className="h-3 bg-[var(--border-light)] rounded w-2/3 mb-6" />
                <div className="h-px bg-[var(--border)] mb-3" />
                <div className="h-3 bg-[var(--border-light)] rounded w-1/4" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="w-14 h-14 rounded-2xl bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center mb-4">
              <svg className="w-7 h-7 text-[var(--text-muted)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <p className="text-sm font-medium text-[var(--text)] mb-1">
              {filter === 'all' ? 'No screeners yet' : `No ${filter} screeners`}
            </p>
            <p className="text-xs text-[var(--text-muted)] mb-5">
              {filter === 'all'
                ? 'Create a screener to start monitoring signals'
                : 'Change the filter to see other screeners'}
            </p>
            {filter === 'all' && (
              <Button size="sm" onClick={handleOpenCreate}>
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
                values={values[s.id] ?? null}
                onEdit={handleEdit}
                onToggle={handleToggle}
                onDelete={handleDelete}
                onUpdateSettings={handleUpdateSettings}
              />
            ))}
          </div>
        )}
      </div>

      <CreateScreenerModal
        open={showModal}
        onClose={handleCloseModal}
        initialData={editingScreener}
        onCreated={handleCreated}
        onUpdated={handleUpdated}
      />
    </>
  );
}
