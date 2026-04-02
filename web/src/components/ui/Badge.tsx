import React from 'react';

type BadgeVariant = 'success' | 'danger' | 'warning' | 'info' | 'neutral' | 'admin' | 'user';

interface BadgeProps {
  variant?: BadgeVariant;
  children: React.ReactNode;
  className?: string;
}

const variantClasses: Record<BadgeVariant, string> = {
  success: 'bg-emerald-900/40 text-emerald-400 border border-emerald-800/40',
  danger:  'bg-red-900/40 text-red-400 border border-red-800/40',
  warning: 'bg-amber-900/40 text-amber-400 border border-amber-800/40',
  info:    'bg-indigo-900/40 text-indigo-400 border border-indigo-800/40',
  neutral: 'bg-slate-800/60 text-slate-400 border border-slate-700/40',
  admin:   'bg-purple-900/40 text-purple-400 border border-purple-800/40',
  user:    'bg-sky-900/40 text-sky-400 border border-sky-800/40',
};

export function Badge({ variant = 'neutral', children, className = '' }: BadgeProps) {
  return (
    <span
      className={[
        'inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium',
        variantClasses[variant],
        className,
      ].join(' ')}
    >
      {children}
    </span>
  );
}

export function StatusDot({ active }: { active: boolean }) {
  return (
    <span className="relative flex h-2 w-2">
      {active && (
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-50" />
      )}
      <span
        className={[
          'relative inline-flex rounded-full h-2 w-2',
          active ? 'bg-emerald-400' : 'bg-slate-600',
        ].join(' ')}
      />
    </span>
  );
}
