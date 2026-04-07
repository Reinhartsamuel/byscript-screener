'use client';

import React, { useState } from 'react';
import { Topbar } from '@/components/Topbar';
import { TelegramConnectionCard } from '@/components/TelegramConnectionCard';
import { useAuth } from '@/lib/auth';

function Toast({ msg, type }: { msg: string; type: 'success' | 'error' }) {
  return (
    <div style={{
      position: 'fixed', bottom: '24px', right: '24px',
      padding: '10px 16px', borderRadius: '8px',
      fontSize: '13px', fontWeight: 500,
      display: 'flex', alignItems: 'center', gap: '8px',
      zIndex: 100, boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
      background: type === 'success' ? 'rgba(63,185,80,0.15)' : 'rgba(248,81,73,0.15)',
      border: `1px solid ${type === 'success' ? 'rgba(63,185,80,0.3)' : 'rgba(248,81,73,0.3)'}`,
      color: type === 'success' ? '#3fb950' : '#f85149',
    }}>
      {type === 'success' ? (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
          <polyline points="20 6 9 17 4 12" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      ) : (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
        </svg>
      )}
      {msg}
    </div>
  );
}

const S = {
  page: {
    padding: '24px',
    maxWidth: '560px',
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '14px',
  },
  section: {
    background: '#161b22',
    border: '1px solid #21262d',
    borderRadius: '10px',
    overflow: 'hidden',
  },
  sectionHeader: {
    padding: '16px 20px 14px',
    borderBottom: '1px solid #21262d',
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: '13px',
    fontWeight: 600,
    color: '#e6edf3',
    marginBottom: '2px',
  },
  sectionSub: {
    fontSize: '11px',
    color: '#7d8590',
  },
  sectionBody: {
    padding: '18px 20px',
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '14px',
  },
  fieldLabel: {
    fontSize: '10px',
    fontWeight: 700,
    letterSpacing: '0.08em',
    textTransform: 'uppercase' as const,
    color: '#7d8590',
    display: 'block',
    marginBottom: '5px',
  },
  fieldInput: {
    width: '100%',
    background: '#0d1117',
    border: '1px solid #21262d',
    borderRadius: '6px',
    padding: '8px 12px',
    fontSize: '13px',
    color: '#e6edf3',
    outline: 'none',
    fontFamily: 'inherit',
    boxSizing: 'border-box' as const,
  },
  fieldHint: {
    fontSize: '10px',
    color: '#484f58',
    marginTop: '4px',
    display: 'block',
  },
  btnPrimary: {
    background: '#00e5c3',
    border: 'none',
    borderRadius: '6px',
    color: '#0d1117',
    fontSize: '12px',
    fontWeight: 700,
    padding: '8px 16px',
    cursor: 'pointer',
    letterSpacing: '0.02em',
    alignSelf: 'flex-start' as const,
  },
};

function Field({
  label, hint, error, ...props
}: {
  label: string;
  hint?: string;
  error?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <span style={S.fieldLabel}>{label}</span>
      <input
        {...props}
        style={{
          ...S.fieldInput,
          ...(props.disabled ? { color: '#484f58' } : {}),
          ...(error ? { borderColor: 'rgba(248,81,73,0.5)' } : {}),
        }}
      />
      {hint && <span style={S.fieldHint}>{hint}</span>}
      {error && <span style={{ ...S.fieldHint, color: '#f85149' }}>{error}</span>}
    </div>
  );
}

export default function SettingsPage() {
  const { user } = useAuth();

  const [displayName, setDisplayName] = useState(user?.name ?? '');
  const [toast,       setToast]       = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const [currentPw,   setCurrentPw]   = useState('');
  const [newPw,       setNewPw]       = useState('');
  const [confirmPw,   setConfirmPw]   = useState('');
  const [pwError,     setPwError]     = useState('');

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  const handleSaveAccount = () => {
    if (!displayName.trim()) { showToast('Display name cannot be empty', 'error'); return; }
    showToast('Account updated');
  };

  const handleChangePassword = () => {
    setPwError('');
    if (!currentPw)          { setPwError('Enter your current password'); return; }
    if (newPw.length < 6)    { setPwError('New password must be at least 6 characters'); return; }
    if (newPw !== confirmPw) { setPwError('Passwords do not match'); return; }
    showToast('Password changed');
    setCurrentPw(''); setNewPw(''); setConfirmPw('');
  };

  return (
    <>
      <Topbar title="Settings" />

      <div style={S.page}>

        {/* Telegram */}
        <TelegramConnectionCard />

        {/* Account */}
        <div style={S.section}>
          <div style={S.sectionHeader}>
            <div>
              <p style={S.sectionTitle}>Account</p>
              <p style={S.sectionSub}>Update your display name</p>
            </div>
          </div>
          <div style={S.sectionBody}>
            <Field
              label="Display Name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
            />
            <Field
              label="Email"
              type="email"
              value={user?.email ?? ''}
              disabled
              hint="Email cannot be changed"
            />
            <button style={S.btnPrimary} onClick={handleSaveAccount}>
              Save Account
            </button>
          </div>
        </div>

        {/* Security */}
        <div style={S.section}>
          <div style={S.sectionHeader}>
            <div>
              <p style={S.sectionTitle}>Security</p>
              <p style={S.sectionSub}>Change your login password</p>
            </div>
          </div>
          <div style={S.sectionBody}>
            <Field
              label="Current Password"
              type="password"
              value={currentPw}
              onChange={(e) => setCurrentPw(e.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <Field
                label="New Password"
                type="password"
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                placeholder="••••••••"
                autoComplete="new-password"
                hint="Minimum 6 characters"
              />
              <Field
                label="Confirm Password"
                type="password"
                value={confirmPw}
                onChange={(e) => setConfirmPw(e.target.value)}
                placeholder="••••••••"
                autoComplete="new-password"
                error={pwError}
              />
            </div>
            <button style={S.btnPrimary} onClick={handleChangePassword}>
              Change Password
            </button>
          </div>
        </div>

      </div>

      {toast && <Toast msg={toast.msg} type={toast.type} />}
    </>
  );
}
