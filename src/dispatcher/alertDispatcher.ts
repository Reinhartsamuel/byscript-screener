import { insertSignalEvent, SignalEvent } from '../persistence/repositories/signalRepo';
import { insertDelivery } from '../persistence/repositories/deliveryRepo';
import { getByUserId } from '../persistence/repositories/telegramUserRepo';
import { formatAlertMessage, sendTelegramMessage } from './telegram';
import type { ScreenerCondition } from '../engine/ConditionEvaluator';
import { logger } from '../utils/logger';

export interface DispatchPayload {
  screenerId:           number;
  screenerName:         string;
  symbol:               string;
  timeframe:            string;
  candleOpenTime:       number;
  candleCloseTime:      number;
  price:                number;
  indicatorValues:      Record<string, number | Record<string, number>>;
  ohlcvValues:          { open: number; high: number; low: number; close: number; volume: number };
  usedOhlcv:            Set<string>;
  conditions:           ScreenerCondition[];
  notificationsEnabled: boolean;
  showIndicators:       boolean;
  showOhlcv:            boolean;
  showConditions:       boolean;
  customMessage:        string | null;
  userId:               number;
}

export async function dispatchAlert(payload: DispatchPayload): Promise<void> {
  if (!payload.notificationsEnabled) {
    logger.info(`[Dispatcher] Notifications disabled for screener id=${payload.screenerId} — skipping`);
    return;
  }

  const eventKey = `signal:${payload.screenerId}:${payload.symbol}:${payload.timeframe}:${payload.candleCloseTime}`;

  const signal: SignalEvent = {
    screenerId:      payload.screenerId,
    symbol:          payload.symbol,
    timeframe:       payload.timeframe,
    signalType:      'triggered',
    candleOpenTime:  payload.candleOpenTime,
    candleCloseTime: payload.candleCloseTime,
    price:           payload.price,
    eventKey,
    indicatorValues: payload.indicatorValues,
    ohlcvValues:     payload.ohlcvValues,
  };

  let signalEventId = 0;
  try {
    signalEventId = await insertSignalEvent(signal);
    if (signalEventId === 0) {
      logger.info(`[Dispatcher] Duplicate signal skipped: ${eventKey}`);
      return;
    }
    logger.info(`[Dispatcher] Signal persisted id=${signalEventId}`);
  } catch (err) {
    logger.error('[Dispatcher] Failed to persist signal:', err);
  }

  let chatId: string | null = null;
  try {
    const tgUser = await getByUserId(payload.userId);
    chatId = tgUser?.chat_id ?? null;
  } catch (err) {
    logger.warn(`[Dispatcher] Could not fetch Telegram for user_id=${payload.userId}:`, err);
  }

  if (!chatId) {
    logger.info(`[Dispatcher] user_id=${payload.userId} has no Telegram — skipping`);
    return;
  }

  const text = formatAlertMessage(payload);
  const result = await sendTelegramMessage(chatId, text);

  if (signalEventId > 0) {
    try {
      await insertDelivery({
        signalEventId,
        chatId,
        status:          result.ok ? 'sent' : 'failed',
        responsePayload: result.payload,
        sentAt:          result.ok ? new Date() : null,
      });
    } catch (err) {
      logger.error('[Dispatcher] Failed to persist delivery:', err);
    }
  }
}
