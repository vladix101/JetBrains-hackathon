// WebStorm, async / await (design: artifacts/webstorm-ult.html): the sky
// darkens, an orb is thrown at the target spot, a spinner fills while the marker
// arms, then lightning strikes. The marker and strike follow the server's entity.

import type { Slot } from '@merge-conflict/shared/constants';
import type { EntitySnapshot, SnapMessage } from '@merge-conflict/shared/protocol';
import { strip, type CharacterArt, type UltFx } from '../../assets';
import type { Pose } from '../fighters';
import { FLOOR_Y, HEIGHT, WIDTH } from '../ui';
import type { Vfx } from '../vfx';
import type { UltEffect } from './index';
import { clamp, noise } from './index';

const YELLOW = '#ffd21f';
const PALE = '#fffbe0';
const CYAN = '#7fe3ff';

/** The orb's flight, in ticks of the marker's age. */
const ORB_TICKS = 18;
/** Screen pixels per bolt strip pixel: the 180 px strip reaches from the floor to the top. */
const STRIKE_SCALE = 5;
const CALM_AFTER_MS = 700;
const CALM_MS = 600;
const AFTERMATH_MS = 1800;
/** How long the bolt stays up: solid at first, then flickering out. */
const BOLT_MS = 700;
const BOLT_SOLID_MS = 320;

type StormFx = Extract<UltFx, { kind: 'storm' }>;
type Point = [number, number];

export class Storm implements UltEffect {
  private pose: Pose | null = null;
  private marker: EntitySnapshot | null = null;
  private markerGone = false;
  private hand: Point = [0, 0];
  private struckAt: number | null = null;
  /** Set when there will be no strike: interrupted, or the round ended first. */
  private cancelledAt: number | null = null;

  constructor(
    private art: CharacterArt,
    private fx: StormFx,
    readonly slot: Slot,
    private startedAt: number,
  ) {}

  update(snap: SnapMessage, pose: Pose, vfx: Vfx, now: number): void {
    this.pose = pose;
    const found = snap.ent.find((e) =>
      this.marker ? e.id === this.marker.id : e.owner === this.slot && e.armedIn !== undefined,
    );
    if (found && !this.markerGone) {
      if (!this.marker) {
        const scale = this.art.manifest.scale;
        this.hand = [pose.x + pose.face * this.fx.hand.x * scale, pose.y - this.fx.hand.y * scale];
      }
      this.marker = found;
      if (found.armedIn === 0 && this.struckAt === null) {
        this.struckAt = now;
        vfx.shake(30, 320, now);
      }
    } else if (this.marker) {
      this.markerGone = true;
      if (this.struckAt === null) this.cancelledAt ??= now;
    } else if (pose.st !== 'ULT') {
      this.cancelledAt ??= now;
    }
  }

  done(now: number): boolean {
    if (this.cancelledAt !== null) return now - this.cancelledAt > CALM_MS;
    return this.struckAt !== null && now - this.struckAt > AFTERMATH_MS;
  }

  claims(entityId: number): boolean {
    return this.marker?.id === entityId;
  }

  private strength(now: number): number {
    const calmFrom = this.cancelledAt ?? (this.struckAt === null ? null : this.struckAt + CALM_AFTER_MS);
    const out = calmFrom === null ? 0 : (now - calmFrom) / CALM_MS;
    return clamp((now - this.startedAt) / 300) * (1 - clamp(out));
  }

  drawBack(ctx: CanvasRenderingContext2D, now: number): void {
    const a = this.strength(now);
    if (a <= 0) return;
    ctx.save();
    ctx.fillStyle = `rgba(4,6,14,${0.55 * a})`;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    // clouds roll in along the top (design pixels are 4 screen pixels)
    for (let i = 0; i < 16; i++) {
      const drift = i * 41 + (now / 60) * (i % 2 ? 0.6 : -0.6);
      const cx = ((((drift % 560) + 560) % 560) - 40) * 4;
      const cy = (-14 + noise(i) * 24 - (1 - a) * 40) * 4;
      const r = (22 + noise(i + 3) * 18) * 4;
      ctx.fillStyle = '#1a1e2e';
      circle(ctx, cx, cy, r);
      ctx.fillStyle = '#262c42';
      circle(ctx, cx - 16, cy - 20, r * 0.7);
    }
    if (a > 0.5 && noise(Math.floor(now / 90)) > 0.86) {
      ctx.fillStyle = 'rgba(120,200,255,0.12)';
      ctx.fillRect(0, 0, WIDTH, 160);
    }
    ctx.restore();
  }

  drawFront(ctx: CanvasRenderingContext2D, now: number): void {
    if (!this.pose) return;
    ctx.save();
    if (this.pose.st === 'ULT') this.drawCharge(ctx, now);
    const marker = this.marker;
    if (marker && !this.markerGone && this.struckAt === null) {
      this.drawMarker(ctx, marker, now);
      if (marker.age < ORB_TICKS) this.drawOrb(ctx, marker, now);
    }
    ctx.restore();
    if (marker && this.struckAt !== null) this.drawStrike(ctx, marker, now - this.struckAt, now);
  }

  /** The cracks in the spirit glow and crackle. */
  private drawCharge(ctx: CanvasRenderingContext2D, now: number): void {
    const pose = this.pose!;
    const scale = this.art.manifest.scale;
    const glow = this.fx.glow;
    const image = glow && this.art.images.get(glow.file);
    if (glow && image) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = this.strength(now) * (0.5 + 0.5 * Math.sin(now / 60));
      ctx.translate(Math.round(pose.x), Math.round(pose.y));
      if (pose.face < 0) ctx.scale(-1, 1);
      ctx.drawImage(image, glow.x * scale, -glow.y * scale, image.width * scale, image.height * scale);
      ctx.restore();
    }
    crackle(ctx, now, pose.x, pose.y - 43 * scale, 40 * scale, 1, 10);
  }

  private drawOrb(ctx: CanvasRenderingContext2D, marker: EntitySnapshot, now: number): void {
    const k = marker.age / ORB_TICKS;
    const along = (p: number): Point => [
      this.hand[0] + (marker.x - this.hand[0]) * p,
      this.hand[1] + (FLOOR_Y - 12 - this.hand[1]) * p - Math.sin(p * Math.PI) * 140,
    ];
    for (let i = 1; i < 6; i++) {
      const [x, y] = along(Math.max(0, k - i * 0.05));
      ctx.fillStyle = `rgba(255,210,31,${0.5 - i * 0.08})`;
      ctx.fillRect(x - 6, y - 6, 12, 12);
    }
    const [x, y] = along(k);
    for (const [size, color] of [[24, '#000'], [18, YELLOW], [6, PALE]] as const) {
      ctx.fillStyle = color;
      ctx.fillRect(x - size / 2, y - size / 2, size, size);
    }
    crackle(ctx, now, x, y, 30, 40, 4);
  }

  /** The warning. Its ring is as wide as the strike that follows. */
  private drawMarker(ctx: CanvasRenderingContext2D, marker: EntitySnapshot, now: number): void {
    const armedIn = marker.armedIn ?? 0;
    const k = marker.age / Math.max(1, marker.age + armedIn);
    const pulse = 0.5 + 0.5 * Math.sin(now / (70 - k * 40));
    const { x } = marker;
    const rx = marker.w / 2;
    const y = FLOOR_Y + 8;

    ctx.strokeStyle = `rgba(255,210,31,${0.4 + 0.5 * pulse})`;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, 14 + k * 6, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = `rgba(255,210,31,${0.15 + 0.25 * k})`;
    ctx.beginPath();
    ctx.ellipse(x, y, rx * (0.4 + 0.5 * k), 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // a pending spinner that fills while awaiting
    const cy = FLOOR_Y - 88;
    ring(ctx, x, cy, 32, '#000', 12, 0, Math.PI * 2);
    ring(ctx, x, cy, 32, '#33405a', 8, 0, Math.PI * 2);
    const start = -Math.PI / 2 + now / 120;
    ring(ctx, x, cy, 32, YELLOW, 8, start, start + Math.PI * 2 * Math.max(0.12, k));
    ctx.fillStyle = CYAN;
    ctx.fillRect(x - 4, cy + 48, 8, 16 + pulse * 8);
    crackle(ctx, now, x, FLOOR_Y - 8, 56, 80, 5);
  }

  private drawStrike(ctx: CanvasRenderingContext2D, marker: EntitySnapshot, d: number, now: number): void {
    const { x } = marker;
    ctx.save();
    ctx.imageSmoothingEnabled = false;

    // The flash goes under the bolt, so it lights the scene without hiding the strike.
    if (d < 90) {
      ctx.fillStyle = `rgba(255,255,255,${0.75 * (1 - d / 90)})`;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }

    // scorch mark
    if (d > 100) {
      ctx.fillStyle = `rgba(0,0,0,${0.55 * (1 - clamp((d - 900) / 900))})`;
      ctx.beginPath();
      ctx.ellipse(x, FLOOR_Y + 10, marker.w / 3, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      if (noise(Math.floor(now / 80)) > 0.5 && d < AFTERMATH_MS) crackle(ctx, now, x, FLOOR_Y - 8, 48, 120, 3);
    }

    const images = strip(this.art, this.fx);
    if (d < BOLT_MS && (d < BOLT_SOLID_MS || Math.floor(d / 60) % 2 === 0)) {
      const seed = Math.floor(d / 90) * 31 + 5;
      const { frameWidth: fw, frameHeight: fh, frames } = this.fx;
      if (images) {
        // The strip is thin and pale: a dark edge and a yellow halo keep it readable on any arena.
        ctx.save();
        ctx.filter = 'drop-shadow(0 0 4px #000) drop-shadow(0 0 4px #000) drop-shadow(0 0 22px #ffd21f)';
        ctx.drawImage(
          images.right, (Math.floor(d / 50) % frames) * fw, 0, fw, fh,
          x - (fw * STRIKE_SCALE) / 2, FLOOR_Y - fh * STRIKE_SCALE, fw * STRIKE_SCALE, fh * STRIKE_SCALE,
        );
        ctx.restore();
      } else {
        bolt(ctx, path(seed, x, -10, x, FLOOR_Y, 14, 120), 24, 8);
      }
      // side branches
      bolt(ctx, path(seed + 50, x, 300, x - marker.w / 2, 520, 4, 56), 12, 4);
      bolt(ctx, path(seed + 90, x, 540, x + marker.w / 2, 700, 4, 48), 12, 4);
    }

    if (d < 300) {
      const r = (d / 300) * marker.w;
      ctx.strokeStyle = `rgba(255,240,140,${1 - d / 300})`;
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.ellipse(x, FLOOR_Y, r, r * 0.25, 0, 0, Math.PI * 2);
      ctx.stroke();
      const glow = ctx.createRadialGradient(x, FLOOR_Y - 40, 0, x, FLOOR_Y - 40, 240);
      glow.addColorStop(0, `rgba(255,250,210,${0.8 * (1 - d / 300)})`);
      glow.addColorStop(1, 'rgba(255,230,120,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - 240, FLOOR_Y - 280, 480, 360);
    }

    // debris
    if (d < 700) {
      const s = d / 1000;
      for (let i = 0; i < 18; i++) {
        const px = x + (noise(i) - 0.5) * 480 * s;
        const py = FLOOR_Y - 8 + (-60 - noise(i + 5) * 120) * 3 * s + 780 * s * s;
        if (py > FLOOR_Y) continue;
        ctx.fillStyle = i % 3 ? YELLOW : CYAN;
        ctx.fillRect(px, py, 8, 8);
      }
    }
    ctx.restore();
  }
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function ring(
  ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, width: number,
  from: number, to: number,
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.arc(x, y, r, from, to);
  ctx.stroke();
}

/** A jagged line between two points. */
function path(seed: number, x0: number, y0: number, x1: number, y1: number, steps: number, jitter: number): Point[] {
  return Array.from({ length: steps + 1 }, (_, i): Point => {
    const k = i / steps;
    const shake = i > 0 && i < steps ? (noise(seed + i) - 0.5) * jitter * (1 - k * 0.6) : 0;
    return [Math.round(x0 + (x1 - x0) * k + shake), Math.round(y0 + (y1 - y0) * k)];
  });
}

function stroke(ctx: CanvasRenderingContext2D, points: Point[], color: string, width: number): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'square';
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
}

function bolt(ctx: CanvasRenderingContext2D, points: Point[], width: number, core: number): void {
  stroke(ctx, points, '#000', width + 8);
  stroke(ctx, points, YELLOW, width);
  stroke(ctx, points, PALE, core);
}

/** Little arcs flickering around a point. */
function crackle(
  ctx: CanvasRenderingContext2D, now: number, cx: number, cy: number, radius: number, seed: number, amount: number,
): void {
  for (let i = 0; i < amount; i++) {
    const s = seed + i * 13 + Math.floor(now / 70) * 7;
    if (noise(s) > 0.55) continue;
    const angle = noise(s + 1) * Math.PI * 2;
    const dx = Math.cos(angle) * radius;
    const dy = Math.sin(angle) * radius;
    stroke(ctx, path(s, cx + dx * 0.5, cy + dy * 0.5, cx + dx, cy + dy, 3, 18), CYAN, 3);
  }
}
