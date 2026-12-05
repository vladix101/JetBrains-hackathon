// Event driven effects (7.2): sparks, shake, flash, the cut-in and banners.

import type { Slot } from '@merge-conflict/shared/constants';
import { COLOR, HEIGHT, slotColor, text, WIDTH } from './ui';

const SPARK_MS = 260;
const FLASH_MS = 120;
const CUT_IN_MS = 1100;

interface Spark {
  x: number;
  y: number;
  blocked: boolean;
  at: number;
}

export class Vfx {
  private sparks: Spark[] = [];
  private shakeUntil = 0;
  private shakeStrength = 0;
  private flashAt = -Infinity;
  private cutIn: { value: string; slot: Slot; at: number } | null = null;

  spark(x: number, y: number, blocked: boolean, now: number): void {
    this.sparks.push({ x, y, blocked, at: now });
  }

  shake(strength: number, ms: number, now: number): void {
    this.shakeStrength = strength;
    this.shakeUntil = now + ms;
  }

  flash(now: number): void {
    this.flashAt = now;
  }

  /** The strip across the screen: an ult's name, or a broken guard. */
  announce(value: string, slot: Slot, now: number): void {
    this.cutIn = { value, slot, at: now };
  }

  offset(now: number): [number, number] {
    if (now >= this.shakeUntil) return [0, 0];
    const s = this.shakeStrength;
    return [Math.round((Math.random() - 0.5) * s), Math.round((Math.random() - 0.5) * s)];
  }

  /** Over the fighters, shaken with them. */
  drawWorld(ctx: CanvasRenderingContext2D, now: number): void {
    this.sparks = this.sparks.filter((s) => now - s.at < SPARK_MS);
    for (const s of this.sparks) {
      const t = (now - s.at) / SPARK_MS;
      ctx.save();
      ctx.globalAlpha = 1 - t;
      const colors = s.blocked ? ['#fff', '#7fd4ff', '#2f6bff'] : ['#fff', '#ffe46b', '#fc801d'];
      for (let i = 0; i < 12; i++) {
        const angle = (i / 12) * Math.PI * 2 + s.at;
        const radius = 20 + t * (s.blocked ? 70 : 110) * (i % 2 ? 1 : 0.6);
        const size = Math.max(6, (1 - t) * 24);
        ctx.fillStyle = colors[i % colors.length]!;
        ctx.fillRect(s.x + Math.cos(angle) * radius - size / 2, s.y + Math.sin(angle) * radius - size / 2, size, size);
      }
      ctx.restore();
    }
  }

  drawFlash(ctx: CanvasRenderingContext2D, now: number): void {
    const t = (now - this.flashAt) / FLASH_MS;
    if (t >= 1) return;
    ctx.fillStyle = `rgba(255,255,255,${0.3 * (1 - t)})`;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }

  drawCutIn(ctx: CanvasRenderingContext2D, now: number): void {
    if (!this.cutIn) return;
    const t = now - this.cutIn.at;
    if (t >= CUT_IN_MS) {
      this.cutIn = null;
      return;
    }
    const { slot, value } = this.cutIn;
    const slide = 1 - Math.min(1, t / 140);
    const x = WIDTH / 2 + (slot === 1 ? -1 : 1) * slide * WIDTH;
    ctx.save();
    ctx.globalAlpha = Math.min(1, (CUT_IN_MS - t) / 200);
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(0, 300, WIDTH, 110);
    ctx.fillStyle = slotColor(slot);
    ctx.fillRect(0, 300, WIDTH, 8);
    ctx.fillRect(0, 402, WIDTH, 8);
    text(ctx, value.toUpperCase(), x, 356, { size: 64, color: COLOR.text });
    ctx.restore();
  }
}

/** The big centred round announcements. */
export function banner(ctx: CanvasRenderingContext2D, value: string): void {
  text(ctx, value, WIDTH / 2, 440, { size: 130, title: true });
}
