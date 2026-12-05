// The fight HUD (7.2), after artifacts/hud.html: a round portrait, a thin HP bar that
// drains towards it, a thinner ult bar, round pips and the timer.

import type { Slot } from '@merge-conflict/shared/constants';
import type { FighterSnapshot, SnapMessage } from '@merge-conflict/shared/protocol';
import type { Art } from '../assets';
import type { Characters } from '../data';
import { COLOR, text, WIDTH } from './ui';

// Values of data/globals.json that the API does not expose.
const LOW_HP_RATIO = 0.25;
const METER_MAX = 100;
const ROUNDS_TO_WIN = 2;
const TICK_HZ = 60;

/** The design is drawn on a 320x180 pixel grid and scaled up to the canvas. */
const S = 6;
const LW = WIDTH / S;
const LH = 180;
/** Layout of P1 on that grid; P2 mirrors it. */
const PORTRAIT = { cx: 21, cy: 21, r: 16 };
const HP = { x: 42, y: 17, w: 94, h: 4 };
const ULT = { x: 46, y: 23, w: 80, h: 2 };
const PIP = { x: 46, y: 28, w: 7, h: 3, gap: 3 };
const NAME = { x: 44, y: 13 };
/** Statuses go in a row under the pips, in canvas pixels. */
const STATUS_Y = 218;

/** The damage just taken stays visible this long, then drains at this share of the bar per second. */
const CHIP_HOLD_MS = 400;
const CHIP_PER_S = 0.5;
const FLASH_PER_S = 4;

const COL = {
  line: '#0b0c10', frame: '#5d6370', hi: '#9aa1ae', track: '#1a1d24', plate: '#262a33',
  hp: '#7cc36a', hpDark: '#5c9a4e', hpHi: '#a8dd98', chip: '#b9c4b4',
  ult: '#ee2a2a', ultHi: '#ff4b3e', ultReady: '#ff7a6e', ultReadyHi: '#ffd2cc',
  pip: '#d9b25a', pipHi: '#f3dc9a',
};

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

/** What a bar remembers between frames, for the damage trail and the hit flash. */
interface Bar {
  ratio: number;
  chip: number;
  chipAt: number;
  flash: number;
}

type Grid = CanvasRenderingContext2D;

/** Mirrors a rect's x for P2. */
const mirror = (slot: Slot, x: number, w = 0) => (slot === 1 ? x : LW - x - w);

function rect(g: Grid, color: string, x: number, y: number, w = 1, h = 1): void {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}

function disc(g: Grid, cx: number, cy: number, r: number, color: string): void {
  for (let dy = -r; dy <= r; dy++) {
    const w = Math.floor(Math.sqrt(r * r - dy * dy + r * 0.6));
    rect(g, color, cx - w, cy + dy, w * 2 + 1, 1);
  }
}

/** A thin bar with its corners cut. */
function capsule(g: Grid, x: number, y: number, w: number, h: number, color: string): void {
  rect(g, color, x + 1, y, w - 2, h);
  rect(g, color, x, y + 1, w, h - 2);
}

function barFrame(g: Grid, x: number, y: number, w: number, h: number): void {
  capsule(g, x - 2, y - 2, w + 4, h + 4, COL.line);
  capsule(g, x - 1, y - 1, w + 2, h + 2, COL.frame);
  capsule(g, x, y, w, h, COL.track);
}

/** Everything of one side that sits on the pixel grid. */
function pixels(g: Grid, f: FighterSnapshot, bar: Bar, wins: number, now: number): void {
  const { slot } = f;
  const left = slot === 1;
  const { cx, cy, r } = PORTRAIT;
  const px = left ? cx : LW - 1 - cx;
  disc(g, px, cy + 1, r + 2, 'rgba(0,0,0,.45)');
  disc(g, px, cy, r + 2, COL.line);
  disc(g, px, cy, r + 1, COL.frame);
  disc(g, px, cy, r, COL.plate);

  // HP: anchored at the portrait, so it empties from the timer's end
  const x = mirror(slot, HP.x, HP.w);
  barFrame(g, x, HP.y, HP.w, HP.h);
  const filled = Math.round(HP.w * bar.ratio);
  const trail = Math.round(HP.w * bar.chip);
  const start = (width: number) => (left ? x : x + HP.w - width);
  if (trail > filled) capsule(g, start(trail), HP.y, trail, HP.h, COL.chip);
  if (filled > 1) {
    const fx = start(filled);
    capsule(g, fx, HP.y, filled, HP.h, COL.hp);
    rect(g, COL.hpHi, fx + 1, HP.y, filled - 2, 1);
    rect(g, COL.hpDark, fx + 1, HP.y + HP.h - 1, filled - 2, 1);
    if (bar.ratio <= LOW_HP_RATIO && Math.floor(now / 250) % 2) {
      rect(g, 'rgba(255,255,255,.18)', fx, HP.y, filled, HP.h);
    }
  }
  if (bar.flash > 0) rect(g, `rgba(255,255,255,${bar.flash * 0.5})`, x, HP.y, HP.w, HP.h);

  const meter = Math.min(1, f.meter / METER_MAX);
  const ready = meter >= 1;

  // emblem at the inner end; its core lights up with the ult
  const ex = left ? x + HP.w + 3 : x - 4;
  const ey = HP.y + 1;
  disc(g, ex, ey + 1, 4, COL.line);
  disc(g, ex, ey + 1, 3, COL.frame);
  disc(g, ex, ey + 1, 2, COL.track);
  rect(g, ready ? COL.ultReady : COL.hi, ex, ey + 1);

  const ux = mirror(slot, ULT.x, ULT.w);
  barFrame(g, ux, ULT.y, ULT.w, ULT.h);
  const charged = Math.round(ULT.w * meter);
  if (charged > 1) {
    const cxStart = left ? ux : ux + ULT.w - charged;
    capsule(g, cxStart, ULT.y, charged, ULT.h, ready && Math.floor(now / 300) % 2 ? COL.ultReady : COL.ult);
    rect(g, ready ? COL.ultReadyHi : COL.ultHi, cxStart + 1, ULT.y, charged - 2, 1);
  }

  for (let i = 0; i < ROUNDS_TO_WIN; i++) {
    const qx = mirror(slot, PIP.x + i * (PIP.w + PIP.gap), PIP.w);
    capsule(g, qx - 1, PIP.y - 1, PIP.w + 2, PIP.h + 2, COL.line);
    capsule(g, qx, PIP.y, PIP.w, PIP.h, i < wins ? COL.pip : COL.track);
    if (i < wins) rect(g, COL.pipHi, qx + 1, PIP.y, PIP.w - 2, 1);
  }
}

/** The head from the character's art, clipped to the disc, at the canvas's own resolution. */
function portrait(ctx: CanvasRenderingContext2D, f: FighterSnapshot, art: Art): void {
  const character = art[f.char];
  const head = character?.manifest.hudHead && character.images.get(character.manifest.hudHead);
  if (!head) return;
  const { cx, cy, r } = PORTRAIT;
  const x = ((f.slot === 1 ? cx : LW - 1 - cx) + 0.5) * S;
  const y = (cy + 0.5) * S;
  const box = (r * 2 - 3) * S;
  const k = Math.min(box / head.width, box / head.height);
  const w = head.width * k;
  const h = head.height * k;
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r * S, 0, Math.PI * 2);
  ctx.clip();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(head, Math.round(x - w / 2), Math.round(y - h / 2 + 3), Math.round(w), Math.round(h));
  ctx.restore();
}

/** The arcade font of the design, with its own colors. */
function arcade(
  ctx: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, align: CanvasTextAlign,
): void {
  ctx.font = `${size}px ArcadeTitle, "JetBrains Mono", monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#fff';
  ctx.fillText(value, x, y);
}

/** Name, health in numbers and statuses of one side. */
function labels(ctx: CanvasRenderingContext2D, f: FighterSnapshot, characters: Characters, now: number): void {
  const left = f.slot === 1;
  /** Distance from the outer edge of the screen, so P2 mirrors P1. */
  const at = (offset: number) => (left ? offset : WIDTH - offset);
  const align: CanvasTextAlign = left ? 'left' : 'right';
  const inner: CanvasTextAlign = left ? 'right' : 'left';
  arcade(ctx, characters[f.char].name.toUpperCase(), at(NAME.x * S), NAME.y * S, 36, align);

  // On the bar: share and points, with the share nearer the timer: it is what decides a timed-out round.
  // Rounding never shows a living fighter as 0% or a hurt one as 100%.
  const ratio = Math.max(0, f.hp / f.max);
  const percent = f.hp <= 0 ? 0 : f.hp >= f.max ? 100 : Math.min(99, Math.max(1, Math.round(ratio * 100)));
  const health = left ? `${f.hp} HP · ${percent}%` : `${percent}% · ${f.hp} HP`;
  text(ctx, health, at((HP.x + HP.w - 2) * S), (HP.y + HP.h / 2) * S + 1, { size: 22, align: inner });

  let tag = PIP.x * S;
  const next = (width: number) => {
    const offset = tag;
    tag += width + 20;
    return offset;
  };
  if (ratio <= LOW_HP_RATIO) {
    const offset = next(185);
    warningIcon(ctx, at(offset + 16), STATUS_Y - 2);
    text(ctx, 'Low memory', at(offset + 42), STATUS_Y, { size: 22, color: COLOR.warn, align });
  }
  if (f.fx.includes('LEAK')) dropIcon(ctx, at(next(24) + 12), STATUS_Y);
  if (f.fx.includes('REVERSED')) swirl(ctx, at(next(32) + 16), STATUS_Y, 15, now);
  if (f.fx.includes('GUARD_BROKEN')) {
    const offset = next(220);
    brokenShield(ctx, at(offset + 12), STATUS_Y, 13, now);
    text(ctx, 'Block disabled', at(offset + 34), STATUS_Y, { size: 20, color: COLOR.bad, align });
  }
  if (f.fx.includes('WARMUP')) {
    text(ctx, 'Warming up…', at(next(160)), STATUS_Y, { size: 20, color: COLOR.warn, align });
  }
}

export class Hud {
  private layer = document.createElement('canvas');
  private bars = new Map<Slot, Bar>();
  private last: number | null = null;

  constructor() {
    this.layer.width = LW;
    this.layer.height = LH;
  }

  draw(ctx: CanvasRenderingContext2D, snap: SnapMessage, characters: Characters, art: Art, now: number): void {
    const dt = Math.min(0.05, (now - (this.last ?? now)) / 1000);
    this.last = now;
    const g = this.layer.getContext('2d')!;
    g.clearRect(0, 0, LW, LH);
    for (const f of snap.f) pixels(g, f, this.bar(f, dt, now), snap.round.wins[f.slot - 1] ?? 0, now);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.layer, 0, 0, LW * S, LH * S);
    ctx.restore();
    for (const f of snap.f) {
      portrait(ctx, f, art);
      labels(ctx, f, characters, now);
    }
    const seconds = Math.ceil(snap.round.framesLeft / TICK_HZ);
    arcade(ctx, String(Math.max(0, seconds)).padStart(2, '0'), WIDTH / 2, 26 * S, 72, 'center');
  }

  private bar(f: FighterSnapshot, dt: number, now: number): Bar {
    const ratio = Math.max(0, f.hp / f.max);
    let bar = this.bars.get(f.slot);
    if (!bar) {
      bar = { ratio, chip: ratio, chipAt: 0, flash: 0 };
      this.bars.set(f.slot, bar);
    }
    bar.flash = Math.max(0, bar.flash - dt * FLASH_PER_S);
    if (ratio < bar.ratio) {
      bar.chip = Math.max(bar.chip, bar.ratio);
      bar.chipAt = now + CHIP_HOLD_MS;
      bar.flash = 1;
    } else if (ratio > bar.ratio) {
      // a new round
      bar.chip = ratio;
      bar.flash = 0;
    }
    bar.ratio = ratio;
    if (bar.chip > ratio && now > bar.chipAt) bar.chip = Math.max(ratio, bar.chip - dt * CHIP_PER_S);
    return bar;
  }
}
