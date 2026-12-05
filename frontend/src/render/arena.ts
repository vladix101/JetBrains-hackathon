// Terminal Arena: the animated pixel-art background, ported from the design
// (artifacts/terminal-arena.html). Internal resolution 640x360, drawn
// at 3x with hard pixels, which puts the floor under the fighters' feet (y = 900).

import type { Arena } from './arenas';

const CONFIG = {
  width: 640,
  height: 360,
  floorTopY: 280,
  colPitch: 16,
  rowPitch: 8,
  farColumnChance: 0.3,
  secondDropChance: 0.9,
  thirdDropChance: 0.35,
  nearSpeed: [8, 20] as const, // rows per second
  farSpeed: [5, 11] as const,
  nearTrail: [16, 36] as const,
  farTrail: [12, 26] as const,
  trailCurve: 0.65,
  mutateRate: 0.08,
  bottomFade: 0.5,
  topCalmRows: 5, // keeps the health bars readable
  centerDim: 0.4, // calms the rain behind the fighters
  cursorBlinkMs: 530,
  monitorFlickerPerSec: 0.25,
};

const W = CONFIG.width;
const H = CONFIG.height;
const FLOOR_Y = CONFIG.floorTopY;
const ROWS = Math.floor((FLOOR_Y - 2) / CONFIG.rowPitch);

// index 0 = empty, 1..7 = trail shades (dark to bright), 8 = drop head
const PALETTE = ['', '#062a10', '#0a3d17', '#0f5621', '#16722c', '#1f9338', '#2db648', '#52e46e', '#c9ffd4'];
const GREEN = '#57df71';

const GW = 5;
const GH = 7;
const HAND_GLYPHS = [
  [' ### ', '#   #', '#  ##', '# # #', '##  #', '#   #', ' ### '], // 0
  ['  #  ', ' ##  ', '  #  ', '  #  ', '  #  ', '  #  ', ' ### '], // 1
  ['  ## ', ' #   ', ' #   ', '#    ', ' #   ', ' #   ', '  ## '], // {
  [' ##  ', '   # ', '   # ', '    #', '   # ', '   # ', ' ##  '], // }
  ['    #', '   # ', '  #  ', ' #   ', '  #  ', '   # ', '    #'], // <
  ['#    ', ' #   ', '  #  ', '   # ', '  #  ', ' #   ', '#    '], // >
  ['     ', '     ', '#####', '     ', '#####', '     ', '     '], // =
  ['     ', '  #  ', '     ', '     ', '  #  ', '  #  ', ' #   '], // ;
  ['    #', '    #', '   # ', '  #  ', ' #   ', '#    ', '#    '], // /
  ['     ', '# # #', ' ### ', '#####', ' ### ', '# # #', '     '], // *
];

const CHEVRON = [
  '##     ', ' ##    ', '  ##   ', '   ##  ', '    ## ', '   ##  ', '  ##   ', ' ##    ', '##     ',
];

const SURFACE = {
  tl: [36, FLOOR_Y] as const,
  tr: [606, FLOOR_Y] as const,
  br: [637, FLOOR_Y + 31] as const,
  bl: [3, FLOOR_Y + 31] as const,
};

interface Drop {
  y: number;
  speed: number;
  len: number;
  lastRow: number;
}

interface Column {
  x: number;
  far: boolean;
  chars: Uint8Array;
  drops: Drop[];
  fade: number;
}

interface Monitor {
  x: number;
  y: number;
  w: number;
  h: number;
  flickerUntil: number;
}

let seed = 20261205;
function seeded(): number {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Random katakana-like symbol built from short strokes. */
function randomShape(): Uint8Array<ArrayBuffer> {
  for (;;) {
    const b = new Uint8Array(GW * GH);
    const strokes = 3 + Math.floor(seeded() * 3);
    for (let s = 0; s < strokes; s++) {
      const t = seeded();
      if (t < 0.4) {
        const y = Math.floor(seeded() * GH);
        const x0 = Math.floor(seeded() * 3);
        const x1 = Math.min(GW - 1, x0 + 1 + Math.floor(seeded() * (GW - x0)));
        for (let x = x0; x <= x1; x++) b[y * GW + x] = 1;
      } else if (t < 0.8) {
        const x = Math.floor(seeded() * GW);
        const y0 = Math.floor(seeded() * 4);
        const y1 = Math.min(GH - 1, y0 + 2 + Math.floor(seeded() * (GH - y0)));
        for (let y = y0; y <= y1; y++) b[y * GW + x] = 1;
      } else {
        let x = Math.floor(seeded() * GW);
        let y = Math.floor(seeded() * 3);
        const dx = seeded() < 0.5 ? 1 : -1;
        for (let i = 0; i < 4; i++) {
          if (x >= 0 && x < GW && y < GH) b[y * GW + x] = 1;
          x += dx;
          y++;
        }
      }
    }
    if (seeded() < 0.35) {
      // mirrored for a more alphabet-like look
      for (let y = 0; y < GH; y++) {
        for (let x = 0; x < 2; x++) {
          const v = b[y * GW + x]! | b[y * GW + GW - 1 - x]!;
          b[y * GW + x] = v;
          b[y * GW + GW - 1 - x] = v;
        }
      }
    }
    const n = b.reduce((sum, v) => sum + v, 0);
    if (n >= 8 && n <= 22) return b;
  }
}

function createCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [canvas, ctx];
}

export class TerminalArena implements Arena {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  /** Every glyph in every shade, pre-rendered. */
  private readonly atlas: HTMLCanvasElement;
  private readonly scanlines: HTMLCanvasElement;
  private readonly glyphCount: number;
  private readonly columns: Column[] = [];
  private readonly rowFade = new Float32Array(ROWS);
  private readonly monitors: Monitor[] = [
    { x: 57, y: 88, w: 143, h: 166, flickerUntil: 0 },
    { x: 217, y: 229, w: 114, h: 52, flickerUntil: 0 },
    { x: 333, y: 140, w: 168, h: 132, flickerUntil: 0 },
    { x: 510, y: 193, w: 140, h: 90, flickerUntil: 0 },
  ];
  private last = 0;

  constructor() {
    [this.canvas, this.ctx] = createCanvas(W, H);

    const glyphs = HAND_GLYPHS.map((rows) => {
      const b = new Uint8Array(GW * GH);
      rows.forEach((r, y) => {
        for (let x = 0; x < GW; x++) b[y * GW + x] = r[x] === '#' ? 1 : 0;
      });
      return b;
    });
    while (glyphs.length < 72) glyphs.push(randomShape());
    this.glyphCount = glyphs.length;

    const [atlas, actx] = createCanvas(glyphs.length * 6, PALETTE.length * 8);
    for (let level = 1; level < PALETTE.length; level++) {
      actx.fillStyle = PALETTE[level]!;
      glyphs.forEach((g, i) => {
        for (let y = 0; y < GH; y++) {
          for (let x = 0; x < GW; x++) if (g[y * GW + x]) actx.fillRect(i * 6 + x, level * 8 + y, 1, 1);
        }
      });
    }
    this.atlas = atlas;

    const [scanlines, sctx] = createCanvas(W, H);
    sctx.fillStyle = 'rgba(0,0,0,0.13)';
    for (let y = 1; y < H; y += 2) sctx.fillRect(0, y, W, 1);
    this.scanlines = scanlines;

    for (let r = 0; r < ROWS; r++) {
      let f = 1 - CONFIG.bottomFade * Math.pow(r / ROWS, 1.4);
      if (r < CONFIG.topCalmRows) f *= 0.25;
      this.rowFade[r] = f;
    }
    this.createColumns();
  }

  private randomGlyph(): number {
    return Math.floor(Math.random() * this.glyphCount);
  }

  private newDrop(far: boolean, initial: boolean): Drop {
    const speed = far ? CONFIG.farSpeed : CONFIG.nearSpeed;
    const trail = far ? CONFIG.farTrail : CONFIG.nearTrail;
    const len = Math.floor(rand(trail[0], trail[1]));
    return {
      y: initial ? rand(-ROWS, ROWS + len * 0.5) : rand(-14, -1),
      speed: rand(speed[0], speed[1]),
      len,
      lastRow: -999,
    };
  }

  private createColumns(): void {
    const count = Math.floor(W / CONFIG.colPitch);
    for (let i = 0; i < count; i++) {
      const x = i * CONFIG.colPitch + Math.floor((CONFIG.colPitch - GW) / 2);
      const far = Math.random() < CONFIG.farColumnChance;
      const chars = new Uint8Array(ROWS).map(() => this.randomGlyph());
      const drops = [this.newDrop(far, true)];
      if (Math.random() < CONFIG.secondDropChance) {
        const d = this.newDrop(far, true);
        d.y -= ROWS * 0.7;
        drops.push(d);
      }
      if (!far && Math.random() < CONFIG.thirdDropChance) {
        const d = this.newDrop(far, true);
        d.y -= ROWS * 1.4;
        drops.push(d);
      }
      const fromCenter = Math.abs(x + 2 - W / 2) / (W / 2);
      const fade = 1 - CONFIG.centerDim * Math.max(0, 1 - fromCenter * 2.2);
      this.columns.push({ x, far, chars, drops, fade });
    }
  }

  private update(now: number): void {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    for (const c of this.columns) {
      for (const d of c.drops) {
        d.y += d.speed * dt;
        const head = Math.floor(d.y);
        if (head !== d.lastRow && head >= 0 && head < ROWS) c.chars[head] = this.randomGlyph();
        d.lastRow = head;
        if (d.y - d.len > ROWS) Object.assign(d, this.newDrop(c.far, false));
      }
      const mutations = Math.floor(ROWS * CONFIG.mutateRate * dt + Math.random());
      for (let i = 0; i < mutations; i++) c.chars[Math.floor(Math.random() * ROWS)] = this.randomGlyph();
    }
    for (const m of this.monitors) {
      if (now > m.flickerUntil && Math.random() < CONFIG.monitorFlickerPerSec * dt) {
        m.flickerUntil = now + rand(60, 220);
      }
    }
  }

  private drawGlyph(glyph: number, level: number, x: number, y: number): void {
    this.ctx.drawImage(this.atlas, glyph * 6, level * 8, GW, GH, x, y, GW, GH);
  }

  private cellLevel(c: Column, r: number): number {
    let best = 0;
    for (const d of c.drops) {
      const k = Math.floor(d.y) - r;
      if (k < 0 || k >= d.len) continue;
      let level: number;
      if (k === 0) {
        level = c.far ? 6 : 8;
      } else {
        let t = (1 - k / d.len) * this.rowFade[r]! * c.fade;
        if (c.far) t *= 0.55;
        level = Math.ceil(Math.pow(t, CONFIG.trailCurve) * 7);
      }
      if (level > best) best = level;
    }
    return best;
  }

  private glow(x0: number, y0: number, x1: number, y1: number, alpha: number): CanvasGradient {
    const g = this.ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, `rgba(45,200,85,${alpha})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    return g;
  }

  private drawBackground(): void {
    const ctx = this.ctx;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    const g = ctx.createRadialGradient(330, -40, 10, 330, -40, 280);
    g.addColorStop(0, 'rgba(45,200,85,0.42)');
    g.addColorStop(0.5, 'rgba(20,110,45,0.16)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, FLOOR_Y);
    ctx.fillStyle = this.glow(0, 0, 70, 0, 0.38);
    ctx.fillRect(0, 0, 70, H);
    ctx.fillStyle = this.glow(W, 0, W - 70, 0, 0.38);
    ctx.fillRect(W - 70, 0, 70, H);
  }

  /** Old CRT monitors in the back. */
  private drawMonitor(m: Monitor, now: number): void {
    const ctx = this.ctx;
    const flicker = now < m.flickerUntil;
    ctx.fillStyle = '#050906';
    ctx.fillRect(m.x - 2, m.y - 2, m.w + 4, m.h + 4);
    ctx.fillStyle = '#0d1611';
    ctx.fillRect(m.x, m.y, m.w, m.h);
    ctx.fillStyle = '#18261d';
    ctx.fillRect(m.x, m.y, m.w, 1);
    ctx.fillRect(m.x, m.y, 1, m.h);
    ctx.fillStyle = '#070c09';
    ctx.fillRect(m.x, m.y + m.h - 1, m.w, 1);
    ctx.fillRect(m.x + m.w - 1, m.y, 1, m.h);

    const sx = m.x + 9;
    const sy = m.y + 9;
    const sw = m.w - 18;
    const sh = m.h - 18;
    ctx.fillStyle = flicker ? '#173a23' : '#10261a';
    ctx.fillRect(sx, sy, sw, sh);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    for (let y = sy + 1; y < sy + sh; y += 2) ctx.fillRect(sx, y, sw, 1);
    ctx.fillStyle = '#060b08';
    ctx.fillRect(sx, sy, sw, 1);
    ctx.fillRect(sx, sy, 1, sh);
  }

  private pixelLine(x0: number, y0: number, x1: number, y1: number): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const n = Math.max(Math.abs(dx), Math.abs(dy));
    this.ctx.fillStyle = GREEN;
    for (let i = 0; i <= n; i++) {
      this.ctx.fillRect(Math.round(x0 + (dx * i) / n), Math.round(y0 + (dy * i) / n), 2, 2);
    }
  }

  private surfacePath(): void {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(...SURFACE.tl);
    ctx.lineTo(...SURFACE.tr);
    ctx.lineTo(...SURFACE.br);
    ctx.lineTo(...SURFACE.bl);
    ctx.closePath();
  }

  /** The command line platform. */
  private drawFloor(now: number): void {
    const ctx = this.ctx;
    let g = ctx.createLinearGradient(0, FLOOR_Y - 70, 0, FLOOR_Y);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.65)');
    ctx.fillStyle = g;
    ctx.fillRect(0, FLOOR_Y - 70, W, 70);

    g = ctx.createLinearGradient(0, FLOOR_Y, 0, FLOOR_Y + 31);
    g.addColorStop(0, '#555855');
    g.addColorStop(1, '#3c3f3c');
    ctx.fillStyle = g;
    this.surfacePath();
    ctx.fill();

    // faint reflections of the rain on the glossy surface
    ctx.save();
    this.surfacePath();
    ctx.clip();
    ctx.globalAlpha = 0.32;
    for (const c of this.columns) {
      const level = this.cellLevel(c, ROWS - 1);
      if (level <= 1) continue;
      this.drawGlyph(c.chars[ROWS - 1]!, Math.min(7, level), c.x, FLOOR_Y + 5);
      const above = this.cellLevel(c, ROWS - 2);
      if (above > 2) this.drawGlyph(c.chars[ROWS - 2]!, Math.min(6, above - 1), c.x, FLOOR_Y + 14);
    }
    ctx.restore();

    this.pixelLine(SURFACE.tl[0], FLOOR_Y - 1, SURFACE.tr[0], FLOOR_Y - 1);
    this.pixelLine(SURFACE.tl[0], FLOOR_Y - 1, SURFACE.bl[0], SURFACE.bl[1]);
    this.pixelLine(SURFACE.tr[0], FLOOR_Y - 1, SURFACE.br[0] - 1, SURFACE.br[1]);
    this.pixelLine(2, FLOOR_Y + 31, W - 2, FLOOR_Y + 31);
    ctx.fillStyle = '#6a6e6a';
    ctx.fillRect(SURFACE.tl[0] + 2, FLOOR_Y + 1, SURFACE.tr[0] - SURFACE.tl[0] - 2, 1);

    const fy = FLOOR_Y + 33;
    const fh = H - fy - 2;
    ctx.fillStyle = '#121413';
    ctx.fillRect(3, fy, W - 6, fh);
    ctx.fillStyle = '#2b7a3d';
    ctx.fillRect(3, fy, 1, fh);
    ctx.fillRect(W - 4, fy, 1, fh);
    ctx.fillRect(3, fy + fh - 1, W - 6, 1);
    ctx.fillStyle = '#183f22';
    ctx.fillRect(6, fy + 3, 1, fh - 6);
    ctx.fillRect(W - 7, fy + 3, 1, fh - 6);
    ctx.fillRect(6, fy + fh - 4, W - 12, 1);

    // ">" prompt and blinking block cursor
    const px = 16;
    const py = fy + 12;
    ctx.fillStyle = '#4fd868';
    CHEVRON.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) if (row[x] === '#') ctx.fillRect(px + x * 2, py + y * 2, 2, 2);
    });
    if (Math.floor(now / CONFIG.cursorBlinkMs) % 2 === 0) {
      const cx = px + 19;
      const cy = fy + 9;
      ctx.fillStyle = 'rgba(95,226,122,0.25)';
      ctx.fillRect(cx - 1, cy - 1, 14, 26);
      ctx.fillStyle = '#5fe27a';
      ctx.fillRect(cx, cy, 12, 24);
      ctx.fillStyle = '#86f09b';
      ctx.fillRect(cx, cy, 12, 1);
      ctx.fillRect(cx, cy, 1, 24);
    }
  }

  /** Advance the animation and paint it over the whole target. */
  draw(target: CanvasRenderingContext2D, now: number): void {
    this.update(now);
    const ctx = this.ctx;
    this.drawBackground();
    for (const m of this.monitors) this.drawMonitor(m, now);
    for (const c of this.columns) {
      for (let r = 0; r < ROWS; r++) {
        const level = this.cellLevel(c, r);
        if (level > 0) this.drawGlyph(c.chars[r]!, level, c.x, r * CONFIG.rowPitch + 1);
      }
    }
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(330, -30, 0, 330, -30, 220);
    g.addColorStop(0, 'rgba(40,160,70,0.14)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, FLOOR_Y);
    ctx.globalCompositeOperation = 'source-over';
    this.drawFloor(now);
    ctx.drawImage(this.scanlines, 0, 0);

    target.save();
    target.imageSmoothingEnabled = false;
    target.drawImage(this.canvas, 0, 0, W * 3, H * 3);
    target.restore();
  }
}
