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
      {actions && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {actions}
        </div>
      )}
    </header>
  );
}
