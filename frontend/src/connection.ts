// Display WebSocket with auto-reconnect (7.1).

import { PROTOCOL_VERSION } from '@merge-conflict/shared/constants';
import type { D2S, S2CDisplay } from '@merge-conflict/shared/protocol';

const MIN_BACKOFF_MS = 200;
const MAX_BACKOFF_MS = 2000;
const CONNECT_TIMEOUT_MS = 5000;
const PING_MS = 1000;

export interface ConnectionHandlers {
  onMessage(msg: S2CDisplay): void;
  onStatus(open: boolean): void;
}

export function parseMessage(data: unknown): S2CDisplay | null {
  if (typeof data !== 'string') return null;
  try {
    const msg: unknown = JSON.parse(data);
    if (typeof msg !== 'object' || msg === null) return null;
    const t = (msg as { t?: unknown }).t;
    return t === 'phase' || t === 'snap' || t === 'pong' ? (msg as S2CDisplay) : null;
  } catch {
    return null;
  }
}

export class Connection {
  private ws: WebSocket | null = null;
  private backoff = MIN_BACKOFF_MS;

  constructor(private url: string, private handlers: ConnectionHandlers) {
    setInterval(() => this.send({ t: 'ping', ts: Date.now() }), PING_MS);
  }

  connect(): void {
    const ws = new WebSocket(this.url);
    this.ws = ws;
    const connectTimer = setTimeout(() => ws.close(), CONNECT_TIMEOUT_MS);
    ws.onopen = () => {
      clearTimeout(connectTimer);
      this.backoff = MIN_BACKOFF_MS;
      this.send({ t: 'hello', v: PROTOCOL_VERSION, role: 'display' });
      this.handlers.onStatus(true);
    };
    ws.onmessage = (e) => {
      const msg = parseMessage(e.data);
      if (msg) this.handlers.onMessage(msg);
    };
    ws.onclose = () => {
      clearTimeout(connectTimer);
      this.handlers.onStatus(false);
      setTimeout(() => this.connect(), this.backoff);
      this.backoff = Math.min(this.backoff * 2, MAX_BACKOFF_MS);
    };
  }

  send(msg: D2S): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }
}
