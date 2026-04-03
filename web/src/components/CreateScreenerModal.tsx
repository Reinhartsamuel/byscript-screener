'use client';

import React, { useState, useEffect } from 'react';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';
import { Input, Select } from './ui/Input';
import { createScreener, updateScreener } from '@/lib/api';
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
  /** Kept for backwards compat but no longer used — IDs come from DB */
  nextId?:      number;
}

export function CreateScreenerModal({
  open,
  onClose,
  initialData,
  onCreated,
  onUpdated,
}: ScreenerModalProps) {
  const isEdit = Boolean(initialData);

  const [symbol,    setSymbol]    = useState('BTCUSDT');
  const [timeframe, setTimeframe] = useState('1m');
  const [emaFast,   setEmaFast]   = useState('9');
  const [emaSlow,   setEmaSlow]   = useState('21');
  const [name,      setName]      = useState('');
  const [errors,    setErrors]    = useState<Record<string, string>>({});
  const [loading,   setLoading]   = useState(false);
  const [apiError,  setApiError]  = useState('');

  // Sync fields when modal opens (create → defaults; edit → existing values)
  useEffect(() => {
    if (open) {
      setSymbol(initialData?.symbol       ?? 'BTCUSDT');
      setTimeframe(initialData?.timeframe ?? '1m');
      setEmaFast(String(initialData?.emaFast  ?? 9));
      setEmaSlow(String(initialData?.emaSlow  ?? 21));
      setName(initialData?.name ?? '');
      setErrors({});
      setApiError('');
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

  const handleSubmit = async () => {
    const errs = validate();
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }
    setErrors({});
    setApiError('');
    setLoading(true);

    const resolvedName = name.trim() || `${symbol.replace('USDT', '')} ${timeframe}`;
    const fast = parseInt(emaFast, 10);
    const slow = parseInt(emaSlow, 10);

    try {
      if (isEdit && initialData) {
        // Edit: update name only via PATCH (symbol/timeframe/EMA are immutable for now)
        await updateScreener(initialData.id, { name: resolvedName });
        onUpdated({ ...initialData, name: resolvedName });
      } else {
        // Create: call real API
        const created = await createScreener({ name: resolvedName, symbol, timeframe, emaFast: fast, emaSlow: slow });
        onCreated({
          id:           created.id,
          name:         created.name,
          symbol:       created.symbol,
          timeframe:    created.timeframe,
          emaFast:      created.emaFast,
          emaSlow:      created.emaSlow,
          status:       created.enabled ? 'active' : 'paused',
          lastSignal:   null,
          lastSignalAt: null,
          owner:        'me',
        });
      }
      onClose();
    } catch (err: unknown) {
      setApiError(err instanceof Error ? err.message : 'Failed to save screener');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit Screener' : 'New Screener'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={loading}>Cancel</Button>
          <Button onClick={() => void handleSubmit()} loading={loading}>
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
          disabled={isEdit}
        >
          {ASSETS.map((a) => (
            <option key={a.value} value={a.value}>{a.label}</option>
          ))}
        </Select>

        <Select
          label="Timeframe"
          value={timeframe}
          onChange={(e) => setTimeframe(e.target.value)}
          disabled={isEdit}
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
            disabled={isEdit}
          />
          <Input
            label="EMA Slow"
            type="number"
            value={emaSlow}
            onChange={(e) => setEmaSlow(e.target.value)}
            error={errors.emaSlow}
            min={2}
            disabled={isEdit}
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

        {apiError && (
          <div className="bg-red-900/20 border border-red-800/40 rounded-lg px-3 py-2 text-sm text-red-400">
            {apiError}
          </div>
        )}
      </div>
    </Modal>
  );
}
