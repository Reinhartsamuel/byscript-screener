'use client';

import React, { useState } from 'react';
import { Topbar } from '@/components/Topbar';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { TelegramConnectionCard } from '@/components/TelegramConnectionCard';
import { useAuth } from '@/lib/auth';

// ─── Toast ────────────────────────────────────────────────────────────────────

function Toast({ msg, type }: { msg: string; type: 'success' | 'error' }) {
  return (
    <div
      className={[
        'fixed bottom-6 right-6 px-4 py-3 rounded-xl border text-sm font-medium shadow-xl z-50 flex items-center gap-2',
        type === 'success'
          ? 'bg-emerald-900/90 border-emerald-700/60 text-emerald-300'
          : 'bg-red-900/90 border-red-700/60 text-red-300',
      ].join(' ')}
    >
      {type === 'success' ? (
        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
          <polyline points="20 6 9 17 4 12" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
        </svg>
      )}
      {msg}
    </div>
  );
}

// ─── Settings page ────────────────────────────────────────────────────────────

export default function SettingsPage() {
  const { user } = useAuth();

  const [displayName, setDisplayName] = useState(user?.name ?? '');
  const [toast,       setToast]       = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  // Security fields
  const [currentPw,  setCurrentPw]  = useState('');
  const [newPw,      setNewPw]      = useState('');
  const [confirmPw,  setConfirmPw]  = useState('');
  const [pwError,    setPwError]    = useState('');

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
    if (!currentPw) { setPwError('Enter your current password'); return; }
    if (newPw.length < 6) { setPwError('New password must be at least 6 characters'); return; }
    if (newPw !== confirmPw) { setPwError('Passwords do not match'); return; }
    showToast('Password changed');
    setCurrentPw(''); setNewPw(''); setConfirmPw('');
  };

  return (
    <>
      <Topbar title="Settings" subtitle="Manage your account and notifications" />

      <div className="p-6 max-w-2xl space-y-5">

        {/* ── 1. Telegram Connection ── */}
        <TelegramConnectionCard />

        {/* ── 2. Account ── */}
        <Card>
          <h2 className="text-sm font-semibold text-[var(--text)] mb-1">Account</h2>
          <p className="text-xs text-[var(--text-muted)] mb-5">Update your display name</p>

          <div className="space-y-4">
            <Input
              label="Display Name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
            />
            <Input
              label="Email"
              type="email"
              value={user?.email ?? ''}
              disabled
              hint="Email cannot be changed"
            />
            <div className="pt-1">
              <Button size="sm" onClick={handleSaveAccount}>Save Account</Button>
            </div>
          </div>
        </Card>

        {/* ── 3. Security ── */}
        <Card>
          <h2 className="text-sm font-semibold text-[var(--text)] mb-1">Security</h2>
          <p className="text-xs text-[var(--text-muted)] mb-5">Change your login password</p>

          <div className="space-y-3">
            <Input
              label="Current Password"
              type="password"
              value={currentPw}
              onChange={(e) => setCurrentPw(e.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
            />
            <Input
              label="New Password"
              type="password"
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              placeholder="••••••••"
              autoComplete="new-password"
              hint="Minimum 6 characters"
            />
            <Input
              label="Confirm New Password"
              type="password"
              value={confirmPw}
              onChange={(e) => setConfirmPw(e.target.value)}
              placeholder="••••••••"
              autoComplete="new-password"
              error={pwError}
            />
            <div className="pt-1">
              <Button size="sm" onClick={handleChangePassword}>Change Password</Button>
            </div>
          </div>
        </Card>

      </div>

      {toast && <Toast msg={toast.msg} type={toast.type} />}
    </>
  );
}
