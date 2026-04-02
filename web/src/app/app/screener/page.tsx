'use client';

import React, { useState } from 'react';
import { Topbar } from '@/components/Topbar';
import { Button } from '@/components/ui/Button';
import { ScreenerCard } from '@/components/ScreenerCard';
import { CreateScreenerModal } from '@/components/CreateScreenerModal';
import { MOCK_SCREENERS, type MockScreener } from '@/lib/mock';

type FilterTab = 'all' | 'active' | 'paused';

export default function ScreenerPage() {
  const [screeners,        setScreeners]        = useState<MockScreener[]>(MOCK_SCREENERS);
  const [showModal,        setShowModal]        = useState(false);
  const [editingScreener,  setEditingScreener]  = useState<MockScreener | undefined>(undefined);
  const [filter,           setFilter]           = useState<FilterTab>('all');

  const activeCount  = screeners.filter((s) => s.status === 'active').length;
  const filtered     = screeners.filter((s) => filter === 'all' || s.status === filter);

  // ── Handlers ────────────────────────────────────────────────────────────────

  const handleCreated = (s: MockScreener) => setScreeners((prev) => [s, ...prev]);

  const handleUpdated = (s: MockScreener) =>
    setScreeners((prev) => prev.map((x) => (x.id === s.id ? s : x)));

  const handleEdit = (s: MockScreener) => {
    setEditingScreener(s);
    setShowModal(true);
  };

  const handleToggle = (id: number) =>
    setScreeners((prev) =>
      prev.map((s) =>
        s.id === id ? { ...s, status: s.status === 'active' ? 'paused' : 'active' } : s,
      ),
    );

  const handleDelete = (id: number) =>
    setScreeners((prev) => prev.filter((s) => s.id !== id));

  const handleOpenCreate = () => {
    setEditingScreener(undefined);
    setShowModal(true);
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setEditingScreener(undefined);
  };

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <>
      <Topbar
        title="Screener"
        subtitle={`${activeCount} active · ${screeners.length} total`}
        actions={
          <Button size="sm" onClick={handleOpenCreate}>
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M12 5v14M5 12h14" strokeLinecap="round" />
            </svg>
            New Screener
          </Button>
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
                {tab === 'all' ? `All (${screeners.length})` : tab === 'active' ? `Active (${activeCount})` : `Paused (${screeners.length - activeCount})`}
              </button>
            ))}
          </div>
        </div>

        {/* Empty state */}
        {filtered.length === 0 ? (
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
              {filter === 'all' ? 'Create a screener to start monitoring EMA crossovers' : 'Change the filter to see other screeners'}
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
                onEdit={handleEdit}
                onToggle={handleToggle}
                onDelete={handleDelete}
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
        nextId={screeners.length + 1}
      />
    </>
  );
}
