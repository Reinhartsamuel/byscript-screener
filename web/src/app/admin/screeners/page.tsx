'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Topbar } from '@/components/Topbar';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Table, TableHead, Th, TableBody, Tr, Td } from '@/components/ui/Table';
import { getAdminScreeners, type AdminScreener } from '@/lib/api';

// ─── Dummy rows shown at 50% opacity when DB is empty ─────────────────────────

const DUMMY: AdminScreener[] = [
  { id: 0, userId: 0, name: 'BTC 1m', symbol: 'BTCUSDT', timeframe: '1m', emaFast: 9, emaSlow: 21, enabled: true,  createdAt: '', updatedAt: '', ownerName: 'Alice',   ownerEmail: 'alice@example.com' },
  { id: 0, userId: 0, name: 'BTC 1h', symbol: 'BTCUSDT', timeframe: '1h', emaFast: 9, emaSlow: 21, enabled: true,  createdAt: '', updatedAt: '', ownerName: 'Alice',   ownerEmail: 'alice@example.com' },
  { id: 0, userId: 0, name: 'ETH 5m', symbol: 'ETHUSDT', timeframe: '5m', emaFast: 9, emaSlow: 21, enabled: false, createdAt: '', updatedAt: '', ownerName: 'Bob',     ownerEmail: 'bob@example.com'   },
  { id: 0, userId: 0, name: 'SOL 15m',symbol: 'SOLUSDT', timeframe: '15m',emaFast: 9, emaSlow: 21, enabled: true,  createdAt: '', updatedAt: '', ownerName: 'Charlie', ownerEmail: 'charlie@example.com'},
];

function formatDate(iso: string) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-US', {
    month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  });
}

function ScreenerRow({ s, dummy }: { s: AdminScreener; dummy?: boolean }) {
  return (
    <Tr className={dummy ? 'opacity-50' : ''}>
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
        <Badge variant={s.enabled ? 'success' : 'neutral'}>
          {s.enabled ? 'active' : 'paused'}
        </Badge>
      </Td>
      <Td>
        <span className="text-xs text-[var(--text-muted)]">{formatDate(s.updatedAt)}</span>
      </Td>
      <Td>
        <div>
          <p className="text-xs text-[var(--text)]">{s.ownerName ?? '—'}</p>
          <p className="text-[10px] text-[var(--text-muted)]">{s.ownerEmail ?? ''}</p>
        </div>
      </Td>
    </Tr>
  );
}

export default function AdminScreenersPage() {
  const [screeners, setScreeners] = useState<AdminScreener[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [error,     setError]     = useState<string | null>(null);
  const [filter,    setFilter]    = useState<'all' | 'active' | 'paused'>('all');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getAdminScreeners();
      setScreeners(data);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const isDummy   = !loading && !error && screeners.length === 0;
  const rows      = isDummy ? DUMMY : screeners;
  const filtered  = rows.filter((s) => filter === 'all' || (filter === 'active' ? s.enabled : !s.enabled));
  const activeCount = screeners.filter((s) => s.enabled).length;

  return (
    <>
      <Topbar
        title="Screeners"
        subtitle={loading ? 'Loading...' : `${activeCount} active of ${screeners.length}`}
      />

      <div className="p-6">
        {error && (
          <div className="mb-4 text-sm text-red-400 bg-red-900/20 border border-red-800/40 rounded-xl px-4 py-3">
            {error}
          </div>
        )}

        {/* Filter tabs */}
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
          {isDummy && (
            <p className="text-xs text-[var(--text-muted)] mb-3 italic">
              No screeners in DB yet — showing sample layout at reduced opacity
            </p>
          )}
          <Table>
            <TableHead>
              <Th>Symbol</Th>
              <Th>Timeframe</Th>
              <Th>EMA</Th>
              <Th>Status</Th>
              <Th>Updated</Th>
              <Th>Owner</Th>
            </TableHead>
            <TableBody>
              {loading && (
                <Tr>
                  <Td colSpan={6}>
                    <span className="text-xs text-[var(--text-muted)]">Loading...</span>
                  </Td>
                </Tr>
              )}
              {!loading && filtered.map((s, i) => (
                <ScreenerRow key={isDummy ? i : s.id} s={s} dummy={isDummy} />
              ))}
            </TableBody>
          </Table>
        </Card>
      </div>
    </>
  );
}
