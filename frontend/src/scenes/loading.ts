// Loading (7.2): the matchup and a tip. The server decides how long it lasts.

import type { Slot } from '@merge-conflict/shared/constants';
import type { LoadingPhase } from '@merge-conflict/shared/protocol';
import { CHARACTER_COLOR, isMirrorTint } from '../render/fighters';
import { bevel, COLOR, dim, panel, paragraph, slotColor, text, WIDTH } from '../render/ui';
import { msToTicks, type Scene, type SceneContext } from './scene';

const FEET_Y = 600;

export class LoadingScene implements Scene {
  private startedAt = performance.now();

  constructor(private context: SceneContext, private state: LoadingPhase) {}

  draw(ctx: CanvasRenderingContext2D, now: number): void {
    const { arena, sprites, characters } = this.context;
    arena.draw(ctx, now);
    dim(ctx, 0.65);

    const { p1, p2 } = this.state.matchup;
    for (const [slot, id] of [[1, p1], [2, p2]] as [Slot, typeof p1][]) {
      const cx = slot === 1 ? 480 : WIDTH - 480;
      sprites.draw(ctx, id, {
        x: cx, y: FEET_Y, face: slot === 1 ? 1 : -1, st: 'IDLE', sf: 0, sd: 0,
        elapsed: msToTicks(now), tint: isMirrorTint(slot, p1, p2), zoom: sprites.hasArt(id) ? 1.2 : 1,
      });
      text(ctx, `P${slot}`, cx, 120, { size: 40, color: slotColor(slot) });
      text(ctx, characters()[id].name.toUpperCase(), cx, 660, { size: 56, color: CHARACTER_COLOR[id] });
    }
    text(ctx, 'VS', WIDTH / 2, 380, { size: 170, title: true });

    panel(ctx, 220, 730, WIDTH - 440, 240);
    text(ctx, 'TIP', WIDTH / 2, 776, { size: 28, color: COLOR.warn });
    paragraph(ctx, this.state.tip.text, WIDTH / 2, 840, WIDTH - 560, { size: 46 });

    const progress = Math.min(1, (now - this.startedAt) / Math.max(1, this.state.minMs));
    ctx.fillStyle = '#000';
    ctx.fillRect(216, 994, WIDTH - 432, 24);
    bevel(ctx, 220, 998, (WIDTH - 440) * progress, 16, '#3574f0');
  }
}
