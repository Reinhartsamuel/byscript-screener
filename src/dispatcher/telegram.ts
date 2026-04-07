import axios from 'axios';
import { config } from '../config/env';
import { appStatus } from '../server/app';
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

function interpolate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => vars[key] ?? `{{${key}}}`);
}

function buildVars(payload: import('./alertDispatcher').DispatchPayload): Record<string, string> {
  const vars: Record<string, string> = {
    symbol:    payload.symbol,
    timeframe: payload.timeframe,
    open:      payload.ohlcvValues.open.toFixed(2),
    high:      payload.ohlcvValues.high.toFixed(2),
    low:       payload.ohlcvValues.low.toFixed(2),
    close:     payload.ohlcvValues.close.toFixed(2),
    volume:    payload.ohlcvValues.volume.toFixed(4),
  };

  for (const [key, val] of Object.entries(payload.indicatorValues)) {
    const [type, paramsStr] = key.split(':') as [string, string | undefined];
    const params = Object.fromEntries(
      (paramsStr ?? '').split(',').filter(Boolean).map((p) => p.split('=') as [string, string]),
    );
    const t = type ?? '';
    if (typeof val === 'number') {
      const length = params['length'] ?? params['periodK'] ?? '';
      if (length) vars[`${t}_${length}`] = val.toFixed(4);
    } else {
      for (const [outKey, outVal] of Object.entries(val)) {
        vars[`${t}_${outKey}`] = outVal.toFixed(4);
      }
    }
  }

  return vars;
}

function tgOperandLabel(op: { indicator?: string; output?: string; value?: number; ohlcv?: string }): string {
  if (op.ohlcv) return op.ohlcv.charAt(0).toUpperCase() + op.ohlcv.slice(1);
  if (op.value !== undefined) return String(op.value);
  if (op.indicator) {
    const [type, paramsStr] = op.indicator.split(':') as [string, string | undefined];
    const params = Object.fromEntries(
      (paramsStr ?? '').split(',').filter(Boolean).map((p) => p.split('=') as [string, string]),
    );
    const t      = (type ?? '').toUpperCase();
    const length = params['length'] ?? params['periodK'] ?? params['fast'] ?? '';
    const output = op.output && op.output !== 'value' ? `·${op.output}` : '';
    return length ? `${t}(${length})${output}` : t;
  }
  return '?';
}

function tgOperatorLabel(condType: string): string {
  switch (condType) {
    case 'cross_above': return 'crossover';
    case 'cross_below': return 'crossunder';
    case 'gt':          return '>';
    case 'gte':         return '>=';
    case 'lt':          return '<';
    case 'lte':         return '<=';
    case 'equal':       return '==';
    default:            return condType;
  }
}

export function formatAlertMessage(payload: import('./alertDispatcher').DispatchPayload): string {
  const lines: string[] = [];

  const ticker = payload.symbol.replace('USDT', '');
  const name   = payload.screenerName || `${ticker} ${payload.timeframe}`;
  lines.push(`📊 <b>${name}</b>`);
  lines.push('');

  if (payload.customMessage?.trim()) {
    const vars = buildVars(payload);
    lines.push(interpolate(payload.customMessage.trim(), vars));
    lines.push('');
  }

  if (payload.showIndicators && Object.keys(payload.indicatorValues).length > 0) {
    for (const [key, val] of Object.entries(payload.indicatorValues)) {
      const [type, paramsStr] = key.split(':') as [string, string | undefined];
      const params = Object.fromEntries(
        (paramsStr ?? '').split(',').filter(Boolean).map((p) => p.split('=') as [string, string]),
      );
      const t      = (type ?? '').toUpperCase();
      const length = params['length'] ?? params['periodK'] ?? params['fast'] ?? '';
      const label  = length ? `${t}(${length})` : t;
      if (typeof val === 'number') {
        lines.push(`${label}  <code>${val.toFixed(4)}</code>`);
      } else {
        for (const [outKey, outVal] of Object.entries(val)) {
          lines.push(`${label} · ${outKey}  <code>${outVal.toFixed(4)}</code>`);
        }
      }
    }
    lines.push('');
  }

  if (payload.showOhlcv && payload.usedOhlcv.size > 0) {
    const ohlcvLabels: Record<string, string> = {
      open: 'Open', high: 'High', low: 'Low', close: 'Close', volume: 'Volume',
    };
    for (const field of ['open', 'high', 'low', 'close', 'volume']) {
      if (payload.usedOhlcv.has(field)) {
        const raw = payload.ohlcvValues[field as keyof typeof payload.ohlcvValues];
        lines.push(`${ohlcvLabels[field]}  <code>${raw.toFixed(field === 'volume' ? 4 : 2)}</code>`);
      }
    }
    lines.push('');
  }

  if (payload.showConditions && payload.conditions.length > 0) {
    for (let i = 0; i < payload.conditions.length; i++) {
      const cond   = payload.conditions[i]!;
      const prefix = i === 0 ? 'IF' : cond.logic_operator;
      const left   = tgOperandLabel(cond.left_operand as { indicator?: string; output?: string; value?: number; ohlcv?: string });
      const op     = tgOperatorLabel(cond.condition_type);
      const right  = tgOperandLabel(cond.right_operand as { indicator?: string; output?: string; value?: number; ohlcv?: string });
      lines.push(`${prefix} ${left} ${op} ${right}`);
    }
    lines.push('');
  }

  lines.push(`<code>${formatTime(payload.candleCloseTime)}</code>`);
  lines.push('<i>byScript Screener</i>');

  return lines.join('\n');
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
