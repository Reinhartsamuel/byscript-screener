'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Topbar } from '@/components/Topbar';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Table, TableHead, Th, TableBody, Tr, Td } from '@/components/ui/Table';
import { getBackendStatus, getCandleInventory, type BackendStatus, type CandleInventoryRow } from '@/lib/api';

function DepBadge({ enabled, ready }: { enabled: boolean; ready: boolean | null }) {
  if (!enabled) return <Badge variant="neutral">Disabled</Badge>;
  if (ready === null) return <Badge variant="neutral">Unknown</Badge>;
  return <Badge variant={ready ? 'success' : 'danger'}>{ready ? 'Connected' : 'Error'}</Badge>;
}

function formatTs(ms: number | null | undefined): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleString('en-US', {
    month: 'short', day: 'numeric',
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
            {/* Overview cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <Card>
                <p className="text-xs text-[var(--text-muted)] uppercase tracking-wide mb-2">Mode</p>
                <Badge variant={status.mode === 'live' ? 'success' : 'info'}>{status.mode}</Badge>
              </Card>
              <Card>
                <p className="text-xs text-[var(--text-muted)] uppercase tracking-wide mb-2">WebSocket</p>
                <Badge variant={status.wsConnected ? 'success' : 'danger'}>
                  {status.wsConnected ? 'Connected' : 'Disconnected'}
                </Badge>
              </Card>
              <Card>
                <p className="text-xs text-[var(--text-muted)] uppercase tracking-wide mb-2">Active Screeners</p>
                <p className="text-2xl font-bold text-[var(--text)]">{status.activeScreeners}</p>
              </Card>
              <Card>
                <p className="text-xs text-[var(--text-muted)] uppercase tracking-wide mb-2">Symbols</p>
                <p className="text-sm font-semibold text-indigo-400">{status.symbols.length} tracked</p>
              </Card>
            </div>

            {/* Dependencies */}
            <Card>
              <h2 className="text-sm font-semibold text-[var(--text)] mb-4">Dependencies</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-[var(--surface-2)] border border-[var(--border)] rounded-xl p-4">
                  <p className="text-xs text-[var(--text-muted)] mb-2">Redis</p>
                  <DepBadge enabled={status.dependencies.redis.enabled} ready={status.dependencies.redis.ready} />
                </div>
                <div className="bg-[var(--surface-2)] border border-[var(--border)] rounded-xl p-4">
                  <p className="text-xs text-[var(--text-muted)] mb-2">Postgres</p>
                  <DepBadge enabled={status.dependencies.postgres.enabled} ready={status.dependencies.postgres.ready} />
                </div>
                <div className="bg-[var(--surface-2)] border border-[var(--border)] rounded-xl p-4">
                  <p className="text-xs text-[var(--text-muted)] mb-2">Telegram</p>
                  <DepBadge
                    enabled={status.dependencies.telegram.enabled}
                    ready={status.dependencies.telegram.configured ? true : false}
                  />
                  <p className="text-[10px] text-[var(--text-muted)] mt-1">
                    {status.dependencies.telegram.configured ? 'Configured' : 'Not configured'}
                  </p>
                </div>
              </div>
            </Card>

            {/* Last candle per symbol */}
            {Object.keys(status.lastCandle).length > 0 && (
              <Card>
                <h2 className="text-sm font-semibold text-[var(--text)] mb-4">
                  Last Candle Received
                </h2>
                <Table>
                  <TableHead>
                    <Th>Symbol</Th>
                    <Th>Close Time</Th>
                  </TableHead>
                  <TableBody>
                    {Object.entries(status.lastCandle).map(([sym, ts]) => (
                      <Tr key={sym}>
                        <Td>
                          <span className="font-mono text-xs text-amber-400">{sym.replace('USDT', '')}</span>
                          <span className="text-[var(--text-muted)] text-xs">/USDT</span>
                        </Td>
                        <Td>
                          <span className="text-xs text-[var(--text-muted)]">{formatTs(ts)}</span>
                        </Td>
                      </Tr>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            )}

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

            {/* Recent signals */}
            {status.recentSignals.length > 0 && (
              <Card>
                <h2 className="text-sm font-semibold text-[var(--text)] mb-4">Recent Signals</h2>
                <Table>
                  <TableHead>
                    <Th>Symbol</Th>
                    <Th>Timeframe</Th>
                    <Th>Type</Th>
                    <Th>Price</Th>
                    <Th>At</Th>
                  </TableHead>
                  <TableBody>
                    {status.recentSignals.map((sig) => (
                      <Tr key={sig.id}>
                        <Td>
                          <span className="font-mono text-xs text-amber-400">{sig.symbol.replace('USDT', '')}</span>
                          <span className="text-[var(--text-muted)] text-xs">/USDT</span>
                        </Td>
                        <Td>
                          <span className="font-mono text-xs bg-[var(--surface-2)] px-1.5 py-0.5 rounded border border-[var(--border)]">
                            {sig.timeframe}
                          </span>
                        </Td>
                        <Td>
                          <Badge variant={sig.signalType.includes('bullish') ? 'success' : 'danger'}>
                            {sig.signalType.includes('bullish') ? '▲ Bull' : '▼ Bear'}
                          </Badge>
                        </Td>
                        <Td><span className="font-mono text-xs">${sig.price.toLocaleString()}</span></Td>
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
