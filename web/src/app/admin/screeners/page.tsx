'use client';

import React, { useState } from 'react';
import { Topbar } from '@/components/Topbar';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Table, TableHead, Th, TableBody, Tr, Td } from '@/components/ui/Table';
import { MOCK_SCREENERS, type MockScreener } from '@/lib/mock';

function formatDate(iso: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-US', {
    month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  });
}

export default function AdminScreenersPage() {
  const [screeners, setScreeners] = useState<MockScreener[]>(MOCK_SCREENERS);
  const [filter,    setFilter]    = useState<'all' | 'active' | 'paused'>('all');

  const filtered = screeners.filter((s) => filter === 'all' || s.status === filter);

  const toggleStatus = (id: number) => {
    setScreeners((prev) =>
      prev.map((s) => s.id === id ? { ...s, status: s.status === 'active' ? 'paused' : 'active' } : s),
    );
  };

  return (
    <>
      <Topbar
        title="Screeners"
        subtitle={`${screeners.filter((s) => s.status === 'active').length} active of ${screeners.length}`}
      />

      <div className="p-6">
        {/* Filter */}
        <div className="flex gap-1 mb-5 bg-[var(--surface)] border border-[var(--border)] rounded-lg p-1 w-fit">
          {(['all', 'active', 'paused'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setFilter(tab)}
              className={[
                'px-3 py-1.5 rounded-md text-xs font-medium transition-colors capitalize',
                filter === tab ? 'bg-indigo-600 text-white' : 'text-[var(--text-muted)] hover:text-[var(--text)]',
              ].join(' ')}
            >
              {tab}
            </button>
          ))}
        </div>

        <Card>
          <Table>
            <TableHead>
              <Th>Symbol</Th>
              <Th>Timeframe</Th>
              <Th>EMA</Th>
              <Th>Status</Th>
              <Th>Last Signal</Th>
              <Th>Owner</Th>
              <Th></Th>
            </TableHead>
            <TableBody>
              {filtered.map((s) => (
                <Tr key={s.id}>
                  <Td>
                    <span className="font-mono text-xs font-semibold text-amber-400">
                      {s.symbol.replace('USDT', '')}
                    </span>
                    <span className="text-[var(--text-muted)] text-xs">/USDT</span>
                  </Td>
                  <Td>
                    <span className="font-mono text-xs bg-[var(--surface-2)] px-1.5 py-0.5 rounded border border-[var(--border)]">
                      {s.timeframe}
                    </span>
                  </Td>
                  <Td>
                    <span className="font-mono text-xs text-indigo-400">{s.emaFast}/{s.emaSlow}</span>
                  </Td>
                  <Td>
                    <Badge variant={s.status === 'active' ? 'success' : 'neutral'}>
                      {s.status}
                    </Badge>
                  </Td>
                  <Td>
                    {s.lastSignal ? (
                      <div>
                        <Badge variant={s.lastSignal === 'bullish_cross' ? 'success' : 'danger'} className="mb-0.5">
                          {s.lastSignal === 'bullish_cross' ? '▲' : '▼'} {s.lastSignal === 'bullish_cross' ? 'Bull' : 'Bear'}
                        </Badge>
                        <p className="text-[10px] text-[var(--text-muted)]">{formatDate(s.lastSignalAt)}</p>
                      </div>
                    ) : (
                      <span className="text-xs text-[var(--text-muted)]">—</span>
                    )}
                  </Td>
                  <Td><span className="text-xs text-[var(--text-muted)]">{s.owner}</span></Td>
                  <Td>
                    <Button
                      variant={s.status === 'active' ? 'secondary' : 'primary'}
                      size="sm"
                      onClick={() => toggleStatus(s.id)}
                    >
                      {s.status === 'active' ? 'Pause' : 'Resume'}
                    </Button>
                  </Td>
                </Tr>
              ))}
            </TableBody>
          </Table>
        </Card>
      </div>
    </>
  );
}
