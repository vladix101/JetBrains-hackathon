// Effects of the combo hits (from the combo designs): sparks at the point of impact, and the test tube
// and venom that travel along the long third hit. Looks only; the server decides what is hit.

import type { Slot } from '@merge-conflict/shared/constants';
import type { FighterSnapshot, SnapMessage } from '@merge-conflict/shared/protocol';
import type { ComboFx } from '../assets';
import { comboHit, type Punch } from '../data';
import type { SceneContext } from '../scenes/scene';
import { FLOOR_Y } from './ui';

const SPARK_MS = 200;
/** A thrown thing leaves this many ticks before the hitbox is live. */
const THROW_LEAD_TICKS = 4;
const FLIGHT_MS = 170;
const SPLASH_MS = 900;
const ARC = 90;

const noise = (n: number) => {
  const k = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return k - Math.floor(k);
};

interface Launch {
  at: number;
  x: number;
  y: number;
  /** Where it ends, if nothing is in the way. */
  toX: number;
  toY: number;
  face: 1 | -1;
}

export class ComboEffect {
  private launch: Launch | null = null;
  private over = false;

  private constructor(
    private slot: Slot,
    private step: number,
    private punch: Punch,
    private fx: ComboFx,
    private scale: number,
  ) {}

  /** Null for hits whose sparks are part of the sprite sheet. */
  static create(context: SceneContext, f: FighterSnapshot): ComboEffect | null {
    const manifest = context.sprites.art[f.char]?.manifest;
    const fx = manifest?.comboFx?.[f.combo - 1];
    if (!manifest || !fx) return null;
    return new ComboEffect(f.slot, f.combo, comboHit(context.characters()[f.char], f.combo), fx, manifest.scale);
  }

  update(snap: SnapMessage, now: number): void {
    if (this.launch) {
      // It stops at whoever it reaches.
      if (this.fx.kind === 'spark' || now - this.launch.at > FLIGHT_MS) return;
      const contact = snap.ev.find((e) => (e.e === 'hit' || e.e === 'block') && e.slot !== this.slot);
      if (contact?.x !== undefined && contact.y !== undefined) {
        this.launch.toX = contact.x;
        this.launch.toY = FLOOR_Y - contact.y;
        this.launch.at = now - FLIGHT_MS;
      }
      return;
    }
    const f = snap.f.find((x) => x.slot === this.slot)!;
    if (f.st !== 'PUNCH' || f.combo !== this.step) {
      this.over = true; // interrupted before it showed
      return;
    }
    const lead = this.fx.kind === 'spark' ? 0 : THROW_LEAD_TICKS;
    if (f.sf < this.punch.startup - lead) return;
    const x = f.x + f.face * this.fx.x * this.scale;
    const y = FLOOR_Y - f.y - this.fx.y * this.scale;
    const { offsetX, width } = this.punch.hitbox;
    this.launch = {
      at: now,
      x,
      y,
      face: f.face,
      toX: f.x + f.face * (offsetX + width),
      // A tube that hits nothing breaks on the floor; venom flies level.
      toY: this.fx.kind === 'tube' ? FLOOR_Y - 8 : y,
    };
  }

  done(now: number): boolean {
    if (this.over) return true;
    if (!this.launch) return false;
    const lasts = this.fx.kind === 'spark' ? SPARK_MS : FLIGHT_MS + SPLASH_MS;
    return now - this.launch.at >= lasts;
  }

  draw(ctx: CanvasRenderingContext2D, now: number): void {
    const launch = this.launch;
    if (!launch || this.done(now)) return;
    const t = now - launch.at;
    ctx.save();
    if (this.fx.kind === 'spark') this.drawSpark(ctx, launch, t / SPARK_MS);
    else if (t < FLIGHT_MS) this.drawFlight(ctx, launch, t / FLIGHT_MS);
    else this.drawSplash(ctx, launch, (t - FLIGHT_MS) / SPLASH_MS);
    ctx.restore();
  }

  private drawSpark(ctx: CanvasRenderingContext2D, { x, y, face }: Launch, k: number): void {
    const s = this.scale;
    const fx = this.fx as Extract<ComboFx, { kind: 'spark' }>;
    if (fx.flash) {
      // the bulb above the head lights up
      const bx = x + face * (fx.flash.x - fx.x) * s;
      const by = y - (fx.flash.y - fx.y) * s;
      const glow = ctx.createRadialGradient(bx, by, 0, bx, by, 28 * s);
      glow.addColorStop(0, `rgba(255,250,200,${1 - k})`);
      glow.addColorStop(1, 'rgba(255,228,107,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(bx - 28 * s, by - 28 * s, 56 * s, 56 * s);
    }
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = fx.color;
    ctx.lineWidth = 2 * s;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      const from = (3 + k * 6) * s;
      const to = (7 + k * 14) * s;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * from, y + Math.sin(a) * from);
      ctx.lineTo(x + Math.cos(a) * to, y + Math.sin(a) * to);
      ctx.stroke();
    }
    if (k < 0.3) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(x - 3 * s, y - 3 * s, 6 * s, 6 * s);
    }
  }

  private at(l: Launch, k: number): [number, number] {
    const arc = this.fx.kind === 'tube' ? Math.sin(k * Math.PI) * ARC : 0;
    return [l.x + (l.toX - l.x) * k, l.y + (l.toY - l.y) * k - arc];
  }

  private drawFlight(ctx: CanvasRenderingContext2D, launch: Launch, k: number): void {
    const s = this.scale;
    ctx.fillStyle = this.fx.color;
    for (let i = 1; i < 7; i++) {
      const back = k - i * 0.06;
      if (back < 0) break;
      const [x, y] = this.at(launch, back);
      ctx.globalAlpha = 0.5 - i * 0.07;
      ctx.fillRect(x - 2 * s, y - s, 4 * s, 3 * s);
    }
    ctx.globalAlpha = 1;
    const [x, y] = this.at(launch, k);
    ctx.translate(Math.round(x), Math.round(y));
    const rect = (color: string, rx: number, ry: number, w: number, h: number) => {
      ctx.fillStyle = color;
      ctx.fillRect(rx * s, ry * s, w * s, h * s);
    };
    if (this.fx.kind === 'tube') {
      ctx.rotate(launch.face * k * Math.PI * 3);
      ctx.scale(1.4, 1.4);
      rect('#000', -3, -6, 6, 13);
      rect('#e6fbff', -2, -4, 4, 10);
      rect(this.fx.color, -2, 1, 4, 5);
      rect('#ffb3dc', -2, 1, 1, 3);
      rect('#8a8f99', -2, -5, 4, 2);
    } else {
      // a pixel glob of venom
      const rows = [[2, 4], [1, 6], [0, 8], [0, 8], [1, 6], [2, 4]] as const;
      rows.forEach(([o, w], r) => rect('#000', (o - 4) * 2 - 0.5, (r - 3) * 2 - 0.5, w * 2 + 1, 3));
      rows.forEach(([o, w], r) => {
        rect(r < 2 ? '#b8f04a' : r > 3 ? '#159a62' : this.fx.color, (o - 4) * 2, (r - 3) * 2, w * 2, 2);
      });
      rect('#f4ffc0', -4, -4, 4, 2);
    }
  }

  /** Glass and acid, or a burst of venom, where the flight ended. */
  private drawSplash(ctx: CanvasRenderingContext2D, { toX, toY }: Launch, k: number): void {
    const s = this.scale;
    const seconds = (k * SPLASH_MS) / 1000;
    const tube = this.fx.kind === 'tube';
    for (let i = 0; i < 18; i++) {
      const x = toX + (noise(i + 20) - 0.5) * 330 * seconds;
      const y = Math.min(FLOOR_Y, toY + (-90 - noise(i + 30) * 120) * s * seconds + 340 * s * seconds * seconds);
      if (seconds > 0.6) break;
      ctx.fillStyle = '#000';
      ctx.fillRect(x - s, y - s, 4 * s, 4 * s);
      ctx.fillStyle = i % 3 === 0 ? (tube ? '#e6fbff' : '#b8f04a') : this.fx.color;
      ctx.fillRect(x, y, 2 * s, 2 * s);
    }
    // A thrown tube leaves a puddle that soon fades. It is only a splash and harms nobody.
    if (!tube || toY < FLOOR_Y - 40) return;
    const half = (8 + 20 * Math.min(1, k * 3)) * s;
    ctx.globalAlpha = Math.min(1, (1 - k) * 2);
    ctx.fillStyle = '#b0127a';
    ctx.fillRect(toX - half, FLOOR_Y - s, half * 2, 3 * s);
    ctx.fillStyle = this.fx.color;
    ctx.fillRect(toX - half + 2 * s, FLOOR_Y - s, half * 2 - 4 * s, 2 * s);
  }
}
