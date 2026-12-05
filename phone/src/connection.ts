// Controller WebSocket with auto-reconnect (8.1).

import type { C2S, S2CController } from '@merge-conflict/shared/protocol';

const MIN_BACKOFF_MS = 200;
const MAX_BACKOFF_MS = 2000;
const CONNECT_TIMEOUT_MS = 5000;

export interface ConnectionHandlers {
  /** The socket is open. Send `hello` here. */
  onOpen(): void;
  onMessage(msg: S2CController): void;
  onClose(): void;
  /** Return false to stay disconnected (e.g. after an idle kick). */
  shouldReconnect(): boolean;
}

const KNOWN_TYPES = new Set(['you', 'phase', 'hud', 'haptic', 'pong', 'error']);

export function parseMessage(data: unknown): S2CController | null {
  if (typeof data !== 'string') return null;
  try {
    const msg: unknown = JSON.parse(data);
    if (typeof msg !== 'object' || msg === null) return null;
    const t = (msg as { t?: unknown }).t;
    return typeof t === 'string' && KNOWN_TYPES.has(t) ? (msg as S2CController) : null;
  } catch {
    return null;
  }
}

export class Connection {
  private ws: WebSocket | null = null;
  private backoff = MIN_BACKOFF_MS;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private connectTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private url: string, private handlers: ConnectionHandlers) {}

  get isOpen(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  connect(): void {
    clearTimeout(this.retryTimer);
    if (this.ws) return;
    const ws = new WebSocket(this.url);
    this.ws = ws;
    this.connectTimer = setTimeout(() => ws.close(), CONNECT_TIMEOUT_MS);
    ws.onopen = () => {
      clearTimeout(this.connectTimer);
      this.backoff = MIN_BACKOFF_MS;
      this.handlers.onOpen();
    };
    ws.onmessage = (e) => {
      const msg = parseMessage(e.data);
      if (msg) this.handlers.onMessage(msg);
    };
    ws.onclose = () => {
      clearTimeout(this.connectTimer);
      this.ws = null;
      this.handlers.onClose();
      if (!this.handlers.shouldReconnect()) return;
      this.retryTimer = setTimeout(() => this.connect(), this.backoff);
      this.backoff = Math.min(this.backoff * 2, MAX_BACKOFF_MS);
    };
  }

  /** Returns false if the message could not be sent. Nothing is buffered. */
  send(msg: C2S): boolean {
    if (!this.isOpen) return false;
    this.ws!.send(JSON.stringify(msg));
    return true;
  }
}
