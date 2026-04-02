'use client';

import React, { useState } from 'react';
import { Topbar } from '@/components/Topbar';
import { Button } from '@/components/ui/Button';
import { ScreenerCard } from '@/components/ScreenerCard';
import { CreateScreenerModal } from '@/components/CreateScreenerModal';
import { MOCK_SCREENERS, type MockScreener } from '@/lib/mock';

export default function ScreenerPage() {
  const [screeners, setScreeners] = useState<MockScreener[]>(MOCK_SCREENERS);
  const [showModal, setShowModal] = useState(false);
  const [filter,    setFilter]    = useState<'all' | 'active' | 'paused'>('all');

  const filtered = screeners.filter((s) =>
    filter === 'all' ? true : s.status === filter,
  );

  const handleCreated = (s: MockScreener) => {
    setScreeners((prev) => [s, ...prev]);
  };

  return (
    <>
      <Topbar
        title="Screener"
        subtitle={`${screeners.filter((s) => s.status === 'active').length} active • ${screeners.length} total`}
        actions={
          <Button size="sm" onClick={() => setShowModal(true)}>
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M12 5v14M5 12h14" strokeLinecap="round" />
            </svg>
            New Screener
          </Button>
        }
      />

      <div className="p-6">
        {/* Filter tabs */}
        <div className="flex gap-1 mb-6 bg-[var(--surface)] border border-[var(--border)] rounded-lg p-1 w-fit">
          {(['all', 'active', 'paused'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setFilter(tab)}
              className={[
                'px-3 py-1.5 rounded-md text-xs font-medium transition-colors capitalize',
                filter === tab
                  ? 'bg-indigo-600 text-white'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)]',
              ].join(' ')}
            >
              {tab}
            </button>
          ))}
        </div>

        {/* Cards grid */}
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-12 h-12 rounded-full bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center mb-4">
              <svg className="w-6 h-6 text-[var(--text-muted)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <p className="text-sm text-[var(--text-muted)]">No screeners found</p>
            <p className="text-xs text-[var(--text-muted)] mt-1">Create one to start monitoring</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filtered.map((s) => (
              <ScreenerCard key={s.id} screener={s} />
            ))}
          </div>
        )}
      </div>

      <CreateScreenerModal
        open={showModal}
        onClose={() => setShowModal(false)}
        onCreated={handleCreated}
        nextId={screeners.length + 1}
      />
    </>
  );
}
