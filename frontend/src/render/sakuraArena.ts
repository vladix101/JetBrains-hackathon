// Sakura Arena (design: artifacts/sakura-arena.html, "Sakura Rooftop"): a rooftop at sunset with
// cherry trees and string lights, drawn by code. Internal resolution 480x270, drawn at 4x with
// hard pixels, which puts the fighters' feet (y = 900) on the deck. Clouds drift, stars and
// windows twinkle, the bulbs breathe and petals fall.
//
// The picture comes out of one seeded random sequence, so the order of the calls to `random` is
// part of the design.

import type { Arena } from './arenas';

const W = 480;
const H = 270;
const SCALE = 4;
const SEED = 11;
/** The design moves everything per frame at this rate. */
const TICKS_PER_SECOND = 60;
/** A longer gap (a hidden tab, the first frame) moves the animation by only this much. */
const MAX_STEP = 0.05;
const HORIZON = 200;

const SKY = ['#a48de0', '#b693e6', '#cc99e6', '#e39fdd', '#f4a7d0', '#ffb3c5', '#ffc3b9', '#ffd5b1'];
const SUN = ['#fff7da', '#ffe8bd', '#ffd2ab', '#ffbaa6'];
const SUN_AT = { x: 178, y: 150, r: 44 };
const PETALS = ['#ffc2dc', '#ff9cc2', '#ffe3ef', '#f48ebb'];
const BULBS = ['#fff3a6', '#ffb0d8', '#bfe6ff', '#dcc6ff'];
/** Clouds as `[width, x, y, px per tick]`. */
const CLOUDS = [[70, 30, 26, 0.06], [46, 212, 54, 0.1], [92, 318, 16, 0.04], [40, 110, 98, 0.14], [58, 420, 80, 0.08]];
/** 4x4 ordered dithering. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

type Random = () => number;

function seeded(seed: number): Random {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

const bayer = (x: number, y: number) => (BAYER[(y & 3) * 4 + (x & 3)]! + 0.5) / 16;

function rgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}

function layer(width = W, height = H) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

function fill(g: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number): void {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}

function disc(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void {
  const x = Math.round(cx);
  const y = Math.round(cy);
  for (let dy = -Math.floor(r); dy <= r; dy++) {
    const half = Math.floor(Math.sqrt(r * r - dy * dy));
    fill(g, color, x - half, y + dy, 2 * half + 1, 1);
  }
}

function ellipse(
  g: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, color: string, outline = false,
): void {
  for (let dy = -ry; dy <= ry; dy++) {
    const half = Math.round(rx * Math.sqrt(1 - (dy / ry) ** 2));
    if (outline) {
      fill(g, color, cx - half, cy + dy, 1, 1);
      fill(g, color, cx + half, cy + dy, 1, 1);
    } else fill(g, color, cx - half, cy + dy, 2 * half + 1, 1);
  }
}

/** Sky, sun, the distant mountain and the haze over the horizon. */
function drawSky(): HTMLCanvasElement {
  const { canvas, ctx } = layer();
  const image = ctx.createImageData(W, H);
  const set = (x: number, y: number, color: string) => image.data.set([...rgb(color), 255], (y * W + x) * 4);
  for (let y = 0; y < H; y++) {
    const t = Math.min(y / HORIZON, 1) * (SKY.length - 1);
    const i = Math.min(Math.floor(t), SKY.length - 2);
    for (let x = 0; x < W; x++) set(x, y, bayer(x, y) < t - i ? SKY[i + 1]! : SKY[i]!);
  }
  const { x: sx, y: sy, r } = SUN_AT;
  for (let y = sy - r - 12; y <= sy + r + 12; y++) {
    for (let x = sx - r - 12; x <= sx + r + 12; x++) {
      const dy = y - sy;
      const distance = Math.hypot(x - sx, dy);
      if (distance <= r) {
        // Gaps across the lower half, wider towards the bottom.
        if (dy > 4 && dy % 8 < 1 + Math.floor(dy / 12)) continue;
        set(x, y, SUN[Math.min(3, Math.floor(((dy + r) / (2 * r)) * 4))]!);
      } else if (distance < r + 12 && bayer(x, y) > (distance - r) / 12 + 0.25) set(x, y, '#ffdcc9');
    }
  }
  ctx.putImageData(image, 0, 0);

  for (let x = 0; x < W; x++) {
    const dx = x - 352;
    const a = Math.abs(dx);
    const top = a <= 7 ? 92 : 92 + (a - 7) * 0.55 + (a - 7) ** 2 * 0.0013;
    if (top >= 206) continue;
    fill(ctx, dx > 4 ? '#8d70bf' : '#a189d2', x, Math.round(top), 1, 206 - Math.round(top));
    const snow = 112 + Math.round(Math.sin(x * 0.9) * 2) + (x % 7 < 3 ? 4 : 0);
    if (top < snow) fill(ctx, dx > 4 ? '#e3d7f6' : '#f9f1ff', x, Math.round(top), 1, snow - Math.round(top));
  }
  for (let y = 168; y < 206; y++) {
    for (let x = 0; x < W; x++) {
      if (bayer(x, y) < ((y - 168) / 38) * 0.55) fill(ctx, '#f6b8cf', x, y, 1, 1);
    }
  }
  return canvas;
}

function drawCloud(random: Random, width: number): HTMLCanvasElement {
  const { canvas, ctx } = layer(width, 28);
  const puffs: [number, number, number][] = [];
  let x = 8;
  while (x < width - 8) {
    const r = 4 + random() * 7;
    puffs.push([x, 19 - r * 0.6, r]);
    x += r * 1.1;
  }
  for (const [px, py, r] of puffs) disc(ctx, px, py + 2, r, '#eab6da');
  for (const [px, py, r] of puffs) disc(ctx, px, py, r, '#fff4fa');
  for (const [px, py, r] of puffs) disc(ctx, px - 2, py - 2, r * 0.45, '#ffffff');
  ctx.clearRect(0, 24, width, 4);
  fill(ctx, '#eab6da', 5, 22, width - 10, 2);
  return canvas;
}

interface CityWindow {
  x: number;
  y: number;
  color: string;
  on: boolean;
}

/** Two rows of silhouettes; the windows are returned, to be drawn each frame. */
function drawCity(random: Random): { canvas: HTMLCanvasElement; windows: CityWindow[] } {
  const { canvas, ctx } = layer();
  const windows: CityWindow[] = [];
  const row = (base: number, minH: number, maxH: number, color: string, lit: string, density: number) => {
    let x = -4;
    while (x < W) {
      const w = (10 + random() * 20) | 0;
      const h = (minH + random() * (maxH - minH)) | 0;
      fill(ctx, color, x, base - h, w, h);
      if (random() < 0.3) fill(ctx, color, x + (w >> 1) - 1, base - h - 6, 2, 6);
      if (random() < 0.25) fill(ctx, color, x + 2, base - h - 3, w - 4, 3);
      for (let wy = base - h + 4; wy < base - 3; wy += 5) {
        for (let wx = x + 3; wx < x + w - 3; wx += 4) {
          if (random() < density) windows.push({ x: wx, y: wy, color: lit, on: random() < 0.72 });
        }
      }
      x += w + ((random() * 3) | 0);
    }
  };
  row(204, 18, 54, '#8b6ab2', '#ffe1b4', 0.33);
  row(212, 12, 38, '#6c4a94', '#fff1c6', 0.4);
  return { canvas, windows };
}

function drawRooftop(g: CanvasRenderingContext2D): void {
  // Railing.
  for (let x = 2; x < W; x += 14) {
    fill(g, '#f9e7f2', x, 196, 2, 18);
    fill(g, '#d6aec7', x + 2, 198, 1, 16);
  }
  fill(g, '#fff1f8', 0, 195, W, 3);
  fill(g, '#ddb4cd', 0, 198, W, 1);
  fill(g, '#f4dbe9', 0, 205, W, 2);
  // Deck planks in a fake perspective.
  fill(g, '#f3c5d7', 0, 214, W, 2);
  for (let y = 216, h = 3, r = 0; y < H; y += h + 1, h++, r++) {
    fill(g, r % 2 ? '#bd8096' : '#c88aa0', 0, y, W, h);
    const length = 36 + r * 7;
    for (let x = (r * 23) % length; x < W; x += length) fill(g, '#a46b84', x, y, 1, h);
    fill(g, '#93607a', 0, y + h, W, 1);
  }
  // The arena mat.
  ellipse(g, 240, 244, 172, 19, '#f7cfe0');
  ellipse(g, 240, 244, 169, 17, '#d899b3');
  ellipse(g, 240, 244, 104, 10, '#efbcd1', true);
  ellipse(g, 240, 244, 12, 2, '#efbcd1');
  // A darker front edge.
  for (let y = 256; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (bayer(x, y) < ((y - 256) / 14) * 0.45) fill(g, '#7d4a66', x, y, 1, 1);
    }
  }
}

function drawTree(
  g: CanvasRenderingContext2D, random: Random, tx: number, cx: number, cy: number, direction: 1 | -1,
): void {
  for (let y = 110; y < 234; y++) {
    const width = 8 + (y > 218 ? (y - 218) * 0.6 : 0);
    const sway = Math.sin(y * 0.05) * 3 * direction;
    const left = Math.round(tx - width / 2 + sway);
    fill(g, '#5b3550', left, y, Math.round(width), 1);
    fill(g, '#7a4a68', left + 1, y, 2, 1);
  }
  // Branches as `[height, side, length]`.
  for (const [base, side, length] of [[150, 1, 46], [132, -1, 30], [168, 1, 30], [122, 1, 38]] as const) {
    for (let i = 0; i < length; i++) {
      fill(g, '#5b3550', Math.round(tx + i * side * direction), Math.round(base - i * 0.55), 3, 3);
    }
  }
  const blossoms: [number, number, number][] = [];
  for (let i = 0; i < 40; i++) {
    const a = random() * Math.PI * 2;
    const m = Math.sqrt(random());
    blossoms.push([cx + Math.cos(a) * m * 74, cy + Math.sin(a) * m * 44, 9 + random() * 12]);
  }
  blossoms.sort((p, q) => p[1] - q[1]);
  for (const [x, y, r] of blossoms) disc(g, x + 2, y + 4, r, '#d8689b');
  for (const [x, y, r] of blossoms) disc(g, x, y, r, '#f48ebb');
  for (const [x, y, r] of blossoms) {
    if (y < cy + 10) disc(g, x - 3, y - 4, r * 0.6, '#ffb7d5');
  }
  for (let i = 0; i < 70; i++) {
    const a = random() * Math.PI * 2;
    const m = Math.sqrt(random());
    const color = random() < 0.5 ? '#ffd8ea' : '#ffeef6';
    fill(g, color, Math.round(cx + Math.cos(a) * m * 70), Math.round(cy - 10 + Math.sin(a) * m * 36),
      1 + Number(random() < 0.4), 1);
  }
  // Loose clumps under the crown.
  for (let i = 0; i < 9; i++) {
    const x = cx + (random() - 0.5) * 120;
    const y = cy + 30 + random() * 22;
    disc(g, x, y, 2 + random() * 2, '#f48ebb');
    fill(g, '#ffb7d5', Math.round(x) - 1, Math.round(y) - 1, 1, 1);
  }
}

function drawFallenPetals(g: CanvasRenderingContext2D, random: Random): void {
  for (let i = 0; i < 180; i++) {
    // Most of them lie near the two trees.
    const side = random();
    const x = side < 0.5 ? random() * 130 : side < 0.9 ? W - random() * 130 : random() * W;
    const y = 216 + random() * 54;
    fill(g, PETALS[i % 3]!, Math.round(x), Math.round(y), random() < 0.5 ? 2 : 1, 1);
  }
}

interface Bulb {
  x: number;
  y: number;
  color: string;
  phase: number;
}

/** Draws the sagging wire of the string lights; the bulbs are returned, to be drawn each frame. */
function drawWire(g: CanvasRenderingContext2D, random: Random): Bulb[] {
  const from = { x: 78, y: 78 };
  const to = { x: 404, y: 72 };
  const sag = 34;
  const heightAt = (x: number) => {
    const t = (x - from.x) / (to.x - from.x);
    return from.y + (to.y - from.y) * t + sag * 4 * t * (1 - t);
  };
  for (let x = from.x; x <= to.x; x++) fill(g, '#5b3550', x, Math.round(heightAt(x)), 1, 1);
  const bulbs: Bulb[] = [];
  for (let x = from.x + 10, i = 0; x < to.x; x += 18, i++) {
    bulbs.push({ x, y: Math.round(heightAt(x)) + 1, color: BULBS[i % 4]!, phase: random() * 6 });
  }
  return bulbs;
}

export class SakuraArena implements Arena {
  private readonly view = layer();
  private readonly random = seeded(SEED);
  private readonly sky = drawSky();
  private readonly clouds;
  private readonly city;
  private readonly front = layer();
  private readonly bulbs: Bulb[];
  private readonly petals;
  private readonly stars;
  private tick = 0;
  private nextWindows = 30;
  private last: number | null = null;

  constructor() {
    // This order fixes what every call to `random` returns.
    const random = this.random;
    this.clouds = CLOUDS.map(([width, x, y, speed]) => ({ sprite: drawCloud(random, width!), x: x!, y: y!, speed: speed! }));
    this.city = drawCity(random);
    drawRooftop(this.front.ctx);
    drawTree(this.front.ctx, random, 26, 34, 92, 1);
    drawTree(this.front.ctx, random, 456, 446, 82, -1);
    drawFallenPetals(this.front.ctx, random);
    this.bulbs = drawWire(this.front.ctx, random);
    this.petals = Array.from({ length: 70 }, () => ({
      x: random() * W,
      y: random() * H,
      vx: -0.12 - random() * 0.22,
      vy: 0.22 + random() * 0.35,
      phase: random() * 6,
      color: PETALS[(random() * 4) | 0]!,
    }));
    this.stars = Array.from({ length: 14 }, () => ({
      x: (20 + random() * 440) | 0,
      y: (6 + random() * 100) | 0,
      phase: random() * 6,
    }));
  }

  /** Advance the animation and paint it over the whole target. */
  draw(target: CanvasRenderingContext2D, now: number): void {
    // Drawn twice in one frame (background and preview), it moves only once.
    const dt = this.last === null ? 0 : Math.min(MAX_STEP, Math.max(0, (now - this.last) / 1000));
    this.last = Math.max(now, this.last ?? now);
    this.step(dt * TICKS_PER_SECOND);
    this.render();
    target.save();
    target.imageSmoothingEnabled = false;
    target.drawImage(this.view.canvas, 0, 0, W * SCALE, H * SCALE);
    target.restore();
  }

  private step(ticks: number): void {
    this.tick += ticks;
    for (const cloud of this.clouds) {
      cloud.x += cloud.speed * ticks;
      if (cloud.x > W) cloud.x = -cloud.sprite.width;
    }
    if (this.tick >= this.nextWindows) {
      this.nextWindows += 30;
      const windows = this.city.windows;
      for (let i = 0; i < 3; i++) {
        const w = windows[(this.random() * windows.length) | 0]!;
        w.on = !w.on;
      }
    }
    for (const p of this.petals) {
      p.x += (p.vx + Math.sin(this.tick * 0.03 + p.phase) * 0.35) * ticks;
      p.y += p.vy * ticks;
      if (p.y > H || p.x < -4) {
        p.y = -4;
        p.x = this.random() * (W + 60);
      }
    }
  }

  private render(): void {
    const g = this.view.ctx;
    const t = this.tick;
    g.drawImage(this.sky, 0, 0);
    for (const star of this.stars) {
      const v = Math.sin(t * 0.04 + star.phase);
      if (v <= 0.6) continue;
      fill(g, '#fffaf2', star.x, star.y, 1, 1);
      if (v > 0.85) {
        g.fillRect(star.x - 1, star.y, 3, 1);
        g.fillRect(star.x, star.y - 1, 1, 3);
      }
    }
    for (const cloud of this.clouds) g.drawImage(cloud.sprite, Math.round(cloud.x), cloud.y);
    g.drawImage(this.city.canvas, 0, 0);
    for (const w of this.city.windows) {
      if (w.on) fill(g, w.color, w.x, w.y, 2, 2);
    }
    g.drawImage(this.front.canvas, 0, 0);
    for (const bulb of this.bulbs) {
      const glow = 0.65 + 0.35 * Math.sin(t * 0.06 + bulb.phase);
      g.globalAlpha = 0.22 * glow;
      disc(g, bulb.x, bulb.y + 2, 5, bulb.color);
      g.globalAlpha = 0.45 * glow;
      disc(g, bulb.x, bulb.y + 2, 3, bulb.color);
      g.globalAlpha = 1;
      fill(g, bulb.color, bulb.x - 1, bulb.y, 2, 3);
      fill(g, '#ffffff', bulb.x - 1, bulb.y, 1, 1);
    }
    for (const p of this.petals) {
      const turn = Math.sin(t * 0.08 + p.phase);
      fill(g, p.color, Math.round(p.x), Math.round(p.y), turn > 0.3 ? 2 : 1, turn < -0.3 ? 2 : 1);
    }
  }
}
