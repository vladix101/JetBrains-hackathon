// What a jump leaves on the floor (designs: artifacts/<name>-jump.html): played where the fighter
// took off, and again where they land. The airborne poses are in the character's JUMP strip.
//
// Everything is drawn in the designs' own pixels from the spot on the floor, scaled like the art.

import type { Manifest } from '../assets';
import { FLOOR_Y } from './ui';

export type JumpKind = NonNullable<Manifest['jumpFx']>;

const clamp = (v: number, min = 0, max = 1) => Math.max(min, Math.min(max, v));
const ease = (v: number) => 1 - (1 - v) ** 3;
const noise = (n: number) => {
  const k = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return k - Math.floor(k);
};

const LEAK = ['#21d789', '#009ae5', '#ed358c'];

/** How long each effect lasts at take-off and at landing; 0 = it shows nothing then. */
const DURATION: Record<JumpKind, { takeoff: number; landing: number }> = {
  blast: { takeoff: 2000, landing: 380 },
  spring: { takeoff: 400, landing: 400 },
  puddle: { takeoff: 1200, landing: 700 },
  tornado: { takeoff: 420, landing: 0 },
  wind: { takeoff: 380, landing: 320 },
};

export class JumpEffect {
  constructor(
    private kind: JumpKind,
    private moment: 'takeoff' | 'landing',
    private x: number,
    private scale: number,
    private at: number,
  ) {}

  done(now: number): boolean {
    return now - this.at >= DURATION[this.kind][this.moment];
  }

  /** The part under and behind the fighters. */
  drawBack(ctx: CanvasRenderingContext2D, now: number): void {
    this.draw(ctx, now, false);
  }

  drawFront(ctx: CanvasRenderingContext2D, now: number): void {
    this.draw(ctx, now, true);
  }

  private draw(ctx: CanvasRenderingContext2D, now: number, front: boolean): void {
    if (this.done(now)) return;
    const t = now - this.at;
    const takeoff = this.moment === 'takeoff';
    ctx.save();
    ctx.translate(Math.round(this.x), FLOOR_Y);
    ctx.scale(this.scale, this.scale);
    switch (this.kind) {
      case 'blast':
        if (takeoff) {
          if (front) shatter(ctx, t);
          else blast(ctx, t);
        } else if (front) dust(ctx, t / 380, 10, 10, 26);
        break;
      case 'spring':
        if (!front) break;
        if (takeoff) {
          speedLines(ctx, t / 400);
          dust(ctx, t / 400, 8, 6, 16);
        } else dust(ctx, t / 400, 12, 6, 34);
        break;
      case 'puddle':
        if (!front && takeoff) puddle(ctx, t);
        if (front) drops(ctx, t / 1000, takeoff ? 14 : 12, takeoff ? 140 : 120);
        break;
      case 'tornado':
        tornado(ctx, t, front);
        break;
      case 'wind':
        if (!front && takeoff) wind(ctx, t / 380);
        if (front) dust(ctx, t / (takeoff ? 380 : 320), 8, 8, 20);
        break;
    }
    ctx.restore();
  }
}

/** Puffs thrown out to both sides; [k] runs from 0 to 1. */
function dust(ctx: CanvasRenderingContext2D, k: number, count: number, from: number, spread: number): void {
  if (k > 1) return;
  for (let i = 0; i < count; i++) {
    const side = i % 2 ? 1 : -1;
    const size = Math.round(4 * (1 - k) + 1);
    ctx.globalAlpha = (1 - k) * 0.8;
    ctx.fillStyle = i % 3 ? '#7a7690' : '#a19cb8';
    ctx.fillRect(
      side * (from + k * (spread + noise(i) * 20)), -2 - noise(i + 9) * 8 * k - k * 5, size, size,
    );
  }
  ctx.globalAlpha = 1;
}

/** IntelliJ: the two tubes he threw down burst under his feet. */
function blast(ctx: CanvasRenderingContext2D, t: number): void {
  // scorch mark
  ctx.globalAlpha = 1 - clamp((t - 1400) / 600);
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath();
  ctx.ellipse(0, 3, 30, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ff4fa8';
  ctx.fillRect(-18, 1, 8, 1);
  ctx.fillRect(6, 2, 10, 1);
  ctx.globalAlpha = 1;

  if (t < 90) {
    const glow = ctx.createRadialGradient(0, -6, 0, 0, -6, 70);
    glow.addColorStop(0, `rgba(255,230,250,${1 - t / 90})`);
    glow.addColorStop(1, 'rgba(255,120,200,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-70, -76, 140, 90);
  }
  if (t < 360) {
    const k = t / 360;
    ctx.strokeStyle = `rgba(255,150,220,${1 - k})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, 14 + k * 80, (14 + k * 80) * 0.22, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // a chemical cloud that blooms, drifts and thins out
  if (t < 1400) {
    const fade = 1 - clamp((t - 900) / 500);
    const grow = ease(clamp(t / 420));
    for (let i = 0; i < 16; i++) {
      const side = (noise(i) - 0.5) * 2;
      const x = side * (10 + grow * 46) + Math.sin(t / 300 + i) * 3;
      const y = -6 - grow * (8 + noise(i + 5) * 26) - (t / 1000) * 10;
      ctx.globalAlpha = fade * (0.75 - noise(i + 2) * 0.25);
      ctx.fillStyle = ['#c04bff', '#ff7fc2', '#ffa8d8'][i % 3]!;
      disc(ctx, x, y, 4 + grow * (7 + noise(i + 9) * 7));
    }
  }
  // bubbles rising after him
  for (let i = 0; i < 14; i++) {
    const k = (t - i * 60) / 700;
    if (k < 0 || k > 1) continue;
    const x = (noise(i + 30) - 0.5) * 30 + Math.sin(k * 8 + i) * 3;
    const y = -10 - k * 90;
    ctx.globalAlpha = 1 - k;
    ctx.fillStyle = '#000';
    ctx.fillRect(x - 2, y - 2, 5, 5);
    ctx.fillStyle = '#ffd0ea';
    ctx.fillRect(x - 1, y - 1, 3, 3);
  }
  ctx.globalAlpha = 1;
  // pink splashes
  if (t < 650) {
    const s = t / 1000;
    for (let i = 0; i < 14; i++) {
      const x = (noise(i + 70) - 0.5) * 150 * s;
      const y = -2 + (-120 - noise(i + 80) * 120) * s + 380 * s * s;
      if (y > 0) continue;
      ctx.fillStyle = '#000';
      ctx.fillRect(x - 1, y - 1, 4, 4);
      ctx.fillStyle = i % 2 ? '#ff4fa8' : '#c04bff';
      ctx.fillRect(x, y, 2, 2);
    }
  }
}

/** A circle in whole pixels, as the design's low resolution canvas shows it. */
function disc(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  const cx = Math.round(x);
  const cy = Math.round(y);
  const r = Math.round(radius);
  for (let row = -r; row < r; row++) {
    const half = Math.round(Math.sqrt(r * r - (row + 0.5) ** 2));
    ctx.fillRect(cx - half, cy + row, half * 2, 1);
  }
}

/** Glass from the two tubes. */
function shatter(ctx: CanvasRenderingContext2D, t: number): void {
  const s = t / 1000;
  if (s > 0.6) return;
  for (const at of [14, -12]) {
    for (let i = 0; i < 9; i++) {
      const x = at + (noise(i + at) - 0.5) * 170 * s;
      const y = -2 + (-70 - noise(i + 3) * 120) * s + 340 * s * s;
      if (y > 1) continue;
      ctx.fillStyle = i % 3 ? '#e6fbff' : '#9fe8ff';
      ctx.fillRect(x, y, 2, 1 + (i % 2));
    }
  }
}

/** PyCharm: the lines of the spring firing. */
function speedLines(ctx: CanvasRenderingContext2D, k: number): void {
  if (k > 1) return;
  ctx.globalAlpha = (1 - k) * 0.5;
  ctx.fillStyle = '#dfffe9';
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(-30 + i * 12 + Math.round(noise(i) * 4), -34 + noise(i + 5) * 20, 1, 8 + noise(i + 2) * 10);
  }
  ctx.globalAlpha = 1;
}

/** CLion: the chrome puddle it springs out of. */
function puddle(ctx: CanvasRenderingContext2D, t: number): void {
  const strength = 1 - clamp((t - 500) / 700);
  const half = Math.round(10 + strength * 34);
  ctx.fillStyle = '#000';
  ctx.fillRect(-half - 1, -1, half * 2 + 2, 5);
  const colors = ctx.createLinearGradient(-half, 0, half, 0);
  LEAK.forEach((color, i) => colors.addColorStop(i / 2, color));
  ctx.fillStyle = colors;
  ctx.fillRect(-half, 0, half * 2, 3);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillRect(-half / 2, 0, half * 0.35, 1);
  const ripple = (t / 240) % 1;
  ctx.strokeStyle = `rgba(200,240,255,${(1 - ripple) * 0.5 * strength})`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(0, 1, half * ripple + 4, 2 + ripple * 2, 0, 0, Math.PI * 2);
  ctx.stroke();
}

function drops(ctx: CanvasRenderingContext2D, s: number, count: number, speed: number): void {
  if (s > 0.7) return;
  for (let i = 0; i < count; i++) {
    const x = (noise(i + count) - 0.5) * speed * s;
    const y = -2 + (-90 - noise(i + count + 5) * 130) * s + 420 * s * s;
    if (y > 0) continue;
    ctx.fillStyle = '#000';
    ctx.fillRect(x - 1, y - 1, 4, 5);
    ctx.fillStyle = [...LEAK, '#e9f4ff'][i % 4]!;
    ctx.fillRect(x, y, 2, 3);
  }
}

/** WebStorm: a short whirlwind with its far half behind the spirit and its near half in front. */
function tornado(ctx: CanvasRenderingContext2D, t: number, front: boolean): void {
  const power = 0.6 * clamp(t / 60) * (1 - ease(clamp((t - 60) / 340)));
  if (power <= 0) return;
  if (!front) {
    ctx.globalAlpha = power * 0.6;
    ctx.strokeStyle = '#8fa0b8';
    ctx.lineWidth = 1;
    for (let i = 0; i < 2; i++) {
      const r = 10 + i * 9 + ((t / 70) % 9);
      ctx.beginPath();
      ctx.ellipse(0, 1, r, r * 0.18, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  const height = 28;
  const rings = 7;
  for (let i = 0; i < rings; i++) {
    const k = i / (rings - 1);
    const y = Math.round(-2 - k * height);
    const r = (4 + k ** 1.4 * 16) * (0.6 + (0.4 * power) / 0.6);
    const cx = Math.sin(t / 110 + k * 4.5) * 5 * k;
    const count = Math.round(10 + r * 0.9);
    const spin = (t / (90 - 40 * power)) * (1 + k * 0.5);
    for (let j = 0; j < count; j++) {
      const a = spin + (j / count) * Math.PI * 2;
      const depth = Math.sin(a);
      if (depth > 0 !== front) continue;
      ctx.globalAlpha = power * (front ? 0.9 : 0.7);
      ctx.fillStyle = front ? ['#d7e3f2', '#9fb1c8', '#7a8ca6'][j % 3]! : j % 2 ? '#4b5870' : '#3a4458';
      ctx.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(y + depth * r * 0.26), j % 4 === 0 ? 3 : 2, 2);
    }
  }
  ctx.globalAlpha = 1;
}

/** GoLand: streaks curling up behind her. */
function wind(ctx: CanvasRenderingContext2D, k: number): void {
  if (k > 1) return;
  ctx.globalAlpha = (1 - k) * 0.7;
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    const x = -26 + i * 14;
    const y = -6 - k * 60 - i * 4;
    const length = 10 + i * 3;
    ctx.strokeStyle = i % 2 ? '#d9e8ff' : '#b9c9ef';
    ctx.beginPath();
    ctx.moveTo(x, y + length);
    ctx.quadraticCurveTo(x + 4, y + length * 0.4, x + 1, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
