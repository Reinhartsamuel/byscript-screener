import { query } from '../db';
import { isPostgresEnabled } from '../db';

export interface TelegramUserRow {
  id: number;
  user_id: number;
  chat_id: string;
  display_name: string | null;
  username: string | null;
  created_at: Date;
}

export interface PendingConnectionRow {
  token: string;
  user_id: number;
  created_at: Date;
  expires_at: Date;
}

// ─── Verified Telegram connections ────────────────────────────────────────────

export async function getByUserId(userId: number): Promise<TelegramUserRow | null> {
  if (!isPostgresEnabled()) return null;
  const rows = await query<TelegramUserRow>(
    `SELECT * FROM screener_telegram_users WHERE user_id = $1 LIMIT 1`,
    [userId],
  );
  return rows[0] ?? null;
}

export async function getByChatId(chatId: string): Promise<TelegramUserRow | null> {
  if (!isPostgresEnabled()) return null;
  const rows = await query<TelegramUserRow>(
    `SELECT * FROM screener_telegram_users WHERE chat_id = $1 LIMIT 1`,
    [chatId],
  );
  return rows[0] ?? null;
}

/** Insert or update a user's Telegram connection. */
export async function upsert(
  userId: number,
  chatId: string,
  displayName: string | null,
  username: string | null,
): Promise<void> {
  await query(
    `INSERT INTO screener_telegram_users (user_id, chat_id, display_name, username)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id) DO UPDATE
       SET chat_id      = EXCLUDED.chat_id,
           display_name = EXCLUDED.display_name,
           username     = EXCLUDED.username`,
    [userId, chatId, displayName, username],
  );
}

export async function deleteByUserId(userId: number): Promise<void> {
  await query(
    `DELETE FROM screener_telegram_users WHERE user_id = $1`,
    [userId],
  );
}

// ─── Pending connection tokens ─────────────────────────────────────────────────

export async function createPendingToken(token: string, userId: number): Promise<void> {
  // Remove any existing pending token for this user first
  await query(`DELETE FROM screener_pending_connections WHERE user_id = $1`, [userId]);
  await query(
    `INSERT INTO screener_pending_connections (token, user_id)
     VALUES ($1, $2)`,
    [token, userId],
  );
}

/**
 * Get a pending connection by token, only if not expired.
 * Returns null if expired or not found.
 */
export async function getPendingToken(
  token: string,
): Promise<{ userId: number } | null> {
  if (!isPostgresEnabled()) return null;
  const rows = await query<{ user_id: number }>(
    `SELECT user_id FROM screener_pending_connections
     WHERE token = $1 AND expires_at > NOW()
     LIMIT 1`,
    [token],
  );
  const row = rows[0];
  return row ? { userId: row.user_id } : null;
}

export async function deletePendingToken(token: string): Promise<void> {
  await query(
    `DELETE FROM screener_pending_connections WHERE token = $1`,
    [token],
  );
}
