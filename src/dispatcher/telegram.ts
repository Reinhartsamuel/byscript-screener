import axios from 'axios';
import { config } from '../config/env';
import { appStatus } from '../server/app';
import { CrossSignal } from '../feed/types';
import { logger } from '../utils/logger';

const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 2_000;

function telegramApiUrl(): string {
  return `https://api.telegram.org/bot${config.telegram.botToken}`;
}

function formatTime(timestampMs: number): string {
  return new Date(timestampMs).toLocaleString('id-ID', {
    timeZone: config.app.timezone,
    year:     'numeric',
    month:    '2-digit',
    day:      '2-digit',
    hour:     '2-digit',
    minute:   '2-digit',
    second:   '2-digit',
    hour12:   false,
  });
}

export function formatAlertMessage(
  signal: CrossSignal,
  emaFastPeriod: number,
  emaSlowPeriod: number,
): string {
  const isBullish = signal.signalType === 'bullish_cross';
  const emoji     = isBullish ? '🟢' : '🔴';
  const direction = isBullish ? 'Bullish EMA Cross' : 'Bearish EMA Cross';
  const crossVerb = isBullish ? 'crossed above' : 'crossed below';
  const timeStr   = formatTime(signal.candleCloseTime);

  return [
    `${emoji} <b>${signal.symbol} ${signal.timeframe}</b>`,
    `<b>${direction}</b>`,
    `EMA ${emaFastPeriod} ${crossVerb} EMA ${emaSlowPeriod}`,
    ``,
    `Price: <code>${signal.price.toFixed(2)}</code>`,
    `EMA ${emaFastPeriod}: <code>${signal.emaFastValue.toFixed(4)}</code>`,
    `EMA ${emaSlowPeriod}: <code>${signal.emaSlowValue.toFixed(4)}</code>`,
    `Time: <code>${timeStr} WIB</code>`,
  ].join('\n');
}

export interface TelegramSendResult {
  ok: boolean;
  payload: Record<string, unknown>;
}

/**
 * Send a message to a Telegram chat. Retries up to MAX_RETRIES times.
 *
 * Behavior:
 *   TELEGRAM_DISABLED=true  → log message text, return ok=true (suppressed)
 *   credentials missing     → log actionable error, return ok=false (no crash)
 *   live send               → POST to Telegram API with retry
 */
export async function sendTelegramMessage(
  chatId: string,
  text: string,
): Promise<TelegramSendResult> {
  // ── Disabled: log-only mode ──────────────────────────────────────────────────
  if (config.flags.telegramDisabled) {
    logger.info('[Telegram] Disabled — message suppressed (set TELEGRAM_DISABLED=false to send for real)');
    logger.info(`[Telegram] Would send to chatId=${chatId}:\n${text}`);
    appStatus.lastTelegramStatus = 'suppressed';
    return { ok: true, payload: { suppressed: true } };
  }

  // ── Credential validation (soft — no crash) ──────────────────────────────────
  if (!config.telegram.botToken) {
    logger.error('[Telegram] TELEGRAM_BOT_TOKEN is not set. Add it to .env to send real alerts.');
    appStatus.lastTelegramStatus = 'failed';
    return { ok: false, payload: { error: 'TELEGRAM_BOT_TOKEN missing' } };
  }
  if (!chatId) {
    logger.error('[Telegram] TELEGRAM_CHAT_ID is not set. Add it to .env to send real alerts.');
    appStatus.lastTelegramStatus = 'failed';
    return { ok: false, payload: { error: 'TELEGRAM_CHAT_ID missing' } };
  }

  // ── Live send with retry ─────────────────────────────────────────────────────
  logger.info(`[Telegram] Sending alert to chatId=${chatId}...`);

  let lastError: unknown;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const { data } = await axios.post<Record<string, unknown>>(
        `${telegramApiUrl()}/sendMessage`,
        {
          chat_id:                  chatId,
          text,
          parse_mode:               'HTML',
          disable_web_page_preview: true,
        },
        { timeout: 10_000 },
      );
      logger.info(`[Telegram] Message sent successfully to chatId=${chatId}`);
      appStatus.lastTelegramStatus = 'sent';
      return { ok: true, payload: data };
    } catch (err: unknown) {
      lastError = err;
      const reason = extractReason(err);
      logger.warn(`[Telegram] Send attempt ${attempt}/${MAX_RETRIES} failed: ${reason}`);
      if (attempt < MAX_RETRIES) {
        await sleep(RETRY_DELAY_MS * attempt);
      }
    }
  }

  const reason = extractReason(lastError);
  logger.error(`[Telegram] All ${MAX_RETRIES} attempts exhausted. Last error: ${reason}`);
  appStatus.lastTelegramStatus = 'failed';
  return { ok: false, payload: { error: reason } };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function extractReason(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status;
    const desc   = (err.response?.data as Record<string, unknown>)?.description ?? err.message;
    return status ? `HTTP ${status}: ${String(desc)}` : String(err.message);
  }
  return err instanceof Error ? err.message : String(err);
}

function sleep(ms: number): Promise<void> {
  return new Promise((res) => setTimeout(res, ms));
}
