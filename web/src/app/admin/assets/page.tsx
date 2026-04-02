'use client';

import React, { useState } from 'react';
import { Topbar } from '@/components/Topbar';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Table, TableHead, Th, TableBody, Tr, Td } from '@/components/ui/Table';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { MOCK_ASSETS, type MockAsset } from '@/lib/mock';

function Toggle({ enabled, onChange }: { enabled: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={() => onChange(!enabled)}
      className={[
        'relative inline-flex h-5 w-9 items-center rounded-full transition-colors shrink-0',
        enabled ? 'bg-indigo-600' : 'bg-[var(--border-light)]',
      ].join(' ')}
    >
      <span className={['inline-block h-3 w-3 rounded-full bg-white shadow transition-transform', enabled ? 'translate-x-5' : 'translate-x-1'].join(' ')} />
    </button>
  );
}

export default function AdminAssetsPage() {
  const [assets,    setAssets]    = useState<MockAsset[]>(MOCK_ASSETS);
  const [showModal, setShowModal] = useState(false);
  const [newSymbol, setNewSymbol] = useState('');
  const [newKraken, setNewKraken] = useState('');
  const [newName,   setNewName]   = useState('');

  const toggleActive = (id: number) => {
    setAssets((prev) => prev.map((a) => a.id === id ? { ...a, active: !a.active } : a));
  };

  const handleAdd = () => {
    if (!newSymbol || !newKraken || !newName) return;
    setAssets((prev) => [
      ...prev,
      { id: prev.length + 1, symbol: newSymbol.toUpperCase() + 'USDT', krakenSymbol: newKraken, name: newName, timeframes: ['1m', '5m', '15m'], active: true },
    ]);
    setNewSymbol(''); setNewKraken(''); setNewName('');
    setShowModal(false);
  };

  return (
    <>
      <Topbar
        title="Assets"
        subtitle={`${assets.filter((a) => a.active).length} active`}
        actions={
          <Button size="sm" onClick={() => setShowModal(true)}>
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M12 5v14M5 12h14" strokeLinecap="round" />
            </svg>
            Add Asset
          </Button>
        }
      />

      <div className="p-6">
        <Card>
          <Table>
            <TableHead>
              <Th>Asset</Th>
              <Th>Binance Symbol</Th>
              <Th>Kraken Symbol</Th>
              <Th>Timeframes</Th>
              <Th>Status</Th>
              <Th>Active</Th>
            </TableHead>
            <TableBody>
              {assets.map((a) => (
                <Tr key={a.id}>
                  <Td>
                    <span className="font-semibold text-[var(--text)]">{a.name}</span>
                  </Td>
                  <Td><span className="font-mono text-xs text-amber-400">{a.symbol}</span></Td>
                  <Td><span className="font-mono text-xs text-sky-400">{a.krakenSymbol}</span></Td>
                  <Td>
                    <div className="flex flex-wrap gap-1">
                      {a.timeframes.map((tf) => (
                        <span key={tf} className="text-[10px] font-mono bg-[var(--surface-2)] border border-[var(--border)] px-1.5 py-0.5 rounded text-[var(--text-muted)]">
                          {tf}
                        </span>
                      ))}
                    </div>
                  </Td>
                  <Td>
                    <Badge variant={a.active ? 'success' : 'neutral'}>
                      {a.active ? 'Active' : 'Disabled'}
                    </Badge>
                  </Td>
                  <Td>
                    <Toggle enabled={a.active} onChange={() => toggleActive(a.id)} />
                  </Td>
                </Tr>
              ))}
            </TableBody>
          </Table>
        </Card>
      </div>

      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title="Add Asset"
        footer={
          <>
            <Button variant="ghost" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button onClick={handleAdd}>Add Asset</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input label="Name"          value={newName}   onChange={(e) => setNewName(e.target.value)}   placeholder="Bitcoin" />
          <Input label="Ticker (base)" value={newSymbol} onChange={(e) => setNewSymbol(e.target.value)} placeholder="BTC" hint="USDT will be appended — e.g. BTC → BTCUSDT" />
          <Input label="Kraken Symbol" value={newKraken} onChange={(e) => setNewKraken(e.target.value)} placeholder="BTC/USD" />
        </div>
      </Modal>
    </>
  );
}
