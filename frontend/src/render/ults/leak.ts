// CLion, Memory Leak (design: temp-assets/artifacts/clion-ult.html): memory blocks are
// pulled in, a claw slash throws a chrome drop, and it leaks as it flies. The drop and
// the puddle of a miss are server entities; this adds everything around them.
// The design's forward lunge is left out: CLion stays put.

import type { Slot } from '@merge-conflict/shared/constants';
import type { SnapMessage } from '@merge-conflict/shared/protocol';
import type { CharacterArt } from '../../assets';
import type { CharacterDef } from '../../data';
import { dripColor, drawDrop } from '../drop';
import type { Pose } from '../fighters';
import { FLOOR_Y, HEIGHT, WIDTH } from '../ui';
import type { UltEffect } from './index';
import { clamp, noise } from './index';

const CHARGE_IN_MS = 200;
const CHARGE_OUT_MS = 120;
const SLASH_MS = 220;
/** One leaking drop per this much flight. */
const TRAIL_EVERY = 70;
const GRAVITY = 1520;
const SPLASH_MS = 250;
const BURST_MS = 500;
const GROUND = FLOOR_Y - 27;

interface Falling {
  x: number;
  y: number;
  at: number;
  color: number;
}

interface Point {
  x: number;
  y: number;
}

export class Leak implements UltEffect {
  private pose: Pose | null = null;
  private castAt: number | null = null;
  private endedAt: number | null = null;
  private drop: (Point & { id: number }) | null = null;
  /** The throw is over: the drop hit, was blocked or landed. */
  private spent = false;
  private trail: Falling[] = [];
  private bursts: (Point & { at: number })[] = [];
  private lastTrailX = 0;

  constructor(
    private art: CharacterArt,
    private def: CharacterDef,
    readonly slot: Slot,
    private startedAt: number,
  ) {}

  update(snap: SnapMessage, pose: Pose, _vfx: unknown, now: number): void {
    if (pose.st === 'ULT' && this.endedAt === null) {
      this.pose = pose;
      if (pose.sf >= this.def.ult.startup) this.castAt ??= now;
    } else {
      this.endedAt ??= now;
    }
    const projectile = this.def.ult.projectile;
    if (!projectile || this.spent || !this.pose) return;

    const found = snap.ent.find((e) => e.owner === this.slot && e.kind === projectile.entityKind);
    if (found && (!this.drop || this.drop.id === found.id)) {
      const point = { id: found.id, x: found.x, y: FLOOR_Y - found.y - found.h / 2 };
      if (!this.drop) this.lastTrailX = point.x;
      if (Math.abs(point.x - this.lastTrailX) >= TRAIL_EVERY) {
        this.lastTrailX = point.x;
        this.trail.push({ x: point.x, y: point.y, at: now, color: this.trail.length });
      }
      this.drop = point;
    } else if (this.drop) {
      this.bursts.push({ x: this.drop.x, y: this.drop.y, at: now });
      this.spent = true;
    } else if (this.castAt !== null) {
      // It hit on the tick it was thrown, so no snapshot ever had it.
      this.bursts.push({
        x: this.pose.x + this.pose.face * (projectile.spawnOffsetX + projectile.width / 2),
        y: FLOOR_Y - projectile.bottom - projectile.height / 2,
        at: now,
      });
      this.spent = true;
    }
  }

  done(now: number): boolean {
    if (this.endedAt === null) return false;
    if (this.castAt === null) return now - this.endedAt > CHARGE_OUT_MS;
    return this.spent && now - Math.max(this.endedAt, this.bursts.at(-1)?.at ?? 0) > 900;
  }

  claims(): boolean {
    return false;
  }

  private charge(now: number): number {
    const from = this.castAt ?? this.endedAt;
    const out = from === null ? 0 : (now - from) / CHARGE_OUT_MS;
    return clamp((now - this.startedAt) / CHARGE_IN_MS) * (1 - clamp(out));
  }

  drawBack(ctx: CanvasRenderingContext2D, now: number): void {
    const a = this.charge(now);
    if (!this.pose || a <= 0) return;
    const scale = this.art.manifest.scale;
    const cx = this.pose.x;
    const cy = this.pose.y - 48 * scale;
    ctx.save();
    ctx.fillStyle = `rgba(4,6,14,${0.5 * a})`;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.globalAlpha = a * 0.6;
    ctx.lineWidth = 2 * scale;
    for (let k = 0; k < 3; k++) {
      const r = (30 + k * 8 + Math.sin(now / 80 + k) * 2) * scale;
      ctx.strokeStyle = dripColor(k);
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 0.75, r, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // memory blocks get pulled in
    for (let i = 0; i < 24; i++) {
      const phase = (now / 700 + noise(i)) % 1;
      const angle = noise(i + 7) * Math.PI * 2 + now / 900;
      const r = (90 * (1 - phase) + 10) * scale;
      const x = Math.round(cx + Math.cos(angle) * r);
      const y = Math.round(cy + Math.sin(angle) * r * 0.8);
      ctx.globalAlpha = a * clamp(phase * 3);
      ctx.fillStyle = '#000';
      ctx.fillRect(x - scale, y - scale, 5 * scale, 5 * scale);
      ctx.fillStyle = dripColor(i);
      ctx.fillRect(x, y, 3 * scale, 3 * scale);
    }
    ctx.restore();
  }

  drawFront(ctx: CanvasRenderingContext2D, now: number): void {
    if (!this.pose || this.castAt === null) return;
    this.drawSlash(ctx, now - this.castAt);
    this.drawTrail(ctx, now);
    this.drawBursts(ctx, now);
  }

  private drawSlash(ctx: CanvasRenderingContext2D, since: number): void {
    const d = since + 60;
    if (d > SLASH_MS) return;
    const pose = this.pose!;
    const scale = this.art.manifest.scale;
    const k = d / SLASH_MS;
    const x = pose.x + pose.face * 18 * scale;
    const y = pose.y - 62 * scale;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(pose.face, 1);
    ctx.globalAlpha = 1 - k;
    ctx.lineCap = 'round';
    const arc = (cx: number, r: number, from: number, to: number, width: number, color: string) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width * scale;
      ctx.beginPath();
      ctx.arc(cx * scale, 0, r * scale, from, to);
      ctx.stroke();
    };
    for (const [width, color] of [[9, '#000'], [6, '#e8f6ff'], [2, '#fff']] as const) {
      arc(0, 34 + k * 12, -1.9 + k * 0.4, 0.9 + k * 0.6, width, color);
    }
    arc(-4, 26 + k * 12, -1.6 + k * 0.4, 0.7 + k * 0.6, 3, dripColor(0));
    ctx.restore();
  }

  /** Drops falling off the flight path, each ending in a small splash. */
  private drawTrail(ctx: CanvasRenderingContext2D, now: number): void {
    for (const d of this.trail) {
      const age = (now - d.at) / 1000;
      const y = d.y + GRAVITY * age * age + 40 * age;
      if (y < GROUND) {
        drawDrop(ctx, d.x, y, dripColor(d.color), 3);
        continue;
      }
      const splash = ((age - Math.sqrt((GROUND - d.y) / GRAVITY)) * 1000) / SPLASH_MS;
      if (splash < 0 || splash > 1) continue;
      ctx.fillStyle = dripColor(d.color);
      const rise = Math.sin(splash * 3) * 20;
      ctx.fillRect(d.x - 12 - splash * 24, FLOOR_Y - 8 - rise, 8, 8);
      ctx.fillRect(d.x + 8 + splash * 24, FLOOR_Y - 8 - rise, 8, 8);
    }
  }

  /** Where the drop ended: on someone, or coming down as the puddle. */
  private drawBursts(ctx: CanvasRenderingContext2D, now: number): void {
    ctx.save();
    for (const b of this.bursts) {
      const t = (now - b.at) / 1000;
      if (t * 1000 > BURST_MS) continue;
      ctx.globalAlpha = 1 - (t * 1000) / BURST_MS;
      for (let i = 0; i < 14; i++) {
        const x = b.x + (noise(i) - 0.5) * 520 * t;
        const y = b.y - (80 + noise(i + 3) * 260) * t + GRAVITY * 0.7 * t * t;
        drawDrop(ctx, x, Math.min(y, GROUND), dripColor(i), 2);
      }
    }
    ctx.restore();
  }
}
