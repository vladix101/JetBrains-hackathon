// Japan Arena (design: artifacts/japan-arena.html): a snowy house, a stone lantern and a cherry
// tree. Petals fall, the lantern flickers and the clouds drift.

import {
  blend, Clouds, loadData, loadImage, PixelArena, pixelsOf, rand, W, H,
  type Animation, type CloudSprite, type Point, type Rgb,
} from './pixelArena';

const CONFIG = {
  cloudSpeeds: [0.6, 0.85, 0.45, 0.55], // px per second at 320x180
  sky: [199, 215, 240] as Rgb, // clouds draw only over pixels of this colour
  petalsPerSec: 3.2,
  maxPetals: 70,
  fallSpeed: [4.5, 8.5] as const, // px/s down
  wind: [-5, -1.5] as const, // px/s sideways (negative = drifts left)
  sway: [3, 7] as const,
  swayFreq: [1.1, 2.4] as const,
  groundY: [128, 158] as const, // where a petal lands
  landedFade: [2.5, 5] as const, // seconds a landed petal stays visible
  petalColors: [[242, 150, 186], [250, 172, 204], [230, 132, 168], [255, 188, 214]] as Rgb[],
  petalLight: [255, 212, 228] as Rgb,
  lantern: { x: 17, y: 121.5, radius: 11, strength: 0.22 },
  lanternGround: { x: 17, y: 142, rx: 13, ry: 4, strength: 0.13 },
  glowTint: [255, 198, 116] as Rgb,
  flickerEveryMs: [70, 180] as const,
  /** Seconds simulated up front, so petals are in the air on the first frame. */
  warmUp: 13,
};

interface Data {
  sprites: CloudSprite[];
  /** Pixels of the tree a petal can start from. */
  spawn: Point[];
  /** Pixels of the flame in the lantern. */
  core: Point[];
}

interface Petal {
  x: number;
  y: number;
  vx: number;
  vy: number;
  sway: number;
  freq: number;
  phase: number;
  spin: number;
  spinPhase: number;
  color: Rgb;
  ground: number;
  landed: boolean;
  fade: number;
  fadeMax: number;
}

const pick = <T>(list: T[]): T => list[(Math.random() * list.length) | 0]!;

class Japan implements Animation {
  private time = 0;
  private petals: Petal[] = [];
  private spawnDebt = 0;
  private flicker = 1;
  private flickerTarget = 1;
  private nextFlicker = 0;

  constructor(private readonly base: Uint8ClampedArray, private readonly data: Data, private readonly clouds: Clouds) {
    for (let i = 0; i < CONFIG.warmUp * 30; i++) this.step(1 / 30);
  }

  private spawnPetal(): void {
    const [x, y] = pick(this.data.spawn);
    this.petals.push({
      x: x + rand(-0.5, 0.5), y, vx: rand(...CONFIG.wind), vy: rand(...CONFIG.fallSpeed),
      sway: rand(...CONFIG.sway), freq: rand(...CONFIG.swayFreq), phase: rand(0, 6.28),
      spin: rand(3, 8), spinPhase: rand(0, 4), color: pick(CONFIG.petalColors),
      ground: rand(...CONFIG.groundY), landed: false, fade: 0, fadeMax: rand(...CONFIG.landedFade),
    });
  }

  step(dt: number): void {
    this.time += dt;
    const t = this.time;
    this.clouds.step(dt);

    this.spawnDebt += dt * CONFIG.petalsPerSec;
    while (this.spawnDebt >= 1) {
      this.spawnDebt -= 1;
      if (this.petals.length < CONFIG.maxPetals) this.spawnPetal();
    }
    const gust = 1 + 0.45 * Math.sin(t * 0.21) + 0.25 * Math.sin(t * 0.57 + 1.3);
    for (const p of this.petals) {
      if (p.landed) {
        p.fade += dt;
        continue;
      }
      p.x += (p.vx * gust + p.sway * Math.sin(t * p.freq + p.phase)) * dt;
      p.y += p.vy * dt * (0.75 + 0.25 * Math.sin(t * p.freq * 2 + p.phase));
      if (p.y >= p.ground) {
        p.y = p.ground;
        p.landed = true;
      }
    }
    this.petals = this.petals.filter((p) => p.x > -3 && p.fade < p.fadeMax);

    // The lantern aims at a random brightness and eases towards it.
    const ms = t * 1000;
    if (ms >= this.nextFlicker) {
      this.flickerTarget = Math.random() < 0.06 ? rand(0.5, 0.65) : rand(0.75, 1.12);
      this.nextFlicker = ms + rand(...CONFIG.flickerEveryMs);
    }
    this.flicker += (this.flickerTarget - this.flicker) * Math.min(1, dt * 14);
  }

  paint(d: Uint8ClampedArray): void {
    this.clouds.paint(d);
    this.paintLantern(d);
    this.paintPetals(d);
  }

  private paintLantern(d: Uint8ClampedArray): void {
    const { lantern, lanternGround: ground, glowTint } = CONFIG;
    const f = this.flicker;
    // Halo; the stepped alpha keeps it pixel art.
    for (let dy = -lantern.radius; dy <= lantern.radius; dy++) {
      for (let dx = -lantern.radius; dx <= lantern.radius; dx++) {
        const x = Math.round(lantern.x + dx);
        const y = Math.round(lantern.y + dy);
        const distance = Math.hypot(x - lantern.x, y - lantern.y);
        if (distance > lantern.radius) continue;
        const a = lantern.strength * f * (1 - distance / lantern.radius) ** 2;
        blend(d, x, y, glowTint, Math.round(a * 36) / 36);
      }
    }
    // Light pool on the snow.
    for (let dy = -ground.ry; dy <= ground.ry; dy++) {
      for (let dx = -ground.rx; dx <= ground.rx; dx++) {
        const e = Math.hypot(dx / ground.rx, dy / ground.ry);
        if (e > 1) continue;
        const a = ground.strength * f * (1 - e) ** 1.5;
        blend(d, ground.x + dx, ground.y + dy, glowTint, Math.round(a * 36) / 36);
      }
    }
    // The flame window itself.
    const m = 0.62 + 0.4 * f;
    const b = this.base;
    for (const [x, y] of this.data.core) {
      const i = (y * W + x) * 4;
      d[i] = Math.min(255, b[i]! * Math.min(1.08, m + 0.1));
      d[i + 1] = Math.min(255, b[i + 1]! * m ** 1.4);
      d[i + 2] = Math.min(255, b[i + 2]! * m ** 2.2);
    }
  }

  private paintPetals(d: Uint8ClampedArray): void {
    for (const p of this.petals) {
      const x = Math.round(p.x);
      const y = Math.round(p.y);
      blend(d, x, y, p.color, p.landed ? Math.max(0, 1 - p.fade / p.fadeMax) : 1);
      if (p.landed) continue;
      // Tumbling: wide, edge-on, tall, edge-on.
      const turn = Math.floor(this.time * p.spin + p.spinPhase) % 4;
      if (turn === 0) blend(d, x + 1, y, CONFIG.petalLight, 0.9);
      else if (turn === 2) blend(d, x, y + 1, CONFIG.petalLight, 0.9);
    }
  }
}

export const japanArena = () =>
  new PixelArena('japan', '#c7d7f0', async (base) => {
    const [data, sheet] = await Promise.all([loadData<Data>('japan.json'), loadImage('japan-clouds.png')]);
    // Open sky, so that the clouds pass behind the roof and the tree.
    const sky = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      const k = i * 4;
      const off = Math.abs(base[k]! - CONFIG.sky[0]) + Math.abs(base[k + 1]! - CONFIG.sky[1])
        + Math.abs(base[k + 2]! - CONFIG.sky[2]);
      if (off <= 6) sky[i] = 1;
    }
    return new Japan(base, data, new Clouds(pixelsOf(sheet), data.sprites, sky, CONFIG.cloudSpeeds, 50));
  });
