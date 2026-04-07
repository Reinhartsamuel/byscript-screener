import React from 'react';

interface TopbarProps {
  title:     string;
  subtitle?: string;
  actions?:  React.ReactNode;
}

export function Topbar({ title, subtitle, actions }: TopbarProps) {
  return (
    <header style={{
      height: '52px',
      padding: '0 20px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderBottom: '1px solid #21262d',
      background: '#161b22',
      flexShrink: 0,
    }}>
      <div>
        <h1 style={{
          fontSize: '18px',
          fontWeight: 600,
          color: '#e6edf3',
          letterSpacing: '-0.01em',
          lineHeight: 1.2,
        }}>
          {title}
        </h1>
        {subtitle && (
          <p style={{ fontSize: '11px', color: '#7d8590', marginTop: '1px', fontFamily: 'monospace' }}>
            {subtitle}
          </p>
        )}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        {/* Bell icon — always shown */}
        <button style={{
          width: '34px', height: '34px', borderRadius: '6px',
          border: '1px solid #21262d', background: 'transparent',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: '#7d8590', cursor: 'pointer', flexShrink: 0,
        }}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M13.73 21a2 2 0 01-3.46 0" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </button>
        {actions}
      </div>
    </header>
  );
}
