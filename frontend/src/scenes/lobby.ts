// Lobby (7.2): the two join QRs.

import type { Slot } from '@merge-conflict/shared/constants';
import type { LobbyPhase } from '@merge-conflict/shared/protocol';
import { joinUrl } from '../joinUrl';
import { bevel, COLOR, dim, HEIGHT, panel, qr, slotColor, text, WIDTH } from '../render/ui';
import type { Scene, SceneContext } from './scene';

/** `MERGE CONFLICT` and the two lines of the tagline are all one size. */
const TITLE_SIZE = 88;
const QR_SIZE = 360;
const QR_Y = 428;
/** The player tags, broken in two so they can be big. */
const TAG_LINES: Record<Slot, [string, string]> = { 1: ['WORKS ON', 'MY MACHINE'], 2: ['NOT ON', 'MINE'] };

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

    // A little more room under the name than between the two lines of the tagline.
    text(ctx, 'MERGE CONFLICT', WIDTH / 2, 94, { size: TITLE_SIZE, title: true });
    text(ctx, 'RESOLVE IT WITH', WIDTH / 2, 204, { size: TITLE_SIZE, title: true });
    text(ctx, 'YOUR FISTS', WIDTH / 2, 294, { size: TITLE_SIZE, title: true });
    text(ctx, 'SCAN TO FIGHT', WIDTH / 2, 378, { size: 46 });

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
      TAG_LINES[slot].forEach((line, i) => {
        text(ctx, line, cx, QR_Y + QR_SIZE + 112 + i * 68, { size: 56, title: true });
      });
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
