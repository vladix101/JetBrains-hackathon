// Controller WebSocket with auto-reconnect and a heartbeat (8.1).

import type { C2S, S2CController } from '@merge-conflict/shared/protocol';

const MIN_BACKOFF_MS = 200;
const MAX_BACKOFF_MS = 2000;
const CONNECT_TIMEOUT_MS = 5000;
export const HEARTBEAT_MS = 2000;
/** A socket that leaves a heartbeat unanswered for this long is dead. */
export const STALE_MS = 6000;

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
  private heartbeat: ReturnType<typeof setInterval> | undefined;
  /** When the oldest unanswered heartbeat was sent. */
  private waitingSince: number | null = null;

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
      this.waitingSince = null;
      this.heartbeat = setInterval(() => this.beat(), HEARTBEAT_MS);
      this.handlers.onOpen();
    };
    ws.onmessage = (e) => {
      this.waitingSince = null;
      const msg = parseMessage(e.data);
      if (msg) this.handlers.onMessage(msg);
    };
    ws.onclose = (e) => {
      // The reason also says `replaced`, in case the `error` message did not arrive.
      if (e.reason === 'replaced') {
        this.handlers.onMessage({ t: 'error', code: 'replaced', message: 'Opened somewhere else.' });
      }
      this.closed();
    };
  }

  /**
   * Ask the server for a sign of life. A phone that slept or changed networks can hold a socket that
   * still looks open but delivers nothing, so the screen would stay on whatever it last heard.
   */
  beat(): void {
    if (!this.isOpen) return;
    const now = Date.now();
    if (this.waitingSince !== null && now - this.waitingSince >= STALE_MS) {
      this.drop();
      return;
    }
    this.waitingSince ??= now;
    this.send({ t: 'ping', ts: now, auto: true });
  }

  /** Give up on a dead socket without waiting for its close event, which can take minutes. */
  private drop(): void {
    const ws = this.ws!;
    ws.onopen = ws.onmessage = ws.onclose = null;
    ws.close();
    this.closed();
  }

  private closed(): void {
    clearTimeout(this.connectTimer);
    clearInterval(this.heartbeat);
    this.ws = null;
    this.handlers.onClose();
    if (!this.handlers.shouldReconnect()) return;
    this.retryTimer = setTimeout(() => this.connect(), this.backoff);
    this.backoff = Math.min(this.backoff * 2, MAX_BACKOFF_MS);
  }

  /** Returns false if the message could not be sent. Nothing is buffered. */
  send(msg: C2S): boolean {
    if (!this.isOpen) return false;
    this.ws!.send(JSON.stringify(msg));
    return true;
  }
}
