// What the Japan, Mountains and Motherboard arenas share: a 320x180 backdrop picture
// (assets/arena/<name>.png) animated pixel by pixel and drawn at 6x with hard pixels, which puts
// the fighters' feet (y = 900) on row 150. Their art and data come from the designs through
// artifacts/extract_arenas.py.

import type { Arena } from './arenas';

export const W = 320;
export const H = 180;
const SCALE = 6;
/** A longer gap (a hidden tab, the first frame) moves the animation by only this much. */
const MAX_STEP = 0.05;

export type Rgb = readonly [number, number, number];
export type Point = [number, number];

export const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Mixes `color` over one pixel; outside the picture nothing happens. */
export function blend(d: Uint8ClampedArray, x: number, y: number, color: Rgb, alpha: number): void {
  if (x < 0 || y < 0 || x >= W || y >= H || alpha <= 0) return;
  const i = (y * W + x) * 4;
  d[i] = d[i]! + (color[0] - d[i]!) * alpha;
  d[i + 1] = d[i + 1]! + (color[1] - d[i + 1]!) * alpha;
  d[i + 2] = d[i + 2]! + (color[2] - d[i + 2]!) * alpha;
}

export function loadImage(file: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`cannot load ${file}`));
    image.src = `${import.meta.env.BASE_URL}assets/arena/${file}`;
  });
}

export async function loadData<T>(file: string): Promise<T> {
  const response = await fetch(`${import.meta.env.BASE_URL}assets/arena/${file}`);
  if (!response.ok) throw new Error(`cannot load ${file}`);
  return (await response.json()) as T;
}

export function pixelsOf(image: HTMLImageElement): ImageData {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0);
  return ctx.getImageData(0, 0, image.width, image.height);
}

export interface CloudSprite {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Top row of this cloud in the cloud sheet. */
  sy: number;
}

/** Clouds drifting right, painted only over open sky, so they pass behind what is in front. */
export class Clouds {
  private readonly clouds: { sprite: CloudSprite; x: number; speed: number }[];

  constructor(
    private readonly sheet: ImageData,
    sprites: CloudSprite[],
    private readonly sky: Uint8Array,
    speeds: readonly number[],
    /** How far left of the picture a cloud may start over, at most. */
    private readonly gap: number,
  ) {
    this.clouds = sprites.map((sprite, i) => ({ sprite, x: sprite.x, speed: speeds[i % speeds.length]! }));
  }

  step(dt: number): void {
    for (const cloud of this.clouds) {
      cloud.x += cloud.speed * dt;
      if (cloud.x > W + 2) cloud.x = -cloud.sprite.w - rand(10, this.gap);
    }
  }

  paint(d: Uint8ClampedArray): void {
    const s = this.sheet.data;
    for (const { sprite, x } of this.clouds) {
      const left = Math.round(x);
      for (let j = 0; j < sprite.h; j++) {
        const y = sprite.y + j;
        for (let i = 0; i < sprite.w; i++) {
          const px = left + i;
          if (px < 0 || px >= W || !this.sky[y * W + px]) continue;
          const from = ((sprite.sy + j) * this.sheet.width + i) * 4;
          if (s[from + 3]! < 128) continue;
          const to = (y * W + px) * 4;
          d[to] = s[from]!;
          d[to + 1] = s[from + 1]!;
          d[to + 2] = s[from + 2]!;
        }
      }
    }
  }
}

/** What one arena adds on top of its backdrop. */
export interface Animation {
  step(dt: number): void;
  /** Paint over `pixels`, which start as a copy of the backdrop. */
  paint(pixels: Uint8ClampedArray): void;
}

export class PixelArena implements Arena {
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  /** Set once everything has loaded. */
  private scene: { base: ImageData; work: ImageData; animation: Animation } | null = null;
  private last: number | null = null;

  constructor(
    name: string,
    /** Shown until the backdrop has loaded, or for good if it cannot. */
    private readonly fallback: string,
    setup: (base: Uint8ClampedArray) => Promise<Animation>,
  ) {
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
    this.ctx.imageSmoothingEnabled = false;

    loadImage(`${name}.png`)
      .then(async (image) => {
        const base = pixelsOf(image);
        const animation = await setup(base.data);
        this.scene = { base, work: this.ctx.createImageData(W, H), animation };
      })
      .catch((error: unknown) => console.warn(error));
  }

  /** Advance the animation and paint it over the whole target. */
  draw(target: CanvasRenderingContext2D, now: number): void {
    if (this.scene) {
      const { base, work, animation } = this.scene;
      // Drawn twice in one frame (background and preview), it moves only once.
      const dt = this.last === null ? 0 : Math.min(MAX_STEP, Math.max(0, (now - this.last) / 1000));
      this.last = Math.max(now, this.last ?? now);
      animation.step(dt);
      work.data.set(base.data);
      animation.paint(work.data);
      this.ctx.putImageData(work, 0, 0);
    } else {
      this.ctx.fillStyle = this.fallback;
      this.ctx.fillRect(0, 0, W, H);
    }
    target.save();
    target.imageSmoothingEnabled = false;
    target.drawImage(this.canvas, 0, 0, W * SCALE, H * SCALE);
    target.restore();
  }
}
