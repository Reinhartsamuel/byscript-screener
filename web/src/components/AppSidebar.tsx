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
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    label: 'Chart',
    href:  '/app/chart',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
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
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" />
      </svg>
    ),
  },
  {
    label: 'Learn',
    href:  'https://docs.byscript.app',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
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
    <aside style={{
      width:      collapsed ? '52px' : '220px',
      flexShrink: 0,
      height:     '100%',
      display:    'flex',
      flexDirection: 'column',
      background: 'var(--surface)',
      borderRight: '1px solid var(--border)',
      transition: 'width 0.2s',
      overflow:   'hidden',
    }}>

      {/* ── Logo / Title ────────────────────────────────────────────── */}
      <div style={{
        display:     'flex',
        alignItems:  'center',
        justifyContent: collapsed ? 'center' : 'flex-start',
        padding:     collapsed ? '18px 0' : '20px 18px 18px',
        borderBottom: '1px solid var(--border)',
        flexShrink:  0,
      }}>
        {collapsed ? (
          <div style={{
            width: '36px', height: '36px',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            flexShrink: 0, background: 'var(--accent)',
          }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--bg)" strokeWidth="2.5">
              <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: '11px' }}>
            <div style={{
              width: '36px', height: '36px',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0, background: 'var(--accent)',
            }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--bg)" strokeWidth="2.5">
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div>
              <p style={{
                fontFamily:    'monospace',
                fontSize:      '14px',
                fontWeight:    700,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                color:         'var(--text)',
                lineHeight:    1.2,
              }}>BYSCRIPT</p>
              <p style={{
                fontFamily:    'monospace',
                fontSize:      '10px',
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color:         'var(--text-muted)',
                marginTop:     '2px',
              }}>SCREENER</p>
            </div>
          </div>
        )}
      </div>

      {/* ── Nav ─────────────────────────────────────────────────────── */}
      <nav style={{
        padding:       '14px 10px 10px',
        flex:          1,
        display:       'flex',
        flexDirection: 'column',
        gap:           '2px',
      }}>
        {NAV_ITEMS.map((item) => {
          const active =
            pathname === item.href ||
            (!item.external && item.href !== '/app/screener' && pathname.startsWith(item.href));

          return (
            <React.Fragment key={item.href}>
              {item.dividerBefore && (
                <div style={{
                  height:     '1px',
                  background: 'var(--border)',
                  margin:     '8px 2px',
                }} />
              )}
              <Link
                href={item.href}
                target={item.external ? '_blank' : undefined}
                rel={item.external ? 'noopener noreferrer' : undefined}
                title={collapsed ? item.label : undefined}
                style={{
                  display:        'flex',
                  alignItems:     'center',
                  justifyContent: collapsed ? 'center' : 'flex-start',
                  gap:            '10px',
                  padding:        active && !collapsed
                    ? '9px 12px 9px 10px'
                    : '9px 12px',
                  borderRadius:   '7px',
                  fontSize:       '13px',
                  fontWeight:     active ? 500 : 400,
                  textDecoration: 'none',
                  transition:     'background 0.12s, color 0.12s',
                  borderLeft:     active && !collapsed ? '2px solid #00e5c3' : '2px solid transparent',
                  background:     active ? 'rgba(0,229,195,0.09)' : 'transparent',
                  color:          active ? '#00e5c3' : '#7d8590',
                  whiteSpace:     'nowrap',
                  overflow:       'hidden',
                }}
                onMouseEnter={(e) => {
                  if (!active) {
                    (e.currentTarget as HTMLAnchorElement).style.background = '#1c2128';
                    (e.currentTarget as HTMLAnchorElement).style.color = '#c9d1d9';
                  }
                }}
                onMouseLeave={(e) => {
                  if (!active) {
                    (e.currentTarget as HTMLAnchorElement).style.background = 'transparent';
                    (e.currentTarget as HTMLAnchorElement).style.color = '#7d8590';
                  }
                }}
              >
                <span style={{ color: active ? '#00e5c3' : '#7d8590', flexShrink: 0, display: 'flex' }}>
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
            marginTop:      'auto',
            width:          '100%',
            display:        'flex',
            alignItems:     'center',
            justifyContent: collapsed ? 'center' : 'flex-start',
            gap:            '8px',
            padding:        '9px 12px',
            background:     'transparent',
            border:         'none',
            borderRadius:   '6px',
            color:          '#484f58',
            cursor:         'pointer',
          }}
          onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#7d8590'; }}
          onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#484f58'; }}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <svg
            width="16" height="16" viewBox="0 0 24 24"
            fill="none" stroke="currentColor" strokeWidth="2"
            style={{ transform: collapsed ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s', flexShrink: 0 }}
          >
            <polyline points="15 18 9 12 15 6" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          {!collapsed && (
            <span style={{ fontSize: '12px', color: '#484f58', letterSpacing: '0.04em' }}>
              Collapse
            </span>
          )}
        </button>
      </nav>

      {/* ── Footer (user info + logout) ──────────────────────────────── */}
      <div style={{
        padding:    '14px 14px 16px',
        borderTop:  '1px solid var(--border)',
        flexShrink: 0,
        display:    'flex',
        flexDirection: 'column',
        alignItems: collapsed ? 'center' : 'stretch',
      }}>
        {collapsed ? (
          <div style={{
            width: '30px', height: '30px', borderRadius: '50%',
            background: 'var(--accent-dim)',
            border: '1px solid rgba(0,229,195,0.3)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            flexShrink: 0,
          }}>
            <span style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 700, color: 'var(--accent)' }}>
              {user?.name?.charAt(0).toUpperCase()}
            </span>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div style={{
                width: '30px', height: '30px', borderRadius: '50%',
                background: 'var(--accent-dim)',
                border: '1px solid rgba(0,229,195,0.3)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                flexShrink: 0,
              }}>
                <span style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 700, color: 'var(--accent)' }}>
                  {user?.name?.charAt(0).toUpperCase()}
                </span>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {user?.name}
                </p>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {user?.email}
                </p>
              </div>
              <button
                onClick={handleLogout}
                title="Sign out"
                style={{
                  background: 'transparent', border: 'none', cursor: 'pointer',
                  color: 'var(--text-muted)', padding: '4px', borderRadius: '4px',
                  display: 'flex', alignItems: 'center', flexShrink: 0,
                }}
                onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.color = 'var(--danger)'; }}
                onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.color = 'var(--text-muted)'; }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
            <p style={{
              fontFamily:    'monospace',
              fontSize:      '10px',
              color:         'var(--text-faint)',
              letterSpacing: '0.1em',
              marginTop:     '8px',
            }}>
              v1.0.0 — BETA
            </p>
          </>
        )}
      </div>
    </aside>
  );
}
