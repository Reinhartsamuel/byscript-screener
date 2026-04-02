'use client';

import React from 'react';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export function Input({ label, error, hint, className = '', id, ...props }: InputProps) {
  const inputId = id ?? label?.toLowerCase().replace(/\s+/g, '-');
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-sm font-medium text-[var(--text)]">
          {label}
        </label>
      )}
      <input
        id={inputId}
        className={[
          'w-full px-3 py-2 rounded-lg text-sm',
          'bg-[var(--surface-2)] border text-[var(--text)]',
          'placeholder:text-[var(--text-muted)]',
          'transition-colors',
          error
            ? 'border-red-500 focus:border-red-400 outline-none'
            : 'border-[var(--border-light)] focus:border-indigo-500 outline-none',
          className,
        ].join(' ')}
        {...props}
      />
      {error && <p className="text-xs text-red-400">{error}</p>}
      {hint && !error && <p className="text-xs text-[var(--text-muted)]">{hint}</p>}
    </div>
  );
}

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  children: React.ReactNode;
}

export function Select({ label, error, children, className = '', id, ...props }: SelectProps) {
  const selectId = id ?? label?.toLowerCase().replace(/\s+/g, '-');
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={selectId} className="text-sm font-medium text-[var(--text)]">
          {label}
        </label>
      )}
      <select
        id={selectId}
        className={[
          'w-full px-3 py-2 rounded-lg text-sm',
          'bg-[var(--surface-2)] border text-[var(--text)]',
          'transition-colors cursor-pointer',
          error
            ? 'border-red-500 focus:border-red-400 outline-none'
            : 'border-[var(--border-light)] focus:border-indigo-500 outline-none',
          className,
        ].join(' ')}
        {...props}
      >
        {children}
      </select>
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}
