// PyCharm, Snake Charm (design: temp-assets/artifacts/pycharm-ult.html): a hypnotic
// spiral behind the swaying snake, then sound waves and notes out of the flute.
// The design is a 6 s cut-scene; here it follows the ult's real timing, and the
// waves cross the cone's whole reach while it is dangerous.

import type { Slot } from '@merge-conflict/shared/constants';
import type { SnapMessage } from '@merge-conflict/shared/protocol';
import { strip, type CharacterArt, type UltFx } from '../../assets';
import type { CharacterDef } from '../../data';
import type { Pose } from '../fighters';
import { swayOffset } from '../sway';
import { HEIGHT, WIDTH } from '../ui';
import type { UltEffect } from './index';
import { clamp, noise } from './index';

const COLORS = ['#21d789', '#fcf84a', '#a35cf5'];

// Positions in sprite pixels from the feet, facing right.
const EYES = { x: [9, 13], y: 62 };
const FLUTE = { x: 19, y: 43 };
const SPIRAL = { x: -2, y: 61 };

const WAVES = 6;
const WAVE_GAP_MS = 60;
const WAVE_TRAVEL_MS = 320;
const NOTES = 14;
const NOTE_GAP_MS = 50;
const NOTE_LIFE_MS = 600;
const FADE_MS = 400;
const LINGER_MS = 900;

export class SnakeCharm implements UltEffect {
  private pose: Pose | null = null;
  private castAt: number | null = null;
  private endedAt: number | null = null;

  constructor(
    private art: CharacterArt,
    private fx: UltFx,
    private def: CharacterDef,
    readonly slot: Slot,
    private startedAt: number,
  ) {}

  update(_snap: SnapMessage, pose: Pose, _vfx: unknown, now: number): void {
    if (pose.st !== 'ULT') {
      this.endedAt ??= now;
      return;
    }
    if (this.endedAt !== null) return;
    this.pose = pose;
    if (pose.sf >= this.def.ult.startup) this.castAt ??= now;
  }

  done(now: number): boolean {
    if (this.endedAt === null) return false;
    const waves = this.castAt === null ? 0 : this.castAt + LINGER_MS;
    return now > Math.max(this.endedAt + FADE_MS, waves);
  }

  claims(): boolean {
    return false;
  }

  private strength(now: number): number {
    const out = this.endedAt === null ? 0 : (now - this.endedAt) / FADE_MS;
    return clamp((now - this.startedAt) / 200) * (1 - clamp(out));
  }

  /** A point given in sprite pixels from the feet, on screen. */
  private at(x: number, y: number): [number, number] {
    const pose = this.pose!;
    const scale = this.art.manifest.scale;
    return [pose.x + pose.face * x * scale, pose.y - y * scale];
  }

  drawBack(ctx: CanvasRenderingContext2D, now: number): void {
    const a = this.strength(now);
    if (!this.pose || a <= 0) return;
    const scale = this.art.manifest.scale;
    const [cx, cy] = this.at(SPIRAL.x, SPIRAL.y);
    ctx.save();
    ctx.fillStyle = `rgba(8,10,14,${0.55 * a})`;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.translate(cx, cy);
    ctx.rotate(now / 260);
    ctx.lineWidth = 3 * scale;
    ctx.globalAlpha = a * 0.28;
    for (let k = 0; k < 3; k++) {
      ctx.strokeStyle = COLORS[k]!;
      ctx.beginPath();
      for (let s = 0; s <= 200; s++) {
        const angle = (s / 200) * Math.PI * 2 * 3.2;
        const r = (4 + angle * 3.8 * (0.6 + 0.4 * a)) * scale;
        const px = Math.cos(angle + k * 2.094) * r;
        const py = Math.sin(angle + k * 2.094) * r;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();

    const radius = (40 + 30 * a + Math.sin(now / 90) * 4) * scale;
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    glow.addColorStop(0, `rgba(33,215,137,${0.35 * a})`);
    glow.addColorStop(1, 'rgba(33,215,137,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  }

  drawFront(ctx: CanvasRenderingContext2D, now: number): void {
    if (!this.pose) return;
    if (this.endedAt === null) this.drawEyes(ctx, now);
    if (this.castAt === null) return;
    const t = now - this.castAt;
    this.drawWaves(ctx, t);
    this.drawFluteNotes(ctx, t);
  }

  private drawEyes(ctx: CanvasRenderingContext2D, now: number): void {
    const a = this.strength(now) * (0.6 + 0.4 * Math.sin(now / 80));
    const scale = this.art.manifest.scale;
    const sway = this.art.manifest.sway;
    const row = this.art.manifest.anchor.y - EYES.y;
    const shift = sway ? swayOffset(sway, row, this.pose!.elapsed) * this.pose!.face : 0;
    ctx.save();
    ctx.fillStyle = `rgba(200,120,255,${a})`;
    for (const eye of EYES.x) {
      const [x, y] = this.at(eye, EYES.y);
      ctx.fillRect(x + shift * scale - scale / 2, y, scale, scale);
    }
    const [x, y] = this.at((EYES.x[0]! + EYES.x[1]!) / 2, EYES.y);
    const gx = x + shift * scale;
    const glow = ctx.createRadialGradient(gx, y, 0, gx, y, 7 * scale);
    glow.addColorStop(0, `rgba(163,92,245,${0.5 * a})`);
    glow.addColorStop(1, 'rgba(163,92,245,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(gx - 7 * scale, y - 7 * scale, 14 * scale, 14 * scale);
    ctx.restore();
  }

  private drawWaves(ctx: CanvasRenderingContext2D, t: number): void {
    const box = this.def.ult.hitbox;
    const images = strip(this.art, this.fx);
    if (!box || !images) return;
    const pose = this.pose!;
    const scale = this.art.manifest.scale;
    const image = pose.face < 0 && images.left ? images.left : images.right;
    const { frameWidth: fw, frameHeight: fh, frames } = this.fx;
    const [fx, fy] = this.at(FLUTE.x, FLUTE.y);
    const reach = box.offsetX + box.width - FLUTE.x * scale;
    const middle = pose.y - box.offsetY - box.height / 2;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    for (let i = 0; i < WAVES; i++) {
      const age = t - i * WAVE_GAP_MS;
      if (age < 0 || age > WAVE_TRAVEL_MS * 1.3) continue;
      const p = Math.min(1, age / WAVE_TRAVEL_MS);
      // grows from the flute to the height of the cone
      const size = (box.height / fh) * (0.55 + 0.45 * p);
      const x = fx + pose.face * (reach * p - (fw * size) / 2);
      const y = fy + (middle - fy) * p + Math.sin(age / 200 + i) * 12;
      ctx.globalAlpha = clamp(age / 60) * (1 - clamp((age - WAVE_TRAVEL_MS) / (WAVE_TRAVEL_MS * 0.3)));
      ctx.drawImage(
        image, ((Math.floor(t / 100) + i) % frames) * fw, 0, fw, fh,
        x - (fw * size) / 2, y - (fh * size) / 2, fw * size, fh * size,
      );
      note(ctx, x - 18, y - (fh * size) / 2 - 18 + Math.sin(age / 125 + i) * 15, COLORS[i % 3]!, i % 2 === 0, scale);

      if (age < 140) {
        ctx.globalAlpha = 1 - age / 140;
        ctx.strokeStyle = COLORS[1]!;
        ctx.lineWidth = 2 * scale;
        ctx.beginPath();
        ctx.arc(fx, fy, (6 + (age / 140) * 12) * scale, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /** Notes popping straight out of the flute. */
  private drawFluteNotes(ctx: CanvasRenderingContext2D, t: number): void {
    const scale = this.art.manifest.scale;
    ctx.save();
    for (let i = 0; i < NOTES; i++) {
      const age = (t - i * NOTE_GAP_MS) / NOTE_LIFE_MS;
      if (age < 0 || age > 1) continue;
      const [x, y] = this.at(
        FLUTE.x + 4 + age * 30 + noise(i) * 8,
        FLUTE.y + 6 + age * 44 - Math.sin(age * 10 + i) * 4,
      );
      ctx.globalAlpha = 1 - age;
      note(ctx, x, y, COLORS[i % 3]!, i % 3 === 0, scale);
    }
    ctx.restore();
  }
}

/** A pixel music note with its bottom left head at (x, y). */
function note(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, big: boolean, px: number): void {
  const s = big ? 2 : 1;
  const rect = (dx: number, dy: number, w: number, h: number) =>
    ctx.fillRect(Math.round(x + dx * px), Math.round(y + dy * px), w * px, h * px);
  ctx.fillStyle = '#000';
  rect(-1, -1, 4 * s + 2, 3 * s + 2);
  rect(3 * s - 1, -8 * s - 1, s + 2, 8 * s + 2);
  ctx.fillStyle = color;
  rect(0, 0, 4 * s, 3 * s);
  rect(3 * s, -8 * s, s, 8 * s);
  rect(3 * s, -8 * s, 3 * s, s);
  rect(5 * s, -7 * s, s, 2 * s);
}
