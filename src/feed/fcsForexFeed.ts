import WebSocket from 'ws';

const FCS_WS_URL = 'wss://ws-v4.fcsapi.com/ws';
const FCS_API_KEY = process.env['FCS_API_KEY'] ?? 'fcs_socket_demo';

export function startFcsForexFeed(): void {
  let ws: WebSocket;
  let pingInterval: NodeJS.Timeout;

  function connect(): void {
    console.log('[FCS] Connecting...');
    ws = new WebSocket(`${FCS_WS_URL}?access_key=${FCS_API_KEY}`);

    ws.on('open', () => {
      console.log('[FCS] Connected');

      const quoteMsg  = JSON.stringify({ ac: 'subscribe', params: 'FX:XAUUSD',    types: 'quote'  });
      const candleMsg = JSON.stringify({ ac: 'subscribe', params: 'FX:XAUUSD_60', types: 'candle' });

      console.log('[FCS] Sending:', quoteMsg);
      ws.send(quoteMsg);

      console.log('[FCS] Sending:', candleMsg);
      ws.send(candleMsg);
      pingInterval = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ ac: 'ping' }));
          console.log('[FCS] Ping sent');
        }
      }, 25000);
    });

    ws.on('message', (raw) => {
      // Phase 1: just log everything raw
      console.log('[FCS] Message:', raw.toString());
    });

    ws.on('close', () => {
      console.log('[FCS] Disconnected, reconnecting in 5s...');
      clearInterval(pingInterval);
      setTimeout(connect, 5000);
    });

    ws.on('error', (err) => {
      console.error('[FCS] Error:', err.message);
    });
  }

  connect();
}
