// Fighters and their entities: sprites where the art exists, shapes where it does not (7.4).

import { CHARACTER_IDS, type CharacterId, type FighterState, type Slot, type StatusName } from '@merge-conflict/shared/constants';
import type { EntitySnapshot } from '@merge-conflict/shared/protocol';
import { strip, type Art, type CharacterArt } from '../assets';
import { comboHit, type Characters } from '../data';
import { frameIndex, type StateDef } from './anim';
import { drawPuddle } from './drop';
import { swayOffset } from './sway';
import { KUNAI_TINT } from './ults/kunai';
import { COLOR, FLOOR_Y, HEIGHT, text, WIDTH } from './ui';

/** `physics.hurtbox` of data/globals.json, which the API does not expose. */
export const HURTBOX = { width: 120, height: 300 };

export const CHARACTER_COLOR: Record<CharacterId, string> = {
  intellij: '#fe315d',
  pycharm: '#21d789',
  webstorm: '#07c3f2',
  clion: '#af1df5',
  goland: '#8f4fe6',
};

export interface Pose {
  /** Feet, in screen coordinates. */
  x: number;
  y: number;
  face: 1 | -1;
  st: FighterState | 'DEFEAT';
  sf: number;
  sd: number;
  /** Which hit of the combo a PUNCH is (1-3). */
  combo?: number;
  /** Ticks since the display first saw this state. */
  elapsed: number;
  /** Mirror match: tells P2 apart. */
  tint?: boolean;
  /** Multiplies the manifest scale. */
  zoom?: number;
}

const clamp = (v: number, min = 0, max = 1) => Math.max(min, Math.min(max, v));
const easeOut = (v: number) => 1 - (1 - v) ** 3;
const noise = (n: number) => {
  const k = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return k - Math.floor(k);
};

export class Sprites {
  art: Art = {};
  private tinted = new Map<HTMLImageElement, HTMLCanvasElement>();
  private shineCanvas = document.createElement('canvas');

  constructor(private characters: () => Characters) {}

  private tint(image: HTMLImageElement): HTMLCanvasElement {
    let canvas = this.tinted.get(image);
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d')!;
      ctx.filter = 'hue-rotate(140deg)';
      ctx.drawImage(image, 0, 0);
      this.tinted.set(image, canvas);
    }
    return canvas;
  }

  private timing(id: CharacterId, { st, combo = 1 }: Pose): { startup?: number; active?: number } {
    const def = this.characters()[id];
    if (st === 'PUNCH') return comboHit(def, combo);
    if (st === 'ULT') return { startup: def.ult.startup, active: def.ult.active ?? def.ult.dashFrames ?? 0 };
    return {};
  }

  /** The state's frames, falling back to a still IDLE frame. Null when there is no art at all. */
  private resolve(art: CharacterArt, pose: Pose, id: CharacterId) {
    const states = art.manifest.states;
    const followUp = pose.st === 'PUNCH' && (pose.combo === 2 || pose.combo === 3);
    const wanted =
      (followUp ? states[`PUNCH${pose.combo as 2 | 3}`] : undefined) ??
      states[pose.st] ??
      (pose.st === 'DEFEAT' ? states.KO : undefined);
    const candidates: [StateDef | undefined, boolean][] = [[wanted, false], [states.IDLE, true]];
    for (const [def, still] of candidates) {
      if (!def) continue;
      const files = def.file ? { right: def.file, left: def.fileLeft } : art.manifest.sheet;
      const images = files && strip(art, files);
      if (!images) continue;
      const index = still ? 0 : frameIndex(def, { ...pose, ...this.timing(id, pose) });
      return { def, images, index };
    }
    return null;
  }

  hasArt(id: CharacterId): boolean {
    return !!this.art[id];
  }

  /** Which frame of the current state is showing; 0 without art. */
  frameOf(id: CharacterId, pose: Pose): number {
    const art = this.art[id];
    return (art && this.resolve(art, pose, id)?.index) || 0;
  }

  draw(ctx: CanvasRenderingContext2D, id: CharacterId, pose: Pose): void {
    const art = this.art[id];
    const found = art && this.resolve(art, pose, id);
    if (!art || !found) {
      this.drawPlaceholder(ctx, id, pose);
      return;
    }
    const cell = found.def.cell;
    const w = cell?.width ?? art.manifest.frameWidth;
    const h = cell?.height ?? art.manifest.frameHeight;
    const anchor = cell?.anchor ?? art.manifest.anchor;
    const scale = art.manifest.scale * (pose.zoom ?? 1);
    const useLeft = pose.face < 0 && !!found.images.left;
    const source = useLeft ? found.images.left! : found.images.right;
    const image = pose.tint ? this.tint(source) : source;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(Math.round(pose.x), Math.round(pose.y));
    // Only art without a left version is mirrored, since that mirrors logos too.
    if (pose.face < 0 && !useLeft) ctx.scale(-1, 1);
    let sx = found.index * w;
    let sy = (found.def.row ?? 0) * h;
    let drawn: CanvasImageSource = image;
    const shine = art.manifest.shine && this.shine(image, sx, sy, w, h, art.manifest.shine, pose);
    if (shine) {
      drawn = shine;
      sx = sy = 0;
    }
    const sway = pose.st === 'ULT' ? art.manifest.sway : undefined;
    if (sway) {
      // Row by row, so a wave can run down the neck.
      for (let row = 0; row < h; row++) {
        const shift = swayOffset(sway, row, pose.elapsed);
        ctx.drawImage(
          drawn, sx, sy + row, w, 1,
          (-anchor.x + shift) * scale, (row - anchor.y) * scale, w * scale, scale,
        );
      }
    } else {
      ctx.drawImage(drawn, sx, sy, w, h, -anchor.x * scale, -anchor.y * scale, w * scale, h * scale);
    }
    ctx.restore();

    this.drawShield(ctx, art, pose);
  }

  /** The frame with a chrome reflection on it, or null when none is passing right now. */
  private shine(
    image: CanvasImageSource, sx: number, sy: number, w: number, h: number,
    area: NonNullable<CharacterArt['manifest']['shine']>, pose: Pose,
  ): HTMLCanvasElement | null {
    if (pose.st !== 'IDLE' && pose.st !== 'ULT') return null;
    const ms = (pose.elapsed * 1000) / 60;
    const progress = pose.st === 'ULT' ? (ms % 450) / 450 : (ms % 2400) / 700;
    if (progress > 1) return null;
    const canvas = this.shineCanvas;
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext('2d')!;
    g.drawImage(image, sx, sy, w, h, 0, 0, w, h);
    g.globalCompositeOperation = 'source-atop';
    const from = area.x + progress * (area.width + area.height) - area.height;
    const sweep = g.createLinearGradient(from, area.y, from + 44, area.y + 44);
    sweep.addColorStop(0, 'rgba(33,215,137,0)');
    sweep.addColorStop(0.25, 'rgba(33,215,137,0.6)');
    sweep.addColorStop(0.5, 'rgba(0,154,229,0.65)');
    sweep.addColorStop(0.75, 'rgba(237,53,140,0.6)');
    sweep.addColorStop(1, 'rgba(237,53,140,0)');
    g.fillStyle = sweep;
    g.fillRect(0, 0, w, h);
    return canvas;
  }

  private drawShield(ctx: CanvasRenderingContext2D, art: CharacterArt, pose: Pose): void {
    if (pose.st !== 'BLOCK' && pose.st !== 'BLOCKSTUN') return;
    const shield = art.manifest.shield;
    const images = shield && strip(art, shield);
    if (!shield || !images) {
      this.drawGuardArc(ctx, pose);
      return;
    }
    const scale = art.manifest.scale * (pose.zoom ?? 1);
    const frame = Math.floor((pose.elapsed * 1000) / 60 / shield.frameMs) % shield.frames;
    const image = pose.face < 0 && images.left ? images.left : images.right;
    const near = pose.face > 0 ? shield.offsetX : -shield.offsetX - shield.frameWidth;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      image,
      frame * shield.frameWidth, 0, shield.frameWidth, shield.frameHeight,
      Math.round(pose.x + near * scale), Math.round(pose.y - shield.offsetY * scale),
      shield.frameWidth * scale, shield.frameHeight * scale,
    );
    ctx.restore();
  }

  private drawGuardArc(ctx: CanvasRenderingContext2D, pose: Pose): void {
    const zoom = pose.zoom ?? 1;
    const angle = pose.face > 0 ? 0 : Math.PI;
    ctx.save();
    ctx.strokeStyle = '#7fd4ff';
    ctx.lineWidth = 12 * zoom;
    ctx.beginPath();
    ctx.arc(pose.x, pose.y - 150 * zoom, 120 * zoom, angle - 0.9, angle + 0.9);
    ctx.stroke();
    ctx.restore();
  }

  /** A hurtbox sized block with the name: the game is playable with zero art. */
  private drawPlaceholder(ctx: CanvasRenderingContext2D, id: CharacterId, pose: Pose): void {
    const def = this.characters()[id];
    const zoom = pose.zoom ?? 1;
    const down = pose.st === 'KO' || pose.st === 'DEFEAT';
    const w = (down ? HURTBOX.height : HURTBOX.width) * zoom;
    const h = (down ? HURTBOX.width * 0.6 : HURTBOX.height) * zoom;
    const x = pose.x - w / 2;
    const y = pose.y - h - (pose.st === 'WIN' ? Math.abs(Math.sin(pose.elapsed / 8)) * 30 * zoom : 0);

    ctx.save();
    ctx.fillStyle = '#000';
    ctx.fillRect(x - 4, y - 4, w + 8, h + 8);
    ctx.fillStyle = pose.st === 'HITSTUN' ? '#fff' : CHARACTER_COLOR[id];
    ctx.fillRect(x, y, w, h);
    if (pose.tint) {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(x, y, w, h);
    }
    if (!down) {
      // the eye shows the facing
      ctx.fillStyle = '#000';
      ctx.fillRect(pose.x + pose.face * 24 * zoom - 10 * zoom, y + 40 * zoom, 20 * zoom, 20 * zoom);
    }
    const punch = comboHit(def, pose.combo ?? 1);
    if (pose.st === 'PUNCH' && pose.sf >= punch.startup && pose.sf < punch.startup + punch.active) {
      const box = punch.hitbox;
      const from = pose.face > 0 ? box.offsetX : -box.offsetX - box.width;
      ctx.fillStyle = CHARACTER_COLOR[id];
      ctx.fillRect(pose.x + from, pose.y - box.offsetY - box.height, box.width, box.height);
    }
    text(ctx, def.name.toUpperCase(), pose.x, y + h / 2, { size: 24 * zoom });
    ctx.restore();
    if (pose.st === 'BLOCK' || pose.st === 'BLOCKSTUN') this.drawGuardArc(ctx, pose);
  }

  /** Effects of body ults, for the kinds that spawn no entity. */
  drawBodyUlt(ctx: CanvasRenderingContext2D, id: CharacterId, pose: Pose): void {
    if (pose.st !== 'ULT' || this.art[id]?.manifest.ultFx) return;
    const ult = this.characters()[id].ult;
    const box = ult.hitbox;
    if (!box) return;
    const active = ult.active ?? ult.dashFrames ?? 0;
    if (pose.sf < ult.startup || pose.sf >= ult.startup + active) return;
    const near = pose.x + pose.face * box.offsetX;
    const far = near + pose.face * box.width;
    const bottom = pose.y - box.offsetY;
    ctx.save();
    ctx.fillStyle = CHARACTER_COLOR[id];
    if (ult.kind === 'cone') {
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.moveTo(near, bottom - box.height / 2);
      ctx.lineTo(far, bottom - box.height);
      ctx.lineTo(far, bottom);
      ctx.fill();
      for (let i = 0; i < 5; i++) {
        const p = ((pose.sf / 12 + i / 5) % 1) * box.width;
        ctx.globalAlpha = 0.8;
        ctx.fillRect(near + pose.face * p, bottom - box.height / 2 + Math.sin(p / 40) * 50, 16, 16);
      }
    } else if (ult.kind === 'dash') {
      for (let i = 1; i <= 4; i++) {
        ctx.globalAlpha = 0.4 / i;
        ctx.fillRect(pose.x - pose.face * i * 70 - 50, pose.y - 260, 100, 260);
      }
    }
    ctx.restore();
  }

  /** Screen dim and speed lines while an ult winds up (from the ult design). Drawn behind the fighters. */
  drawUltCharge(ctx: CanvasRenderingContext2D, id: CharacterId, pose: Pose, now: number): void {
    const charge = this.art[id]?.manifest.ultCharge;
    const alpha = this.chargeAlpha(id, pose);
    if (!charge || alpha <= 0) return;
    const scale = this.art[id]!.manifest.scale;
    const cx = pose.x + pose.face * charge.x * scale;
    const cy = pose.y - charge.y * scale;
    ctx.save();
    ctx.fillStyle = `rgba(5,5,15,${0.6 * alpha})`;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.globalAlpha = alpha * 0.45;
    ctx.strokeStyle = charge.color;
    ctx.lineWidth = scale;
    for (let i = 0; i < 26; i++) {
      const angle = (i / 26) * Math.PI * 2 + now / 900;
      const from = (40 + noise(i) * 20) * scale;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * from, cy + Math.sin(angle) * from);
      ctx.lineTo(cx + Math.cos(angle) * 1600, cy + Math.sin(angle) * 1600);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** The glowing bulb, drawn over the fighter. */
  drawUltGlow(ctx: CanvasRenderingContext2D, id: CharacterId, pose: Pose, now: number): void {
    const charge = this.art[id]?.manifest.ultCharge;
    const alpha = this.chargeAlpha(id, pose);
    if (!charge || alpha <= 0) return;
    const scale = this.art[id]!.manifest.scale;
    const cx = pose.x + pose.face * charge.x * scale;
    const cy = pose.y - charge.y * scale;
    const radius = (10 + alpha * 26 + Math.sin(now / 40) * 2) * scale;
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    glow.addColorStop(0, `rgba(255,250,200,${alpha})`);
    glow.addColorStop(0.4, hexAlpha(charge.color, alpha * 0.6));
    glow.addColorStop(1, hexAlpha(charge.color, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  }

  private chargeAlpha(id: CharacterId, pose: Pose): number {
    if (pose.st !== 'ULT') return 0;
    const { startup } = this.characters()[id].ult;
    return clamp(pose.sf / 7) * (1 - clamp((pose.sf - startup - 9) / 9));
  }

  drawEntity(
    ctx: CanvasRenderingContext2D, e: EntitySnapshot, owner: CharacterId, direction: 1 | -1, now: number,
    alpha = 1,
    /** How far a climbing or falling projectile points down, in radians. */
    tilt = 0,
  ): void {
    const bottom = FLOOR_Y - e.y;
    if (e.armedIn !== undefined) {
      this.drawStrike(ctx, e, bottom, owner, now);
      return;
    }
    const art = this.art[owner];
    const projectile = this.characters()[owner].ult.projectile;
    if (e.kind === projectile?.puddle?.entityKind) {
      drawPuddle(ctx, e, projectile.puddle.durationFrames, now);
      return;
    }
    if (art?.manifest.ultFx?.kind === 'leak' && e.kind === projectile?.entityKind) {
      this.drawFlyingDrop(ctx, art, e, bottom - e.h / 2, direction);
      return;
    }
    if (art?.manifest.ultFx?.kind === 'kunai' && e.kind === projectile?.entityKind) {
      this.drawKunai(ctx, art, e, bottom - e.h / 2, direction, tilt, now);
      return;
    }
    const def = art?.manifest.entities?.[e.kind];
    const images = art && def && strip(art, def);
    if (!def || !images) {
      ctx.save();
      ctx.globalAlpha = 0.7 * alpha;
      ctx.fillStyle = CHARACTER_COLOR[owner];
      ctx.fillRect(e.x - e.w / 2, bottom - e.h, e.w, e.h);
      ctx.restore();
      text(ctx, e.kind.toUpperCase(), e.x, bottom - e.h / 2, { size: 40, maxWidth: e.w });
      return;
    }

    const speed = this.characters()[owner].ult.projectile?.speed ?? 0;
    const grow = easeOut(clamp(e.age / 11));
    const height = e.h * grow;
    const top = bottom - height;

    ctx.save();
    ctx.globalAlpha = alpha;
    // glyphs shed behind the wall, one every 4 ticks, each living 42
    ctx.font = '700 32px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    const glyphs = def.glyphs ?? [];
    const colors = def.glyphColors ?? ['#fff'];
    for (let born = Math.max(0, Math.ceil((e.age - 42) / 4) * 4); born <= e.age && glyphs.length; born += 4) {
      const i = born / 4;
      const age = (e.age - born) / 42;
      const back = e.x - direction * (speed * (e.age - born) + e.w / 2);
      ctx.globalAlpha = clamp(1 - age) * alpha;
      ctx.fillStyle = colors[i % colors.length]!;
      ctx.fillText(
        glyphs[i % glyphs.length]!,
        back - direction * (age * 112 + noise(i) * 40),
        FLOOR_Y - 56 - noise(i + 9) * e.h * 0.95 - age * 32,
      );
    }
    ctx.globalAlpha = alpha;

    const cy = top + height / 2;
    const glowColor = def.glow ?? '#ffffff';
    const glow = ctx.createRadialGradient(e.x, cy, 16, e.x, cy, e.h);
    glow.addColorStop(0, hexAlpha(glowColor, 0.35));
    glow.addColorStop(1, hexAlpha(glowColor, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(e.x - e.w / 2 - 80, top - 80, e.w + 160, height + 160);

    // Panels side by side cover the whole hitbox with near-square pixels.
    const natural = (e.h * def.frameWidth) / def.frameHeight;
    const count = Math.max(1, Math.round(e.w / natural));
    const width = e.w / count;
    const image = direction < 0 && images.left ? images.left : images.right;
    const tick = Math.floor((e.age * 1000) / 60 / def.frameMs);
    ctx.imageSmoothingEnabled = false;
    for (let i = 0; i < count; i++) {
      const frame = (tick + i) % def.frames;
      ctx.drawImage(
        image,
        frame * def.frameWidth, 0, def.frameWidth, def.frameHeight,
        e.x - e.w / 2 + i * width, top, width, height,
      );
    }
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillRect(e.x + (direction * e.w) / 2 - 8, top + ((now / 1.5) % Math.max(1, height)), 8, 40);
    ctx.restore();
  }

  /** The thrown chrome drop with its motion lines, at the art's own proportions. */
  private drawFlyingDrop(
    ctx: CanvasRenderingContext2D, art: CharacterArt, e: EntitySnapshot, y: number, direction: 1 | -1,
  ): void {
    const fx = art.manifest.ultFx!;
    const images = strip(art, fx);
    if (!images) return;
    const { scale } = art.manifest;
    const w = fx.frameWidth * scale;
    const h = fx.frameHeight * scale;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = 'rgba(232,246,255,0.5)';
    for (let i = 1; i < 6; i++) {
      ctx.fillRect(e.x - direction * (w / 2 + i * 24) - 8, y + (((i * 3) % 7) - 3) * scale, 16, scale);
    }
    ctx.drawImage(
      direction < 0 && images.left ? images.left : images.right,
      (Math.floor(e.age / 4) % fx.frames) * fx.frameWidth, 0, fx.frameWidth, fx.frameHeight,
      e.x - w / 2, y - h / 2, w, h,
    );
    ctx.restore();
  }

  /** A thrown kunai along its flight, blinking, with a trail in one of her three colors. */
  private drawKunai(
    ctx: CanvasRenderingContext2D, art: CharacterArt, e: EntitySnapshot, y: number, direction: 1 | -1,
    tilt: number, now: number,
  ): void {
    const fx = art.manifest.ultFx!;
    const images = strip(art, fx);
    if (!images) return;
    const { scale } = art.manifest;
    const w = fx.frameWidth * scale;
    const h = fx.frameHeight * scale;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(Math.round(e.x), Math.round(y));
    ctx.rotate(direction * tilt);
    ctx.fillStyle = KUNAI_TINT[e.id % KUNAI_TINT.length]!;
    // The trail is no longer than the way flown so far.
    for (let i = 1; i <= Math.min(6, e.age); i++) {
      ctx.globalAlpha = 0.5 - i * 0.07;
      ctx.fillRect(-direction * (w / 4 + i * 19) - 2 * scale, -scale, 4 * scale, 3 * scale);
    }
    ctx.globalAlpha = 1;
    ctx.drawImage(
      direction < 0 && images.left ? images.left : images.right,
      (Math.floor(now / 80) % fx.frames) * fx.frameWidth, 0, fx.frameWidth, fx.frameHeight,
      -w / 2, -h / 2, w, h,
    );
    ctx.restore();
  }

  /** Warning column while the marker arms, then the strike. */
  private drawStrike(
    ctx: CanvasRenderingContext2D, e: EntitySnapshot, bottom: number, owner: CharacterId, now: number,
  ): void {
    const left = e.x - e.w / 2;
    const top = bottom - e.h;
    ctx.save();
    if (e.armedIn! > 0) {
      ctx.fillStyle = `rgba(255,79,94,${0.12 + 0.1 * Math.abs(Math.sin(now / 90))})`;
      ctx.fillRect(left, top, e.w, e.h);
      ctx.strokeStyle = COLOR.bad;
      ctx.lineWidth = 6;
      ctx.setLineDash([24, 16]);
      ctx.lineDashOffset = -now / 20;
      ctx.strokeRect(left, top, e.w, e.h);
      text(ctx, 'await', e.x, bottom - 40, { size: 40, color: COLOR.warn });
    } else {
      ctx.fillStyle = CHARACTER_COLOR[owner];
      ctx.globalAlpha = 0.6;
      ctx.fillRect(left, top, e.w, e.h);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#fff';
      for (let y = Math.max(0, top); y < bottom; y += 40) {
        ctx.fillRect(e.x - 30 + noise(y + Math.floor(now / 40)) * 60, y, 20, 44);
      }
    }
    ctx.restore();
  }

  /** The status icon some character's art provides, drawn centred. False if there is none. */
  drawStatusIcon(ctx: CanvasRenderingContext2D, status: StatusName, x: number, y: number, now: number): boolean {
    for (const id of CHARACTER_IDS) {
      const art = this.art[id];
      const icon = art?.manifest.statusIcons?.[status];
      const image = icon && art.images.get(icon.right);
      if (!icon || !image) continue;
      const scale = 5;
      const frame = Math.floor(now / icon.frameMs) % icon.frames;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        image, frame * icon.frameWidth, 0, icon.frameWidth, icon.frameHeight,
        x - (icon.frameWidth * scale) / 2, y - (icon.frameHeight * scale) / 2,
        icon.frameWidth * scale, icon.frameHeight * scale,
      );
      ctx.restore();
      return true;
    }
    return false;
  }

  /** The character's error pop-up above the KO'd fighter, if the design has one. */
  drawDefeatPopup(
    ctx: CanvasRenderingContext2D, id: CharacterId, pose: Pose, sinceMs: number, now: number,
  ): void {
    const art = this.art[id];
    const popup = art?.manifest.defeatPopup;
    const image = popup && art.images.get(popup.file);
    if (!popup || !image) return;
    const scale = art.manifest.scale * (pose.zoom ?? 1);
    const rise = clamp(sinceMs / 333);
    const bob = Math.sin(now / 250) * 1.5;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    // Kept on the screen when the fighter lies against a wall.
    const left = Math.max(8, Math.min(WIDTH - 8 - image.width * scale, pose.x - (image.width * scale) / 2));
    ctx.drawImage(
      image,
      Math.round(left),
      Math.round(pose.y - (popup.offsetY - 24 + rise * 24 - bob) * scale),
      image.width * scale, image.height * scale,
    );
    ctx.restore();
  }

  /** The frame from which the pop-up shows, or null when there is none. */
  popupFrame(id: CharacterId): number | null {
    return this.art[id]?.manifest.defeatPopup?.frame ?? null;
  }
}

function hexAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${clamp(alpha)})`;
}

/** Marks which fighters share a character, so P2 gets the hue shift. */
export function isMirrorTint(slot: Slot, p1: CharacterId, p2: CharacterId): boolean {
  return slot === 2 && p1 === p2;
}
