'use client';

import React, { useState } from 'react';
import type { ActiveIndicators, IndicatorConfig } from '@/lib/indicators';
import { EMA_COLORS, EMA_PRESETS } from '@/lib/indicators';

interface Props {
  indicators: ActiveIndicators;
  onChange:   (v: ActiveIndicators) => void;
}

export function IndicatorPanel({ indicators, onChange }: Props) {
  const [emaPeriodInput, setEmaPeriodInput] = useState('');
  const [rsiPeriod, setRsiPeriod] = useState(14);
  const [bbPeriod,  setBbPeriod]  = useState(20);
  const [bbStdDev,  setBbStdDev]  = useState(2);

  const emaConfigs = indicators.filter(
    (i): i is Extract<IndicatorConfig, { type: 'ema' }> => i.type === 'ema',
  );
  const hasVolume = indicators.some((i) => i.type === 'volume');
  const rsiConfig = indicators.find(
    (i): i is Extract<IndicatorConfig, { type: 'rsi' }> => i.type === 'rsi',
  );
  const bbConfig = indicators.find(
    (i): i is Extract<IndicatorConfig, { type: 'bb' }> => i.type === 'bb',
  );

  function addEma(period: number) {
    if (emaConfigs.length >= 4) return;
    if (emaConfigs.some((e) => e.period === period)) return;
    const color = EMA_COLORS[emaConfigs.length] ?? EMA_COLORS[0]!;
    onChange([...indicators, { type: 'ema', id: `ema-${period}-${Date.now()}`, period, color }]);
  }

  function removeEma(id: string) {
    onChange(indicators.filter((i) => !(i.type === 'ema' && i.id === id)));
  }

  function toggleVolume() {
    hasVolume
      ? onChange(indicators.filter((i) => i.type !== 'volume'))
      : onChange([...indicators, { type: 'volume' }]);
  }

  function toggleRsi() {
    rsiConfig
      ? onChange(indicators.filter((i) => i.type !== 'rsi'))
      : onChange([...indicators, { type: 'rsi', period: rsiPeriod }]);
  }

  function toggleBb() {
    bbConfig
      ? onChange(indicators.filter((i) => i.type !== 'bb'))
      : onChange([...indicators, { type: 'bb', period: bbPeriod, stdDev: bbStdDev }]);
  }

  return (
    <div className="absolute right-0 top-full mt-1 z-50 w-72 bg-[var(--surface)] border border-[var(--border)] rounded-xl shadow-2xl p-4 space-y-4">

      {/* ── EMA ──────────────────────────────────────────────────────────── */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-[var(--text)]">EMA</span>
          <span className="text-[10px] text-[var(--text-muted)]">{emaConfigs.length}/4</span>
        </div>

        <div className="flex gap-1.5 flex-wrap mb-2">
          {EMA_PRESETS.map((p) => (
            <button
              key={p}
              onClick={() => addEma(p)}
              disabled={emaConfigs.length >= 4 || emaConfigs.some((e) => e.period === p)}
              className="px-2.5 py-1 text-xs rounded bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-indigo-500 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              {p}
            </button>
          ))}
          <div className="flex gap-1 flex-1 min-w-0">
            <input
              type="number"
              min={2}
              max={500}
              placeholder="Custom"
              value={emaPeriodInput}
              onChange={(e) => setEmaPeriodInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const p = parseInt(emaPeriodInput, 10);
                  if (p >= 2 && p <= 500) { addEma(p); setEmaPeriodInput(''); }
                }
              }}
              className="flex-1 min-w-0 px-2 py-1 text-xs rounded bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-indigo-500"
            />
            <button
              onClick={() => {
                const p = parseInt(emaPeriodInput, 10);
                if (p >= 2 && p <= 500) { addEma(p); setEmaPeriodInput(''); }
              }}
              disabled={!emaPeriodInput || emaConfigs.length >= 4}
              className="px-2 py-1 text-xs rounded bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              Add
            </button>
          </div>
        </div>

        {emaConfigs.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {emaConfigs.map((e) => (
              <span
                key={e.id}
                className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] bg-[var(--surface-2)] border border-[var(--border)]"
              >
                <span className="w-2 h-2 rounded-full shrink-0" style={{ background: e.color }} />
                EMA {e.period}
                <button
                  onClick={() => removeEma(e.id)}
                  className="ml-0.5 text-[var(--text-muted)] hover:text-red-400 leading-none"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="border-t border-[var(--border)]" />

      {/* ── Volume ───────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-[var(--text)]">Volume bars</span>
        <Toggle active={hasVolume} onClick={toggleVolume} />
      </div>

      <div className="border-t border-[var(--border)]" />

      {/* ── RSI ──────────────────────────────────────────────────────────── */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-[var(--text)]">RSI</span>
          <Toggle active={!!rsiConfig} onClick={toggleRsi} />
        </div>
        <div className="flex items-center gap-2">
          <label className="text-[10px] text-[var(--text-muted)]">Period</label>
          <input
            type="number"
            min={2}
            max={100}
            value={rsiPeriod}
            onChange={(e) => {
              const v = parseInt(e.target.value, 10);
              if (v >= 2 && v <= 100) setRsiPeriod(v);
            }}
            className="w-16 px-2 py-0.5 text-xs rounded bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] focus:outline-none focus:border-indigo-500"
          />
        </div>
      </div>

      <div className="border-t border-[var(--border)]" />

      {/* ── Bollinger Bands ──────────────────────────────────────────────── */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-[var(--text)]">Bollinger Bands</span>
          <Toggle active={!!bbConfig} onClick={toggleBb} />
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5">
            <label className="text-[10px] text-[var(--text-muted)]">Period</label>
            <input
              type="number"
              min={2}
              max={200}
              value={bbPeriod}
              onChange={(e) => {
                const v = parseInt(e.target.value, 10);
                if (v >= 2 && v <= 200) setBbPeriod(v);
              }}
              className="w-14 px-2 py-0.5 text-xs rounded bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <label className="text-[10px] text-[var(--text-muted)]">StdDev</label>
            <input
              type="number"
              min={0.5}
              max={5}
              step={0.5}
              value={bbStdDev}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (v >= 0.5 && v <= 5) setBbStdDev(v);
              }}
              className="w-14 px-2 py-0.5 text-xs rounded bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>
      </div>

    </div>
  );
}

function Toggle({ active, onClick }: { active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`relative w-8 h-4 rounded-full transition-colors shrink-0 ${
        active ? 'bg-indigo-600' : 'bg-[var(--surface-2)] border border-[var(--border)]'
      }`}
    >
      <span
        className={`absolute top-0.5 w-3 h-3 rounded-full bg-white shadow transition-transform ${
          active ? 'translate-x-4' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}
