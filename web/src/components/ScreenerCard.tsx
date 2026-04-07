'use client';

import React, { useRef, useState, useEffect } from 'react';
import type { Screener } from '@/lib/api';

const ASSET_COLOR: Record<string, string> = {
  BTCUSDT: '#f7931a',
  ETHUSDT: '#627eea',
  SOLUSDT: '#9945ff',
};

type Operand = { indicator?: string; output?: string; value?: number; ohlcv?: string };

function abbrIndicator(key: string): string {
  const [type, paramsStr] = key.split(':');
  const params = Object.fromEntries(
    (paramsStr ?? '').split(',').filter(Boolean).map((p) => p.split('=') as [string, string])
  );
  const t = (type ?? '').toLowerCase();
  const length = params['length'] ?? params['periodK'] ?? params['fast'] ?? '';
  switch (t) {
    case 'ema':        return `EMA(${length})`;
    case 'sma':        return `SMA(${length})`;
    case 'rsi':        return `RSI(${length})`;
    case 'atr':        return `ATR(${length})`;
    case 'macd':       return `MACD(${params['fast'] ?? 12})`;
    case 'bb':         return `BB(${length})`;
    case 'stochastic': return `Stoch(${length})`;
    default:           return (type ?? '').toUpperCase();
  }
}

function abbrOperator(condType: string): string {
  switch (condType) {
    case 'cross_above':
    case 'above_indicator':
    case 'above_level':  return 'cross.o';
    case 'cross_below':
    case 'below_indicator':
    case 'below_level':  return 'cross.u';
    case 'gt':           return '>';
    case 'gte':          return '>=';
    case 'lt':           return '<';
    case 'lte':          return '<=';
    case 'equal':        return '==';
    default:             return condType;
  }
}

function abbrOperand(op: Operand): string {
  if (op.ohlcv)               return op.ohlcv.charAt(0).toUpperCase() + op.ohlcv.slice(1);
  if (op.value !== undefined)  return String(op.value);
  if (op.indicator)            return abbrIndicator(op.indicator);
  return '?';
}

interface ActionMenuProps {
  screener:    Screener;
  onEdit:      (s: Screener) => void;
  onToggle:    (id: number) => void;
  onDuplicate: (id: number) => void;
  onDelete:    (id: number) => void;
}

function ActionMenu({ screener, onEdit, onToggle, onDuplicate, onDelete }: ActionMenuProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const MenuItem = ({
    label, onClick, danger = false, icon,
  }: { label: string; onClick: () => void; danger?: boolean; icon: React.ReactNode }) => (
    <button
      onClick={() => { setOpen(false); onClick(); }}
      style={{
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '8px 12px',
        fontSize: '12px',
        color: danger ? '#f85149' : '#e6edf3',
        background: 'transparent',
        border: 'none',
        cursor: 'pointer',
        textAlign: 'left',
      }}
      onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = danger ? 'rgba(248,81,73,0.1)' : '#1c2128'; }}
      onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'transparent'; }}
    >
      <span style={{ color: danger ? '#f85149' : '#7d8590', display: 'flex' }}>{icon}</span>
      {label}
    </button>
  );

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}
        style={{
          width: '24px', height: '24px',
          display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center',
          gap: '3px', background: 'transparent', border: 'none',
          cursor: 'pointer', color: '#7d8590',
        }}
        onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#e6edf3'; }}
        onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#7d8590'; }}
      >
        {[0, 1, 2].map((i) => (
          <span key={i} style={{ width: '3px', height: '3px', borderRadius: '50%', background: 'currentColor', display: 'block' }} />
        ))}
      </button>

      {open && (
        <div style={{
          position: 'absolute', right: 0, bottom: '28px', zIndex: 50,
          width: '160px', background: '#161b22',
          border: '1px solid #21262d', borderRadius: '8px',
          boxShadow: '0 8px 24px rgba(0,0,0,0.5)', overflow: 'hidden', padding: '4px 0',
        }}>
          <MenuItem label="Edit" onClick={() => onEdit(screener)} icon={
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          }/>
          <MenuItem label="Duplicate" onClick={() => onDuplicate(screener.id)} icon={
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="9" y="9" width="13" height="13" rx="2"/>
              <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" strokeLinecap="round"/>
            </svg>
          }/>
          <MenuItem
            label={screener.enabled ? 'Pause' : 'Resume'}
            onClick={() => onToggle(screener.id)}
            icon={screener.enabled ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polygon points="5 3 19 12 5 21 5 3"/>
              </svg>
            )}
          />
          <div style={{ borderTop: '1px solid #21262d', margin: '4px 0' }} />
          <MenuItem label="Delete" onClick={() => onDelete(screener.id)} danger icon={
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="3 6 5 6 21 6" strokeLinecap="round"/>
              <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" strokeLinecap="round" strokeLinejoin="round"/>
              <path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2" strokeLinecap="round"/>
            </svg>
          }/>
        </div>
      )}
    </div>
  );
}

interface ScreenerCardProps {
  screener:       Screener;
  onEdit:         (s: Screener) => void;
  onToggle:       (id: number) => void;
  onDuplicate:    (id: number) => void;
  onDelete:       (id: number) => void;
  onToggleAlerts: (id: number, enabled: boolean) => void;
  onClick:        (s: Screener) => void;
}

export function ScreenerCard({
  screener, onEdit, onToggle, onDuplicate, onDelete, onToggleAlerts, onClick,
}: ScreenerCardProps) {
  const color    = ASSET_COLOR[screener.symbol] ?? '#00e5c3';
  const ticker   = screener.symbol.replace('USDT', '');
  const alertsOn = screener.notificationsEnabled !== false;
  const visibleConds = screener.conditions.slice(0, 2);
  const extraCount   = screener.conditions.length - 2;
  const logicBgColor = color + '1e'; // ~12% opacity

  return (
    <div
      onClick={() => onClick(screener)}
      style={{
        height: '180px',
        display: 'flex',
        flexDirection: 'column',
        background: '#161b22',
        border: '1px solid #21262d',
        borderLeft: `3px solid ${color}`,
        borderRadius: '8px',
        overflow: 'hidden',
        cursor: 'pointer',
        boxShadow: '0 2px 4px rgba(0,0,0,0.5), 0 6px 16px rgba(0,0,0,0.35)',
        transition: 'box-shadow 0.15s ease',
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLDivElement).style.boxShadow = '0 4px 8px rgba(0,0,0,0.6), 0 12px 28px rgba(0,0,0,0.45)';
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLDivElement).style.boxShadow = '0 2px 4px rgba(0,0,0,0.5), 0 6px 16px rgba(0,0,0,0.35)';
      }}
    >
      {/* ── Body ── */}
      <div style={{
        flex: 1, display: 'flex', flexDirection: 'column',
        padding: '12px 14px 8px 14px', gap: '6px',
        overflow: 'hidden', minHeight: 0,
      }}>
        {/* Screener name */}
        <p style={{
          fontSize: '14px', fontWeight: 600, color: '#e6edf3',
          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
          lineHeight: '1.3', flexShrink: 0,
        }}>
          {screener.name || `${ticker} ${screener.timeframe}`}
        </p>

        {/* Ticker + timeframe */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
          <span style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.05em', color }}>
            {ticker}/USDT
          </span>
          <span style={{
            fontFamily: 'monospace', fontSize: '10px', color: '#7d8590',
            background: '#0d1117', border: '1px solid #21262d',
            padding: '1px 5px', borderRadius: '3px',
          }}>
            {screener.timeframe}
          </span>
        </div>

        {/* Conditions */}
        <div style={{
          flex: 1, display: 'flex', flexDirection: 'column',
          gap: '4px', justifyContent: 'center',
          overflow: 'hidden', minHeight: 0,
        }}>
          {visibleConds.map((cond, i) => (
            <div key={cond.id} style={{
              display: 'flex', alignItems: 'center', gap: '4px',
              fontFamily: 'monospace', fontSize: '11px', color: '#7d8590',
              overflow: 'hidden', flexShrink: 0,
            }}>
              {i > 0 && (
                <span style={{
                  fontSize: '9px', fontWeight: 700,
                  letterSpacing: '0.06em',
                  padding: '1px 4px', borderRadius: '3px',
                  color, background: logicBgColor, flexShrink: 0,
                }}>
                  {cond.logic_operator}
                </span>
              )}
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {abbrOperand(cond.left_operand as Operand)}
                {' '}
                <span style={{ color: '#00e5c3', fontWeight: 600 }}>
                  {abbrOperator(cond.condition_type)}
                </span>
                {' '}
                {abbrOperand(cond.right_operand as Operand)}
              </span>
            </div>
          ))}
          {extraCount > 0 && (
            <p style={{ fontFamily: 'monospace', fontSize: '10px', color: '#3d444d', flexShrink: 0 }}>
              +{extraCount} more condition{extraCount > 1 ? 's' : ''}
            </p>
          )}
        </div>
      </div>

      {/* ── Footer ── */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '7px 14px', borderTop: '1px solid #21262d', flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
          <span style={{
            fontFamily: 'monospace', fontSize: '10px', fontWeight: 700,
            letterSpacing: '0.12em', textTransform: 'uppercase', color: '#7d8590',
          }}>
            Alerts
          </span>
          <button
            onClick={() => onToggleAlerts(screener.id, !alertsOn)}
            style={{
              position: 'relative', width: '28px', height: '15px',
              borderRadius: '99px', background: alertsOn ? '#00e5c3' : '#30363d',
              border: 'none', cursor: 'pointer', transition: 'background 0.2s', flexShrink: 0,
            }}
          >
            <span style={{
              position: 'absolute', top: '2px',
              [alertsOn ? 'right' : 'left']: '2px',
              width: '11px', height: '11px',
              borderRadius: '50%', background: '#fff',
              transition: 'left 0.2s, right 0.2s', display: 'block',
            }} />
          </button>
        </div>

        <ActionMenu
          screener={screener}
          onEdit={onEdit}
          onToggle={onToggle}
          onDuplicate={onDuplicate}
          onDelete={onDelete}
        />
      </div>
    </div>
  );
}
