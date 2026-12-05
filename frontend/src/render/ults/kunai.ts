// GoLand, Kunai Barrage (design: artifacts/goland-ult.html): the screen darkens, rings and motes
// rise around her feet while she charges, and each throw flashes at her hand. The kunai themselves
// are entities and are drawn with the other ones.

import type { Slot } from '@merge-conflict/shared/constants';
import type { SnapMessage } from '@merge-conflict/shared/protocol';
import type { CharacterArt, UltFx } from '../../assets';
import type { CharacterDef } from '../../data';
import type { Pose } from '../fighters';
import { FLOOR_Y, HEIGHT, WIDTH } from '../ui';
import { clamp, noise, type UltEffect } from './index';

export const KUNAI_TINT = ['#8f4fe6', '#2f7dff', '#1fc77f'];

const FADE_IN_MS = 220;
const FADE_OUT_MS = 300;
const FLASH_MS = 90;

export class KunaiBarrage implements UltEffect {
  private pose: Pose | null = null;
  private endedAt: number | null = null;
  /** When each shot of the volley was seen to leave. */
  private released: (number | null)[];

  constructor(
    private art: CharacterArt,
    private fx: Extract<UltFx, { kind: 'kunai' }>,
    private def: CharacterDef,
    readonly slot: Slot,
    private startedAt: number,
  ) {
    this.released = (def.ult.projectile?.volley ?? []).map(() => null);
  }

  update(_snap: SnapMessage, pose: Pose, _vfx: unknown, now: number): void {
    if (pose.st !== 'ULT') {
      this.endedAt ??= now;
      return;
    }
    if (this.endedAt !== null) return;
    this.pose = pose;
    this.def.ult.projectile?.volley?.forEach((shot, i) => {
      if (pose.sf >= this.def.ult.startup + shot.delayFrames) this.released[i] ??= now;
    });
  }

  done(now: number): boolean {
    return this.endedAt !== null && now - this.endedAt > FADE_OUT_MS;
  }

  claims(): boolean {
    return false;
  }

  drawBack(ctx: CanvasRenderingContext2D, now: number): void {
    if (!this.pose) return;
    const out = this.endedAt === null ? 0 : (now - this.endedAt) / FADE_OUT_MS;
    const a = clamp((now - this.startedAt) / FADE_IN_MS) * (1 - clamp(out));
    if (a <= 0) return;
    const { scale } = this.art.manifest;
    const x = this.pose.x;

    ctx.save();
    ctx.fillStyle = `rgba(6,4,14,${0.45 * a})`;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.lineWidth = 2 * scale;
    ctx.globalAlpha = 0.7 * a;
    for (let ring = 0; ring < 3; ring++) {
      const r = (30 + ring * 10 + Math.sin(now / 120 + ring) * 2) * scale;
      ctx.strokeStyle = KUNAI_TINT[ring]!;
      ctx.beginPath();
      ctx.ellipse(x, FLOOR_Y + scale, r, r * 0.22, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let i = 0; i < 16; i++) {
      const phase = (now / 800 + noise(i)) % 1;
      ctx.globalAlpha = a * (1 - phase);
      ctx.fillStyle = KUNAI_TINT[i % 3]!;
      ctx.fillRect(x + (noise(i + 4) - 0.5) * 60 * scale, FLOOR_Y - phase * 100 * scale, 2 * scale, 2 * scale);
    }
    ctx.restore();
  }

  /** A ring opening at the hand as each kunai leaves. */
  drawFront(ctx: CanvasRenderingContext2D, now: number): void {
    if (!this.pose) return;
    const { scale } = this.art.manifest;
    const x = this.pose.x + this.pose.face * (this.fx.hand.x + 6) * scale;
    const y = this.pose.y - this.fx.hand.y * scale;
    ctx.save();
    ctx.lineWidth = 2 * scale;
    for (const at of this.released) {
      if (at === null || now - at >= FLASH_MS) continue;
      const k = (now - at) / FLASH_MS;
      ctx.strokeStyle = `rgba(255,255,255,${1 - k})`;
      ctx.beginPath();
      ctx.arc(x, y, (4 + k * 10) * scale, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
}
