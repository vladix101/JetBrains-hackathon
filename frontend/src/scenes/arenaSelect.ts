// Arena select on the big screen (7.2). The picks stay hidden until both have locked in; two
// different ones are then shuffled.

import { ARENA_IDS, ARENA_NAMES, type ArenaId, type Slot } from '@merge-conflict/shared/constants';
import type { ArenaSelectPhase } from '@merge-conflict/shared/protocol';
import type { Arenas } from '../render/arenas';
import { bevel, COLOR, dim, HEIGHT, panel, slotColor, text, WIDTH } from '../render/ui';
import { ROLL_SHARE, shuffleIndex } from './arenaShuffle';
import type { Scene, SceneContext } from './scene';

const CARD = { y: 220, w: 800, h: 450, gap: 80 };
const CARD_X = (WIDTH - ARENA_IDS.length * CARD.w - (ARENA_IDS.length - 1) * CARD.gap) / 2;
const STATUS_W = 560;

const cardX = (index: number) => CARD_X + index * (CARD.w + CARD.gap);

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
    text(ctx, 'CHOOSE THE ARENA', WIDTH / 2, 110, { size: 80, title: true });

    const { outcome } = this.state;
    // `now` is the frame's timestamp, which can be a little older than the message.
    const elapsed = this.decidedAt === null ? 0 : Math.max(0, now - this.decidedAt);
    const winner = outcome ? ARENA_IDS.indexOf(outcome.arenaId) : -1;
    const rolling = Boolean(outcome?.shuffled) && elapsed < outcome!.ms * ROLL_SHARE;
    const lit = !outcome ? null
      : rolling ? shuffleIndex(elapsed, outcome.ms, winner, ARENA_IDS.length)
      : winner;
    if (rolling && lit !== this.lit) this.context.audio.play('ui');
    this.lit = lit;

    ARENA_IDS.forEach((id, i) => this.drawCard(ctx, id, i, lit, now));
    for (const pick of this.state.slots) this.drawStatus(ctx, pick.slot, pick.locked, now);

    if (!outcome) return;
    const verdict = rolling ? 'SHUFFLING...' : `${ARENA_NAMES[outcome.arenaId]}!`;
    text(ctx, verdict, WIDTH / 2, 810, { size: 72, color: COLOR.warn });
    if (!outcome.shuffled) text(ctx, 'BOTH PLAYERS AGREE', WIDTH / 2, 885, { size: 30, color: COLOR.good });
  }

  private drawCard(
    ctx: CanvasRenderingContext2D, id: ArenaId, index: number, lit: number | null, now: number,
  ): void {
    const x = cardX(index);
    const on = lit === index;
    panel(ctx, x - 12, CARD.y - 12, CARD.w + 24, CARD.h + 100, on ? COLOR.warn : COLOR.frame);

    // The arena itself, live and scaled down.
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, CARD.y, CARD.w, CARD.h);
    ctx.clip();
    ctx.translate(x, CARD.y);
    ctx.scale(CARD.w / WIDTH, CARD.h / HEIGHT);
    this.arenas.get(id).draw(ctx, now);
    ctx.restore();

    if (lit !== null && !on) {
      ctx.fillStyle = 'rgba(5,7,12,0.65)';
      ctx.fillRect(x, CARD.y, CARD.w, CARD.h);
    }
    text(ctx, ARENA_NAMES[id], x + CARD.w / 2, CARD.y + CARD.h + 46, {
      size: 40, color: on ? COLOR.warn : COLOR.text,
    });

    // Who chose what, revealed once both are in.
    if (!this.state.outcome) return;
    for (const pick of this.state.slots) {
      if (pick.arenaId !== id) continue;
      const badgeX = pick.slot === 1 ? x + 20 : x + CARD.w - 110;
      bevel(ctx, badgeX, CARD.y + 20, 90, 56, slotColor(pick.slot));
      text(ctx, `${pick.slot}P`, badgeX + 45, CARD.y + 49, { size: 32 });
    }
  }

  private drawStatus(ctx: CanvasRenderingContext2D, slot: Slot, locked: boolean, now: number): void {
    const x = slot === 1 ? 80 : WIDTH - 80 - STATUS_W;
    const cx = x + STATUS_W / 2;
    if (locked) {
      bevel(ctx, x, 940, STATUS_W, 66, slotColor(slot));
      text(ctx, `${slot}P LOCKED IN`, cx, 974, { size: 40 });
    } else if (Math.floor(now / 420) % 2 === 0) {
      text(ctx, `${slot}P CHOOSING...`, cx, 974, { size: 34, color: COLOR.muted });
    }
  }
}
