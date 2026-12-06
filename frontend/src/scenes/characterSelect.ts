// Character select on the big screen (7.2), for the audience: each side follows what its player is
// browsing on the phone, with the roster below. Once both have locked in, the matchup is announced.

import { CHARACTER_IDS, type CharacterId, type Slot } from '@merge-conflict/shared/constants';
import type { CharacterSelectPhase, PickState } from '@merge-conflict/shared/protocol';
import { CHARACTER_COLOR, isMirrorTint } from '../render/fighters';
import { bevel, COLOR, dim, panel, paragraph, slotColor, text, WIDTH } from '../render/ui';
import { CARD, rosterCard, SLIDE_MS } from './roster';
import { msToTicks, type Scene, type SceneContext } from './scene';

const PANEL_W = 840;
const PANEL_Y = 165;
const STATS = ['speed', 'power', 'defense', 'range'] as const;
export const TAGS: Record<Slot, string> = { 1: 'WORKS ON MY MACHINE', 2: 'NOT ON MINE' };

export class CharacterSelectScene implements Scene {
  /** Both picks, from the moment both have locked in. */
  private matchup: { picks: [CharacterId, CharacterId]; at: number } | null = null;
  /** When each side's fighter last changed, for the slide-in and the idle animation. */
  private shownAt: [number, number] = [performance.now(), performance.now()];

  constructor(private context: SceneContext, private state: CharacterSelectPhase) {
    this.noteMatchup();
  }

  update(state: CharacterSelectPhase): void {
    const locks = (s: CharacterSelectPhase) => s.slots.filter((slot) => slot.locked).length;
    if (locks(state) > locks(this.state)) this.context.audio.play('ui');
    state.slots.forEach((slot, i) => {
      if (slot.characterId !== this.state.slots[i]!.characterId) this.shownAt[i] = performance.now();
    });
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
    text(ctx, this.matchup ? 'THE MATCHUP' : 'SELECT YOUR IDE', WIDTH / 2, this.matchup ? 100 : 90, {
      size: 80, title: true,
    });
    for (const pick of this.state.slots) this.drawPlayer(ctx, pick.slot, pick, now);
    text(ctx, 'VS', WIDTH / 2, 420, { size: 90, title: true });
    if (!this.matchup) this.drawRoster(ctx);
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, slot: Slot, pick: PickState, now: number): void {
    const x = slot === 1 ? 80 : WIDTH - 80 - PANEL_W;
    const cx = x + PANEL_W / 2;
    const color = slotColor(slot);
    const y = this.matchup ? 180 : PANEL_Y;
    panel(ctx, x, y, PANEL_W, this.matchup ? 840 : 690, pick.locked ? color : COLOR.frame);
    bevel(ctx, x + 30, y + 26, 90, 56, color);
    text(ctx, `${slot}P`, x + 75, y + 55, { size: 32 });
    text(ctx, TAGS[slot], x + 140, y + 55, { size: 22, color: COLOR.muted, align: 'left' });

    if (this.matchup) {
      this.drawFighter(ctx, slot, cx, now);
      return;
    }
    if (pick.characterId) this.drawBrowsed(ctx, slot, x, pick.characterId, now);
    else text(ctx, '?', cx, 470, { size: 320, color: COLOR.frame });

    const blink = Math.floor(now / 420) % 2 === 0;
    if (pick.locked) text(ctx, 'LOCKED IN ✓', cx, 818, { size: 40, color: COLOR.good });
    else if (blink) text(ctx, 'CHOOSING...', cx, 818, { size: 34, color: COLOR.muted });
  }

  /** What this player has in the spotlight right now: the fighter towards the middle, facts outside. */
  private drawBrowsed(
    ctx: CanvasRenderingContext2D, slot: Slot, x: number, id: CharacterId, now: number,
  ): void {
    const { sprites, characters } = this.context;
    const character = characters()[id];
    const since = Math.max(0, now - this.shownAt[slot - 1]!);
    const left = 1 - Math.min(1, since / SLIDE_MS);
    const fighterX = x + (slot === 1 ? 610 : 230);
    const other = this.state.slots[2 - slot]!.characterId;
    sprites.draw(ctx, id, {
      x: fighterX + (slot === 1 ? 1 : -1) * left * left * 90, y: 695, face: slot === 1 ? 1 : -1,
      st: 'IDLE', sf: 0, sd: 0, zoom: 1.25,
      elapsed: Math.floor(msToTicks(since)),
      tint: !!other && isMirrorTint(slot, slot === 1 ? id : other, slot === 1 ? other : id),
    });

    const infoX = x + (slot === 1 ? 40 : 450);
    const infoW = 350;
    STATS.forEach((stat, i) => {
      const rowY = 300 + i * 62;
      text(ctx, stat.toUpperCase(), infoX, rowY, { size: 26, color: COLOR.muted, align: 'left' });
      for (let block = 0; block < 5; block++) {
        bevel(ctx, infoX + 140 + block * 42, rowY - 16, 34, 32,
          block < character.ui[stat] ? CHARACTER_COLOR[id] : COLOR.empty);
      }
    });
    const mid = infoX + infoW / 2;
    text(ctx, 'ULTIMATE', mid, 565, { size: 22, color: COLOR.muted });
    text(ctx, character.ult.name, mid, 603, { size: 30, color: COLOR.warn, maxWidth: infoW });
    paragraph(ctx, character.tagline, mid, 652, infoW, { size: 22, weight: 700 });

    bevel(ctx, x + 170, 718, 500, 66, slotColor(slot));
    text(ctx, character.name, x + PANEL_W / 2, 752, { size: 40, maxWidth: 480 });
  }

  /** All five fighters, marked with who is looking at which. */
  private drawRoster(ctx: CanvasRenderingContext2D): void {
    const { sprites, characters } = this.context;
    CHARACTER_IDS.forEach((id, i) => {
      const on = this.state.slots.filter((s) => s.characterId === id).map((s) => s.slot);
      rosterCard(ctx, i, CHARACTER_IDS.length, on, (x) => {
        const art = sprites.art[id];
        const head = art?.manifest.hudHead ? art.images.get(art.manifest.hudHead) : undefined;
        if (head) {
          // Whole multiples of the art's pixels, so they stay square.
          const scale = Math.max(1, Math.floor(104 / Math.max(head.width, head.height)));
          const w = head.width * scale;
          const h = head.height * scale;
          ctx.drawImage(head, Math.round(x + (CARD.w - w) / 2), Math.round(CARD.y + 62 - h / 2), w, h);
        } else {
          text(ctx, characters()[id].name.charAt(0), x + CARD.w / 2, CARD.y + 62, { size: 70, color: CHARACTER_COLOR[id] });
        }
        text(ctx, characters()[id].name, x + CARD.w / 2, CARD.y + 132, { size: 22, maxWidth: CARD.w - 20 });
      });
    });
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
