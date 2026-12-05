// Result (7.2): build successful / failed, the loser's defeat animation and why they lost.

import type { Slot } from '@merge-conflict/shared/constants';
import type { ResultPhase } from '@merge-conflict/shared/protocol';
import { isMirrorTint, type Pose } from '../render/fighters';
import { COLOR, dim, panel, paragraph, secondsLeft, slotColor, text, WIDTH } from '../render/ui';
import { msToTicks, type Scene, type SceneContext } from './scene';

const FEET_Y = 600;
const ERROR_AFTER_MS = 1200;

export class ResultScene implements Scene {
  private startedAt = performance.now();
  private popupAt: number | null = null;

  constructor(private context: SceneContext, private state: ResultPhase) {}

  draw(ctx: CanvasRenderingContext2D, now: number): void {
    const { arena, sprites, characters } = this.context;
    arena.draw(ctx, now);
    dim(ctx, 0.65);

    const elapsedMs = now - this.startedAt;
    const { winnerSlot, fighters, rounds, loser } = this.state;
    const p1 = fighters['1'].characterId;
    const p2 = fighters['2'].characterId;

    for (const slot of [1, 2] as Slot[]) {
      const id = slot === 1 ? p1 : p2;
      const won = slot === winnerSlot;
      const cx = slot === 1 ? 480 : WIDTH - 480;
      text(ctx, won ? 'Build successful' : 'Build failed', cx, 130, {
        size: 76, color: won ? COLOR.good : COLOR.bad,
      });
      text(ctx, `P${slot}  ${characters()[id].name}`, cx, 210, { size: 32, color: slotColor(slot) });

      const pose: Pose = {
        x: cx, y: FEET_Y, face: slot === 1 ? 1 : -1, st: won ? 'WIN' : 'DEFEAT', sf: 0, sd: 0,
        elapsed: msToTicks(elapsedMs), tint: isMirrorTint(slot, p1, p2),
      };
      sprites.draw(ctx, id, pose);
      const from = sprites.popupFrame(id);
      if (!won && from !== null && sprites.frameOf(id, pose) >= from) {
        this.popupAt ??= now;
        sprites.drawDefeatPopup(ctx, id, pose, now - this.popupAt, now);
      }
    }

    text(ctx, `${rounds[0]} : ${rounds[1]}`, WIDTH / 2, 340, { size: 90 });

    if (elapsedMs >= ERROR_AFTER_MS) this.drawError(ctx, loser);
    text(ctx, `Next fight in ${secondsLeft(this.state.untilMs)}`, WIDTH / 2, 1008, { size: 32, color: COLOR.muted });
  }

  /** An IDE style error pop-up. */
  private drawError(ctx: CanvasRenderingContext2D, loser: ResultPhase['loser']): void {
    const x = 360;
    const w = WIDTH - 720;
    const cx = WIDTH / 2;
    panel(ctx, x, 660, w, 300, COLOR.bad, 'rgba(30,31,34,0.97)');
    ctx.fillStyle = '#3c3f41';
    ctx.fillRect(x + 6, 666, w - 12, 52);
    ctx.fillStyle = COLOR.bad;
    ctx.beginPath();
    ctx.arc(x + 40, 692, 14, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, '!', x + 40, 693, { size: 20, outline: false });
    text(ctx, `P${loser.slot} threw an exception`, x + 68, 693, {
      size: 24, align: 'left', color: COLOR.muted, outline: false,
    });
    text(ctx, loser.defeat.error, cx, 762, { size: 48, color: '#ff6b68', maxWidth: w - 60 });
    text(ctx, 'WHY YOU LOST', cx, 822, { size: 24, color: COLOR.warn });
    text(ctx, loser.defeat.traits, cx, 862, { size: 28, color: COLOR.muted, maxWidth: w - 60 });
    paragraph(ctx, loser.defeat.message, cx, 912, w - 80, { size: 34 });
  }
}
