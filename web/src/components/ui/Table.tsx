import React from 'react';

interface TableProps {
  children: React.ReactNode;
  className?: string;
}

export function Table({ children, className = '' }: TableProps) {
  return (
    <div className="overflow-x-auto">
      <table className={['w-full text-sm', className].join(' ')}>
        {children}
      </table>
    </div>
  );
}

export function TableHead({ children }: { children: React.ReactNode }) {
  return (
    <thead>
      <tr className="border-b border-[var(--border)]">
        {children}
      </tr>
    </thead>
  );
}

export function Th({ children, className = '' }: { children?: React.ReactNode; className?: string }) {
  return (
    <th className={['px-4 py-3 text-left text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide', className].join(' ')}>
      {children}
    </th>
  );
}

export function TableBody({ children }: { children: React.ReactNode }) {
  return <tbody>{children}</tbody>;
}

export function Tr({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <tr className={['border-b border-[var(--border)] hover:bg-[var(--surface-2)] transition-colors', className].join(' ')}>
      {children}
    </tr>
  );
}

export function Td({ children, className = '', colSpan }: { children?: React.ReactNode; className?: string; colSpan?: number }) {
  return (
    <td colSpan={colSpan} className={['px-4 py-3 text-[var(--text)]', className].join(' ')}>
      {children}
    </td>
  );
}
