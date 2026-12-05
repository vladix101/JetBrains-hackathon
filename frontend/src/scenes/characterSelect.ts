// Character select on the big screen (7.2). The picks are secret until both have locked in; then
// they are revealed and announced.

import type { CharacterId, Slot } from '@merge-conflict/shared/constants';
import type { CharacterSelectPhase, PickState } from '@merge-conflict/shared/protocol';
import { isMirrorTint } from '../render/fighters';
import { bevel, COLOR, dim, panel, slotColor, text, WIDTH } from '../render/ui';
import { msToTicks, type Scene, type SceneContext } from './scene';

const PANEL_W = 840;
export const TAGS: Record<Slot, string> = { 1: 'WORKS ON MY MACHINE', 2: 'NOT ON MINE' };

export class CharacterSelectScene implements Scene {
  /** Both picks, from the moment both have locked in. */
  private matchup: { picks: [CharacterId, CharacterId]; at: number } | null = null;

  constructor(private context: SceneContext, private state: CharacterSelectPhase) {
    this.noteMatchup();
  }

  update(state: CharacterSelectPhase): void {
    const locks = (s: CharacterSelectPhase) => s.slots.filter((slot) => slot.locked).length;
    if (locks(state) > locks(this.state)) this.context.audio.play('ui');
    this.state = state;
    this.noteMatchup();
  }

  private noteMatchup(): void {
    const [p1, p2] = this.state.slots.map((s) => (s.locked ? s.characterId : null));
    if (this.matchup || !p1 || !p2) return;
    this.matchup = { picks: [p1, p2], at: performance.now() };
    this.context.audio.announce([`name_${p1}`, 'versus', `name_${p2}`]);
  }

  draw(ctx: CanvasRenderingContext2D, now: number): void {
    this.context.arena.draw(ctx, now);
    dim(ctx, 0.72);
    text(ctx, this.matchup ? 'THE MATCHUP' : 'SELECT YOUR IDE', WIDTH / 2, 100, { size: 80, title: true });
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

    if (this.matchup) {
      this.drawFighter(ctx, slot, cx, now);
      return;
    }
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

  private drawFighter(ctx: CanvasRenderingContext2D, slot: Slot, cx: number, now: number): void {
    const { sprites, characters } = this.context;
    const { picks, at } = this.matchup!;
    const id = picks[slot - 1]!;
    sprites.draw(ctx, id, {
      x: cx, y: 880, face: slot === 1 ? 1 : -1, st: 'IDLE', sf: 0, sd: 0, zoom: 1.6,
      elapsed: Math.floor(msToTicks(Math.max(0, now - at))),
      tint: isMirrorTint(slot, ...picks),
    });
    bevel(ctx, cx - 250, 930, 500, 66, slotColor(slot));
    text(ctx, characters()[id].name, cx, 964, { size: 40 });
  }
}
