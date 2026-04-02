import { query } from '../db';
import { isPostgresEnabled } from '../db';
import { logger } from '../../utils/logger';

export type DeliveryStatus = 'sent' | 'failed';

export interface TelegramDeliveryRow {
  id: number;
  signal_event_id: number;
  chat_id: string;
  status: DeliveryStatus;
  response_payload: Record<string, unknown> | null;
  sent_at: Date | null;
  created_at: Date;
}

export async function insertDelivery(params: {
  signalEventId: number;
  chatId: string;
  status: DeliveryStatus;
  responsePayload: Record<string, unknown> | null;
  sentAt: Date | null;
}): Promise<void> {
  if (!isPostgresEnabled()) {
    logger.warn(`[DeliveryRepo] POSTGRES_DISABLED — delivery not persisted (status=${params.status})`);
    return;
  }
  await query(
    `INSERT INTO telegram_deliveries
       (signal_event_id, chat_id, status, response_payload, sent_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [
      params.signalEventId,
      params.chatId,
      params.status,
      params.responsePayload ? JSON.stringify(params.responsePayload) : null,
      params.sentAt,
    ],
  );
}
