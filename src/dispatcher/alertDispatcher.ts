import { CrossSignal } from '../feed/types';
import { insertSignalEvent } from '../persistence/repositories/signalRepo';
import { insertDelivery } from '../persistence/repositories/deliveryRepo';
import { listSubscribedUsers } from '../persistence/repositories/screenerConfigRepo';
import { getByUserId } from '../persistence/repositories/telegramUserRepo';
import { formatAlertMessage, sendTelegramMessage } from './telegram';
import { logger } from '../utils/logger';

/**
 * Orchestrates the full alert pipeline for a confirmed cross signal:
 * 1. Persist signal to DB.
 * 2. Find all users subscribed to this (symbol, timeframe, emaFast, emaSlow) combo.
 * 3. For each subscribed user with a connected Telegram: send individual alert.
 * 4. Persist delivery results to DB.
 *
 * DB persistence failure is non-fatal — Telegram is always attempted regardless.
 */
export async function dispatchAlert(
  signal: CrossSignal,
  emaFastPeriod: number,
  emaSlowPeriod: number,
): Promise<void> {
  // 1. Persist signal event (non-fatal)
  let signalEventId = 0;
  try {
    signalEventId = await insertSignalEvent(signal);
    if (signalEventId > 0) {
      logger.info(`[Dispatcher] Signal persisted id=${signalEventId} key=${signal.eventKey}`);
    }
  } catch (err: unknown) {
    logger.error('[Dispatcher] Failed to persist signal event (continuing to send Telegram):', err);
  }

  // 2. Format message (same for all users)
  const text = formatAlertMessage(signal, emaFastPeriod, emaSlowPeriod);

  // 3. Find all users subscribed to this combo
  let subscribers: Awaited<ReturnType<typeof listSubscribedUsers>> = [];
  try {
    subscribers = await listSubscribedUsers(
      signal.symbol,
      signal.timeframe,
      emaFastPeriod,
      emaSlowPeriod,
    );
    logger.info(`[Dispatcher] ${subscribers.length} subscriber(s) for ${signal.symbol}:${signal.timeframe}:EMA${emaFastPeriod}/${emaSlowPeriod}`);
  } catch (err) {
    logger.error('[Dispatcher] Failed to query subscribers — no alerts sent:', err);
    return;
  }

  if (subscribers.length === 0) {
    logger.info(`[Dispatcher] No subscribers for ${signal.eventKey} — signal persisted but no alerts sent`);
    return;
  }

  // 4. Send alert to each subscribed user
  for (const sub of subscribers) {
    if (!sub.user_id) continue;

    // Get this user's Telegram chat_id
    let chatId: string | null = null;
    try {
      const telegramUser = await getByUserId(sub.user_id);
      chatId = telegramUser?.chat_id ?? null;
    } catch (err) {
      logger.warn(`[Dispatcher] Could not fetch Telegram for user_id=${sub.user_id}:`, err);
    }

    if (!chatId) {
      logger.info(`[Dispatcher] user_id=${sub.user_id} has no Telegram connected — skipping alert`);
      continue;
    }

    // Send Telegram message
    const result = await sendTelegramMessage(chatId, text);

    // Persist delivery result
    try {
      await insertDelivery({
        signalEventId,
        chatId,
        status:          result.ok ? 'sent' : 'failed',
        responsePayload: result.payload,
        sentAt:          result.ok ? new Date() : null,
      });
    } catch (err: unknown) {
      logger.error('[Dispatcher] Failed to persist delivery record:', err);
    }

    if (!result.ok && !result.payload['suppressed']) {
      logger.error(`[Dispatcher] Alert delivery failed for user_id=${sub.user_id} key=${signal.eventKey}`);
    }
  }
}
