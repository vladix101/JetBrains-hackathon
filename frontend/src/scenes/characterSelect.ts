// Character select on the big screen (7.2), in the style of the phone's design.

import type { CharacterId, Slot } from '@merge-conflict/shared/constants';
import type { CharacterSelectPhase, PickState } from '@merge-conflict/shared/protocol';
import { CHARACTER_COLOR, isMirrorTint } from '../render/fighters';
import { bevel, COLOR, dim, panel, slotColor, text, WIDTH } from '../render/ui';
import { msToTicks, type Scene, type SceneContext } from './scene';

const STATS = ['speed', 'power', 'defense', 'range'] as const;
const STAT_MAX = 5;
const PANEL_W = 840;
const FEET_Y = 580;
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
    const [p1, p2] = [this.state.slots[0]?.characterId, this.state.slots[1]?.characterId];
    for (const pick of this.state.slots) {
      const tint = !!p1 && !!p2 && isMirrorTint(pick.slot, p1, p2);
      this.drawPlayer(ctx, pick.slot, pick, tint, now);
    }
    text(ctx, 'VS', WIDTH / 2, 420, { size: 90, title: true });
  }

  private drawPlayer(
    ctx: CanvasRenderingContext2D, slot: Slot, pick: PickState, tint: boolean, now: number,
  ): void {
    const x = slot === 1 ? 80 : WIDTH - 80 - PANEL_W;
    const cx = x + PANEL_W / 2;
    const color = slotColor(slot);
    panel(ctx, x, 180, PANEL_W, 840, pick.locked ? color : COLOR.frame);
    bevel(ctx, x + 30, 206, 90, 56, color);
    text(ctx, `${slot}P`, x + 75, 235, { size: 32 });
    text(ctx, TAGS[slot], x + 140, 235, { size: 22, color: COLOR.muted, align: 'left' });

    if (!pick.characterId) {
      text(ctx, '?', cx, 440, { size: 220, color: COLOR.frame });
    } else {
      this.drawPick(ctx, pick.characterId, slot, tint, cx, now);
    }

    const blink = Math.floor(now / 420) % 2 === 0;
    if (pick.locked) {
      bevel(ctx, cx - 250, 930, 500, 66, color);
      text(ctx, 'LOCKED IN', cx, 964, { size: 40 });
    } else if (blink) {
      text(ctx, 'CHOOSING...', cx, 964, { size: 34, color: COLOR.muted });
    }
  }

  private drawPick(
    ctx: CanvasRenderingContext2D, id: CharacterId, slot: Slot, tint: boolean, cx: number, now: number,
  ): void {
    const character = this.context.characters()[id];
    const hero = CHARACTER_COLOR[id];

    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = hero;
    ctx.beginPath();
    ctx.ellipse(cx, FEET_Y, 190, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const art = this.context.sprites.hasArt(id);
    this.context.sprites.draw(ctx, id, {
      x: cx, y: FEET_Y, face: slot === 1 ? 1 : -1, st: 'IDLE', sf: 0, sd: 0,
      elapsed: msToTicks(now), tint, zoom: art ? 1 : 0.9,
    });

    text(ctx, character.name.toUpperCase(), cx, 626, { size: 48, color: hero });
    text(ctx, `${character.title} / ${character.language}`.toUpperCase(), cx, 672, {
      size: 20, color: COLOR.muted,
    });
    text(ctx, `ULTIMATE: ${character.ult.name.toUpperCase()}`, cx, 718, { size: 26, color: hero });

    STATS.forEach((stat, row) => {
      const y = 750 + row * 40;
      text(ctx, stat.toUpperCase(), cx - 100, y + 14, { size: 22, align: 'right' });
      for (let i = 0; i < STAT_MAX; i++) {
        const bx = cx - 76 + i * 56;
        ctx.fillStyle = '#000';
        ctx.fillRect(bx - 3, y - 3, 54, 34);
        if (i < character.ui[stat]) bevel(ctx, bx, y, 48, 28, hero);
        else {
          ctx.fillStyle = COLOR.empty;
          ctx.fillRect(bx, y, 48, 28);
        }
      }
    });
  }
}
