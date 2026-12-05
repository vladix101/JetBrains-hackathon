// Arena select on the big screen (7.2), laid out like character select: one panel per player. The
// picks are secret until both have locked in; then both are shown live, and two different ones are
// shuffled.

import { ARENA_NAMES, type Slot } from '@merge-conflict/shared/constants';
import type { ArenaSelectPhase } from '@merge-conflict/shared/protocol';
import type { Arenas } from '../render/arenas';
import { bevel, COLOR, dim, HEIGHT, panel, slotColor, text, WIDTH } from '../render/ui';
import { ROLL_SHARE, shuffleIndex } from './arenaShuffle';
import { TAGS } from './characterSelect';
import type { Scene, SceneContext } from './scene';

const PANEL = { y: 210, w: 840, h: 810 };
/** The live arena inside a panel, 16:9. */
const VIEW = { y: 370, w: 736, h: 414 };

type Pick = ArenaSelectPhase['slots'][number];

export class ArenaSelectScene implements Scene {
  /** When the outcome arrived. */
  private decidedAt: number | null = null;
  private lit: number | null = null;

  constructor(private context: SceneContext, private arenas: Arenas, private state: ArenaSelectPhase) {
    this.noteOutcome();
  }

  update(state: ArenaSelectPhase): void {
    const locks = (s: ArenaSelectPhase) => s.slots.filter((slot) => slot.locked).length;
    if (locks(state) > locks(this.state)) this.context.audio.play('ui');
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

    slots.forEach((pick, i) => {
      const highlight = !outcome ? null : lit === null || lit === i;
      this.drawPlayer(ctx, pick.slot, pick, highlight, now);
    });
    text(ctx, 'VS', WIDTH / 2, 580, { size: 90, title: true });
  }

  /** `highlight` is null until the picks are revealed. */
  private drawPlayer(
    ctx: CanvasRenderingContext2D, slot: Slot, pick: Pick, highlight: boolean | null, now: number,
  ): void {
    const x = slot === 1 ? 80 : WIDTH - 80 - PANEL.w;
    const cx = x + PANEL.w / 2;
    const color = slotColor(slot);
    const border = highlight ? COLOR.warn : highlight === null && pick.locked ? color : COLOR.frame;
    panel(ctx, x, PANEL.y, PANEL.w, PANEL.h, border);
    bevel(ctx, x + 30, PANEL.y + 26, 90, 56, color);
    text(ctx, `${slot}P`, x + 75, PANEL.y + 55, { size: 32 });
    text(ctx, TAGS[slot], x + 140, PANEL.y + 55, { size: 22, color: COLOR.muted, align: 'left' });

    if (highlight !== null && pick.arenaId) {
      this.drawArena(ctx, pick, cx, highlight, now);
      return;
    }
    text(ctx, '?', cx, 570, { size: 320, color: pick.locked ? color : COLOR.frame });
    text(ctx, 'HIDDEN UNTIL BOTH LOCK IN', cx, 820, { size: 28, color: COLOR.muted });

    const blink = Math.floor(now / 420) % 2 === 0;
    if (pick.locked) {
      bevel(ctx, cx - 250, 930, 500, 66, color);
      text(ctx, 'LOCKED IN', cx, 964, { size: 40 });
    } else if (blink) {
      text(ctx, 'CHOOSING...', cx, 964, { size: 34, color: COLOR.muted });
    }
  }

  private drawArena(
    ctx: CanvasRenderingContext2D, pick: Pick, cx: number, highlight: boolean, now: number,
  ): void {
    const id = pick.arenaId!;
    const x = cx - VIEW.w / 2;
    ctx.fillStyle = '#000';
    ctx.fillRect(x - 6, VIEW.y - 6, VIEW.w + 12, VIEW.h + 12);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, VIEW.y, VIEW.w, VIEW.h);
    ctx.clip();
    ctx.translate(x, VIEW.y);
    ctx.scale(VIEW.w / WIDTH, VIEW.h / HEIGHT);
    this.arenas.get(id).draw(ctx, now);
    ctx.restore();
    if (!highlight) {
      ctx.fillStyle = 'rgba(5,7,12,0.65)';
      ctx.fillRect(x, VIEW.y, VIEW.w, VIEW.h);
    }
    bevel(ctx, cx - 280, 930, 560, 66, highlight ? slotColor(pick.slot) : COLOR.empty);
    text(ctx, ARENA_NAMES[id], cx, 964, { size: 40, color: highlight ? COLOR.text : COLOR.muted, maxWidth: 530 });
  }
}
