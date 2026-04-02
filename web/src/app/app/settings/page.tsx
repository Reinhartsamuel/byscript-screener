'use client';

import React, { useState } from 'react';
import { Topbar } from '@/components/Topbar';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useAuth } from '@/lib/auth';

function Toggle({ enabled, onChange }: { enabled: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={() => onChange(!enabled)}
      className={[
        'relative inline-flex h-6 w-11 items-center rounded-full transition-colors',
        enabled ? 'bg-indigo-600' : 'bg-[var(--border-light)]',
      ].join(' ')}
    >
      <span
        className={[
          'inline-block h-4 w-4 rounded-full bg-white shadow transition-transform',
          enabled ? 'translate-x-6' : 'translate-x-1',
        ].join(' ')}
      />
    </button>
  );
}

function Toast({ msg, type }: { msg: string; type: 'success' | 'error' }) {
  return (
    <div
      className={[
        'fixed bottom-6 right-6 px-4 py-3 rounded-lg border text-sm font-medium shadow-lg z-50',
        type === 'success'
          ? 'bg-emerald-900/80 border-emerald-700/60 text-emerald-300'
          : 'bg-red-900/80 border-red-700/60 text-red-300',
      ].join(' ')}
    >
      {msg}
    </div>
  );
}

export default function SettingsPage() {
  const { user } = useAuth();

  // Telegram state
  const [telegramEnabled, setTelegramEnabled] = useState(true);
  const [botToken,        setBotToken]        = useState('');
  const [chatId,          setChatId]          = useState('');
  const [testing,         setTesting]         = useState(false);

  // Account state
  const [displayName, setDisplayName] = useState(user?.name ?? '');
  const [toast,       setToast]       = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  const handleTestTelegram = async () => {
    setTesting(true);
    await new Promise((r) => setTimeout(r, 1200));
    setTesting(false);
    showToast('Test message sent to Telegram!');
  };

  const handleSaveTelegram = () => showToast('Telegram settings saved');
  const handleSaveAccount  = () => showToast('Account updated');

  return (
    <>
      <Topbar title="Settings" />

      <div className="p-6 max-w-2xl space-y-6">

        {/* ── Telegram ── */}
        <Card>
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text)]">Telegram Alerts</h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">Receive EMA cross signals via Telegram bot</p>
            </div>
            <Toggle enabled={telegramEnabled} onChange={setTelegramEnabled} />
          </div>

          <div className={['space-y-4 transition-opacity', !telegramEnabled ? 'opacity-40 pointer-events-none' : ''].join(' ')}>
            <Input
              label="Bot Token"
              type="password"
              value={botToken}
              onChange={(e) => setBotToken(e.target.value)}
              placeholder="110201543:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw"
              hint="From @BotFather on Telegram"
            />
            <Input
              label="Chat ID"
              value={chatId}
              onChange={(e) => setChatId(e.target.value)}
              placeholder="-100123456789"
              hint="Your group or channel chat ID"
            />

            <div className="flex gap-3 pt-1">
              <Button variant="secondary" size="sm" loading={testing} onClick={handleTestTelegram}>
                Send Test Message
              </Button>
              <Button size="sm" onClick={handleSaveTelegram}>
                Save
              </Button>
            </div>
          </div>
        </Card>

        {/* ── Account ── */}
        <Card>
          <h2 className="text-sm font-semibold text-[var(--text)] mb-5">Account</h2>
          <div className="space-y-4">
            <Input
              label="Display Name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
            <Input
              label="Email"
              type="email"
              value={user?.email ?? ''}
              disabled
              hint="Email cannot be changed"
            />
            <div className="border-t border-[var(--border)] pt-4">
              <p className="text-sm font-medium text-[var(--text)] mb-3">Change Password</p>
              <div className="space-y-3">
                <Input label="Current Password" type="password" placeholder="••••••••" />
                <Input label="New Password"     type="password" placeholder="••••••••" />
                <Input label="Confirm Password" type="password" placeholder="••••••••" />
              </div>
            </div>
            <Button size="sm" onClick={handleSaveAccount}>Save Changes</Button>
          </div>
        </Card>

      </div>

      {toast && <Toast msg={toast.msg} type={toast.type} />}
    </>
  );
}
