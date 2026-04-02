'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import React from 'react';

export interface NavItem {
  label: string;
  href: string;
  icon: React.ReactNode;
}

interface SidebarProps {
  title: string;
  subtitle?: string;
  navItems: NavItem[];
  footer?: React.ReactNode;
}

export function Sidebar({ title, subtitle, navItems, footer }: SidebarProps) {
  const pathname = usePathname();

  return (
    <aside className="w-60 shrink-0 h-full flex flex-col bg-[var(--surface)] border-r border-[var(--border)]">
      {/* Logo / Title */}
      <div className="px-5 h-16 flex items-center border-b border-[var(--border)] shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center shrink-0 shadow-[0_2px_8px_rgba(99,102,241,0.4)]">
            <svg className="w-4 h-4 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div>
            <p className="text-sm font-semibold text-[var(--text)] leading-tight tracking-tight">{title}</p>
            {subtitle && <p className="text-[10px] text-[var(--text-muted)] leading-tight mt-0.5">{subtitle}</p>}
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        {navItems.map((item) => {
          const isActive = pathname === item.href || (item.href !== '/admin' && item.href !== '/app/screener' && pathname.startsWith(item.href));
          const exactActive = pathname === item.href;
          const active = isActive || exactActive;

          return (
            <Link
              key={item.href}
              href={item.href}
              className={[
                'flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-all duration-150',
                active
                  ? 'bg-indigo-600/15 text-indigo-300 font-medium border-l-2 border-indigo-500 pl-[10px]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] border-l-2 border-transparent pl-[10px]',
              ].join(' ')}
            >
              <span className={active ? 'text-indigo-400' : 'text-[var(--text-muted)]'}>{item.icon}</span>
              {item.label}
            </Link>
          );
        })}
      </nav>

      {/* Footer slot */}
      {footer && (
        <div className="px-3 py-4 border-t border-[var(--border)]">
          {footer}
        </div>
      )}
    </aside>
  );
}
