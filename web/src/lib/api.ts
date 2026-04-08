// ─── Backend API ──────────────────────────────────────────────────────────────
// Calls are proxied via Next.js rewrites: /api/backend/* → http://localhost:3000/*

// ─── Auth helpers ─────────────────────────────────────────────────────────────

/** Returns the Authorization header for authenticated API calls. */
function authHeaders(): Record<string, string> {
  try {
    const token = typeof window !== 'undefined' ? localStorage.getItem('screener_token') : null;
    if (token) return { Authorization: `Bearer ${token}` };
  } catch {
    // ignore
  }
  return {};
}

// ─── Screener CRUD ────────────────────────────────────────────────────────────

export interface ScreenerIndicator {
  id:             number;
  indicator_type: string;
  params:         Record<string, number | string>;
  display_order:  number;
}

export interface ScreenerCondition {
  id:             number;
  condition_type: string;
  left_operand:   Record<string, unknown>;
  right_operand:  Record<string, unknown>;
  logic_operator: string;
}

export interface Screener {
  id:                   number;
  name:                 string;
  symbol:               string;
  timeframe:            string;
  enabled:              boolean;
  notificationsEnabled: boolean;
  showIndicators:       boolean;
  showOhlcv:            boolean;
  showConditions:       boolean;
  customMessage:        string | null;
  indicators:           ScreenerIndicator[];
  conditions:           ScreenerCondition[];
  createdAt:            string;
  updatedAt:            string;
}

export interface CreateIndicatorPayload {
  type:          string;
  params:        Record<string, number | string>;
  display_order: number;
}

export interface CreateConditionPayload {
  condition_type: string;
  left_operand:   { indicator?: string; output?: string; value?: number; ohlcv?: string };
  right_operand:  { indicator?: string; output?: string; value?: number; ohlcv?: string };
  logic_operator: 'AND' | 'OR';
}

export interface CreateScreenerPayload {
  name?:       string;
  symbol:      string;
  timeframe:   string;
  indicators:  CreateIndicatorPayload[];
  conditions:  CreateConditionPayload[];
}

// ─── Screener values (live indicator output) ──────────────────────────────────

export interface ScreenerValues {
  symbol:    string;
  timeframe: string;
  candle: {
    openTime: number;
    open:     number;
    high:     number;
    low:      number;
    close:    number;
    volume:   number;
  } | null;
  indicators: Record<string, number | Record<string, number> | null>;
}

export async function getScreenerValues(id: number): Promise<ScreenerValues> {
  const res = await fetch(`/api/backend/screeners/${id}/values`, {
    cache:   'no-store',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);
  return res.json() as Promise<ScreenerValues>;
}

// ─── Signal history ───────────────────────────────────────────────────────────

export interface SignalEvent {
  id:              number;
  screenerId:      number | null;
  screenerName:    string | null;
  symbol:          string;
  timeframe:       string;
  signalType:      string;
  candleOpenTime:  number;
  candleCloseTime: number;
  price:           number;
  indicatorValues: Record<string, number | Record<string, number>>;
  ohlcvValues:     Record<string, number>;
  createdAt:       string;
}

export interface SignalsPage {
  total: number;
  data:  SignalEvent[];
}

export async function getSignals(limit = 50, offset = 0): Promise<SignalsPage> {
  const res = await fetch(
    `/api/backend/screeners/signals?limit=${limit}&offset=${offset}`,
    { cache: 'no-store', headers: authHeaders() },
  );
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);
  return res.json() as Promise<SignalsPage>;
}

export async function getScreenerSignals(
  screenerId: number,
  limit = 5,
): Promise<SignalsPage> {
  const res = await fetch(
    `/api/backend/screeners/signals?screener_id=${screenerId}&limit=${limit}`,
    { cache: 'no-store', headers: authHeaders() },
  );
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);
  return res.json() as Promise<SignalsPage>;
}

// ─── SSE subscription ─────────────────────────────────────────────────────────

export function subscribeToCandles(
  onCandle: (event: { type: string; symbol: string; timeframe: string }) => void,
): () => void {
  const token = typeof window !== 'undefined' ? localStorage.getItem('screener_token') : null;
  if (!token) return () => {};

  const backendUrl = process.env['NEXT_PUBLIC_BACKEND_URL']
    ?? 'https://byscript-screener-production.up.railway.app';
  const url = `${backendUrl}/events?token=${encodeURIComponent(token)}`;
  const es  = new EventSource(url);

  es.onmessage = (e) => {
    try {
      const data = JSON.parse(e.data as string) as { type: string; symbol?: string; timeframe?: string };
      if (data.type === 'candle' && data.symbol && data.timeframe) {
        onCandle(data as { type: string; symbol: string; timeframe: string });
      }
    } catch { /* ignore parse errors */ }
  };

  // EventSource auto-reconnects on error — no action needed
  es.onerror = () => {};

  return () => es.close();
}

export async function getScreeners(): Promise<Screener[]> {
  const res = await fetch('/api/backend/screeners', {
    cache: 'no-store',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);
  return res.json() as Promise<Screener[]>;
}

export async function createScreener(payload: CreateScreenerPayload): Promise<Screener> {
  const res = await fetch('/api/backend/screeners', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json() as { error?: string };
    throw new Error(err.error ?? `Backend returned ${res.status}`);
  }
  return res.json() as Promise<Screener>;
}

export async function updateScreener(id: number, params: {
  enabled?:               boolean;
  name?:                  string;
  notifications_enabled?: boolean;
  show_indicators?:       boolean;
  show_ohlcv?:            boolean;
  show_conditions?:       boolean;
  custom_message?:        string | null;
}): Promise<Screener> {
  const res = await fetch(`/api/backend/screeners/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(params),
  });
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);
  return res.json() as Promise<Screener>;
}

export async function duplicateScreener(id: number): Promise<Screener> {
  const res = await fetch(`/api/backend/screeners/${id}/duplicate`, {
    method:  'POST',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);
  return res.json() as Promise<Screener>;
}

export async function deleteScreener(id: number): Promise<void> {
  const res = await fetch(`/api/backend/screeners/${id}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);
}

export interface BackendStatus {
  mode:            'live' | 'historical_replay';
  wsConnected:     boolean;
  symbols:         string[];
  lastCandle:      Record<string, number>;
  activeScreeners: number;
  dependencies: {
    redis:    { enabled: boolean; ready: boolean };
    postgres: { enabled: boolean; ready: boolean };
    telegram: { enabled: boolean; configured: boolean };
  };
  recentSignals: Array<{
    id:         number;
    symbol:     string;
    timeframe:  string;
    signalType: string;
    price:      number;
    createdAt:  string;
  }>;
}

export async function getBackendStatus(): Promise<BackendStatus> {
  const res = await fetch('/api/backend/status', { cache: 'no-store' });
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);
  return res.json() as Promise<BackendStatus>;
}

// ─── Candle Data ──────────────────────────────────────────────────────────────

export interface CandleBar {
  openTime:  number;
  closeTime: number;
  open:      number;
  high:      number;
  low:       number;
  close:     number;
  volume:    number;
}

// ─── Admin API ────────────────────────────────────────────────────────────────

export interface AdminScreener {
  id:         number;
  userId:     number;
  name:       string | null;
  symbol:     string;
  timeframe:  string;
  emaFast:    number;
  emaSlow:    number;
  enabled:    boolean;
  createdAt:  string;
  updatedAt:  string;
  ownerName:  string | null;
  ownerEmail: string | null;
}

export async function getAdminScreeners(): Promise<AdminScreener[]> {
  const res = await fetch('/api/backend/admin-api/screeners', { cache: 'no-store' });
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);
  return res.json() as Promise<AdminScreener[]>;
}

export interface CandleInventoryRow {
  timeframe: string;
  table:     string;
  symbol:    string;
  count:     number;
  oldest:    string | null;
  newest:    string | null;
}

/** @deprecated /candles/info endpoint removed — returns empty array */
export async function getCandleInventory(): Promise<CandleInventoryRow[]> {
  return [];
}

export interface InventoryAsset {
  symbol:    string;
  category:  string;
  provider:  string;
  market:    string;
  timeframe: string;
  count:     number;
  oldest:    number | null;
  newest:    number | null;
}

export async function getInventory(): Promise<InventoryAsset[]> {
  try {
    const res = await fetch('/api/backend/candles/inventory', { cache: 'no-store' });
    if (!res.ok) return [];
    const json = await res.json() as { data: InventoryAsset[] };
    return json.data ?? [];
  } catch {
    return [];
  }
}

export async function getCandles(
  symbol:    string,
  timeframe: string,
  limit      = 500,
  provider   = 'binance',
  category   = 'crypto',
  market     = 'futures',
): Promise<CandleBar[]> {
  const res = await fetch(
    `/api/backend/candles/${category}/${provider}/${market}/${symbol}/${timeframe}?limit=${limit}`,
    { cache: 'no-store' },
  );
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = await res.json() as { data: any[] };

  // Map backend response to CandleBar — sort ascending (oldest first for chart rendering)
  const candles = json.data
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((d: any) => ({
      openTime:  Number(d.open_time),
      closeTime: Number(d.open_time),
      open:      parseFloat(d.open),
      high:      parseFloat(d.high),
      low:       parseFloat(d.low),
      close:     parseFloat(d.close),
      volume:    parseFloat(d.volume),
    }))
    .sort((a: CandleBar, b: CandleBar) => a.openTime - b.openTime);
  console.log('getCandles result:', candles.length, 'first:', candles[0]?.openTime, 'last:', candles[candles.length - 1]?.openTime);
  return candles;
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

/** GET /telegram/status — current connection state for the logged-in user */
export async function getTelegramStatus(): Promise<TelegramStatus> {
  const res = await fetch('/api/backend/telegram/status', {
    cache:   'no-store',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);
  return res.json() as Promise<TelegramStatus>;
}

/** POST /telegram/connect/request — registers a pending verification and returns bot info */
export async function requestTelegramConnect(): Promise<TelegramConnectRequest> {
  const res = await fetch('/api/backend/telegram/connect/request', {
    method:  'POST',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);
  return res.json() as Promise<TelegramConnectRequest>;
}

/** POST /telegram/connect/verify — checks if the user has sent /start to the bot */
export async function verifyTelegramConnect(): Promise<TelegramVerifyResult> {
  const res = await fetch('/api/backend/telegram/connect/verify', {
    method:  'POST',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);
  return res.json() as Promise<TelegramVerifyResult>;
}

/** POST /telegram/test — sends a test alert to the connected chat */
export async function sendTelegramTest(): Promise<{ sent: boolean }> {
  const res = await fetch('/api/backend/telegram/test', {
    method:  'POST',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);
  return res.json() as Promise<{ sent: boolean }>;
}

/** POST /telegram/disconnect — removes the user's Telegram connection */
export async function disconnectTelegram(): Promise<void> {
  const res = await fetch('/api/backend/telegram/disconnect', {
    method:  'POST',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);
}
