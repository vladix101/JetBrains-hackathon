// Result (7.2): build successful / failed, the loser's defeat animation, why they lost and why
// the winner won.

import type { Slot } from '@merge-conflict/shared/constants';
import type { ResultPhase } from '@merge-conflict/shared/protocol';
import { isMirrorTint, type Pose } from '../render/fighters';
import { COLOR, dim, panel, paragraph, secondsLeft, slotColor, text, WIDTH } from '../render/ui';
import { msToTicks, type Scene, type SceneContext } from './scene';

const FEET_Y = 600;
const PANELS_AFTER_MS = 1200;
// Tall enough for a message that wraps onto a second line.
const PANEL_W = 860;
const PANEL_H = 350;
const PANEL_Y = 630;
const fighterX = (slot: Slot) => (slot === 1 ? 480 : WIDTH - 480);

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
      const cx = fighterX(slot);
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

    if (elapsedMs >= PANELS_AFTER_MS) {
      const winner = characters()[fighters[winnerSlot === 1 ? '1' : '2'].characterId];
      this.drawError(ctx, loser);
      this.drawSuccess(ctx, winnerSlot, winner.victory);
    }
    text(ctx, `Next fight in ${secondsLeft(this.state.untilMs)}`, WIDTH / 2, 1008, { size: 32, color: COLOR.muted });
  }

  /** An IDE style error pop-up. */
  private drawError(ctx: CanvasRenderingContext2D, loser: ResultPhase['loser']): void {
    const cx = fighterX(loser.slot);
    const w = PANEL_W;
    this.drawWindow(ctx, cx, COLOR.bad, '!', `P${loser.slot} threw an exception`);
    text(ctx, loser.defeat.error, cx, PANEL_Y + 105, { size: 40, color: '#ff6b68', maxWidth: w - 60 });
    text(ctx, 'WHY YOU LOST', cx, PANEL_Y + 168, { size: 24, color: COLOR.warn });
    text(ctx, loser.defeat.traits, cx, PANEL_Y + 212, { size: 28, color: COLOR.muted, maxWidth: w - 60 });
    paragraph(ctx, loser.defeat.message, cx, PANEL_Y + 265, w - 80, { size: 30 });
  }

  /** The winner's counterpart of the error pop-up. */
  private drawSuccess(
    ctx: CanvasRenderingContext2D, slot: Slot, victory: { title: string; message: string },
  ): void {
    const cx = fighterX(slot);
    this.drawWindow(ctx, cx, COLOR.good, '✓', `P${slot} passed all checks`);
    text(ctx, victory.title, cx, PANEL_Y + 105, { size: 40, color: COLOR.good, maxWidth: PANEL_W - 60 });
    text(ctx, 'WHY YOU WON', cx, PANEL_Y + 168, { size: 24, color: COLOR.warn });
    paragraph(ctx, victory.message, cx, PANEL_Y + 228, PANEL_W - 80, { size: 30 });
  }

  private drawWindow(
    ctx: CanvasRenderingContext2D, cx: number, color: string, icon: string, title: string,
  ): void {
    const x = cx - PANEL_W / 2;
    panel(ctx, x, PANEL_Y, PANEL_W, PANEL_H, color, 'rgba(30,31,34,0.97)');
    ctx.fillStyle = '#3c3f41';
    ctx.fillRect(x + 6, PANEL_Y + 6, PANEL_W - 12, 52);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x + 40, PANEL_Y + 32, 14, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, icon, x + 40, PANEL_Y + 33, { size: 20, outline: false });
    text(ctx, title, x + 68, PANEL_Y + 33, { size: 24, align: 'left', color: COLOR.muted, outline: false });
  }
}
