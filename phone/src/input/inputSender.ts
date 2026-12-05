// Change-only send, keepalive, reset (8.3, 3.3).

export const KEEPALIVE_MS = 2000;
export const MAX_PER_SECOND = 60;

export interface InputSenderOptions {
  /** Returns false if the message could not be sent. */
  send(msg: { t: 'input'; seq: number; bits: number }): boolean;
  onSent?(bits: number, seq: number): void;
}

export class InputSender {
  private bits = 0;
  private sentBits: number | null = null;
  private seq = 0;
  private active = false;
  private sentAt: number[] = [];
  private keepalive: ReturnType<typeof setInterval> | undefined;
  private deferred: ReturnType<typeof setTimeout> | undefined;

  constructor(private options: InputSenderOptions) {}

  /** Active only while the fight controller is on screen and connected. */
  start(): void {
    if (this.active) return;
    this.active = true;
    this.bits = 0;
    this.sentBits = null;
    this.flush();
    this.restartKeepalive();
  }

  stop(): void {
    if (!this.active) return;
    this.reset();
    this.active = false;
    clearInterval(this.keepalive);
    clearTimeout(this.deferred);
    this.deferred = undefined;
  }

  set(bits: number): void {
    if (!this.active) return;
    this.bits = bits;
    this.flush();
  }

  /** Release everything: pointercancel, blur, visibilitychange, lost connection. */
  reset(): void {
    this.set(0);
  }

  private flush(): void {
    if (this.bits === this.sentBits || this.deferred !== undefined) return;
    const now = Date.now();
    this.sentAt = this.sentAt.filter((t) => now - t < 1000);
    // A sliding window instead of fixed spacing, so quick taps are never merged away.
    if (this.sentAt.length >= MAX_PER_SECOND) {
      this.deferred = setTimeout(() => {
        this.deferred = undefined;
        this.flush();
      }, this.sentAt[0]! + 1000 - now);
      return;
    }
    this.transmit();
    this.restartKeepalive();
  }

  private transmit(): void {
    const msg = { t: 'input' as const, seq: this.seq + 1, bits: this.bits };
    if (!this.options.send(msg)) {
      this.sentBits = null;
      return;
    }
    this.seq = msg.seq;
    this.sentBits = msg.bits;
    this.sentAt.push(Date.now());
    this.options.onSent?.(msg.bits, msg.seq);
  }

  private restartKeepalive(): void {
    clearInterval(this.keepalive);
    this.keepalive = setInterval(() => this.transmit(), KEEPALIVE_MS);
  }
}
