import axios from 'axios';
import { randomUUID } from 'crypto';
import { config } from '../config/env';
import { logger } from '../utils/logger';

// ─── Types ────────────────────────────────────────────────────────────────────

interface PendingConnection {
  userId: string;
  createdAt: Date;
}

export interface VerifiedConnection {
  chatId:      string;
  firstName:   string;
  username?:   string;
  connectedAt: Date;
}

interface TelegramUpdate {
  update_id: number;
  message?: {
    text?: string;
    chat: { id: number };
    from?: { first_name: string; username?: string };
  };
}

interface TelegramUpdatesResponse {
  ok:     boolean;
  result: TelegramUpdate[];
}

// ─── In-memory stores ─────────────────────────────────────────────────────────

/** token → pending verification */
const pendingConnections = new Map<string, PendingConnection>();

/** userId → verified connection */
const verifiedConnections = new Map<string, VerifiedConnection>();

// ─── Public API ───────────────────────────────────────────────────────────────

export function getConnection(userId: string): VerifiedConnection | undefined {
  return verifiedConnections.get(userId);
}

/**
 * Generates a short random token, stores it as a pending connection for userId,
 * and returns the token. Any previous pending token for the same user is revoked.
 */
export function createPendingConnection(userId: string): string {
  // Revoke any previous pending token for this user
  for (const [token, pending] of pendingConnections.entries()) {
    if (pending.userId === userId) pendingConnections.delete(token);
  }

  // UUIDs contain hyphens which Telegram strips from /start params — remove them
  const token = randomUUID().replace(/-/g, '');
  pendingConnections.set(token, { userId, createdAt: new Date() });

  // Auto-expire after 10 minutes
  setTimeout(() => pendingConnections.delete(token), 10 * 60 * 1000);

  return token;
}

/** Remove a user's verified connection (disconnect). */
export function removeConnection(userId: string): void {
  verifiedConnections.delete(userId);
}

// ─── Direct send to a user's chat ─────────────────────────────────────────────
// Uses the user's own chatId (not the system TELEGRAM_CHAT_ID).
// Does NOT respect TELEGRAM_DISABLED — this is a user-initiated action.

export async function sendToUser(
  chatId: string,
  text: string,
): Promise<{ ok: boolean }> {
  if (!config.telegram.botToken) return { ok: false };

  try {
    await axios.post(
      `https://api.telegram.org/bot${config.telegram.botToken}/sendMessage`,
      {
        chat_id:                  chatId,
        text,
        parse_mode:               'HTML',
        disable_web_page_preview: true,
      },
      { timeout: 8_000 },
    );
    return { ok: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error(`[TelegramConnect] sendToUser failed for chatId=${chatId}: ${msg}`);
    return { ok: false };
  }
}

// ─── Telegram update polling ──────────────────────────────────────────────────

let pollingOffset = 0;
let pollingActive = false;

/**
 * Starts a background loop that polls Telegram's getUpdates API.
 * When the bot receives a /start TOKEN message, looks up the token in
 * pendingConnections and promotes it to verifiedConnections.
 * Safe to call multiple times — only one loop runs at a time.
 */
export function startPolling(): void {
  if (pollingActive) return;

  if (!config.telegram.botToken) {
    logger.warn('[TelegramConnect] TELEGRAM_BOT_TOKEN not set — polling disabled');
    return;
  }

  pollingActive = true;
  logger.info('[TelegramConnect] Update polling started');
  void pollLoop();
}

export function stopPolling(): void {
  pollingActive = false;
}

async function pollLoop(): Promise<void> {
  const baseUrl = `https://api.telegram.org/bot${config.telegram.botToken}`;

  while (pollingActive) {
    try {
      const { data } = await axios.get<TelegramUpdatesResponse>(
        `${baseUrl}/getUpdates`,
        {
          params: {
            offset:          pollingOffset,
            timeout:         5,                // long-poll for up to 5 s
            allowed_updates: ['message'],
          },
          timeout: 12_000,
        },
      );

      if (data.ok) {
        for (const update of data.result) {
          pollingOffset = update.update_id + 1;
          await handleUpdate(update, baseUrl);
        }
      }
    } catch (err: unknown) {
      if (!pollingActive) break;
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn(`[TelegramConnect] Poll error: ${msg}`);
      await sleep(3_000);
    }
  }

  logger.info('[TelegramConnect] Polling stopped');
}

async function handleUpdate(
  update: TelegramUpdate,
  baseUrl: string,
): Promise<void> {
  const msg    = update.message;
  const text   = msg?.text?.trim() ?? '';
  const chatId = msg?.chat?.id?.toString();
  const from   = msg?.from;

  if (!text.startsWith('/start') || !chatId || !from) return;

  const token = text.split(' ')[1]?.trim();
  if (!token) return;

  const pending = pendingConnections.get(token);
  if (!pending) {
    logger.info(`[TelegramConnect] Unknown /start token from chatId=${chatId} — ignoring`);
    return;
  }

  pendingConnections.delete(token);
  verifiedConnections.set(pending.userId, {
    chatId,
    firstName:   from.first_name,
    username:    from.username,
    connectedAt: new Date(),
  });

  logger.info(
    `[TelegramConnect] User ${pending.userId} connected — chatId=${chatId} name="${from.first_name}"`,
  );

  // Send a confirmation message to the user's Telegram chat
  try {
    await axios.post(
      `${baseUrl}/sendMessage`,
      {
        chat_id:                  chatId,
        text:                     '✅ <b>Account connected!</b>\n\nYour Screener App account is now linked. You\'ll receive EMA cross alerts here.',
        parse_mode:               'HTML',
        disable_web_page_preview: true,
      },
      { timeout: 5_000 },
    );
  } catch {
    // non-fatal — connection is still stored even if welcome message fails
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((res) => setTimeout(res, ms));
}
