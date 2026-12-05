// IDE themed HUD (7.2): health as indexing progress bars, ult meter, statuses, build timer.

import type { Slot } from '@merge-conflict/shared/constants';
import type { FighterSnapshot, SnapMessage } from '@merge-conflict/shared/protocol';
import type { Characters } from '../data';
import { bevel, COLOR, panel, slotColor, text, WIDTH } from './ui';

// Values of data/globals.json that the API does not expose.
const LOW_HP_RATIO = 0.25;
const METER_MAX = 100;
const ROUNDS_TO_WIN = 2;
const TICK_HZ = 60;

const BAR_W = 700;
const BAR_H = 42;
const MARGIN_X = 96;
const INDEXING = '#3574f0';

function warningIcon(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.fillStyle = COLOR.warn;
  ctx.beginPath();
  ctx.moveTo(x, y - 14);
  ctx.lineTo(x + 16, y + 14);
  ctx.lineTo(x - 16, y + 14);
  ctx.fill();
  ctx.fillStyle = '#000';
  ctx.fillRect(x - 2, y - 4, 4, 10);
  ctx.fillRect(x - 2, y + 8, 4, 4);
}

function dropIcon(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.fillStyle = '#7fd4ff';
  ctx.beginPath();
  ctx.moveTo(x, y - 16);
  ctx.bezierCurveTo(x + 6, y - 6, x + 11, y, x + 11, y + 5);
  ctx.arc(x, y + 5, 11, 0, Math.PI);
  ctx.bezierCurveTo(x - 11, y, x - 6, y - 6, x, y - 16);
  ctx.fill();
}

/** A shield split in two: this fighter cannot block. */
export function brokenShield(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, now: number): void {
  const gap = size * (0.1 + 0.08 * Math.abs(Math.sin(now / 160)));
  ctx.save();
  ctx.lineWidth = Math.max(2, size / 8);
  ctx.strokeStyle = '#000';
  ctx.fillStyle = COLOR.bad;
  for (const side of [-1, 1]) {
    const edge = x + side * gap;
    ctx.beginPath();
    ctx.moveTo(edge, y - size);
    ctx.lineTo(edge + side * size * 0.8, y - size * 0.7);
    ctx.lineTo(edge + side * size * 0.7, y + size * 0.3);
    ctx.lineTo(edge, y + size);
    // the crack
    ctx.lineTo(edge + side * size * 0.25, y + size * 0.35);
    ctx.lineTo(edge, y);
    ctx.lineTo(edge + side * size * 0.25, y - size * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

export function swirl(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, now: number): void {
  ctx.save();
  ctx.strokeStyle = '#d07bff';
  ctx.lineWidth = Math.max(3, radius / 5);
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const r = (radius * i) / 40;
    const a = i / 3 + now / 150;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.restore();
}

function fighterHud(ctx: CanvasRenderingContext2D, f: FighterSnapshot, characters: Characters, now: number): void {
  const left = f.slot === 1;
  const x = left ? MARGIN_X : WIDTH - MARGIN_X - BAR_W;
  /** Distance from the outer end, so P2 mirrors P1. */
  const at = (offset: number, width = 0) => (left ? x + offset : x + BAR_W - offset - width);
  const align: CanvasTextAlign = left ? 'left' : 'right';
  const ratio = Math.max(0, f.hp / f.max);
  const low = ratio <= LOW_HP_RATIO;
  const blink = Math.floor(now / 250) % 2 === 0;

  panel(ctx, x - 14, 46, BAR_W + 28, 168, COLOR.frame, 'rgba(14,18,32,0.88)');
  bevel(ctx, at(0, 56), 60, 56, 34, slotColor(f.slot));
  text(ctx, `P${f.slot}`, at(28), 78, { size: 24 });
  text(ctx, characters[f.char].name, at(72), 78, { size: 32, align });

  // status line above the bar, at the inner end
  const status = low ? 'Low memory' : 'Indexing…';
  text(ctx, status, at(BAR_W), 78, { size: 22, color: low ? COLOR.warn : COLOR.muted, align: left ? 'right' : 'left' });
  if (low) warningIcon(ctx, at(BAR_W - 175), 76);

  // health: an indexing progress bar that empties towards the outer end
  ctx.fillStyle = '#000';
  ctx.fillRect(x - 4, 104 - 4, BAR_W + 8, BAR_H + 8);
  ctx.fillStyle = COLOR.empty;
  ctx.fillRect(x, 104, BAR_W, BAR_H);
  const filled = Math.round(BAR_W * ratio);
  const fx = at(0, filled);
  ctx.save();
  ctx.beginPath();
  ctx.rect(fx, 104, filled, BAR_H);
  ctx.clip();
  bevel(ctx, fx, 104, filled, BAR_H, low ? (blink ? COLOR.bad : '#d9a400') : INDEXING);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  const shift = (now / 20) % 48;
  for (let s = x - 96; s < x + BAR_W + 96; s += 48) {
    const sx = s + (left ? shift : -shift);
    ctx.beginPath();
    ctx.moveTo(sx, 104 + BAR_H);
    ctx.lineTo(sx + 24, 104 + BAR_H);
    ctx.lineTo(sx + 48, 104);
    ctx.lineTo(sx + 24, 104);
    ctx.fill();
  }
  ctx.restore();
  // Share and points, with the share nearer the timer: it is what decides a timed-out round.
  // Rounding never shows a living fighter as 0% or a hurt one as 100%.
  const percent = f.hp <= 0 ? 0 : f.hp >= f.max ? 100 : Math.min(99, Math.max(1, Math.round(ratio * 100)));
  const health = left ? `${f.hp} HP · ${percent}%` : `${percent}% · ${f.hp} HP`;
  text(ctx, health, at(BAR_W - 14), 104 + BAR_H / 2 + 1, { size: 24, align: left ? 'right' : 'left' });

  // ult meter
  const meterW = 420;
  const meter = Math.min(1, f.meter / METER_MAX);
  ctx.fillStyle = '#000';
  ctx.fillRect(at(0, meterW) - 3, 159, meterW + 6, 22);
  ctx.fillStyle = COLOR.empty;
  ctx.fillRect(at(0, meterW), 162, meterW, 16);
  const ready = meter >= 1;
  bevel(ctx, at(0, meterW * meter), 162, meterW * meter, 16, ready ? (blink ? '#fff' : COLOR.warn) : '#7c6cff');
  text(ctx, ready ? 'ULT READY' : 'ULT', at(meterW + 16), 171, {
    size: 20, color: ready ? COLOR.warn : COLOR.muted, align,
  });

  let tag = 0;
  const next = (width: number) => {
    const offset = tag;
    tag += width + 20;
    return offset;
  };
  if (f.fx.includes('LEAK')) dropIcon(ctx, at(next(24) + 12), 198);
  if (f.fx.includes('REVERSED')) swirl(ctx, at(next(32) + 16), 198, 15, now);
  if (f.fx.includes('GUARD_BROKEN')) {
    const offset = next(210);
    brokenShield(ctx, at(offset + 12), 198, 13, now);
    text(ctx, 'Block disabled', at(offset + 34), 198, { size: 20, color: COLOR.bad, align });
  }
  if (f.fx.includes('WARMUP')) {
    text(ctx, 'Warming up…', at(next(160)), 198, { size: 20, color: COLOR.warn, align });
  }
}

function timer(ctx: CanvasRenderingContext2D, snap: SnapMessage): void {
  const seconds = Math.ceil(snap.round.framesLeft / TICK_HZ);
  const cx = WIDTH / 2;
  panel(ctx, cx - 110, 46, 220, 118);
  text(ctx, `00:${String(seconds).padStart(2, '0')}`, cx, 96, {
    size: 56, color: seconds <= 10 ? COLOR.bad : COLOR.text,
  });
  text(ctx, 'BUILD TIME', cx, 143, { size: 18, color: COLOR.muted });
  for (const slot of [1, 2] as Slot[]) {
    const wins = snap.round.wins[slot - 1] ?? 0;
    for (let i = 0; i < ROUNDS_TO_WIN; i++) {
      const offset = 26 + i * 42;
      const px = slot === 1 ? cx - offset - 30 : cx + offset;
      ctx.fillStyle = '#000';
      ctx.fillRect(px - 4, 178, 38, 30);
      ctx.fillStyle = i < wins ? slotColor(slot) : COLOR.empty;
      ctx.fillRect(px, 182, 30, 22);
    }
  }
}

export function drawHud(ctx: CanvasRenderingContext2D, snap: SnapMessage, characters: Characters, now: number): void {
  for (const f of snap.f) fighterHud(ctx, f, characters, now);
  timer(ctx, snap);
}
