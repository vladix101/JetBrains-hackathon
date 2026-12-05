// Pixel-art UI helpers. Everything is drawn on a 4 px grid with hard edges (no rounded corners,
// no anti-aliasing), so the UI matches the x4 pixel-art sprites.
import Phaser from 'phaser';

export const P = 4; // one "UI pixel" in screen pixels
export const BLACK = 0x0c0c16;

export function snap(v: number): number {
  return Math.round(v / P) * P;
}

export function lighten(color: number, amount: number): number {
  return Phaser.Display.Color.IntegerToColor(color).lighten(amount).color;
}

export function darken(color: number, amount: number): number {
  return Phaser.Display.Color.IntegerToColor(color).darken(amount).color;
}

/** Rectangle with 1-pixel notched corners (the classic pixel-art "rounded" box). */
export function notchedRect(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, color: number, alpha = 1): void {
  g.fillStyle(color, alpha);
  g.fillRect(x + P, y, w - 2 * P, h);
  g.fillRect(x, y + P, P, h - 2 * P);
  g.fillRect(x + w - P, y + P, P, h - 2 * P);
}

/** Panel / window frame: black outline, colored border with bevel, dark fill. */
export function pixelFrame(
  g: Phaser.GameObjects.Graphics,
  x: number, y: number, w: number, h: number,
  opts: { border?: number; fill?: number; fillAlpha?: number } = {},
): void {
  const border = opts.border ?? 0x3d4a6b;
  const fill = opts.fill ?? 0x0e1220;
  notchedRect(g, x, y, w, h, BLACK);
  notchedRect(g, x + P, y + P, w - 2 * P, h - 2 * P, border);
  g.fillStyle(lighten(border, 18)).fillRect(x + 2 * P, y + P, w - 4 * P, P); // top highlight
  g.fillStyle(darken(border, 15)).fillRect(x + 2 * P, y + h - 2 * P, w - 4 * P, P); // bottom shadow
  g.fillStyle(BLACK).fillRect(x + 2 * P, y + 2 * P, w - 4 * P, h - 4 * P);
  g.fillStyle(fill, opts.fillAlpha ?? 1).fillRect(x + 3 * P, y + 3 * P, w - 6 * P, h - 6 * P);
}

/** Beveled block (stat segment, button face). */
export function bevelBlock(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, color: number): void {
  g.fillStyle(BLACK).fillRect(x, y, w, h);
  g.fillStyle(color).fillRect(x + P, y + P, w - 2 * P, h - 2 * P);
  g.fillStyle(lighten(color, 35)).fillRect(x + P, y + P, w - 2 * P, P);
  g.fillStyle(lighten(color, 35)).fillRect(x + P, y + P, P, h - 2 * P);
  g.fillStyle(darken(color, 30)).fillRect(x + P, y + h - 2 * P, w - 2 * P, P);
  g.fillStyle(darken(color, 30)).fillRect(x + w - 2 * P, y + P, P, h - 2 * P);
}

/** Arrow made of pixel rows. dir -1 = left, 1 = right. (x, y) = center. */
export function pixelArrow(g: Phaser.GameObjects.Graphics, x: number, y: number, dir: -1 | 1, size: number, color: number): void {
  const n = Math.floor(size / P);
  const left = snap(x - (n * P) / 2);
  const right = snap(x + (n * P) / 2);
  const draw = (rows: number, col: number, shift: number) => {
    g.fillStyle(col);
    for (let r = -rows; r <= rows; r++) {
      const len = (rows - Math.abs(r) + 1) * P;
      g.fillRect(dir > 0 ? left - shift : right + shift - len, y + r * P, len, P);
    }
  };
  draw(n + 1, BLACK, P);
  draw(n, color, 0);
}

/** Stepped ellipse (floor glow) built from 4 px rows. */
export function pixelEllipse(g: Phaser.GameObjects.Graphics, cx: number, cy: number, rx: number, ry: number, color: number, alpha: number): void {
  g.fillStyle(color, alpha);
  for (let dy = -ry; dy < ry; dy += P) {
    const t = (dy + P / 2) / ry;
    const half = snap(rx * Math.sqrt(Math.max(0, 1 - t * t)));
    if (half > 0) g.fillRect(cx - half, cy + dy, half * 2, P);
  }
}

/** Stepped light cone from (cx, top) widening to the floor. */
export function pixelCone(
  g: Phaser.GameObjects.Graphics, cx: number, top: number, floor: number,
  topHalf: number, floorHalf: number, color: number, alpha: number,
): void {
  g.fillStyle(color, alpha);
  const step = 2 * P;
  for (let y = top; y < floor; y += step) {
    const t = (y - top) / (floor - top);
    const half = snap(topHalf + (floorHalf - topHalf) * t);
    g.fillRect(cx - half, y, half * 2, step);
  }
}

/** CRT scanlines over the whole screen. */
export function scanlines(scene: Phaser.Scene, w: number, h: number, depth = 1000): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics().setDepth(depth);
  g.fillStyle(0x000000, 0.16);
  for (let y = 0; y < h; y += P) g.fillRect(0, y, w, P / 2);
  return g;
}

/**
 * Pixelated copy of an image texture: downscale by `factor` (box filter), later drawn back
 * at x`factor` with nearest-neighbour (game config pixelArt: true).
 */
export function pixelateTexture(scene: Phaser.Scene, srcKey: string, dstKey: string, factor: number): void {
  if (scene.textures.exists(dstKey)) return;
  const src = scene.textures.get(srcKey).getSourceImage() as HTMLImageElement;
  const w = Math.round(src.width / factor);
  const h = Math.round(src.height / factor);
  const tex = scene.textures.createCanvas(dstKey, w, h);
  if (!tex) return;
  tex.getContext().drawImage(src, 0, 0, w, h);
  tex.refresh();
}
