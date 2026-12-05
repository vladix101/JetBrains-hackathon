// ?debug=1 overlay: live bits, RTT and seq (8.4).

import { el } from './dom';

export class DebugOverlay {
  private node = el('pre', 'debug-overlay');
  private bits = 0;
  private seq = 0;
  private rtt: number | null = null;

  constructor(parent: HTMLElement) {
    parent.append(this.node);
    this.render();
  }

  setInput(bits: number, seq: number): void {
    this.bits = bits;
    this.seq = seq;
    this.render();
  }

  setRtt(ms: number): void {
    this.rtt = Math.round(ms);
    this.render();
  }

  private render(): void {
    const bits = this.bits.toString(2).padStart(5, '0');
    this.node.textContent = `bits ${bits} (${this.bits})\nseq  ${this.seq}\nrtt  ${this.rtt ?? '–'} ms`;
  }
}
