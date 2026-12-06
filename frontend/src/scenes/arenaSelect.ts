// Arena select on the big screen (7.2), laid out like character select, for the audience: each side
// runs the arena its player is browsing on the phone, with all of them below. Once both have locked
// in, two different picks are shuffled.

import { ARENA_IDS, ARENA_NAMES, type ArenaId, type Slot } from '@merge-conflict/shared/constants';
import type { ArenaSelectPhase } from '@merge-conflict/shared/protocol';
import type { Arenas } from '../render/arenas';
import { bevel, COLOR, dim, HEIGHT, panel, slotColor, text, WIDTH } from '../render/ui';
import { ROLL_SHARE, shuffleIndex } from './arenaShuffle';
import { TAGS } from './characterSelect';
import { CARD, rosterCard, SLIDE_MS } from './roster';
import type { Scene, SceneContext } from './scene';

const PANEL_W = 840;
/** The live arena inside a panel, 16:9. */
const VIEW = { w: 736, h: 414 };
/** Where things sit while browsing, above the roster, and once the picks are in. */
const BROWSING = { panelY: 165, panelH: 690, viewY: 280, nameY: 718 };
const DECIDED = { panelY: 210, panelH: 810, viewY: 370, nameY: 930 };
type Layout = typeof BROWSING;

/** Stills for the roster, the same ones the phone shows. */
const THUMBS = new Map<ArenaId, HTMLImageElement>();
function thumb(id: ArenaId): HTMLImageElement {
  let image = THUMBS.get(id);
  if (!image) {
    image = new Image();
    image.src = `${import.meta.env.BASE_URL}assets/arena/${id}.png`;
    THUMBS.set(id, image);
  }
  return image;
}

type Pick = ArenaSelectPhase['slots'][number];

export class ArenaSelectScene implements Scene {
  /** When the outcome arrived. */
  private decidedAt: number | null = null;
  private lit: number | null = null;
  /** When each side's arena last changed, for the slide-in. */
  private shownAt: [number, number] = [performance.now(), performance.now()];

  constructor(private context: SceneContext, private arenas: Arenas, private state: ArenaSelectPhase) {
    this.noteOutcome();
  }

  update(state: ArenaSelectPhase): void {
    const locks = (s: ArenaSelectPhase) => s.slots.filter((slot) => slot.locked).length;
    if (locks(state) > locks(this.state)) this.context.audio.play('ui');
    state.slots.forEach((slot, i) => {
      if (slot.arenaId !== this.state.slots[i]!.arenaId) this.shownAt[i] = performance.now();
    });
    this.state = state;
    this.noteOutcome();
  }

  private noteOutcome(): void {
    if (this.state.outcome) this.decidedAt ??= performance.now();
  }

  draw(ctx: CanvasRenderingContext2D, now: number): void {
    this.context.arena.draw(ctx, now);
    dim(ctx, 0.72);

    const { outcome, slots } = this.state;
    // `now` is the frame's timestamp, which can be a little older than the message.
    const elapsed = this.decidedAt === null ? 0 : Math.max(0, now - this.decidedAt);
    const rolling = Boolean(outcome?.shuffled) && elapsed < outcome!.ms * ROLL_SHARE;
    // The panel the shuffle is on; null while choosing, and when both agree (both are then lit).
    const lit = outcome?.shuffled
      ? shuffleIndex(elapsed, outcome.ms, slots.findIndex((s) => s.arenaId === outcome.arenaId), slots.length)
      : null;
    if (rolling && lit !== this.lit) this.context.audio.play('ui');
    this.lit = lit;

    const title = !outcome ? 'CHOOSE THE ARENA' : rolling ? 'SHUFFLING...' : ARENA_NAMES[outcome.arenaId];
    text(ctx, title, WIDTH / 2, 90, { size: 80, title: true });
    if (outcome && !outcome.shuffled) {
      text(ctx, 'BOTH PLAYERS AGREE', WIDTH / 2, 165, { size: 32, color: COLOR.good });
    }

    const layout = outcome ? DECIDED : BROWSING;
    slots.forEach((pick, i) => {
      const highlight = !outcome ? null : lit === null || lit === i;
      this.drawPlayer(ctx, pick.slot, pick, highlight, layout, now);
    });
    text(ctx, 'VS', WIDTH / 2, layout.viewY + VIEW.h / 2, { size: 90, title: true });
    if (!outcome) this.drawRoster(ctx);
  }

  /** `highlight` is null while the players are still browsing. */
  private drawPlayer(
    ctx: CanvasRenderingContext2D, slot: Slot, pick: Pick, highlight: boolean | null, layout: Layout,
    now: number,
  ): void {
    const x = slot === 1 ? 80 : WIDTH - 80 - PANEL_W;
    const cx = x + PANEL_W / 2;
    const color = slotColor(slot);
    const border = highlight ? COLOR.warn : highlight === null && pick.locked ? color : COLOR.frame;
    panel(ctx, x, layout.panelY, PANEL_W, layout.panelH, border);
    bevel(ctx, x + 30, layout.panelY + 26, 90, 56, color);
    text(ctx, `${slot}P`, x + 75, layout.panelY + 55, { size: 32 });
    text(ctx, TAGS[slot], x + 140, layout.panelY + 55, { size: 22, color: COLOR.muted, align: 'left' });

    if (pick.arenaId) this.drawArena(ctx, pick, cx, highlight, layout, now);
    else text(ctx, '?', cx, layout.viewY + VIEW.h / 2, { size: 320, color: COLOR.frame });
    if (highlight !== null) return;

    const blink = Math.floor(now / 420) % 2 === 0;
    if (pick.locked) text(ctx, 'LOCKED IN ✓', cx, 818, { size: 40, color: COLOR.good });
    else if (blink) text(ctx, 'CHOOSING...', cx, 818, { size: 34, color: COLOR.muted });
  }

  private drawArena(
    ctx: CanvasRenderingContext2D, pick: Pick, cx: number, highlight: boolean | null, layout: Layout,
    now: number,
  ): void {
    const id = pick.arenaId!;
    const x = cx - VIEW.w / 2;
    const y = layout.viewY;
    const since = Math.max(0, now - this.shownAt[pick.slot - 1]!);
    const left = highlight === null ? 1 - Math.min(1, since / SLIDE_MS) : 0;
    ctx.fillStyle = '#000';
    ctx.fillRect(x - 6, y - 6, VIEW.w + 12, VIEW.h + 12);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, VIEW.w, VIEW.h);
    ctx.clip();
    ctx.translate(x + (pick.slot === 1 ? 1 : -1) * left * left * 220, y);
    ctx.scale(VIEW.w / WIDTH, VIEW.h / HEIGHT);
    this.arenas.get(id).draw(ctx, now);
    ctx.restore();
    // Dimmed only when the shuffle is elsewhere.
    if (highlight === false) {
      ctx.fillStyle = 'rgba(5,7,12,0.65)';
      ctx.fillRect(x, y, VIEW.w, VIEW.h);
    }
    const shown = highlight !== false;
    bevel(ctx, cx - 280, layout.nameY, 560, 66, shown ? slotColor(pick.slot) : COLOR.empty);
    text(ctx, ARENA_NAMES[id], cx, layout.nameY + 34, {
      size: 40, color: shown ? COLOR.text : COLOR.muted, maxWidth: 530,
    });
  }

  /** Every arena, marked with who is looking at which. */
  private drawRoster(ctx: CanvasRenderingContext2D): void {
    ARENA_IDS.forEach((id, i) => {
      const on = this.state.slots.filter((s) => s.arenaId === id).map((s) => s.slot);
      rosterCard(ctx, i, ARENA_IDS.length, on, (x) => {
        const image = thumb(id);
        if (image.complete && image.naturalWidth) ctx.drawImage(image, x + 12, CARD.y + 12, 176, 99);
        text(ctx, ARENA_NAMES[id], x + CARD.w / 2, CARD.y + 132, { size: 18, maxWidth: CARD.w - 20 });
      });
    });
  }
}
