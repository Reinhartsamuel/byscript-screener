'use client';

import React, { useEffect, useState } from 'react';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import {
  getTelegramStatus,
  requestTelegramConnect,
  verifyTelegramConnect,
  sendTelegramTest,
  disconnectTelegram,
  type TelegramStatus,
} from '@/lib/api';

// ─── State machine ────────────────────────────────────────────────────────────
type ConnectionState = 'loading' | 'idle' | 'waiting' | 'verifying' | 'connected' | 'failed';

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatusPill({ state }: { state: ConnectionState }) {
  if (state === 'loading') return null;

  const configs: Partial<Record<ConnectionState, { color: string; dot: string; label: string }>> = {
    idle:       { color: 'text-[var(--text-muted)]',  dot: 'bg-slate-500',    label: 'Not connected' },
    waiting:    { color: 'text-amber-400',             dot: 'bg-amber-400',    label: 'Waiting…' },
    verifying:  { color: 'text-indigo-400',            dot: 'bg-indigo-400 animate-pulse', label: 'Verifying…' },
    connected:  { color: 'text-emerald-400',           dot: 'bg-emerald-400',  label: 'Connected' },
    failed:     { color: 'text-red-400',               dot: 'bg-red-400',      label: 'Not found' },
  };

  const cfg = configs[state];
  if (!cfg) return null;

  return (
    <div className={`flex items-center gap-1.5 text-xs font-medium ${cfg.color}`}>
      <span className={`w-2 h-2 rounded-full shrink-0 ${cfg.dot}`} />
      {cfg.label}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export function TelegramConnectionCard() {
  const [state,       setState]       = useState<ConnectionState>('loading');
  const [status,      setStatus]      = useState<TelegramStatus | null>(null);
  const [deepLink,    setDeepLink]    = useState('https://t.me/byScriptScreenerBot');
  const [botUsername, setBotUsername] = useState('@byScriptScreenerBot');
  const [testSending, setTestSending] = useState(false);
  const [toast,       setToast]       = useState<string | null>(null);

  // Load initial status
  useEffect(() => {
    void (async () => {
      try {
        const s = await getTelegramStatus();
        setStatus(s);
        setBotUsername(s.botUsername);
        setState(s.connected ? 'connected' : 'idle');
      } catch {
        setState('idle');
      }
    })();
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  // ── Handlers ────────────────────────────────────────────────────────────────

  const handleConnect = async () => {
    setState('waiting');
    try {
      const res = await requestTelegramConnect();
      setBotUsername(res.botUsername);
      setDeepLink(res.deepLink);
    } catch {
      setState('failed');
    }
  };

  const handleVerify = async () => {
    setState('verifying');
    try {
      const res = await verifyTelegramConnect();
      if (res.success) {
        setStatus((prev) => ({
          connected:   true,
          botUsername: prev?.botUsername ?? botUsername,
          displayName: res.displayName,
          username:    res.username,
        }));
        setState('connected');
        showToast('Telegram connected successfully!');
      } else {
        setState('failed');
      }
    } catch {
      setState('failed');
    }
  };

  const handleTest = async () => {
    setTestSending(true);
    try {
      await sendTelegramTest();
      showToast('Test message sent!');
    } catch {
      showToast('Failed to send test message');
    } finally {
      setTestSending(false);
    }
  };

  const handleDisconnect = async () => {
    try {
      await disconnectTelegram();
      setStatus(null);
      setState('idle');
      showToast('Telegram disconnected');
    } catch {
      showToast('Could not disconnect');
    }
  };

  const handleCancel = () => setState('idle');

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <Card>
      {/* Header */}
      <div className="flex items-start justify-between mb-5">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text)]">Telegram Alerts</h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Receive EMA cross signals in your Telegram chat
          </p>
        </div>
        <StatusPill state={state} />
      </div>

      {/* ── idle ── */}
      {state === 'idle' && (
        <div className="space-y-4">
          <p className="text-sm text-[var(--text-muted)] leading-relaxed">
            Connect your Telegram account to receive real-time EMA cross alerts
            directly in your Telegram chat.
          </p>
          <Button onClick={() => void handleConnect()}>
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.894 8.221-1.97 9.28c-.145.658-.537.818-1.084.508l-3-2.21-1.447 1.394c-.16.16-.295.295-.605.295l.213-3.053 5.56-5.023c.242-.213-.054-.333-.373-.12L7.26 13.847l-2.94-.918c-.64-.203-.653-.64.136-.954l11.478-4.426c.534-.194 1.003.13.96.672z" />
            </svg>
            Connect Telegram
          </Button>
        </div>
      )}

      {/* ── loading ── */}
      {state === 'loading' && (
        <div className="flex items-center gap-2 text-sm text-[var(--text-muted)]">
          <div className="w-4 h-4 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
          Loading…
        </div>
      )}

      {/* ── waiting ── */}
      {state === 'waiting' && (
        <div className="space-y-5">
          <div className="space-y-4">
            {/* Step 1 */}
            <div className="flex gap-3">
              <div className="w-6 h-6 rounded-full bg-indigo-600/20 border border-indigo-500/30 text-indigo-400 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">1</div>
              <div>
                <p className="text-sm font-medium text-[var(--text)] mb-1.5">Open the bot</p>
                <a
                  href={deepLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm text-indigo-400 hover:text-indigo-300 transition-colors font-medium"
                >
                  {botUsername}
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6M15 3h6v6M10 14L21 3" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </a>
              </div>
            </div>

            {/* Step 2 */}
            <div className="flex gap-3">
              <div className="w-6 h-6 rounded-full bg-indigo-600/20 border border-indigo-500/30 text-indigo-400 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">2</div>
              <div>
                <p className="text-sm font-medium text-[var(--text)]">Send <code className="bg-[var(--surface-2)] border border-[var(--border)] px-1.5 py-0.5 rounded text-indigo-400 text-xs">/start</code> to the bot</p>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">Tap Start or type /start in the chat</p>
              </div>
            </div>

            {/* Step 3 */}
            <div className="flex gap-3">
              <div className="w-6 h-6 rounded-full bg-indigo-600/20 border border-indigo-500/30 text-indigo-400 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">3</div>
              <div>
                <p className="text-sm font-medium text-[var(--text)]">Come back here and click Verify</p>
              </div>
            </div>
          </div>

          <div className="flex gap-3">
            <Button onClick={() => void handleVerify()}>Verify Connection</Button>
            <Button variant="ghost" onClick={handleCancel}>Cancel</Button>
          </div>
        </div>
      )}

      {/* ── verifying ── */}
      {state === 'verifying' && (
        <div className="space-y-4">
          <div className="flex items-center gap-3 text-sm text-[var(--text-muted)]">
            <div className="w-5 h-5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin shrink-0" />
            Checking if you've started the bot…
          </div>
          <Button loading disabled>Verifying…</Button>
        </div>
      )}

      {/* ── connected ── */}
      {state === 'connected' && (
        <div className="space-y-4">
          <div className="flex items-center gap-3 p-3 bg-emerald-900/15 border border-emerald-800/30 rounded-xl">
            <div className="w-9 h-9 rounded-full bg-emerald-800/30 flex items-center justify-center shrink-0">
              <svg className="w-5 h-5 text-emerald-400" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.894 8.221-1.97 9.28c-.145.658-.537.818-1.084.508l-3-2.21-1.447 1.394c-.16.16-.295.295-.605.295l.213-3.053 5.56-5.023c.242-.213-.054-.333-.373-.12L7.26 13.847l-2.94-.918c-.64-.203-.653-.64.136-.954l11.478-4.426c.534-.194 1.003.13.96.672z" />
              </svg>
            </div>
            <div className="min-w-0">
              {status?.displayName && (
                <p className="text-sm font-medium text-[var(--text)]">{status.displayName}</p>
              )}
              {status?.username && (
                <p className="text-xs text-[var(--text-muted)]">{status.username}</p>
              )}
              <p className="text-xs text-[var(--text-muted)]">
                Alerts are being sent via {botUsername}
              </p>
            </div>
          </div>

          <div className="flex gap-3">
            <Button variant="secondary" size="sm" loading={testSending} onClick={() => void handleTest()}>
              Send Test Message
            </Button>
            <Button variant="danger" size="sm" onClick={() => void handleDisconnect()}>
              Disconnect
            </Button>
          </div>
        </div>
      )}

      {/* ── failed ── */}
      {state === 'failed' && (
        <div className="space-y-4">
          <div className="p-3 bg-red-900/20 border border-red-800/30 rounded-xl">
            <p className="text-sm font-medium text-red-400 mb-1">Could not verify your account</p>
            <p className="text-xs text-red-400/70">
              Make sure you opened {botUsername} and sent{' '}
              <code className="bg-red-900/30 px-1 rounded">/start</code> to the bot before verifying.
            </p>
          </div>
          <div className="flex gap-3">
            <Button onClick={() => setState('waiting')}>Try Again</Button>
            <Button variant="ghost" onClick={handleCancel}>Cancel</Button>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="mt-4 px-3 py-2 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text-muted)]">
          {toast}
        </div>
      )}
    </Card>
  );
}
