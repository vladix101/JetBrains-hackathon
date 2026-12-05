import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Connection, HEARTBEAT_MS, STALE_MS, type ConnectionHandlers } from '../src/connection';

class FakeSocket {
  static OPEN = 1;
  static all: FakeSocket[] = [];
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: { reason: string }) => void) | null = null;
  constructor() {
    FakeSocket.all.push(this);
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  send(data: string) {
    this.sent.push(data);
  }
  /** Like a dead socket: closing never completes by itself. */
  close() {
    this.readyState = 2;
  }
}

function setup() {
  const handlers = {
    onOpen: vi.fn(),
    onMessage: vi.fn(),
    onClose: vi.fn(),
    shouldReconnect: vi.fn(() => true),
  } satisfies ConnectionHandlers;
  new Connection('ws://test', handlers).connect();
  FakeSocket.all[0]!.open();
  return { handlers, socket: FakeSocket.all[0]! };
}

describe('Connection', () => {
  beforeEach(() => {
    FakeSocket.all = [];
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', FakeSocket);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('stays connected while heartbeats are answered', () => {
    const { handlers, socket } = setup();
    for (let i = 0; i < 10; i++) {
      vi.advanceTimersByTime(HEARTBEAT_MS);
      socket.onmessage!({ data: '{"t":"pong","ts":1}' });
    }
    expect(JSON.parse(socket.sent[0]!)).toMatchObject({ t: 'ping', auto: true });
    expect(handlers.onClose).not.toHaveBeenCalled();
  });

  it('drops a silent socket and opens a new one', () => {
    const { handlers } = setup();
    vi.advanceTimersByTime(HEARTBEAT_MS + STALE_MS);
    expect(handlers.onClose).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(HEARTBEAT_MS);
    expect(FakeSocket.all).toHaveLength(2);
  });

  it('treats the close reason `replaced` like the error message', () => {
    const { handlers, socket } = setup();
    socket.onclose!({ reason: 'replaced' });
    expect(handlers.onMessage).toHaveBeenCalledWith(expect.objectContaining({ t: 'error', code: 'replaced' }));
  });
});
