'use client';

import React, { useEffect, useState } from 'react';
import {
  getTelegramStatus,
  requestTelegramConnect,
  verifyTelegramConnect,
  sendTelegramTest,
  disconnectTelegram,
  type TelegramStatus,
} from '@/lib/api';

type ConnectionState = 'loading' | 'idle' | 'waiting' | 'verifying' | 'connected' | 'failed';

// ── Shared style tokens ────────────────────────────────────────────────────────
const T = {
  section: {
    background: '#161b22',
    border: '1px solid #21262d',
    borderRadius: '10px',
    overflow: 'hidden',
  } as React.CSSProperties,
  sectionHeader: {
    padding: '16px 20px 14px',
    borderBottom: '1px solid #21262d',
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  } as React.CSSProperties,
  sectionTitle: {
    fontSize: '13px',
    fontWeight: 600,
    color: '#e6edf3',
    marginBottom: '2px',
  } as React.CSSProperties,
  sectionSub: {
    fontSize: '11px',
    color: '#7d8590',
  } as React.CSSProperties,
  sectionBody: {
    padding: '18px 20px',
  } as React.CSSProperties,
  btnGhost: {
    background: 'transparent',
    border: '1px solid #30363d',
    borderRadius: '6px',
    color: '#c9d1d9',
    fontSize: '11px',
    fontWeight: 500,
    padding: '6px 12px',
    cursor: 'pointer',
  } as React.CSSProperties,
  btnDanger: {
    background: 'transparent',
    border: '1px solid rgba(248,81,73,0.3)',
    borderRadius: '6px',
    color: '#f85149',
    fontSize: '11px',
    fontWeight: 500,
    padding: '6px 12px',
    cursor: 'pointer',
  } as React.CSSProperties,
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
    display: 'inline-flex',
    alignItems: 'center',
    gap: '7px',
  } as React.CSSProperties,
  btnSecondary: {
    background: '#21262d',
    border: '1px solid #30363d',
    borderRadius: '6px',
    color: '#c9d1d9',
    fontSize: '11px',
    fontWeight: 500,
    padding: '6px 12px',
    cursor: 'pointer',
  } as React.CSSProperties,
};

// ── Connected badge ────────────────────────────────────────────────────────────
function ConnectedBadge() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: '#3fb950', fontWeight: 500 }}>
      <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#3fb950', display: 'inline-block' }} />
      Connected
    </div>
  );
}

// ── Step number circle ─────────────────────────────────────────────────────────
function StepNum({ n }: { n: number }) {
  return (
    <div style={{
      width: '22px', height: '22px', borderRadius: '50%',
      background: 'rgba(99,102,241,0.15)', border: '1px solid rgba(99,102,241,0.3)',
      color: '#818cf8', fontSize: '11px', fontWeight: 700,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      flexShrink: 0, marginTop: '2px',
    }}>
      {n}
    </div>
  );
}

// ── Spinner ────────────────────────────────────────────────────────────────────
function Spinner() {
  return (
    <div style={{
      width: '16px', height: '16px', borderRadius: '50%',
      border: '2px solid #30363d', borderTopColor: '#6366f1',
      animation: 'spin 0.7s linear infinite', flexShrink: 0,
    }} />
  );
}

// ── Main component ─────────────────────────────────────────────────────────────
export function TelegramConnectionCard() {
  const [state,       setState]       = useState<ConnectionState>('loading');
  const [status,      setStatus]      = useState<TelegramStatus | null>(null);
  const [deepLink,    setDeepLink]    = useState('https://t.me/byScriptScreenerBot');
  const [botUsername, setBotUsername] = useState('@byScriptScreenerBot');
  const [testSending, setTestSending] = useState(false);
  const [toast,       setToast]       = useState<string | null>(null);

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

  // Initials avatar letter
  const avatarLetter = status?.displayName
    ? status.displayName.charAt(0).toUpperCase()
    : 'T';

  return (
    <>
      {/* Spinner keyframe injected once */}
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>

      <div style={T.section}>
        {/* ── Header ── */}
        <div style={T.sectionHeader}>
          <div>
            <p style={T.sectionTitle}>Telegram Alerts</p>
            <p style={T.sectionSub}>Receive EMA cross signals in your Telegram chat</p>
          </div>
          {state === 'connected' && <ConnectedBadge />}
        </div>

        {/* ── Body ── */}
        <div style={T.sectionBody}>

          {/* loading */}
          {state === 'loading' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13px', color: '#7d8590' }}>
              <Spinner />
              Loading…
            </div>
          )}

          {/* idle */}
          {state === 'idle' && (
            <div>
              <p style={{ fontSize: '13px', color: '#7d8590', lineHeight: 1.6, marginBottom: '16px' }}>
                Connect your Telegram account to receive real-time alerts directly in your Telegram chat.
              </p>
              <button style={T.btnPrimary} onClick={() => void handleConnect()}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.894 8.221-1.97 9.28c-.145.658-.537.818-1.084.508l-3-2.21-1.447 1.394c-.16.16-.295.295-.605.295l.213-3.053 5.56-5.023c.242-.213-.054-.333-.373-.12L7.26 13.847l-2.94-.918c-.64-.203-.653-.64.136-.954l11.478-4.426c.534-.194 1.003.13.96.672z" />
                </svg>
                Connect Telegram
              </button>
            </div>
          )}

          {/* waiting */}
          {state === 'waiting' && (
            <div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '20px' }}>
                {/* Step 1 */}
                <div style={{ display: 'flex', gap: '10px' }}>
                  <StepNum n={1} />
                  <div>
                    <p style={{ fontSize: '13px', fontWeight: 500, color: '#e6edf3', marginBottom: '6px' }}>Open the bot</p>
                    <a
                      href={deepLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ fontSize: '13px', color: '#818cf8', fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: '4px', textDecoration: 'none' }}
                    >
                      {botUsername}
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6M15 3h6v6M10 14L21 3" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </a>
                  </div>
                </div>

                {/* Step 2 */}
                <div style={{ display: 'flex', gap: '10px' }}>
                  <StepNum n={2} />
                  <div>
                    <p style={{ fontSize: '13px', fontWeight: 500, color: '#e6edf3' }}>
                      Send{' '}
                      <code style={{ background: '#21262d', border: '1px solid #30363d', padding: '1px 6px', borderRadius: '4px', fontSize: '12px', color: '#818cf8' }}>/start</code>
                      {' '}to the bot
                    </p>
                    <p style={{ fontSize: '11px', color: '#7d8590', marginTop: '3px' }}>Tap Start or type /start in the chat</p>
                  </div>
                </div>

                {/* Step 3 */}
                <div style={{ display: 'flex', gap: '10px' }}>
                  <StepNum n={3} />
                  <p style={{ fontSize: '13px', fontWeight: 500, color: '#e6edf3', paddingTop: '2px' }}>Come back here and click Verify</p>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button style={T.btnPrimary} onClick={() => void handleVerify()}>Verify Connection</button>
                <button style={T.btnGhost}   onClick={handleCancel}>Cancel</button>
              </div>
            </div>
          )}

          {/* verifying */}
          {state === 'verifying' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13px', color: '#7d8590' }}>
              <Spinner />
              Checking if you&apos;ve started the bot…
            </div>
          )}

          {/* connected */}
          {state === 'connected' && (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                {/* Avatar */}
                <div style={{
                  width: '36px', height: '36px', borderRadius: '50%',
                  background: '#2aabee', color: 'white',
                  fontSize: '14px', fontWeight: 700,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  flexShrink: 0,
                }}>
                  {avatarLetter}
                </div>

                {/* Info */}
                <div style={{ minWidth: 0 }}>
                  {status?.displayName && (
                    <p style={{ fontSize: '13px', fontWeight: 600, color: '#e6edf3', marginBottom: '1px' }}>
                      {status.displayName}
                    </p>
                  )}
                  <p style={{ fontSize: '11px', color: '#7d8590' }}>
                    {status?.username ? `${status.username} · ` : ''}via {botUsername}
                  </p>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px', marginTop: '14px' }}>
                <button
                  style={{ ...T.btnGhost, opacity: testSending ? 0.6 : 1 }}
                  onClick={() => void handleTest()}
                  disabled={testSending}
                >
                  {testSending ? 'Sending…' : 'Send Test Message'}
                </button>
                <button style={T.btnDanger} onClick={() => void handleDisconnect()}>
                  Disconnect
                </button>
              </div>
            </div>
          )}

          {/* failed */}
          {state === 'failed' && (
            <div>
              <div style={{
                padding: '12px 14px', background: 'rgba(248,81,73,0.08)',
                border: '1px solid rgba(248,81,73,0.2)', borderRadius: '8px',
                marginBottom: '14px',
              }}>
                <p style={{ fontSize: '13px', fontWeight: 500, color: '#f85149', marginBottom: '4px' }}>
                  Could not verify your account
                </p>
                <p style={{ fontSize: '11px', color: 'rgba(248,81,73,0.7)' }}>
                  Make sure you opened {botUsername} and sent{' '}
                  <code style={{ background: 'rgba(248,81,73,0.15)', padding: '1px 5px', borderRadius: '3px' }}>/start</code>
                  {' '}to the bot before verifying.
                </p>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button style={T.btnPrimary} onClick={() => setState('waiting')}>Try Again</button>
                <button style={T.btnGhost}   onClick={handleCancel}>Cancel</button>
              </div>
            </div>
          )}

          {/* Toast */}
          {toast && (
            <div style={{
              marginTop: '14px', padding: '8px 12px',
              background: '#21262d', border: '1px solid #30363d',
              borderRadius: '6px', fontSize: '11px', color: '#7d8590',
            }}>
              {toast}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
