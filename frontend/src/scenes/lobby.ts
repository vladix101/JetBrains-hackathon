// Lobby (7.2): the two join QRs.

import type { Slot } from '@merge-conflict/shared/constants';
import type { LobbyPhase } from '@merge-conflict/shared/protocol';
import { joinUrl } from '../joinUrl';
import { bevel, COLOR, dim, HEIGHT, panel, qr, slotColor, text, WIDTH } from '../render/ui';
import { TAGS } from './characterSelect';
import type { Scene, SceneContext } from './scene';

const QR_SIZE = 420;
const QR_Y = 396;

/** How many people are waiting, bottom right, in the lobby and during fights. */
export function queueCount(ctx: CanvasRenderingContext2D, queueLength: number): void {
  if (queueLength <= 0) return;
  text(ctx, `Queue: ${queueLength}`, WIDTH - 96, HEIGHT - 74, { size: 28, color: COLOR.warn, align: 'right' });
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

    text(ctx, 'MERGE CONFLICT', WIDTH / 2, 128, { size: 112, title: true });
    text(ctx, 'RESOLVE IT WITH YOUR FISTS.', WIDTH / 2, 237, { size: 60, title: true, maxWidth: WIDTH - 192 });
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
      // The color font cannot take the player color, so that goes on the block above the tag.
      bevel(ctx, cx - 110, QR_Y + QR_SIZE + 26, 220, 42, slotColor(slot));
      text(ctx, `PLAYER ${slot}`, cx, QR_Y + QR_SIZE + 48, { size: 28 });
      text(ctx, TAGS[slot], cx, QR_Y + QR_SIZE + 96, { size: 40, title: true });
    }

    text(ctx, 'VS', WIDTH / 2, QR_Y + QR_SIZE / 2, { size: 110, title: true });
    if (this.state.slots.filter((s) => s.status === 'READY').length === 1) {
      const dots = Math.floor(now / 400) % 4;
      text(ctx, `Waiting for challenger${'.'.repeat(dots)}`, WIDTH / 2, QR_Y + QR_SIZE / 2 + 110, {
        size: 30, color: COLOR.warn,
      });
    }

    queueCount(ctx, this.state.queueLength);

    if (this.state.banner === 'LETS_FIGHT') {
      dim(ctx, 0.75);
      text(ctx, "LET'S FIGHT!", WIDTH / 2, HEIGHT / 2, { size: 130, title: true });
    }
  }
}
