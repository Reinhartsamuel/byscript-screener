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
