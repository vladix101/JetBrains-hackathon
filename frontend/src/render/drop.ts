// CLion's leak: the chrome drop shape (design: temp-assets/artifacts/clion-ult.html),
// and the puddle a missed throw leaves behind.

import type { EntitySnapshot } from '@merge-conflict/shared/protocol';
import { FLOOR_Y } from './ui';

const COLORS = ['#21d789', '#009ae5', '#ed358c'];
const ROWS = [1, 1, 3, 3, 5, 5, 5, 5, 3];

export const dripColor = (i: number) => COLORS[i % COLORS.length]!;

/** A falling drop with its tip at (cx, top); `s` screen pixels per drop pixel. */
export function drawDrop(ctx: CanvasRenderingContext2D, cx: number, top: number, color: string, s: number): void {
  const x = Math.round(cx);
  const y = Math.round(top);
  const left = (w: number) => x - Math.floor((w * s) / 2);
  ctx.fillStyle = '#000';
  ROWS.forEach((w, i) => ctx.fillRect(left(w) - s, y + i * s - s, w * s + 2 * s, 3 * s));
  ROWS.forEach((w, i) => {
    ctx.fillStyle = i < 3 ? '#e9f4ff' : i > 6 ? '#5b6b80' : color;
    ctx.fillRect(left(w), y + i * s, w * s, s);
  });
  ctx.fillStyle = '#fff';
  ctx.fillRect(x - s, y + 4 * s, s, s);
}

const CELL = 8;
const GROW_TICKS = 8;
const FADE_TICKS = 60;

/** A pixel pool as wide as the area that bleeds whoever steps in. Placeholder until it is designed. */
export function drawPuddle(
  ctx: CanvasRenderingContext2D, e: EntitySnapshot, durationFrames: number, now: number,
): void {
  const alpha = Math.min(1, (durationFrames - e.age) / FADE_TICKS);
  if (alpha <= 0) return;
  const half = (e.w / 2) * Math.min(1, 0.4 + (0.6 * e.age) / GROW_TICKS);
  const y = FLOOR_Y + 8;
  const rows = [0.62, 0.9, 1, 1, 0.9, 0.62];
  const top = y - (rows.length * CELL) / 2;
  const snap = (v: number) => Math.round(v / CELL) * CELL;

  ctx.save();
  // a pulsing glow marks it as a hazard
  ctx.globalAlpha = alpha * (0.45 + 0.2 * Math.sin(now / 160));
  const glow = ctx.createLinearGradient(0, y - 100, 0, y);
  glow.addColorStop(0, 'rgba(237,53,140,0)');
  glow.addColorStop(1, 'rgba(237,53,140,0.8)');
  ctx.fillStyle = glow;
  ctx.fillRect(e.x - half, y - 100, 2 * half, 100);

  ctx.globalAlpha = alpha;
  const slab = (grow: number, color: string) => {
    ctx.fillStyle = color;
    rows.forEach((k, row) => {
      const w = snap(half * k) + grow;
      ctx.fillRect(e.x - w, top + row * CELL - grow, 2 * w, CELL + 2 * grow);
    });
  };
  slab(CELL, '#000');
  slab(CELL / 2, COLORS[2]!);
  slab(0, COLORS[1]!);
  rows.slice(0, 3).forEach((k, row) => {
    ctx.fillStyle = COLORS[0]!;
    const w = snap(half * k * (0.75 - row * 0.1));
    ctx.fillRect(e.x - w, top + row * CELL, 2 * w, CELL);
  });

  // glints and rising bubbles
  for (let i = 0; i < 8; i++) {
    const t = (now / 900 + i * 0.37) % 1;
    const bx = e.x + snap((((i * 53) % 100) / 50 - 1) * half * 0.85);
    ctx.fillStyle = i % 3 === 0 ? COLORS[2]! : '#e9f4ff';
    ctx.globalAlpha = alpha * (1 - t);
    ctx.fillRect(bx - CELL / 2, top - snap(t * 56), CELL, CELL);
  }
  ctx.restore();
}
