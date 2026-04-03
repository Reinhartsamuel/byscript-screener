'use client';

import React from 'react';
import { Sidebar } from './Sidebar';
import { useAuth } from '@/lib/auth';
import { Button } from './ui/Button';
import { useRouter } from 'next/navigation';

const NAV_ITEMS = [
  {
    label: 'Screener',
    href:  '/app/screener',
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    label: 'Chart',
    href:  '/app/chart',
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="2" y="7" width="4" height="10" rx="0.5" /><rect x="10" y="3" width="4" height="14" rx="0.5" /><rect x="18" y="10" width="4" height="7" rx="0.5" />
      </svg>
    ),
  },
  {
    label: 'Settings',
    href:  '/app/settings',
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" />
      </svg>
    ),
  },
];

export function AppSidebar() {
  const { user, logout } = useAuth();
  const router           = useRouter();

  const handleLogout = () => {
    logout();
    router.push('/login');
  };

  const footer = (
    <div className="space-y-3">
      {user?.role === 'admin' && (
        <button
          onClick={() => router.push('/admin')}
          className="flex items-center gap-2 text-xs text-[var(--text-muted)] hover:text-indigo-400 transition-colors w-full px-2 py-1 rounded"
        >
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          </svg>
          Admin Panel
        </button>
      )}
      <div className="flex items-center gap-2 px-1">
        <div className="w-7 h-7 rounded-full bg-indigo-600/30 border border-indigo-500/30 flex items-center justify-center shrink-0">
          <span className="text-xs font-semibold text-indigo-400">
            {user?.name?.charAt(0).toUpperCase()}
          </span>
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium text-[var(--text)] truncate">{user?.name}</p>
          <p className="text-[10px] text-[var(--text-muted)] truncate">{user?.email}</p>
        </div>
        <button
          onClick={handleLogout}
          title="Sign out"
          className="text-[var(--text-muted)] hover:text-red-400 transition-colors p-1 rounded"
        >
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
    </div>
  );

  return (
    <Sidebar
      title="Screener"
      subtitle="EMA Cross Monitor"
      navItems={NAV_ITEMS}
      footer={footer}
    />
  );
}
