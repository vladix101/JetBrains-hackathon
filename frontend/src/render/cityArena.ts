// City Arena: a night skyline over a pixel-art backdrop (assets/arena/city.png), ported from the
// design (artifacts/city-arena.html). Internal resolution 320x180, drawn at 6x with hard pixels,
// which puts the fighters' feet (y = 900) on the pavement. Windows twinkle, stars sparkle, the
// river flows and the tower lights blink.

import type { Arena } from './arenas';

const CONFIG = {
  skyBottom: 44, // stars only above this row
  skylineTop: 46,
  skylineBottom: 116,
  riverTop: 117,
  riverBottom: 136,
  beacon: { x: 197, y: 32 }, // red light on top of the tallest tower
  smallBeacon: { x: 316, y: 52 },
  extraStars: 28,
  windowToggleChance: 0.004, // per window per frame
  windowOffShare: 0.15,
  riverSpeed: 1.3,
  riverAmp: 1.6,
  beaconEveryMs: [2600, 4200] as const,
};

const W = 320;
const H = 180;
const SCALE = 6;
/** Shown until the backdrop has loaded, or for good if it cannot. */
const SKY = '#0b1226';

type Rgb = [number, number, number];

interface Window {
  x: number;
  y: number;
  on: Rgb;
  off: Rgb;
  lit: boolean;
  tv: boolean;
}

interface Star {
  x: number;
  y: number;
  phase: number;
  speed: number;
  big: boolean;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

function pixel(data: Uint8ClampedArray, x: number, y: number): Rgb {
  const i = (y * W + x) * 4;
  return [data[i]!, data[i + 1]!, data[i + 2]!];
}

const sum = ([r, g, b]: Rgb) => r + g + b;

/** Lit windows are the bright or warm pixels inside the skyline band. */
function findWindows(data: Uint8ClampedArray): Window[] {
  const windows: Window[] = [];
  for (let y = CONFIG.skylineTop; y <= CONFIG.skylineBottom; y++) {
    for (let x = 0; x < W; x++) {
      const on = pixel(data, x, y);
      const [r, g, b] = on;
      const warm = r > 170 && g > 130 && b < 140;
      if (sum(on) / 3 <= 150 && !warm) continue;
      if (Math.abs(x - CONFIG.beacon.x) < 3 && y < 40) continue;
      // the "off" colour is the darkest neighbour (the building wall)
      let off = on;
      let darkest = Infinity;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, 1], [0, -1], [-2, 0], [2, 0]] as const) {
        const xx = x + dx;
        if (xx < 0 || xx >= W) continue;
        const c = pixel(data, xx, y + dy);
        if (sum(c) < darkest) {
          darkest = sum(c);
          off = c;
        }
      }
      windows.push({ x, y, on, off, lit: Math.random() > CONFIG.windowOffShare, tv: Math.random() < 0.06 });
    }
  }
  return windows;
}

/** The stars already in the backdrop, plus some more. */
function makeStars(data: Uint8ClampedArray): Star[] {
  const stars: Star[] = [];
  for (let y = 0; y < CONFIG.skyBottom; y++) {
    for (let x = 0; x < W; x++) {
      if (sum(pixel(data, x, y)) - sum(pixel(data, Math.max(0, x - 2), y)) > 60) {
        stars.push({ x, y, phase: rand(0, 6.28), speed: rand(1, 2.5), big: false });
      }
    }
  }
  for (let i = 0; i < CONFIG.extraStars; i++) {
    let x: number;
    let y: number;
    do {
      x = Math.floor(rand(2, W - 2));
      y = Math.floor(rand(2, CONFIG.skyBottom - 4));
    } while (Math.abs(x - CONFIG.beacon.x) < 10 && y > 20);
    stars.push({ x, y, phase: rand(0, 6.28), speed: rand(0.6, 2), big: Math.random() < 0.15 });
  }
  return stars;
}

export class CityArena implements Arena {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  /** Set once the backdrop has loaded: its pixels and the buffer each frame is built in. */
  private scene: { base: ImageData; work: ImageData; windows: Window[]; stars: Star[] } | null = null;
  private nextBeacon = 0;
  private beaconStart = -9999;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
    this.ctx.imageSmoothingEnabled = false;

    const image = new Image();
    image.onload = () => {
      this.ctx.drawImage(image, 0, 0);
      const base = this.ctx.getImageData(0, 0, W, H);
      this.scene = {
        base,
        work: this.ctx.createImageData(W, H),
        windows: findWindows(base.data),
        stars: makeStars(base.data),
      };
    };
    image.src = `${import.meta.env.BASE_URL}assets/arena/city.png`;
  }

  /** Advance the animation and paint it over the whole target. */
  draw(target: CanvasRenderingContext2D, now: number): void {
    if (this.scene) this.render(this.scene, now);
    else {
      this.ctx.fillStyle = SKY;
      this.ctx.fillRect(0, 0, W, H);
    }
    target.save();
    target.imageSmoothingEnabled = false;
    target.drawImage(this.canvas, 0, 0, W * SCALE, H * SCALE);
    target.restore();
  }

  private render({ base, work, windows, stars }: NonNullable<CityArena['scene']>, now: number): void {
    const ctx = this.ctx;
    const t = now / 1000;
    const s = base.data;
    const d = work.data;
    d.set(s);

    // river: every row ripples sideways a little, like flowing water
    for (let y = CONFIG.riverTop; y <= CONFIG.riverBottom; y++) {
      const dx = Math.round(
        CONFIG.riverAmp * Math.sin(t * CONFIG.riverSpeed + y * 0.9) + (y % 2 ? 0.5 : -0.5) * Math.sin(t * 0.7),
      );
      if (!dx) continue;
      for (let x = 0; x < W; x++) {
        const si = (y * W + ((x - dx + W) % W)) * 4;
        const di = (y * W + x) * 4;
        d[di] = s[si]!;
        d[di + 1] = s[si + 1]!;
        d[di + 2] = s[si + 2]!;
      }
    }
    // reflection sparkle: some bright river pixels flicker
    for (let i = 0; i < 40; i++) {
      const x = Math.floor(Math.random() * W);
      const y = Math.floor(rand(CONFIG.riverTop, CONFIG.riverTop + 9));
      const di = (y * W + x) * 4;
      if (d[di]! + d[di + 1]! + d[di + 2]! > 360) {
        d[di] = d[di]! * 0.75;
        d[di + 1] = d[di + 1]! * 0.75;
        d[di + 2] = d[di + 2]! * 0.8;
      }
    }

    // windows: switch on and off now and then, a few flicker like a TV
    for (const w of windows) {
      if (Math.random() < CONFIG.windowToggleChance) w.lit = Math.random() > CONFIG.windowOffShare;
      let c = w.lit ? w.on : w.off;
      if (w.lit && w.tv) {
        const k = 0.75 + 0.25 * Math.sin(t * 9 + w.x);
        c = [c[0] * k * 0.8, c[1] * k * 0.9, Math.min(255, c[2] * k * 1.2)];
      }
      const di = (w.y * W + w.x) * 4;
      d[di] = c[0];
      d[di + 1] = c[1];
      d[di + 2] = c[2];
    }
    ctx.putImageData(work, 0, 0);

    for (const star of stars) {
      const a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * star.speed + star.phase));
      ctx.fillStyle = `rgba(220,230,255,${a.toFixed(2)})`;
      ctx.fillRect(star.x, star.y, 1, 1);
      if (star.big && a > 0.85) {
        ctx.fillStyle = `rgba(200,215,255,${(a - 0.5).toFixed(2)})`;
        ctx.fillRect(star.x - 1, star.y, 1, 1);
        ctx.fillRect(star.x + 1, star.y, 1, 1);
        ctx.fillRect(star.x, star.y - 1, 1, 1);
        ctx.fillRect(star.x, star.y + 1, 1, 1);
      }
    }

    this.drawBeacons(now);
  }

  /** The tower beacon pulses softly and now and then double blinks; a small antenna light blinks slowly. */
  private drawBeacons(now: number): void {
    const ctx = this.ctx;
    const t = now / 1000;
    if (now > this.nextBeacon) {
      this.beaconStart = now;
      this.nextBeacon = now + rand(...CONFIG.beaconEveryMs);
    }
    const e = now - this.beaconStart;
    const flash = e < 140 || (e > 260 && e < 400);
    const pulse = 0.5 + 0.5 * Math.sin(t * 2);
    const { x, y } = CONFIG.beacon;
    const glow = flash ? 0.55 : 0.12 + 0.08 * pulse;
    const radius = flash ? 8 : 6;
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const distance = Math.sqrt(dx * dx + dy * dy);
        if (distance > radius || distance === 0) continue;
        const a = glow * Math.pow(1 - distance / (radius + 1), 2);
        ctx.fillStyle = `rgba(255,60,60,${a.toFixed(3)})`;
        ctx.fillRect(x + dx, y + dy, 1, 1);
      }
    }
    ctx.fillStyle = flash ? '#fff0f0' : `rgb(255,${70 + Math.round(40 * pulse)},${70 + Math.round(30 * pulse)})`;
    ctx.fillRect(x, y, 1, 1);
    if (flash) {
      ctx.fillStyle = '#ff5050';
      ctx.fillRect(x - 1, y, 3, 1);
      ctx.fillRect(x, y - 1, 1, 3);
    }

    const small = CONFIG.smallBeacon;
    ctx.fillStyle = Math.floor(t * 0.9) % 2 ? '#ff4545' : '#5a1e2a';
    ctx.fillRect(small.x, small.y, 1, 1);
  }
}
