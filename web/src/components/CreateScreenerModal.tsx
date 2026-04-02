'use client';

import React, { useState } from 'react';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';
import { Input, Select } from './ui/Input';
import type { MockScreener } from '@/lib/mock';

const ASSETS = [
  { value: 'BTCUSDT', label: 'BTC/USDT — Bitcoin' },
  { value: 'ETHUSDT', label: 'ETH/USDT — Ethereum' },
  { value: 'SOLUSDT', label: 'SOL/USDT — Solana' },
];

const TIMEFRAMES = ['1m', '5m', '15m', '30m', '1h', '4h'];

interface CreateScreenerModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (s: MockScreener) => void;
  nextId: number;
}

export function CreateScreenerModal({ open, onClose, onCreated, nextId }: CreateScreenerModalProps) {
  const [symbol,    setSymbol]    = useState('BTCUSDT');
  const [timeframe, setTimeframe] = useState('1m');
  const [emaFast,   setEmaFast]   = useState('9');
  const [emaSlow,   setEmaSlow]   = useState('21');
  const [errors,    setErrors]    = useState<Record<string, string>>({});

  const validate = () => {
    const errs: Record<string, string> = {};
    const fast = parseInt(emaFast, 10);
    const slow = parseInt(emaSlow, 10);
    if (isNaN(fast) || fast < 2)  errs.emaFast = 'Must be ≥ 2';
    if (isNaN(slow) || slow < 2)  errs.emaSlow = 'Must be ≥ 2';
    if (!isNaN(fast) && !isNaN(slow) && fast >= slow)
      errs.emaSlow = 'Slow EMA must be greater than fast EMA';
    return errs;
  };

  const handleCreate = () => {
    const errs = validate();
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }
    setErrors({});

    const asset = ASSETS.find((a) => a.value === symbol);
    const name  = `${symbol.replace('USDT', '')} ${timeframe}`;

    onCreated({
      id:           nextId,
      name,
      symbol,
      timeframe,
      emaFast:      parseInt(emaFast, 10),
      emaSlow:      parseInt(emaSlow, 10),
      status:       'active',
      lastSignal:   null,
      lastSignalAt: null,
      owner:        'You',
    });

    // Reset
    setSymbol('BTCUSDT');
    setTimeframe('1m');
    setEmaFast('9');
    setEmaSlow('21');
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New Screener"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={handleCreate}>Create Screener</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Select label="Asset" value={symbol} onChange={(e) => setSymbol(e.target.value)}>
          {ASSETS.map((a) => (
            <option key={a.value} value={a.value}>{a.label}</option>
          ))}
        </Select>

        <Select label="Timeframe" value={timeframe} onChange={(e) => setTimeframe(e.target.value)}>
          {TIMEFRAMES.map((tf) => (
            <option key={tf} value={tf}>{tf}</option>
          ))}
        </Select>

        <div className="grid grid-cols-2 gap-3">
          <Input
            label="EMA Fast"
            type="number"
            value={emaFast}
            onChange={(e) => setEmaFast(e.target.value)}
            error={errors.emaFast}
            min={2}
          />
          <Input
            label="EMA Slow"
            type="number"
            value={emaSlow}
            onChange={(e) => setEmaSlow(e.target.value)}
            error={errors.emaSlow}
            min={2}
          />
        </div>

        <div className="bg-[var(--surface-2)] border border-[var(--border)] rounded-lg p-3 text-xs text-[var(--text-muted)]">
          <p className="font-medium text-[var(--text)] mb-1">Preview</p>
          <p>
            Scanning <span className="text-indigo-400">{symbol}</span> on{' '}
            <span className="text-indigo-400">{timeframe}</span> — EMA{' '}
            <span className="text-indigo-400">{emaFast}/{emaSlow}</span> crossovers
          </p>
        </div>
      </div>
    </Modal>
  );
}
