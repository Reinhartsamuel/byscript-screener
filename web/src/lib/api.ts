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
// Calls are proxied via Next.js rewrites: /api/backend/* → http://localhost:3000/*
// Bot token is NEVER exposed to the frontend — it lives only on the backend.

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

/** Reads the current user's ID from localStorage (set by AuthProvider). */
function getUserIdHeader(): Record<string, string> {
  try {
    const raw = typeof window !== 'undefined' ? localStorage.getItem('screener_user') : null;
    if (raw) {
      const user = JSON.parse(raw) as { id?: number; email?: string };
      const id = user.id ?? user.email ?? 'unknown';
      return { 'X-User-Id': String(id) };
    }
  } catch {
    // ignore
  }
  return { 'X-User-Id': 'unknown' };
}

/** GET /telegram/status — current connection state for the logged-in user */
export async function getTelegramStatus(): Promise<TelegramStatus> {
  const res = await fetch('/api/backend/telegram/status', {
    cache:   'no-store',
    headers: getUserIdHeader(),
  });
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);
  return res.json() as Promise<TelegramStatus>;
}

/** POST /telegram/connect/request — registers a pending verification and returns bot info */
export async function requestTelegramConnect(): Promise<TelegramConnectRequest> {
  const res = await fetch('/api/backend/telegram/connect/request', {
    method:  'POST',
    headers: getUserIdHeader(),
  });
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);
  return res.json() as Promise<TelegramConnectRequest>;
}

/** POST /telegram/connect/verify — checks if the user has sent /start to the bot */
export async function verifyTelegramConnect(): Promise<TelegramVerifyResult> {
  const res = await fetch('/api/backend/telegram/connect/verify', {
    method:  'POST',
    headers: getUserIdHeader(),
  });
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);
  return res.json() as Promise<TelegramVerifyResult>;
}

/** POST /telegram/test — sends a test alert to the connected chat */
export async function sendTelegramTest(): Promise<{ sent: boolean }> {
  const res = await fetch('/api/backend/telegram/test', {
    method:  'POST',
    headers: getUserIdHeader(),
  });
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);
  return res.json() as Promise<{ sent: boolean }>;
}

/** POST /telegram/disconnect — removes the user's Telegram connection */
export async function disconnectTelegram(): Promise<void> {
  const res = await fetch('/api/backend/telegram/disconnect', {
    method:  'POST',
    headers: getUserIdHeader(),
  });
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);
}
