'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Topbar } from '@/components/Topbar';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Table, TableHead, Th, TableBody, Tr, Td } from '@/components/ui/Table';
import { getBackendStatus, getCandleInventory, type BackendStatus, type CandleInventoryRow } from '@/lib/api';

function DepBadge({ enabled, ready, note }: { enabled: boolean; ready: boolean | null; note?: string }) {
  if (!enabled) return <Badge variant="neutral">Disabled{note ? ` — ${note}` : ''}</Badge>;
  if (ready === null) return <Badge variant="neutral">Unknown</Badge>;
  return <Badge variant={ready ? 'success' : 'danger'}>{ready ? 'Connected' : 'Error'}</Badge>;
}

function formatTime(iso: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-US', {
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  });
}

export default function AdminSystemPage() {
  const [status,      setStatus]      = useState<BackendStatus | null>(null);
  const [inventory,   setInventory]   = useState<CandleInventoryRow[]>([]);
  const [error,       setError]       = useState<string | null>(null);
  const [loading,     setLoading]     = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      const [data, inv] = await Promise.all([
        getBackendStatus(),
        getCandleInventory().catch(() => [] as CandleInventoryRow[]),
      ]);
      setStatus(data);
      setInventory(inv);
      setError(null);
      setLastRefresh(new Date());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reach backend');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
    const id = setInterval(() => void fetchStatus(), 10_000);
    return () => clearInterval(id);
  }, [fetchStatus]);

  const scannerEntries = status ? Object.entries(status.scanners) : [];

  return (
    <>
      <Topbar
        title="System Status"
        subtitle={lastRefresh ? `Last updated ${lastRefresh.toLocaleTimeString()}` : 'Connecting to backend...'}
        actions={
          <Button size="sm" variant="secondary" onClick={() => void fetchStatus()}>
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="23 4 23 10 17 10" strokeLinecap="round" strokeLinejoin="round" />
              <polyline points="1 20 1 14 7 14" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Refresh
          </Button>
        }
      />

      <div className="p-6 space-y-5">

        {/* Error state */}
        {error && (
          <div className="bg-red-900/20 border border-red-800/40 rounded-xl p-4 text-sm text-red-400">
            <p className="font-medium mb-1">Cannot reach backend</p>
            <p className="text-xs text-red-400/70">{error}</p>
            <p className="text-xs text-red-400/70 mt-1">Make sure the backend is running on port 3000.</p>
          </div>
        )}

        {/* Loading skeleton */}
        {loading && !error && (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-24 rounded-xl bg-[var(--surface)] border border-[var(--border)] animate-pulse" />
            ))}
          </div>
        )}

        {status && (
          <>
            {/* Feed overview */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <Card>
                <p className="text-xs text-[var(--text-muted)] uppercase tracking-wide mb-2">Provider</p>
                <p className="text-sm font-semibold text-indigo-400 capitalize">
                  {status.feed.provider.replace(/_/g, ' ')}
                </p>
              </Card>
              <Card>
                <p className="text-xs text-[var(--text-muted)] uppercase tracking-wide mb-2">WebSocket</p>
                <Badge variant={status.feed.wsConnected ? 'success' : 'danger'}>
                  {status.feed.wsConnected ? 'Connected' : 'Disconnected'}
                </Badge>
              </Card>
              <Card>
                <p className="text-xs text-[var(--text-muted)] uppercase tracking-wide mb-2">Active Scanners</p>
                <p className="text-2xl font-bold text-[var(--text)]">
                  {status.feed.activeScanners}
                  <span className="text-sm text-[var(--text-muted)] font-normal"> / {status.feed.totalScanners}</span>
                </p>
              </Card>
              <Card>
                <p className="text-xs text-[var(--text-muted)] uppercase tracking-wide mb-2">Mode</p>
                <Badge variant={status.mode === 'live' ? 'success' : 'info'}>
                  {status.mode}
                </Badge>
              </Card>
            </div>

            {/* Dependencies */}
            <Card>
              <h2 className="text-sm font-semibold text-[var(--text)] mb-4">Dependencies</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {[
                  { label: 'Redis',    dep: status.dependencies.redis    as { enabled: boolean; ready: boolean | null; note?: string } },
                  { label: 'Postgres', dep: status.dependencies.postgres as { enabled: boolean; ready: boolean | null; note?: string } },
                  { label: 'Telegram', dep: { ...status.dependencies.telegram, ready: status.dependencies.telegram.configured ? (status.dependencies.telegram.lastSendStatus === 'sent' ? true : null) : false } },
                ].map(({ label, dep }) => (
                  <div key={label} className="bg-[var(--surface-2)] border border-[var(--border)] rounded-xl p-4">
                    <p className="text-xs text-[var(--text-muted)] mb-2">{label}</p>
                    <DepBadge enabled={dep.enabled} ready={dep.ready} note={dep.note} />
                    {label === 'Telegram' && (
                      <p className="text-[10px] text-[var(--text-muted)] mt-1">
                        Last: {status.dependencies.telegram.lastSendStatus ?? '—'}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </Card>

            {/* Flags */}
            <Card>
              <h2 className="text-sm font-semibold text-[var(--text)] mb-4">Feature Flags</h2>
              <div className="flex flex-wrap gap-2">
                {Object.entries(status.flags).map(([key, val]) => (
                  <div key={key} className="flex items-center gap-1.5 bg-[var(--surface-2)] border border-[var(--border)] rounded-lg px-3 py-1.5">
                    <span className={['w-1.5 h-1.5 rounded-full', val ? 'bg-amber-400' : 'bg-slate-600'].join(' ')} />
                    <span className="text-xs font-mono text-[var(--text-muted)]">{key}</span>
                    <span className={['text-xs font-medium', val ? 'text-amber-400' : 'text-[var(--text-muted)]'].join(' ')}>
                      {String(val)}
                    </span>
                  </div>
                ))}
              </div>
            </Card>

            {/* Per-scanner table */}
            <Card>
              <h2 className="text-sm font-semibold text-[var(--text)] mb-4">
                Scanners ({scannerEntries.length})
              </h2>
              <Table>
                <TableHead>
                  <Th>Pair</Th>
                  <Th>Timeframe</Th>
                  <Th>EMA</Th>
                  <Th>WS</Th>
                  <Th>Last Candle</Th>
                  <Th>Last Signal</Th>
                </TableHead>
                <TableBody>
                  {scannerEntries.map(([key, sc]) => (
                    <Tr key={key}>
                      <Td>
                        <span className="font-mono text-xs text-amber-400">{sc.symbol.replace('USDT', '')}</span>
                        <span className="text-[var(--text-muted)] text-xs">/USDT</span>
                      </Td>
                      <Td>
                        <span className="font-mono text-xs bg-[var(--surface-2)] px-1.5 py-0.5 rounded border border-[var(--border)]">
                          {sc.timeframe}
                        </span>
                      </Td>
                      <Td><span className="font-mono text-xs text-indigo-400">{sc.emaFast}/{sc.emaSlow}</span></Td>
                      <Td>
                        <Badge variant={sc.wsConnected ? 'success' : 'neutral'}>
                          {sc.wsConnected ? 'Live' : 'Idle'}
                        </Badge>
                      </Td>
                      <Td>
                        <span className="text-xs text-[var(--text-muted)]">
                          {formatTime(sc.lastCandleCloseTime)}
                        </span>
                      </Td>
                      <Td>
                        {sc.lastSignalKey ? (
                          <span className="text-[10px] font-mono text-[var(--text-muted)] truncate max-w-32 block">
                            {sc.lastSignalKey.split(':').slice(2).join(':')}
                          </span>
                        ) : (
                          <span className="text-xs text-[var(--text-faint)]">—</span>
                        )}
                      </Td>
                    </Tr>
                  ))}
                </TableBody>
              </Table>
            </Card>

            {/* Candle data inventory */}
            {inventory.length > 0 && (
              <Card>
                <h2 className="text-sm font-semibold text-[var(--text)] mb-4">Candle Data Inventory</h2>
                <Table>
                  <TableHead>
                    <Th>Timeframe</Th>
                    <Th>Symbol</Th>
                    <Th>Count</Th>
                    <Th>Oldest</Th>
                    <Th>Newest</Th>
                  </TableHead>
                  <TableBody>
                    {inventory.map((row) => (
                      <Tr key={`${row.timeframe}-${row.symbol}`}>
                        <Td>
                          <span className="font-mono text-xs bg-[var(--surface-2)] px-1.5 py-0.5 rounded border border-[var(--border)]">
                            {row.timeframe}
                          </span>
                        </Td>
                        <Td>
                          <span className="font-mono text-xs text-amber-400">{row.symbol.replace('USDT', '')}</span>
                          <span className="text-[var(--text-muted)] text-xs">/USDT</span>
                        </Td>
                        <Td>
                          <span className="font-mono text-xs text-indigo-400">{row.count.toLocaleString()}</span>
                        </Td>
                        <Td>
                          <span className="text-xs text-[var(--text-muted)]">
                            {row.oldest ? new Date(row.oldest).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' }) : '—'}
                          </span>
                        </Td>
                        <Td>
                          <span className="text-xs text-[var(--text-muted)]">
                            {row.newest ? new Date(row.newest).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '—'}
                          </span>
                        </Td>
                      </Tr>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            )}

            {/* Recent signals from backend */}
            {status.recentSignals.length > 0 && (
              <Card>
                <h2 className="text-sm font-semibold text-[var(--text)] mb-4">Recent Signals (Postgres)</h2>
                <Table>
                  <TableHead>
                    <Th>Type</Th>
                    <Th>Price</Th>
                    <Th>Candle Close</Th>
                    <Th>Recorded At</Th>
                  </TableHead>
                  <TableBody>
                    {status.recentSignals.map((sig) => (
                      <Tr key={sig.id}>
                        <Td>
                          <Badge variant={sig.signalType.includes('bullish') ? 'success' : 'danger'}>
                            {sig.signalType.includes('bullish') ? '▲ Bull' : '▼ Bear'}
                          </Badge>
                        </Td>
                        <Td><span className="font-mono text-xs">${sig.price.toLocaleString()}</span></Td>
                        <Td><span className="text-xs text-[var(--text-muted)]">{new Date(sig.candleCloseTime).toLocaleTimeString()}</span></Td>
                        <Td><span className="text-xs text-[var(--text-muted)]">{new Date(sig.createdAt).toLocaleTimeString()}</span></Td>
                      </Tr>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            )}
          </>
        )}
      </div>
    </>
  );
}
