import axios from 'axios';
import { randomUUID } from 'crypto';
import { config } from '../config/env';
import { logger } from '../utils/logger';
import * as telegramUserRepo from '../persistence/repositories/telegramUserRepo';
import { isPostgresEnabled } from '../persistence/db';

// ─── Types ────────────────────────────────────────────────────────────────────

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

// ─── Public API ───────────────────────────────────────────────────────────────

/** Get a user's verified Telegram connection. Returns undefined if not connected. */
export async function getConnection(userId: number): Promise<VerifiedConnection | undefined> {
  if (!isPostgresEnabled()) return undefined;
  try {
    const row = await telegramUserRepo.getByUserId(userId);
    if (!row) return undefined;
    return {
      chatId:      row.chat_id,
      firstName:   row.display_name ?? '',
      username:    row.username ?? undefined,
      connectedAt: row.created_at,
    };
  } catch (err) {
    logger.warn('[TelegramConnect] getConnection DB error:', err);
    return undefined;
  }
}

/**
 * Generates a short random token, stores it as a pending connection for userId,
 * and returns the token. Any previous pending token for the same user is revoked.
 */
export async function createPendingConnection(userId: number): Promise<string> {
  // UUIDs contain hyphens which Telegram strips from /start params — remove them
  const token = randomUUID().replace(/-/g, '');

  if (isPostgresEnabled()) {
    try {
      await telegramUserRepo.createPendingToken(token, userId);
    } catch (err) {
      logger.warn('[TelegramConnect] createPendingConnection DB error:', err);
    }
  }

  return token;
}

/** Remove a user's verified Telegram connection (disconnect). */
export async function removeConnection(userId: number): Promise<void> {
  if (!isPostgresEnabled()) return;
  try {
    await telegramUserRepo.deleteByUserId(userId);
  } catch (err) {
    logger.warn('[TelegramConnect] removeConnection DB error:', err);
  }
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
 * When the bot receives a /start TOKEN message, looks up the token in the DB
 * and stores the verified connection.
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

  // Look up pending token in DB
  let pending: { userId: number } | null = null;
  if (isPostgresEnabled()) {
    try {
      pending = await telegramUserRepo.getPendingToken(token);
    } catch (err) {
      logger.warn('[TelegramConnect] DB error looking up token:', err);
    }
  }

  if (!pending) {
    logger.info(`[TelegramConnect] Unknown or expired /start token from chatId=${chatId} — ignoring`);
    return;
  }

  // Persist verified connection and remove pending token
  try {
    await telegramUserRepo.upsert(pending.userId, chatId, from.first_name, from.username ?? null);
    await telegramUserRepo.deletePendingToken(token);
  } catch (err) {
    logger.error('[TelegramConnect] Failed to store verified connection:', err);
    return;
  }

  logger.info(
    `[TelegramConnect] User id=${pending.userId} connected — chatId=${chatId} name="${from.first_name}"`,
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
