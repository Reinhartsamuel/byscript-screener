import React from 'react';

interface CardProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}

export function Card({ children, className = '', onClick }: CardProps) {
  return (
    <div
      onClick={onClick}
      className={[
        'bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5',
        onClick ? 'cursor-pointer hover:border-[var(--border-light)] transition-colors' : '',
        className,
      ].join(' ')}
    >
      {children}
    </div>
  );
}

export function CardHeader({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={['flex items-center justify-between mb-4', className].join(' ')}>
      {children}
    </div>
  );
}

export function CardTitle({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <h3 className={['text-sm font-medium text-[var(--text-muted)] uppercase tracking-wide', className].join(' ')}>
      {children}
    </h3>
  );
}
