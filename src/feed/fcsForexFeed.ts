import WebSocket from 'ws';

const FCS_WS_URL = 'wss://ws-v4.fcsapi.com/ws';
const FCS_WEBSOCKET_KEY = process.env['FCS_WEBSOCKET_KEY'] ?? 'fcs_socket_demo';

export function startFcsForexFeed(): void {
  let ws: WebSocket;
  let pingInterval: NodeJS.Timeout;

  function connect(): void {
    console.log('[FCS] Connecting...');
    ws = new WebSocket(`${FCS_WS_URL}?access_key=${FCS_WEBSOCKET_KEY}`);

    ws.on('open', () => {
      console.log('[FCS] Socket open — waiting for welcome...');
    });

    ws.on('message', (raw) => {
      const text = raw.toString();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let msg: any;
      try { msg = JSON.parse(text); } catch { return; }

      console.log('[FCS] Received:', text);

      // After welcome, join XAUUSD 1h room
      if (msg.short === 'welcome' || msg.type === 'welcome') {
        console.log('[FCS] Welcome OK — joining FX:XAUUSD 1h');
        ws.send(JSON.stringify({
          type:      'join_symbol',
          symbol:    'FX:XAUUSD',
          timeframe: '60',
        }));

        pingInterval = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
            console.log('[FCS] Ping');
          }
        }, 25000);
      }
    });

    ws.on('close', () => {
      console.log('[FCS] Disconnected — reconnecting in 5s');
      clearInterval(pingInterval);
      setTimeout(connect, 5000);
    });

    ws.on('error', (err) => {
      console.error('[FCS] Error:', err.message);
    });
  }

  connect();
}
