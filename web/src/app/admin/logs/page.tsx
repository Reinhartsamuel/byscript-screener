'use client';

import React, { useState } from 'react';
import { Topbar } from '@/components/Topbar';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Table, TableHead, Th, TableBody, Tr, Td } from '@/components/ui/Table';
import { MOCK_LOGS, type MockLog } from '@/lib/mock';

type LevelFilter = 'all' | 'info' | 'warn' | 'error';

const LEVEL_BADGE: Record<MockLog['level'], React.ReactElement> = {
  info:  <Badge variant="info">info</Badge>,
  warn:  <Badge variant="warning">warn</Badge>,
  error: <Badge variant="danger">error</Badge>,
};

function formatTs(iso: string) {
  return new Date(iso).toLocaleString('en-US', {
    month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  });
}

export default function AdminLogsPage() {
  const [filter,  setFilter]  = useState<LevelFilter>('all');
  const [search,  setSearch]  = useState('');

  const filtered = MOCK_LOGS.filter((l) => {
    const matchLevel = filter === 'all' || l.level === filter;
    const matchSearch = !search || l.msg.toLowerCase().includes(search.toLowerCase());
    return matchLevel && matchSearch;
  });

  const errorCount = MOCK_LOGS.filter((l) => l.level === 'error').length;
  const warnCount  = MOCK_LOGS.filter((l) => l.level === 'warn').length;

  return (
    <>
      <Topbar
        title="Logs"
        subtitle={`${MOCK_LOGS.length} entries — ${errorCount} errors, ${warnCount} warnings`}
      />

      <div className="p-6">
        {/* Controls */}
        <div className="flex flex-col sm:flex-row gap-3 mb-5">
          {/* Level filter */}
          <div className="flex gap-1 bg-[var(--surface)] border border-[var(--border)] rounded-lg p-1 w-fit">
            {(['all', 'info', 'warn', 'error'] as LevelFilter[]).map((tab) => (
              <button
                key={tab}
                onClick={() => setFilter(tab)}
                className={[
                  'px-3 py-1.5 rounded-md text-xs font-medium transition-colors capitalize',
                  filter === tab
                    ? tab === 'error' ? 'bg-red-600 text-white'
                    : tab === 'warn'  ? 'bg-amber-600 text-white'
                    : 'bg-indigo-600 text-white'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]',
                ].join(' ')}
              >
                {tab}
              </button>
            ))}
          </div>

          {/* Search */}
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search logs..."
            className="flex-1 px-3 py-2 text-sm rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-indigo-500 outline-none"
          />
        </div>

        <Card className="p-0 overflow-hidden">
          <Table>
            <TableHead>
              <Th>Time</Th>
              <Th>Level</Th>
              <Th>Message</Th>
            </TableHead>
            <TableBody>
              {filtered.length === 0 ? (
                <Tr>
                  <Td className="text-center text-[var(--text-muted)] py-8" colSpan={3}>
                    No log entries match your filter
                  </Td>
                </Tr>
              ) : (
                filtered.map((log) => (
                  <Tr key={log.id}>
                    <Td className="whitespace-nowrap">
                      <span className="font-mono text-xs text-[var(--text-muted)]">{formatTs(log.ts)}</span>
                    </Td>
                    <Td className="whitespace-nowrap">{LEVEL_BADGE[log.level]}</Td>
                    <Td>
                      <span className={[
                        'font-mono text-xs',
                        log.level === 'error' ? 'text-red-400'
                        : log.level === 'warn' ? 'text-amber-400'
                        : 'text-[var(--text)]',
                      ].join(' ')}>
                        {log.msg}
                      </span>
                    </Td>
                  </Tr>
                ))
              )}
            </TableBody>
          </Table>
        </Card>
      </div>
    </>
  );
}
