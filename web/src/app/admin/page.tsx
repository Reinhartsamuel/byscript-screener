import React from 'react';
import { Topbar } from '@/components/Topbar';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Table, TableHead, Th, TableBody, Tr, Td } from '@/components/ui/Table';
import { MOCK_USERS, MOCK_SCREENERS, MOCK_SIGNALS } from '@/lib/mock';

function MetricCard({ label, value, sub, color = '' }: { label: string; value: string | number; sub?: string; color?: string }) {
  return (
    <Card>
      <p className="text-xs text-[var(--text-muted)] uppercase tracking-wide mb-2">{label}</p>
      <p className={['text-2xl font-bold', color || 'text-[var(--text)]'].join(' ')}>{value}</p>
      {sub && <p className="text-xs text-[var(--text-muted)] mt-1">{sub}</p>}
    </Card>
  );
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString('en-US', {
    month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  });
}

export default function AdminOverviewPage() {
  const activeScreeners = MOCK_SCREENERS.filter((s) => s.status === 'active').length;
  const signalsToday    = MOCK_SIGNALS.filter((s) => s.at.startsWith('2026-04-02')).length;

  return (
    <>
      <Topbar title="Overview" subtitle="System summary and recent activity" />

      <div className="p-6 space-y-6">
        {/* Metric cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard label="Total Users"       value={MOCK_USERS.length}    sub="registered accounts" />
          <MetricCard label="Active Screeners"  value={activeScreeners}       sub={`of ${MOCK_SCREENERS.length} total`} color="text-indigo-400" />
          <MetricCard label="Signals Today"     value={signalsToday}          sub="EMA cross events" color="text-emerald-400" />
          <MetricCard label="System Status"     value="Healthy"               sub="All systems operational" color="text-emerald-400" />
        </div>

        {/* Recent signals */}
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-[var(--text)]">Recent Signals</h2>
            <Badge variant="neutral">{MOCK_SIGNALS.length} total today</Badge>
          </div>
          <Table>
            <TableHead>
              <Th>Symbol</Th>
              <Th>Timeframe</Th>
              <Th>Signal</Th>
              <Th>Price</Th>
              <Th>Time</Th>
            </TableHead>
            <TableBody>
              {MOCK_SIGNALS.map((s) => (
                <Tr key={s.id}>
                  <Td><span className="font-mono text-xs">{s.symbol}</span></Td>
                  <Td><span className="font-mono text-xs bg-[var(--surface-2)] px-1.5 py-0.5 rounded">{s.timeframe}</span></Td>
                  <Td>
                    <Badge variant={s.signalType === 'bullish_cross' ? 'success' : 'danger'}>
                      {s.signalType === 'bullish_cross' ? '▲ Bullish' : '▼ Bearish'}
                    </Badge>
                  </Td>
                  <Td><span className="font-mono text-xs">${s.price.toLocaleString()}</span></Td>
                  <Td><span className="text-xs text-[var(--text-muted)]">{formatDate(s.at)}</span></Td>
                </Tr>
              ))}
            </TableBody>
          </Table>
        </Card>

        {/* User breakdown */}
        <Card>
          <h2 className="text-sm font-semibold text-[var(--text)] mb-4">Users</h2>
          <Table>
            <TableHead>
              <Th>Name</Th>
              <Th>Email</Th>
              <Th>Role</Th>
              <Th>Screeners</Th>
            </TableHead>
            <TableBody>
              {MOCK_USERS.map((u) => (
                <Tr key={u.id}>
                  <Td>{u.name}</Td>
                  <Td><span className="text-[var(--text-muted)] text-xs">{u.email}</span></Td>
                  <Td><Badge variant={u.role === 'admin' ? 'admin' : 'user'}>{u.role}</Badge></Td>
                  <Td>{u.screeners}</Td>
                </Tr>
              ))}
            </TableBody>
          </Table>
        </Card>
      </div>
    </>
  );
}
