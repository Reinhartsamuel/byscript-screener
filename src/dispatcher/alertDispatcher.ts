import { config } from '../config/env';
import { CrossSignal } from '../feed/types';
import { insertSignalEvent } from '../persistence/repositories/signalRepo';
import { insertDelivery } from '../persistence/repositories/deliveryRepo';
import { formatAlertMessage, sendTelegramMessage } from './telegram';
import { logger } from '../utils/logger';

/**
 * Orchestrates the full alert pipeline for a confirmed cross signal:
 * 1. Persist signal to DB (skipped when POSTGRES_DISABLED=true).
 * 2. Format message.
 * 3. Send via Telegram (skipped when TELEGRAM_DISABLED=true).
 * 4. Persist delivery result to DB (skipped when POSTGRES_DISABLED=true).
 *
 * DB persistence failure is non-fatal — Telegram is always attempted regardless.
 */
export async function dispatchAlert(
  signal: CrossSignal,
  emaFastPeriod: number,
  emaSlowPeriod: number,
): Promise<void> {
  // 1. Persist signal event (non-fatal — Telegram must still fire even if DB is down)
  let signalEventId = 0;
  try {
    signalEventId = await insertSignalEvent(signal);
    if (signalEventId > 0) {
      logger.info(`[Dispatcher] Signal persisted id=${signalEventId} key=${signal.eventKey}`);
    }
  } catch (err: unknown) {
    logger.error('[Dispatcher] Failed to persist signal event (continuing to send Telegram):', err);
    // Do not re-throw — Telegram delivery must still be attempted
  }

  // 2. Format message
  const text   = formatAlertMessage(signal, emaFastPeriod, emaSlowPeriod);
  const chatId = config.telegram.chatId;

  // 3. Send Telegram message
  const result = await sendTelegramMessage(chatId, text);

  // 4. Persist delivery result (non-critical)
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
    logger.error(`[Dispatcher] Alert delivery failed for key=${signal.eventKey}`);
  }
}
