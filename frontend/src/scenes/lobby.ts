// Lobby (7.2): the two join QRs.

import type { Slot } from '@merge-conflict/shared/constants';
import type { LobbyPhase } from '@merge-conflict/shared/protocol';
import { joinUrl } from '../joinUrl';
import { COLOR, dim, HEIGHT, panel, qr, slotColor, text, WIDTH } from '../render/ui';
import type { Scene, SceneContext } from './scene';

const QR_SIZE = 420;
const QR_Y = 396;
const LABELS: Record<Slot, string> = { 1: 'PLAYER 1 — WORKS ON MY MACHINE', 2: 'PLAYER 2 — NOT ON MINE' };

/** The small queue-only QR, bottom right, in the lobby and during fights. */
export function cornerQr(ctx: CanvasRenderingContext2D, base: string, queueLength: number): void {
  if (!base) return;
  const size = 132;
  const x = WIDTH - 96 - size;
  const y = HEIGHT - 54 - size;
  qr(ctx, joinUrl(base), x, y, size);
  text(ctx, 'Scan to join the queue', x - 20, y + size - 20, { size: 22, align: 'right' });
  if (queueLength > 0) {
    text(ctx, `Queue: ${queueLength}`, x - 20, y + size - 56, { size: 28, color: COLOR.warn, align: 'right' });
  }
}

export class LobbyScene implements Scene {
  constructor(private context: SceneContext, private state: LobbyPhase) {}

  update(state: LobbyPhase): void {
    const ready = (s: LobbyPhase) => s.slots.filter((slot) => slot.status === 'READY').length;
    if (ready(state) > ready(this.state)) this.context.audio.play('ui');
    this.state = state;
  }

  draw(ctx: CanvasRenderingContext2D, now: number): void {
    const { arena, joinBase } = this.context;
    arena.draw(ctx, now);
    dim(ctx, 0.55);

    text(ctx, 'MERGE CONFLICT', WIDTH / 2, 130, { size: 130, title: true });
    text(ctx, 'Resolve it with your fists.', WIDTH / 2, 235, { size: 36, color: COLOR.muted });
    text(ctx, 'SCAN TO FIGHT', WIDTH / 2, 320, { size: 52 });

    const base = joinBase();
    for (const { slot, status } of this.state.slots) {
      const cx = WIDTH / 2 + (slot === 1 ? -480 : 480);
      const x = cx - QR_SIZE / 2;
      panel(ctx, x - 14, QR_Y - 14, QR_SIZE + 28, QR_SIZE + 28, slotColor(slot));
      if (status === 'READY') {
        text(ctx, `P${slot} READY ✓`, cx, QR_Y + QR_SIZE / 2, { size: 56, color: COLOR.good });
      } else if (base) {
        qr(ctx, joinUrl(base, slot), x, QR_Y, QR_SIZE);
      }
      text(ctx, LABELS[slot], cx, QR_Y + QR_SIZE + 56, { size: 30, color: slotColor(slot) });
    }

    text(ctx, 'VS', WIDTH / 2, QR_Y + QR_SIZE / 2, { size: 110, title: true });
    if (this.state.slots.filter((s) => s.status === 'READY').length === 1) {
      const dots = Math.floor(now / 400) % 4;
      text(ctx, `Waiting for challenger${'.'.repeat(dots)}`, WIDTH / 2, QR_Y + QR_SIZE / 2 + 110, {
        size: 30, color: COLOR.warn,
      });
    }

    cornerQr(ctx, base, this.state.queueLength);

    if (this.state.banner === 'LETS_FIGHT') {
      dim(ctx, 0.75);
      text(ctx, "LET'S FIGHT!", WIDTH / 2, HEIGHT / 2, { size: 190, title: true });
    }
  }
}
