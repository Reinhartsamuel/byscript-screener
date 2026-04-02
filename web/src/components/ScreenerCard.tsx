import React from 'react';
import { Card } from './ui/Card';
import { Badge, StatusDot } from './ui/Badge';
import type { MockScreener } from '@/lib/mock';

interface ScreenerCardProps {
  screener: MockScreener;
}

function formatTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('en-US', {
    month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
    hour12: false,
  });
}

const SYMBOL_COLORS: Record<string, string> = {
  BTCUSDT: 'text-amber-400',
  ETHUSDT: 'text-sky-400',
  SOLUSDT: 'text-purple-400',
};

export function ScreenerCard({ screener }: ScreenerCardProps) {
  const symbolColor = SYMBOL_COLORS[screener.symbol] ?? 'text-[var(--text)]';
  const isActive    = screener.status === 'active';

  return (
    <Card>
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className={['text-sm font-bold', symbolColor].join(' ')}>
              {screener.symbol.replace('USDT', '')}
            </span>
            <span className="text-xs bg-[var(--surface-2)] border border-[var(--border-light)] text-[var(--text-muted)] px-1.5 py-0.5 rounded-md font-mono">
              {screener.timeframe}
            </span>
          </div>
          <p className="text-xs text-[var(--text-muted)]">{screener.name}</p>
        </div>
        <div className="flex items-center gap-2">
          <StatusDot active={isActive} />
          <Badge variant={isActive ? 'success' : 'neutral'}>
            {isActive ? 'Active' : 'Paused'}
          </Badge>
        </div>
      </div>

      {/* EMA info */}
      <div className="flex items-center gap-3 mb-4">
        <div className="flex items-center gap-1.5 text-xs">
          <span className="text-[var(--text-muted)]">EMA</span>
          <span className="text-indigo-400 font-mono font-medium">{screener.emaFast}</span>
          <span className="text-[var(--text-faint)]">/</span>
          <span className="text-indigo-300 font-mono font-medium">{screener.emaSlow}</span>
        </div>
      </div>

      {/* Divider */}
      <div className="border-t border-[var(--border)] mb-3" />

      {/* Last signal */}
      <div className="flex items-center justify-between">
        <div>
          {screener.lastSignal ? (
            <Badge variant={screener.lastSignal === 'bullish_cross' ? 'success' : 'danger'}>
              {screener.lastSignal === 'bullish_cross' ? '▲ Bullish' : '▼ Bearish'}
            </Badge>
          ) : (
            <span className="text-xs text-[var(--text-muted)]">No signal yet</span>
          )}
        </div>
        <span className="text-[10px] text-[var(--text-muted)]">
          {formatTime(screener.lastSignalAt)}
        </span>
      </div>
    </Card>
  );
}
