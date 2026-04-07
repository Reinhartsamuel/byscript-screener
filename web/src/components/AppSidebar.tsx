'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { useRouter } from 'next/navigation';

// ─── Nav items ────────────────────────────────────────────────────────────────

interface NavItem {
  label:          string;
  href:           string;
  icon:           React.ReactNode;
  dividerBefore?: boolean;
  external?:      boolean;
}

const NAV_ITEMS: NavItem[] = [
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
        <rect x="2" y="7" width="4" height="10" rx="0.5" />
        <rect x="10" y="3" width="4" height="14" rx="0.5" />
        <rect x="18" y="10" width="4" height="7" rx="0.5" />
      </svg>
    ),
  },
  {
    label: 'Settings',
    href:  '/app/settings',
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" />
      </svg>
    ),
  },
  {
    label: 'Learn',
    href:  'https://docs.byscript.app',
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    ),
    dividerBefore: true,
    external: true,
  },
];

// ─── Sidebar ──────────────────────────────────────────────────────────────────

export function AppSidebar() {
  const { user, logout } = useAuth();
  const router           = useRouter();
  const pathname         = usePathname();

  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('sidebar_collapsed') === 'true';
  });

  const handleLogout = () => { logout(); router.push('/login'); };

  const toggleCollapsed = () => {
    setCollapsed((v) => {
      localStorage.setItem('sidebar_collapsed', String(!v));
      return !v;
    });
  };

  return (
    <aside className={`${collapsed ? 'w-12' : 'w-44'} shrink-0 h-full flex flex-col bg-[var(--surface)] border-r border-[var(--border)] transition-all duration-200`}>

      {/* ── Logo / Title ────────────────────────────────────────────── */}
      <div className={`h-16 flex items-center border-b border-[var(--border)] shrink-0 ${collapsed ? 'justify-center px-0' : 'px-5'}`}>
        {collapsed ? (
          <div className="w-8 h-8 flex items-center justify-center shrink-0 bg-[var(--accent)]">
            <svg className="w-4 h-4 text-[var(--bg)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        ) : (
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 flex items-center justify-center shrink-0 bg-[var(--accent)]">
              <svg className="w-4 h-4 text-[var(--bg)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div>
              <p className="font-mono text-xs font-bold tracking-widest uppercase text-[var(--text)]">BYSCRIPT</p>
              <p className="font-mono text-[10px] text-[var(--text-muted)] tracking-wide mt-0.5">SCREENER</p>
            </div>
          </div>
        )}
      </div>

      {/* ── Nav ─────────────────────────────────────────────────────── */}
      <nav
        className={`pt-4 pb-2 space-y-0.5 flex-1 flex flex-col ${collapsed ? 'px-0' : 'px-3'}`}
      >
        {NAV_ITEMS.map((item) => {
          const active =
            pathname === item.href ||
            (!item.external && item.href !== '/app/screener' && pathname.startsWith(item.href));
          return (
            <React.Fragment key={item.href}>
              {item.dividerBefore && (
                <div className="border-t border-[var(--border)] my-1 mx-1" />
              )}
              <Link
                href={item.href}
                target={item.external ? '_blank' : undefined}
                rel={item.external ? 'noopener noreferrer' : undefined}
                className={[
                  'flex items-center py-2 rounded-lg text-sm transition-all duration-150',
                  collapsed
                    ? 'justify-center px-0'
                    : 'gap-3 px-3 border-l-2 pl-[10px]',
                  active
                    ? collapsed
                      ? 'bg-[var(--accent-dim)] text-[var(--accent)]'
                      : 'bg-[var(--accent-dim)] text-[var(--accent)] font-medium border-[var(--accent)]'
                    : collapsed
                      ? 'text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--accent)]'
                      : 'text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--accent)] border-transparent',
                ].join(' ')}
                title={collapsed ? item.label : undefined}
              >
                <span className={active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}>
                  {item.icon}
                </span>
                {!collapsed && item.label}
              </Link>
            </React.Fragment>
          );
        })}

        {/* ── Collapse toggle (pushed to bottom of nav) ─────────────── */}
        <button
          onClick={toggleCollapsed}
          style={{
            marginTop: 'auto',
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: collapsed ? 'center' : 'flex-start',
            gap: '8px',
            padding: '8px 10px',
            background: 'transparent',
            border: 'none',
            borderRadius: '6px',
            color: '#484f58',
            cursor: 'pointer',
          }}
          onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#7d8590'; }}
          onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#484f58'; }}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <svg
            width="14" height="14" viewBox="0 0 24 24"
            fill="none" stroke="currentColor" strokeWidth="2"
            style={{ transform: collapsed ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s', flexShrink: 0 }}
          >
            <polyline points="15 18 9 12 15 6" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          {!collapsed && (
            <span style={{ fontSize: '11px', color: '#484f58', letterSpacing: '0.04em' }}>
              Collapse
            </span>
          )}
        </button>
      </nav>

      {/* ── Footer (user info + logout) ──────────────────────────────── */}
      <div className={`py-4 border-t border-[var(--border)] shrink-0 ${collapsed ? 'px-0 flex flex-col items-center' : 'px-3'}`}>
        {collapsed ? (
          <div className="w-7 h-7 rounded-full bg-[var(--accent-dim)] border border-[var(--accent)]/30 flex items-center justify-center shrink-0">
            <span className="font-mono text-xs font-bold text-[var(--accent)]">
              {user?.name?.charAt(0).toUpperCase()}
            </span>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 px-1">
              <div className="w-7 h-7 rounded-full bg-[var(--accent-dim)] border border-[var(--accent)]/30 flex items-center justify-center shrink-0">
                <span className="font-mono text-xs font-bold text-[var(--accent)]">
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
                className="text-[var(--text-muted)] hover:text-[var(--danger)] transition-colors p-1 rounded"
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
            <p className="font-mono text-[10px] text-[var(--text-faint)] tracking-widest mt-2 px-1">
              v1.0.0 — BETA
            </p>
          </>
        )}
      </div>
    </aside>
  );
}
