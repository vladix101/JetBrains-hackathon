// `?dev=1`: the keyboard acts as two virtual controllers (7.1).

import { INPUT, type Slot } from '@merge-conflict/shared/constants';
import type { Connection } from './connection';

const KEEPALIVE_MS = 2000;

export const KEY_MAP: Record<string, { slot: Slot; bit: number }> = {
  KeyA: { slot: 1, bit: INPUT.LEFT },
  KeyD: { slot: 1, bit: INPUT.RIGHT },
  KeyW: { slot: 1, bit: INPUT.UP },
  KeyS: { slot: 1, bit: INPUT.DOWN },
  KeyJ: { slot: 1, bit: INPUT.PUNCH },
  KeyK: { slot: 1, bit: INPUT.ULT },
  ArrowLeft: { slot: 2, bit: INPUT.LEFT },
  ArrowRight: { slot: 2, bit: INPUT.RIGHT },
  ArrowUp: { slot: 2, bit: INPUT.UP },
  ArrowDown: { slot: 2, bit: INPUT.DOWN },
  Digit1: { slot: 2, bit: INPUT.PUNCH },
  Numpad1: { slot: 2, bit: INPUT.PUNCH },
  Digit2: { slot: 2, bit: INPUT.ULT },
  Numpad2: { slot: 2, bit: INPUT.ULT },
};

export function startDevInput(connection: Connection): void {
  const bits: Record<Slot, number> = { 1: 0, 2: 0 };
  const send = (slot: Slot) => connection.send({ t: 'devInput', slot, bits: bits[slot] });

  const set = (e: KeyboardEvent, down: boolean) => {
    const key = KEY_MAP[e.code];
    if (!key) return;
    e.preventDefault();
    const next = down ? bits[key.slot] | key.bit : bits[key.slot] & ~key.bit;
    if (next === bits[key.slot]) return;
    bits[key.slot] = next;
    send(key.slot);
  };

  addEventListener('keydown', (e) => set(e, true));
  addEventListener('keyup', (e) => set(e, false));
  addEventListener('blur', () => {
    for (const slot of [1, 2] as const) {
      bits[slot] = 0;
      send(slot);
    }
  });
  setInterval(() => {
    send(1);
    send(2);
  }, KEEPALIVE_MS);
}
