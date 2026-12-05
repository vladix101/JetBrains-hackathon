// Motherboard Arena (design: artifacts/motherboard-arena.html): a dark circuit board. Signals run
// along the copper traces, LEDs blink, the gold pads on the floor get a light chase, and every so
// often the board "boots": the CPU glows and fires a burst down every trace.

import { blend, loadData, PixelArena, rand, W, type Animation, type Point, type Rgb } from './pixelArena';

const CONFIG = {
  pulsesPerSec: 2.2, // random signals on the traces
  pulseSpeed: [35, 70] as const, // px/s
  pulseTail: [7, 13] as const, // length of the glowing tail
  fromCpuShare: 0.65, // share of signals that start at the CPU
  pulseColor: [255, 200, 120] as Rgb,
  pulseHead: [255, 244, 210] as Rgb,
  pulseAlpha: 0.9,
  bootEverySec: [14, 22] as const,
  cpu: { x0: 70, y0: 57, x1: 113, y1: 98 },
  padChaseEverySec: [8, 14] as const,
  padChaseSpeed: 110,
  padColor: [255, 222, 140] as Rgb,
  ledOn: { g: [70, 255, 120] as Rgb, a: [255, 176, 64] as Rgb },
};

interface Trace {
  len: number;
  /** Pixels as `[x, y, distance from one end, distance from the CPU end]`. */
  px: [number, number, number, number][];
}

interface Data {
  traces: Trace[];
  pads: Point[];
  leds: { kind: 'g' | 'a'; x: number; y: number; px: Point[] }[];
}

/** Each LED gets its own rhythm: slow breathing, a heartbeat, or disk-style activity. */
const LED_MODES = ['breathe', 'heartbeat', 'activity', 'activity', 'heartbeat'] as const;

interface Led {
  color: Rgb;
  x: number;
  y: number;
  px: Point[];
  mode: (typeof LED_MODES)[number];
  level: number;
  next: number;
  phase: number;
}

interface Pulse {
  trace: Trace;
  fromCpu: boolean;
  head: number;
  speed: number;
  tail: number;
}

interface Chase {
  x: number;
  direction: 1 | -1;
  row: 0 | 1;
}

class Motherboard implements Animation {
  private time = 0;
  private pulses: Pulse[] = [];
  private spawnDebt = 0;
  private nextBoot = 5;
  private bootAt = -99;
  private chases: Chase[] = [];
  private nextChase = 2;
  private readonly leds: Led[];
  private readonly totalLength: number;

  constructor(private readonly data: Data, private readonly cpuPins: Point[]) {
    this.totalLength = data.traces.reduce((sum, trace) => sum + trace.len, 0);
    this.leds = data.leds.map((led, i) => ({
      color: CONFIG.ledOn[led.kind], x: led.x, y: led.y, px: led.px,
      mode: LED_MODES[i % LED_MODES.length]!, level: 0, next: 0, phase: rand(0, 6),
    }));
    for (let i = 0; i < 90; i++) this.step(1 / 30);
  }

  private randomTrace(): Trace {
    let at = Math.random() * this.totalLength;
    for (const trace of this.data.traces) {
      at -= trace.len;
      if (at <= 0) return trace;
    }
    return this.data.traces[this.data.traces.length - 1]!;
  }

  private spawnPulse(trace: Trace, fromCpu: boolean, delay = 0): void {
    this.pulses.push({
      trace, fromCpu, head: -delay * 60, speed: rand(...CONFIG.pulseSpeed), tail: rand(...CONFIG.pulseTail),
    });
  }

  step(dt: number): void {
    this.time += dt;
    const t = this.time;
    this.spawnDebt += dt * CONFIG.pulsesPerSec;
    while (this.spawnDebt >= 1) {
      this.spawnDebt -= 1;
      this.spawnPulse(this.randomTrace(), Math.random() < CONFIG.fromCpuShare);
    }
    if (t >= this.nextBoot) {
      this.bootAt = t;
      this.nextBoot = t + rand(...CONFIG.bootEverySec);
      for (const trace of this.data.traces) this.spawnPulse(trace, true, 0.35 + rand(0, 0.25));
      this.chases.push({ x: -20, direction: 1, row: 0 }, { x: W + 20, direction: -1, row: 1 });
    }
    for (const p of this.pulses) p.head += p.speed * dt;
    this.pulses = this.pulses.filter((p) => p.head - p.tail <= p.trace.len + 1);

    if (t >= this.nextChase) {
      this.nextChase = t + rand(...CONFIG.padChaseEverySec);
      const row = Math.random() < 0.5 ? 0 : 1;
      this.chases.push({ x: row ? W + 20 : -20, direction: row ? -1 : 1, row });
    }
    for (const c of this.chases) c.x += c.direction * CONFIG.padChaseSpeed * dt;
    this.chases = this.chases.filter((c) => c.x > -40 && c.x < W + 40);

    for (const led of this.leds) led.level = this.ledLevel(led);
  }

  private ledLevel(led: Led): number {
    const t = this.time;
    const sinceBoot = t - this.bootAt;
    // They flicker during a boot.
    if (sinceBoot >= 0 && sinceBoot < 1.6) {
      return (Math.floor(sinceBoot * 10) + this.leds.indexOf(led)) % 2 ? 1 : 0.15;
    }
    if (led.mode === 'breathe') return 0.55 + 0.45 * Math.sin(t * 1.6 + led.phase);
    if (led.mode === 'heartbeat') {
      const beat = (t + led.phase) % 2.2;
      return beat < 0.12 || (beat > 0.3 && beat < 0.42) ? 1 : 0.1;
    }
    if (t < led.next) return led.level;
    const level = Math.random() < 0.55 ? 1 : 0.08;
    led.next = t + (level > 0.5 ? rand(0.03, 0.12) : rand(0.05, 0.9));
    return level;
  }

  paint(d: Uint8ClampedArray): void {
    this.paintPulses(d);
    this.paintCpu(d);
    this.paintPads(d);
    this.paintLeds(d);
  }

  private paintPulses(d: Uint8ClampedArray): void {
    for (const p of this.pulses) {
      if (p.head < 0) continue;
      for (const [x, y, fromEnd, fromCpuEnd] of p.trace.px) {
        const u = p.head - (p.fromCpu ? fromEnd : fromCpuEnd);
        if (u < 0 || u > p.tail) continue;
        const a = Math.round(CONFIG.pulseAlpha * (1 - u / p.tail) * 6) / 6;
        blend(d, x, y, u < 1.2 ? CONFIG.pulseHead : CONFIG.pulseColor, a);
      }
    }
  }

  private paintCpu(d: Uint8ClampedArray): void {
    const e = this.time - this.bootAt;
    if (e < 0 || e > 2.4) return;
    const a = e < 0.3 ? e / 0.3 : Math.max(0, 1 - (e - 0.3) / 2.1);
    const color = CONFIG.pulseColor;
    const pins = Math.round(a * 0.55 * 6) / 6;
    for (const [x, y] of this.cpuPins) blend(d, x, y, color, pins);
    // A faint outline glow around the socket.
    const { x0, y0, x1, y1 } = CONFIG.cpu;
    const glow = Math.round(a * 0.3 * 6) / 6;
    for (let x = x0 - 3; x <= x1 + 3; x++) {
      blend(d, x, y0 - 3, color, glow);
      blend(d, x, y1 + 3, color, glow);
    }
    for (let y = y0 - 2; y <= y1 + 2; y++) {
      blend(d, x0 - 3, y, color, glow);
      blend(d, x1 + 3, y, color, glow);
    }
  }

  private paintPads(d: Uint8ClampedArray): void {
    if (!this.chases.length) return;
    for (const [x, y] of this.data.pads) {
      const row = y < 150 ? 0 : 1;
      for (const chase of this.chases) {
        if (chase.row !== row) continue;
        const u = (chase.x - x) * chase.direction; // 0 at the front, grows behind it
        if (u < 0 || u > 24) continue;
        blend(d, x, y, CONFIG.padColor, Math.round(0.75 * (1 - u / 24) * 5) / 5);
      }
    }
  }

  private paintLeds(d: Uint8ClampedArray): void {
    for (const led of this.leds) {
      // Glow.
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const r = Math.hypot(dx, dy);
          if (r > 4) continue;
          blend(d, led.x + dx, led.y + dy, led.color, Math.round(led.level * 0.22 * (1 - r / 4.5) ** 2 * 10) / 10);
        }
      }
      for (const [x, y] of led.px) blend(d, x, y, led.color, 0.15 + 0.8 * led.level);
    }
  }
}

export const motherboardArena = () =>
  new PixelArena('motherboard', '#05090a', async (base) => {
    const data = await loadData<Data>('motherboard.json');
    // The bright pins in the CPU socket.
    const pins: Point[] = [];
    const { x0, y0, x1, y1 } = CONFIG.cpu;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const k = (y * W + x) * 4;
        if (base[k]! + base[k + 1]! + base[k + 2]! > 120) pins.push([x, y]);
      }
    }
    return new Motherboard(data, pins);
  });
