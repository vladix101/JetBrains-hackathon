// Result (7.2), in the arcade look of the select screens: who won, build successful / failed, the
// loser's defeat animation, why they lost and why the winner won.

import type { Slot } from '@merge-conflict/shared/constants';
import type { ResultPhase } from '@merge-conflict/shared/protocol';
import { isMirrorTint, type Pose } from '../render/fighters';
import { bevel, COLOR, dim, panel, paragraph, secondsLeft, slotColor, text, WIDTH } from '../render/ui';
import { TAGS } from './characterSelect';
import { msToTicks, type Scene, type SceneContext } from './scene';

/** One panel per player, placed like on character select. */
const PANEL = { y: 210, w: 840, h: 790 };
const FEET_Y = 706;
/** The box under the fighter that says why; tall enough for a message that wraps onto two lines. */
const BOX = { y: 724, w: 780, h: 250 };
const BOXES_AFTER_MS = 1200;
const panelX = (slot: Slot) => (slot === 1 ? 80 : WIDTH - 80 - PANEL.w);

export class ResultScene implements Scene {
  private startedAt = performance.now();
  private popupAt: number | null = null;

  constructor(private context: SceneContext, private state: ResultPhase) {}

  draw(ctx: CanvasRenderingContext2D, now: number): void {
    const { arena, characters } = this.context;
    arena.draw(ctx, now);
    dim(ctx, 0.72);

    const elapsedMs = Math.max(0, now - this.startedAt);
    const { winnerSlot, fighters, rounds, loser } = this.state;

    text(ctx, `P${winnerSlot} WINS!`, WIDTH / 2, 90, { size: 90, title: true });
    text(ctx, `${rounds[0]} : ${rounds[1]}`, WIDTH / 2, 170, { size: 48 });

    for (const slot of [1, 2] as Slot[]) this.drawPlayer(ctx, slot, elapsedMs, now);

    if (elapsedMs >= BOXES_AFTER_MS) {
      const winner = characters()[fighters[winnerSlot === 1 ? '1' : '2'].characterId];
      this.drawDefeat(ctx, loser);
      this.drawVictory(ctx, winnerSlot, winner.victory);
    }
    text(ctx, `NEXT FIGHT IN ${secondsLeft(this.state.untilMs)}`, WIDTH / 2, 1040, { size: 32, color: COLOR.muted });
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, slot: Slot, elapsedMs: number, now: number): void {
    const { sprites, characters } = this.context;
    const { winnerSlot, fighters } = this.state;
    const won = slot === winnerSlot;
    const x = panelX(slot);
    const cx = x + PANEL.w / 2;
    const color = slotColor(slot);
    const p1 = fighters['1'].characterId;
    const p2 = fighters['2'].characterId;
    const id = slot === 1 ? p1 : p2;

    panel(ctx, x, PANEL.y, PANEL.w, PANEL.h, won ? COLOR.warn : COLOR.frame);
    bevel(ctx, x + 30, PANEL.y + 26, 90, 56, color);
    text(ctx, `${slot}P`, x + 75, PANEL.y + 55, { size: 32 });
    text(ctx, TAGS[slot], x + 140, PANEL.y + 55, { size: 22, color: COLOR.muted, align: 'left' });
    text(ctx, characters()[id].name.toUpperCase(), x + PANEL.w - 30, PANEL.y + 55, {
      size: 28, color, align: 'right', maxWidth: 360,
    });

    const pose: Pose = {
      x: cx, y: FEET_Y, face: slot === 1 ? 1 : -1, st: won ? 'WIN' : 'DEFEAT', sf: 0, sd: 0,
      elapsed: msToTicks(elapsedMs), tint: isMirrorTint(slot, p1, p2),
    };
    sprites.draw(ctx, id, pose);
    // Over the fighter, so that a tall one passes behind it.
    bevel(ctx, cx - 360, PANEL.y + 96, 720, 64, won ? COLOR.good : COLOR.bad);
    text(ctx, won ? 'BUILD SUCCESSFUL' : 'BUILD FAILED', cx, PANEL.y + 129, { size: 42 });
    const from = sprites.popupFrame(id);
    if (!won && from !== null && sprites.frameOf(id, pose) >= from) {
      this.popupAt ??= now;
      sprites.drawDefeatPopup(ctx, id, pose, now - this.popupAt, now);
    }
  }

  private drawDefeat(ctx: CanvasRenderingContext2D, loser: ResultPhase['loser']): void {
    const cx = this.drawBox(ctx, loser.slot, COLOR.bad, loser.defeat.error, 'WHY YOU LOST');
    text(ctx, loser.defeat.traits, cx, BOX.y + 130, { size: 26, color: COLOR.muted, maxWidth: BOX.w - 60 });
    paragraph(ctx, loser.defeat.message, cx, BOX.y + 177, BOX.w - 60, { size: 28 });
  }

  /** The winner's counterpart. */
  private drawVictory(
    ctx: CanvasRenderingContext2D, slot: Slot, victory: { title: string; message: string },
  ): void {
    const cx = this.drawBox(ctx, slot, COLOR.good, victory.title, 'WHY YOU WON');
    paragraph(ctx, victory.message, cx, BOX.y + 150, BOX.w - 60, { size: 28 });
  }

  /** The frame and headings both boxes share; returns the box's center. */
  private drawBox(
    ctx: CanvasRenderingContext2D, slot: Slot, color: string, title: string, why: string,
  ): number {
    const cx = panelX(slot) + PANEL.w / 2;
    panel(ctx, cx - BOX.w / 2, BOX.y, BOX.w, BOX.h, color, '#07090f');
    text(ctx, title, cx, BOX.y + 45, { size: 38, color, maxWidth: BOX.w - 60 });
    text(ctx, why, cx, BOX.y + 90, { size: 24, color: COLOR.warn });
    return cx;
  }
}
