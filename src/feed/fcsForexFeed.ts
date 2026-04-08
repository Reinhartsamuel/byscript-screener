// eslint-disable-next-line @typescript-eslint/no-require-imports
const FCSClient = require('./fcs-client-lib');

const FCS_API_KEY = process.env['FCS_API_KEY'] ?? 'fcs_socket_demo';

export function startFcsForexFeed(): void {
  const client = new FCSClient(FCS_API_KEY, 'wss://ws-v4.fcsapi.com/ws');

  client.reconnectDelay = 5000;
  client.reconnectlimit = 10;

  client.connect();

  client.onconnected = () => {
    console.log('[FCS] Connected');
    client.join('FX:XAUUSD', '60');
    console.log('[FCS] Subscribed to FX:XAUUSD 1h');
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client.onmessage = (data: any) => {
    // Phase 1: log everything
    console.log('[FCS] Message:', JSON.stringify(data));
  };

  client.onreconnect = () => {
    console.log('[FCS] Reconnected');
  };

  client.onclose = () => {
    console.log('[FCS] Connection closed');
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client.onerror = (err: any) => {
    console.error('[FCS] Error:', err);
  };
}
