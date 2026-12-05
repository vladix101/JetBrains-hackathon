// Mountains Arena (design: artifacts/mountains-arena.html): mountains with a monastery by day.
// Clouds drift, wind swirls sweep past, birds cross now and then, wind ripples over the hill and
// a little monk walks up the path into the monastery.

import {
  blend, Clouds, loadData, loadImage, PixelArena, pixelsOf, rand, W, H,
  type Animation, type CloudSprite, type Point, type Rgb,
} from './pixelArena';

const CONFIG = {
  cloudSpeeds: [0.55, 0.7, 0.45], // px per second at 320x180
  birdsEverySec: [9, 18] as const, // pause between flocks
  birdSpeed: [13, 19] as const, // px/s
  birdCount: [3, 5] as const,
  birdY: [16, 58] as const,
  birdColor: [58, 82, 118] as Rgb,
  hillTop: 100, // rows where the wind ripples run
  hillBottom: 139,
  windSpeed: 0.9,
  windLift: 9, // ripple strength, how much lighter
  streakColor: [236, 248, 255] as Rgb,
  streakAlpha: 0.75,
  streakSpeed: [20, 30] as const, // px/s the gust front travels
  streakDrift: 14, // how far a swirl slides during one pass
  streakPause: [4, 13] as const, // seconds between passes of the same swirl
  // The monk walks to the foot of the path, climbs slowly and goes into the monastery.
  monkWalkSpeed: 3,
  monkClimbSpeed: 1.1, // px/s
  monkPauseInside: [10, 16] as const, // seconds before the monk comes back
};

interface Data {
  sprites: CloudSprite[];
  /** The sky colour of each row from the top. */
  rowbg: Rgb[];
  /** The wind swirls painted in the art: their pixels and horizontal extent. */
  streaks: { x0: number; x1: number; px: Point[] }[];
}

const MONK_PALETTE: Record<string, Rgb> = {
  S: [238, 182, 122], s: [196, 134, 84], R: [178, 88, 34], D: [126, 56, 22], Y: [216, 154, 62], F: [86, 48, 24],
};
/** Two walking frames. */
const MONK = [
  ['.SS.', '.Ss.', 'RRR.', 'RRRs', 'YYY.', 'RDR.', 'F.F.'],
  ['.SS.', '.Ss.', 'RRR.', 'RRRs', 'YYY.', 'RRD.', '.FF.'],
];
// Feet positions: along the road, then up the footpath to the door.
const ROAD_Y = 139;
const PATH: Point[] = [
  [172, 139], [177, 139], [181, 138], [184, 137], [187, 136], [189, 135], [191, 134], [192, 133],
  [193, 132], [195, 131], [197, 130], [198, 129], [200, 128], [202, 127], [204, 126],
];
const WINGS: Point[][] = [
  [[-2, -2], [-1, -1], [1, -1], [2, -2]],
  [[-2, -1], [-1, -1], [1, -1], [2, -1]],
  [[-2, 0], [-1, 0], [1, 0], [2, 0]],
  [[-2, 1], [-1, 0], [1, 0], [2, 1]],
  [[-2, 0], [-1, 0], [1, 0], [2, 0]],
  [[-2, -1], [-1, -1], [1, -1], [2, -1]],
];

interface Streak {
  x0: number;
  px: Point[];
  width: number;
  /** Share of the pass done; negative while waiting for the next one. */
  progress: number;
  wait: number;
  tail: number;
  speed: number;
  offsetX: number;
  offsetY: number;
}

interface Flock {
  x: number;
  y: number;
  direction: 1 | -1;
  speed: number;
  birds: { dx: number; dy: number; phase: number; rate: number }[];
}

function newFlock(): Flock {
  const direction = Math.random() < 0.5 ? 1 : -1;
  const count = Math.round(rand(...CONFIG.birdCount));
  // A loose V formation.
  const birds = Array.from({ length: count }, (_, i) => {
    const row = Math.ceil(i / 2);
    const side = i % 2 ? 1 : -1;
    return {
      dx: -row * 7 * direction + rand(-1, 1),
      dy: i === 0 ? 0 : side * row * 4 + rand(-1, 1),
      phase: rand(0, 4),
      rate: rand(7, 10),
    };
  });
  return {
    x: direction > 0 ? -20 : W + 20, y: rand(...CONFIG.birdY), direction, speed: rand(...CONFIG.birdSpeed), birds,
  };
}

class Mountains implements Animation {
  private time = 0;
  private windPhase = 0;
  private flock: Flock | null = null;
  private nextFlock = 3;
  private readonly streaks: Streak[];
  private readonly monk = {
    x: PATH[0]![0], y: PATH[0]![1], segment: 0, mode: 'climb' as 'walk' | 'climb' | 'inside',
    wait: 0, stride: 0, frame: 0,
  };

  constructor(data: Data, private readonly clouds: Clouds, private readonly hill: Point[]) {
    this.streaks = data.streaks.map((s, i) => ({
      x0: s.x0, px: s.px, width: s.x1 - s.x0 + 1, progress: -1, wait: 1 + i * 2.6 + rand(0, 2),
      tail: 0, speed: 0, offsetX: 0, offsetY: 0,
    }));
  }

  step(dt: number): void {
    this.time += dt;
    this.windPhase += dt * CONFIG.windSpeed;
    this.stepStreaks(dt);
    this.stepMonk(dt);
    this.clouds.step(dt);
    const flock = this.flock;
    if (flock) {
      flock.x += flock.direction * flock.speed * dt;
      if (flock.x < -40 || flock.x > W + 40) {
        this.flock = null;
        this.nextFlock = this.time + rand(...CONFIG.birdsEverySec);
      }
    } else if (this.time >= this.nextFlock) this.flock = newFlock();
  }

  private stepStreaks(dt: number): void {
    for (const s of this.streaks) {
      if (s.progress < 0) {
        s.wait -= dt;
        if (s.wait > 0) continue;
        s.progress = 0;
        s.tail = Math.max(28, s.width * 0.7);
        s.speed = rand(...CONFIG.streakSpeed);
        s.offsetX = rand(-14, 14);
        s.offsetY = Math.round(rand(-2, 2));
        continue;
      }
      s.progress += (dt * s.speed) / (s.width + s.tail);
      if (s.progress >= 1) {
        s.progress = -1;
        s.wait = rand(...CONFIG.streakPause);
      }
    }
  }

  private stepMonk(dt: number): void {
    const monk = this.monk;
    if (monk.mode === 'inside') {
      monk.wait -= dt;
      if (monk.wait > 0) return;
      monk.mode = 'walk';
      monk.x = -4;
      monk.y = ROAD_Y;
      return;
    }
    let speed: number;
    if (monk.mode === 'walk') {
      speed = CONFIG.monkWalkSpeed;
      monk.x += speed * dt;
      if (monk.x >= PATH[0]![0]) {
        monk.x = PATH[0]![0];
        monk.mode = 'climb';
        monk.segment = 0;
      }
    } else {
      speed = CONFIG.monkClimbSpeed;
      let move = speed * dt;
      while (move > 0 && monk.segment < PATH.length - 1) {
        const [tx, ty] = PATH[monk.segment + 1]!;
        const dx = tx - monk.x;
        const dy = ty - monk.y;
        const length = Math.hypot(dx, dy);
        if (length <= move) {
          monk.x = tx;
          monk.y = ty;
          monk.segment++;
          move -= length;
        } else {
          monk.x += (dx / length) * move;
          monk.y += (dy / length) * move;
          move = 0;
        }
      }
      if (monk.segment >= PATH.length - 1) {
        monk.mode = 'inside';
        monk.wait = rand(...CONFIG.monkPauseInside);
        return;
      }
    }
    monk.stride += dt * speed;
    if (monk.stride >= 1) {
      monk.stride = 0;
      monk.frame ^= 1; // one step per pixel travelled
    }
  }

  paint(d: Uint8ClampedArray): void {
    this.clouds.paint(d);
    this.paintWind(d);
    this.paintStreaks(d);
    this.paintMonk(d);
    this.paintBirds(d);
  }

  private paintWind(d: Uint8ClampedArray): void {
    const lift = CONFIG.windLift;
    for (const [x, y] of this.hill) {
      const wave = Math.sin(x * 0.06 + y * 0.18 - this.windPhase) + 0.35 * Math.sin(x * 0.023 - this.time * 0.31);
      // The edge of a ripple is dithered.
      if (wave <= 1.05 && !(wave > 0.92 && (x + y) & 1)) continue;
      const i = (y * W + x) * 4;
      d[i] = d[i]! + lift;
      d[i + 1] = d[i + 1]! + lift;
      d[i + 2] = d[i + 2]! + lift * 0.6;
    }
  }

  private paintStreaks(d: Uint8ClampedArray): void {
    for (const s of this.streaks) {
      if (s.progress < 0) continue;
      const head = s.x0 + s.progress * (s.width + s.tail);
      const drift = Math.round(s.offsetX + s.progress * CONFIG.streakDrift);
      for (const [x, y] of s.px) {
        const u = (head - x) / s.tail; // 0 at the gust front, 1 at its end
        if (u < 0 || u > 1) continue;
        const a = u < 0.12 ? u / 0.12 : 1 - (u - 0.12) / 0.88;
        blend(d, x + drift, y + s.offsetY, CONFIG.streakColor, Math.round(a * CONFIG.streakAlpha * 6) / 6);
      }
    }
  }

  private paintMonk(d: Uint8ClampedArray): void {
    const monk = this.monk;
    if (monk.mode === 'inside') return;
    const rows = MONK[monk.frame]!;
    const left = Math.round(monk.x) - 1;
    const top = Math.round(monk.y) - rows.length + 1;
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const color = MONK_PALETTE[row[i]!];
        if (color) blend(d, left + i, top + j, color, 1);
      }
    });
  }

  private paintBirds(d: Uint8ClampedArray): void {
    const flock = this.flock;
    if (!flock) return;
    for (const bird of flock.birds) {
      const x = Math.round(flock.x + bird.dx);
      const y = Math.round(flock.y + bird.dy + Math.sin(this.time * 1.3 + bird.phase) * 1.2);
      const wings = WINGS[Math.floor(this.time * bird.rate + bird.phase) % WINGS.length]!;
      for (const [dx, dy] of [[0, 0] as Point, ...wings]) blend(d, x + dx, y + dy, CONFIG.birdColor, 0.85);
    }
  }
}

export const mountainsArena = () =>
  new PixelArena('mountains', '#69bdfd', async (base) => {
    const [data, sheet] = await Promise.all([loadData<Data>('mountains.json'), loadImage('mountains-clouds.png')]);
    // Open sky is where a pixel has its row's sky colour, so the clouds pass behind the mountains.
    const sky = new Uint8Array(W * H);
    data.rowbg.forEach((color, y) => {
      for (let x = 0; x < W; x++) {
        const k = (y * W + x) * 4;
        const off = Math.abs(base[k]! - color[0]) + Math.abs(base[k + 1]! - color[1]) + Math.abs(base[k + 2]! - color[2]);
        if (off <= 6) sky[y * W + x] = 1;
      }
    });
    // The green pixels of the hill.
    const hill: Point[] = [];
    for (let y = CONFIG.hillTop; y <= CONFIG.hillBottom; y++) {
      for (let x = 0; x < W; x++) {
        const k = (y * W + x) * 4;
        const g = base[k + 1]!;
        if (g - base[k]! > 25 && g - base[k + 2]! > 10) hill.push([x, y]);
      }
    }
    return new Mountains(data, new Clouds(pixelsOf(sheet), data.sprites, sky, CONFIG.cloudSpeeds, 60), hill);
  });
