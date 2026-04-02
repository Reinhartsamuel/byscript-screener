'use client';

import React, { useState, useEffect } from 'react';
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

interface ScreenerModalProps {
  open:         boolean;
  onClose:      () => void;
  /** Present for "edit" mode; absent for "create" mode */
  initialData?: MockScreener;
  onCreated:    (s: MockScreener) => void;
  onUpdated:    (s: MockScreener) => void;
  nextId:       number;
}

export function CreateScreenerModal({
  open,
  onClose,
  initialData,
  onCreated,
  onUpdated,
  nextId,
}: ScreenerModalProps) {
  const isEdit = Boolean(initialData);

  const [symbol,    setSymbol]    = useState('BTCUSDT');
  const [timeframe, setTimeframe] = useState('1m');
  const [emaFast,   setEmaFast]   = useState('9');
  const [emaSlow,   setEmaSlow]   = useState('21');
  const [name,      setName]      = useState('');
  const [errors,    setErrors]    = useState<Record<string, string>>({});

  // Sync fields when modal opens (create → defaults; edit → existing values)
  useEffect(() => {
    if (open) {
      setSymbol(initialData?.symbol    ?? 'BTCUSDT');
      setTimeframe(initialData?.timeframe ?? '1m');
      setEmaFast(String(initialData?.emaFast  ?? 9));
      setEmaSlow(String(initialData?.emaSlow  ?? 21));
      setName(initialData?.name ?? '');
      setErrors({});
    }
  }, [open, initialData]);

  const validate = () => {
    const errs: Record<string, string> = {};
    const fast = parseInt(emaFast, 10);
    const slow = parseInt(emaSlow, 10);
    if (isNaN(fast) || fast < 2) errs.emaFast = 'Must be ≥ 2';
    if (isNaN(slow) || slow < 2) errs.emaSlow = 'Must be ≥ 2';
    if (!isNaN(fast) && !isNaN(slow) && fast >= slow)
      errs.emaSlow = 'Slow EMA must be greater than fast EMA';
    return errs;
  };

  const handleSubmit = () => {
    const errs = validate();
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }
    setErrors({});

    const resolvedName = name.trim() || `${symbol.replace('USDT', '')} ${timeframe}`;

    if (isEdit && initialData) {
      onUpdated({
        ...initialData,
        symbol,
        timeframe,
        emaFast: parseInt(emaFast, 10),
        emaSlow: parseInt(emaSlow, 10),
        name:    resolvedName,
      });
    } else {
      onCreated({
        id:           nextId,
        name:         resolvedName,
        symbol,
        timeframe,
        emaFast:      parseInt(emaFast, 10),
        emaSlow:      parseInt(emaSlow, 10),
        status:       'active',
        lastSignal:   null,
        lastSignalAt: null,
        owner:        'You',
      });
    }
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit Screener' : 'New Screener'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSubmit}>
            {isEdit ? 'Save Changes' : 'Create Screener'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Input
          label="Name (optional)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={`${symbol.replace('USDT', '')} ${timeframe}`}
          hint="Leave blank to auto-generate from asset and timeframe"
        />

        <Select
          label="Asset"
          value={symbol}
          onChange={(e) => setSymbol(e.target.value)}
        >
          {ASSETS.map((a) => (
            <option key={a.value} value={a.value}>{a.label}</option>
          ))}
        </Select>

        <Select
          label="Timeframe"
          value={timeframe}
          onChange={(e) => setTimeframe(e.target.value)}
        >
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

        {/* Preview */}
        <div className="bg-[var(--surface-2)] border border-[var(--border)] rounded-lg p-3 text-xs text-[var(--text-muted)]">
          <p className="font-medium text-[var(--text)] mb-1">Preview</p>
          <p>
            Scanning{' '}
            <span className="text-indigo-400">{symbol}</span> on{' '}
            <span className="text-indigo-400">{timeframe}</span> — EMA{' '}
            <span className="text-indigo-400">{emaFast}</span> crosses{' '}
            <span className="text-indigo-400">{emaSlow}</span>
          </p>
        </div>
      </div>
    </Modal>
  );
}
