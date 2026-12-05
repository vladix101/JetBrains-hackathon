// Character select on the big screen (7.2). The picks are secret: only who has locked in shows.

import type { Slot } from '@merge-conflict/shared/constants';
import type { CharacterSelectPhase, PickState } from '@merge-conflict/shared/protocol';
import { bevel, COLOR, dim, panel, slotColor, text, WIDTH } from '../render/ui';
import type { Scene, SceneContext } from './scene';

const PANEL_W = 840;
const TAGS: Record<Slot, string> = { 1: 'WORKS ON MY MACHINE', 2: 'NOT ON MINE' };

export class CharacterSelectScene implements Scene {
  constructor(private context: SceneContext, private state: CharacterSelectPhase) {}

  update(state: CharacterSelectPhase): void {
    const locks = (s: CharacterSelectPhase) => s.slots.filter((slot) => slot.locked).length;
    if (locks(state) > locks(this.state)) this.context.audio.play('ui');
    this.state = state;
  }

  draw(ctx: CanvasRenderingContext2D, now: number): void {
    this.context.arena.draw(ctx, now);
    dim(ctx, 0.72);
    text(ctx, 'SELECT YOUR IDE', WIDTH / 2, 100, { size: 80, title: true });
    for (const pick of this.state.slots) this.drawPlayer(ctx, pick.slot, pick, now);
    text(ctx, 'VS', WIDTH / 2, 420, { size: 90, title: true });
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, slot: Slot, pick: PickState, now: number): void {
    const x = slot === 1 ? 80 : WIDTH - 80 - PANEL_W;
    const cx = x + PANEL_W / 2;
    const color = slotColor(slot);
    panel(ctx, x, 180, PANEL_W, 840, pick.locked ? color : COLOR.frame);
    bevel(ctx, x + 30, 206, 90, 56, color);
    text(ctx, `${slot}P`, x + 75, 235, { size: 32 });
    text(ctx, TAGS[slot], x + 140, 235, { size: 22, color: COLOR.muted, align: 'left' });

    text(ctx, '?', cx, 540, { size: 320, color: pick.locked ? color : COLOR.frame });
    text(ctx, 'HIDDEN UNTIL THE FIGHT', cx, 800, { size: 28, color: COLOR.muted });

    const blink = Math.floor(now / 420) % 2 === 0;
    if (pick.locked) {
      bevel(ctx, cx - 250, 930, 500, 66, color);
      text(ctx, 'LOCKED IN', cx, 964, { size: 40 });
    } else if (blink) {
      text(ctx, 'CHOOSING...', cx, 964, { size: 34, color: COLOR.muted });
    }
  }
}
