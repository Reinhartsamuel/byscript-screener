// ─── Backend API ──────────────────────────────────────────────────────────────
// Calls are proxied via Next.js rewrites: /api/backend/* → http://localhost:3000/*

export interface BackendEmaState {
  fast: number;
  slow: number;
}

export interface BackendScannerStatus {
  symbol: string;
  timeframe: string;
  emaFast: number;
  emaSlow: number;
  wsConnected: boolean;
  lastCandleCloseTime: string | null;
  lastSignalKey: string | null;
  emaState: BackendEmaState | null;
}

export interface BackendStatus {
  mode: 'live' | 'historical_replay';
  feed: {
    provider: string;
    wsConnected: boolean;
    liveFeed: boolean;
    totalScanners: number;
    activeScanners: number;
    lastSignalKey?: string | null;
  };
  scanners: Record<string, BackendScannerStatus>;
  dependencies: {
    redis: { enabled: boolean; ready: boolean | null; note?: string };
    postgres: { enabled: boolean; ready: boolean | null; note?: string };
    telegram: { enabled: boolean; configured: boolean; lastSendStatus: 'sent' | 'failed' | 'suppressed' | null; note?: string };
  };
  flags: {
    redisDisabled: boolean;
    postgresDisabled: boolean;
    telegramDisabled: boolean;
    dryRun: boolean;
    historicalReplay: boolean;
  };
  recentSignals: Array<{
    id: number;
    signalType: string;
    candleCloseTime: number;
    price: number;
    createdAt: string;
  }>;
}

export async function getBackendStatus(): Promise<BackendStatus> {
  const res = await fetch('/api/backend/status', { cache: 'no-store' });
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);
  return res.json() as Promise<BackendStatus>;
}

export async function getBackendHealth(): Promise<{ status: string; ts: string }> {
  const res = await fetch('/api/backend/health', { cache: 'no-store' });
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);
  return res.json() as Promise<{ status: string; ts: string }>;
}

// ─── Telegram User Connection API ─────────────────────────────────────────────
// Contract for connecting a user's Telegram account to the system bot.
// Bot token is NEVER exposed to the frontend — it lives only on the backend.
//
// TODO: replace each mock implementation with a real fetch() call when the
//       backend endpoints are ready.

export interface TelegramStatus {
  connected:    boolean;
  botUsername:  string;          // e.g. "@byScriptScreenerBot" — always shown
  displayName?: string;          // e.g. "Edwin A." — present when connected
  username?:    string;          // e.g. "@edwinardyanto" — present when connected
}

export interface TelegramConnectRequest {
  botUsername: string;
  deepLink:    string;           // e.g. "https://t.me/byScriptScreenerBot?start=TOKEN"
}

export interface TelegramVerifyResult {
  success:      boolean;
  displayName?: string;
  username?:    string;
}

/** GET /api/telegram/status — current connection state for the logged-in user */
export async function getTelegramStatus(): Promise<TelegramStatus> {
  // TODO: replace with real fetch('/api/telegram/status')
  await sleep(300);
  return { connected: false, botUsername: '@byScriptScreenerBot' };
}

/** POST /api/telegram/connect/request — registers a pending verification and returns bot info */
export async function requestTelegramConnect(): Promise<TelegramConnectRequest> {
  // TODO: replace with real fetch('/api/telegram/connect/request', { method: 'POST' })
  await sleep(400);
  return {
    botUsername: '@byScriptScreenerBot',
    deepLink:    'https://t.me/byScriptScreenerBot',
  };
}

/** POST /api/telegram/connect/verify — checks if the user has sent /start to the bot */
export async function verifyTelegramConnect(): Promise<TelegramVerifyResult> {
  // TODO: replace with real fetch('/api/telegram/connect/verify', { method: 'POST' })
  await sleep(1500);
  // Mock: always succeeds. In production, backend checks its pending-connection store.
  return { success: true, displayName: 'Edwin A.', username: '@edwinardyanto' };
}

/** POST /api/telegram/test — sends a test alert to the connected chat */
export async function sendTelegramTest(): Promise<{ sent: boolean }> {
  // TODO: replace with real fetch('/api/telegram/test', { method: 'POST' })
  await sleep(1000);
  return { sent: true };
}

/** POST /api/telegram/disconnect — removes the user's Telegram connection */
export async function disconnectTelegram(): Promise<void> {
  // TODO: replace with real fetch('/api/telegram/disconnect', { method: 'POST' })
  await sleep(400);
}

function sleep(ms: number): Promise<void> {
  return new Promise((res) => setTimeout(res, ms));
}
