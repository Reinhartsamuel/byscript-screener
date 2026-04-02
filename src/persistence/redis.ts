import Redis from 'ioredis';
import { config } from '../config/env';
import { logger } from '../utils/logger';

// ─── In-memory fallbacks (used when REDIS_DISABLED=true) ─────────────────────

const memEmaStore = new Map<string, { fast: number; slow: number }>();
const memDedupStore = new Map<string, number>(); // key → expiry timestamp (ms)

// ─── Redis client ─────────────────────────────────────────────────────────────

let client: Redis | null = null;

export function isRedisEnabled(): boolean {
  return !config.flags.redisDisabled;
}

export function getRedis(): Redis {
  if (config.flags.redisDisabled) {
    throw new Error('Redis is disabled (REDIS_DISABLED=true)');
  }
  if (!client) {
    client = new Redis(config.redis.url, {
      lazyConnect: true,
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
    });

    client.on('error', (err: Error) => {
      logger.error('[Redis] Connection error:', err.message);
      logger.error(
        '[Redis] Tip: Run `brew services start redis` to start Redis, ' +
        'or add REDIS_DISABLED=true to .env to run without Redis.',
      );
    });

    client.on('connect', () => {
      logger.info('[Redis] Connected');
    });

    client.on('ready', () => {
      logger.info('[Redis] Ready');
    });
  }
  return client;
}

export async function closeRedis(): Promise<void> {
  if (client) {
    await client.quit();
    client = null;
  }
}

// ─── EMA state helpers ────────────────────────────────────────────────────────

const EMA_TTL_SECONDS = 60 * 60 * 24; // 24 hours

/** Persist current EMA values for a scanner. */
export async function setEmaState(
  symbol: string,
  timeframe: string,
  fast: number,
  slow: number,
): Promise<void> {
  if (config.flags.redisDisabled) {
    memEmaStore.set(`${symbol}:${timeframe}`, { fast, slow });
    return;
  }
  const key = `ema:${symbol}:${timeframe}`;
  const redis = getRedis();
  await redis.hset(key, { fast: fast.toString(), slow: slow.toString() });
  await redis.expire(key, EMA_TTL_SECONDS);
}

/** Load persisted EMA values. Returns null if not set. */
export async function getEmaState(
  symbol: string,
  timeframe: string,
): Promise<{ fast: number; slow: number } | null> {
  if (config.flags.redisDisabled) {
    return memEmaStore.get(`${symbol}:${timeframe}`) ?? null;
  }
  const key = `ema:${symbol}:${timeframe}`;
  const data = await getRedis().hgetall(key);
  if (!data['fast'] || !data['slow']) return null;
  return { fast: parseFloat(data['fast']), slow: parseFloat(data['slow']) };
}

// ─── Signal dedup helpers ─────────────────────────────────────────────────────

const DEDUP_TTL_SECONDS = 60 * 60 * 24; // 24 hours

/**
 * Returns true if the event key is NEW (not yet seen).
 * When Redis is disabled, uses an in-memory map (resets on restart).
 */
export async function markEventIfNew(eventKey: string): Promise<boolean> {
  if (config.flags.redisDisabled) {
    const now = Date.now();
    // Evict expired entries to prevent unbounded growth
    for (const [k, expiry] of memDedupStore) {
      if (now > expiry) memDedupStore.delete(k);
    }
    if (memDedupStore.has(eventKey)) return false;
    memDedupStore.set(eventKey, now + DEDUP_TTL_SECONDS * 1_000);
    return true;
  }
  const result = await getRedis().set(eventKey, '1', 'EX', DEDUP_TTL_SECONDS, 'NX');
  return result === 'OK';
}
