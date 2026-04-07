import { Response } from 'express';

/**
 * SSE client registry.
 * Each connected frontend gets a Response object stored here.
 * When a candle closes, we broadcast to all connected clients.
 */

const clients = new Set<Response>();

export function addSseClient(res: Response): void {
  clients.add(res);
}

export function removeSseClient(res: Response): void {
  clients.delete(res);
}

export function broadcastCandle(symbol: string, timeframe: string): void {
  const data = JSON.stringify({ type: 'candle', symbol, timeframe, ts: Date.now() });
  for (const client of clients) {
    try {
      client.write(`data: ${data}\n\n`);
    } catch {
      clients.delete(client);
    }
  }
}
