import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputSender, MAX_PER_SECOND } from '../src/input/inputSender';

type Sent = { seq: number; bits: number };

function setup() {
  const sent: Sent[] = [];
  const link = { up: true };
  const sender = new InputSender({
    send: ({ seq, bits }) => {
      if (link.up) sent.push({ seq, bits });
      return link.up;
    },
  });
  return { sender, sent, link, bits: () => sent.map((m) => m.bits) };
}

describe('InputSender', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('sends nothing until started', () => {
    const { sender, sent } = setup();
    sender.set(1);
    vi.advanceTimersByTime(5000);
    expect(sent).toEqual([]);
  });

  it('sends only changes, with an increasing seq', () => {
    const { sender, sent } = setup();
    sender.start();
    sender.set(1);
    sender.set(1);
    sender.set(9);
    expect(sent).toEqual([{ seq: 1, bits: 0 }, { seq: 2, bits: 1 }, { seq: 3, bits: 9 }]);
  });

  it('repeats the current bits every 2 s', () => {
    const { sender, bits } = setup();
    sender.start();
    sender.set(2);
    vi.advanceTimersByTime(1999);
    expect(bits()).toEqual([0, 2]);
    vi.advanceTimersByTime(1);
    expect(bits()).toEqual([0, 2, 2]);
    vi.advanceTimersByTime(2000);
    expect(bits()).toEqual([0, 2, 2, 2]);
  });

  it('sends 0 on reset', () => {
    const { sender, bits } = setup();
    sender.start();
    sender.set(10);
    sender.reset();
    expect(bits()).toEqual([0, 10, 0]);
  });

  it('releases on stop and then goes silent', () => {
    const { sender, bits } = setup();
    sender.start();
    sender.set(1);
    sender.stop();
    vi.advanceTimersByTime(10_000);
    sender.set(2);
    expect(bits()).toEqual([0, 1, 0]);
  });

  it('never exceeds the rate limit and still delivers the latest bits', () => {
    const { sender, sent, bits } = setup();
    sender.start();
    for (let i = 0; i < 200; i++) sender.set(i % 2 ? 1 : 2);
    expect(sent.length).toBe(MAX_PER_SECOND);
    vi.advanceTimersByTime(1000);
    expect(sent.length).toBe(MAX_PER_SECOND + 1);
    expect(bits().at(-1)).toBe(1);
  });

  it('retries bits that could not be sent', () => {
    const { sender, link, bits } = setup();
    sender.start();
    link.up = false;
    sender.set(1);
    link.up = true;
    sender.set(1);
    expect(bits()).toEqual([0, 1]);
  });
});
