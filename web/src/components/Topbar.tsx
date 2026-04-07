import React from 'react';

interface TopbarProps {
  title:     string;
  subtitle?: string;
  actions?:  React.ReactNode;
}

export function Topbar({ title, subtitle, actions }: TopbarProps) {
  return (
    <header className="h-16 px-6 flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface)]/60 backdrop-blur-sm shrink-0">
      <div>
        <div className="flex items-center gap-2">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
          <h1 className="font-mono text-xs font-bold tracking-widest uppercase text-[var(--text)]">
            {title}
          </h1>
        </div>
        {subtitle && (
          <p className="font-mono text-[10px] text-[var(--text-muted)] tracking-wide mt-0.5 ml-3.5">
            {subtitle}
          </p>
        )}
      </div>
      {actions && <div className="flex items-center gap-3">{actions}</div>}
    </header>
  );
}
