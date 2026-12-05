// Pixel art of the fight controller, after artifacts/controller.html (8.3). Each control
// is a small canvas drawn on the design's 400x185 pixel grid; theme.css scales it up.
// The one place in the phone's TypeScript that holds colors.

import { INPUT } from '@merge-conflict/shared/constants';
import { el } from '../dom';

const C = {
  line: '#0a0a0d', rim: '#5d6370', rimHi: '#8a909c', fill: 'rgba(28,30,37,.92)', fillHi: 'rgba(44,47,57,.95)',
  icon: '#e8e2d2', iconSh: '#8d8778', iconHi: '#fffaf0', off: '#6f6a5e',
  red: '#ee2a2a', redHi: '#ff7a6e', track: '#2a1517', gold: '#ffd75a', goldHi: '#fff6c8', arrow: '#6c7280',
  knob: '#9aa0ab', knobHi: '#c9ced6', knobDk: '#5f6470',
};

// '#' outline, 'o' fill, 's' shade, 'h' highlight
const FIST = [
  '...##.##.##.##...',
  '..#hh#hh#hh#hh#..',
  '..#oo#oo#oo#oo#..',
  '..#oo#oo#oo#oo#..',
  '.##oo#oo#oo#oo#..',
  '#hh#s#s##s##s#o#.',
  '#ooo########oo#..',
  '#oooooooo#ooooo#.',
  '#ooooooooo#oooo#.',
  '.#sssssooooooso#.',
  '..#ssoooooooss#..',
  '...#ooooooooo#...',
  '...#sssssssss#...',
  '....#########....',
];
const BOLT = [
  '.....######',
  '....#hhhh#.',
  '....#ooo#..',
  '...#ooo#...',
  '...#oo#....',
  '..#ooo#####',
  '..#hoooooo#',
  '.#####ooo#.',
  '....#ooo#..',
  '....#oo#...',
  '...#oo#....',
  '...#o#.....',
  '..#o#......',
  '..##.......',
];
const ARROW = {
  up: ['..#..', '.###.', '#####'],
  down: ['#####', '.###.', '..#..'],
  left: ['..#', '.##', '###', '.##', '..#'],
  right: ['#..', '##.', '###', '##.', '#..'],
};

type G = CanvasRenderingContext2D;

function layer(className: string, width: number, height: number): { canvas: HTMLCanvasElement; g: G | null } {
  const canvas = el('canvas', className);
  canvas.width = width;
  canvas.height = height;
  return { canvas, g: canvas.getContext('2d') };
}

function px(g: G, color: string, x: number, y: number, w = 1, h = 1): void {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}

function disc(g: G, cx: number, cy: number, r: number, color: string): void {
  for (let dy = -r; dy <= r; dy++) {
    const w = Math.floor(Math.sqrt(r * r - dy * dy + r * 0.6));
    px(g, color, cx - w, cy + dy, w * 2 + 1);
  }
}

/** Pixel arc, clockwise from 12 o'clock; `from` and `to` are shares of a full turn. */
function ring(g: G, cx: number, cy: number, r: number, thickness: number, color: string, from = 0, to = 1): void {
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > r + 0.4 || d < r - thickness + 0.4) continue;
      let a = Math.atan2(dx, -dy) / (2 * Math.PI);
      if (a < 0) a += 1;
      if (a >= from && a < to) px(g, color, cx + dx, cy + dy);
    }
  }
}

function bitmap(g: G, rows: string[], x: number, y: number, colors: Record<string, string>, scale: number): void {
  rows.forEach((row, j) => {
    [...row].forEach((ch, i) => {
      const color = colors[ch];
      if (color) px(g, color, x + i * scale, y + j * scale, scale, scale);
    });
  });
}

const STICK_R = 38;
const STICK_C = STICK_R + 2;
const KNOB_R = 13;

/** The joystick's disc; the arrow of every pressed direction turns gold. */
export class StickBaseArt {
  private layer = layer('pad-art pad-art--base', STICK_C * 2 + 1, STICK_C * 2 + 3);
  readonly canvas = this.layer.canvas;

  constructor() {
    this.draw(0);
  }

  draw(bits: number): void {
    const { g } = this.layer;
    if (!g) return;
    const c = STICK_C;
    const r = STICK_R;
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    disc(g, c, c + 2, r + 2, 'rgba(0,0,0,.4)');
    disc(g, c, c, r + 2, C.line);
    disc(g, c, c, r + 1, C.rim);
    disc(g, c, c, r - 1, C.fill);
    ring(g, c, c, r - 9, 1, 'rgba(255,255,255,.07)');
    const arrow = (rows: string[], x: number, y: number, bit: number) =>
      bitmap(g, rows, x, y, { '#': bits & bit ? C.gold : C.arrow }, 2);
    arrow(ARROW.up, c - 5, c - r + 4, INPUT.UP);
    arrow(ARROW.left, c - r + 4, c - 5, INPUT.LEFT);
    arrow(ARROW.right, c + r - 10, c - 5, INPUT.RIGHT);
    arrow(ARROW.down, c - 5, c + r - 10, INPUT.DOWN);
  }
}

export function knobArt(): HTMLCanvasElement {
  const c = KNOB_R + 1;
  const { canvas, g } = layer('pad-art pad-art--knob', c * 2 + 1, c * 2 + 3);
  if (!g) return canvas;
  disc(g, c, c + 2, KNOB_R + 1, 'rgba(0,0,0,.5)');
  disc(g, c, c, KNOB_R + 1, C.line);
  disc(g, c, c, KNOB_R, C.knobDk);
  disc(g, c, c - 1, KNOB_R - 1, C.knob);
  disc(g, c - 3, c - 4, KNOB_R - 7, C.knobHi);
  ring(g, c, c, KNOB_R - 4, 1, 'rgba(0,0,0,.18)');
  return canvas;
}

export type ButtonKind = 'punch' | 'ult';

const BUTTON = {
  // `size` leaves room around the button for its effect: the punch ring, the ult burst.
  punch: { r: 37, size: 97, effectMs: 220 },
  ult: { r: 27, size: 153, effectMs: 500 },
};
const TAP_MS = { punch: 90, ult: 120 };
const DENY_MS = 300;

/** PUNCH (fist) and ULT (bolt in a charge ring), with their press effects. */
export class ButtonArt {
  readonly canvas: HTMLCanvasElement;
  private g: G | null;
  private held = false;
  private pressedAt = -Infinity;
  private deniedAt = -Infinity;
  private meter = 0;
  private ready = false;
  private dirty = true;

  constructor(private kind: ButtonKind) {
    const { size } = BUTTON[kind];
    ({ canvas: this.canvas, g: this.g } = layer(`pad-art pad-art--${kind}`, size, size));
  }

  setPressed(pressed: boolean, now = performance.now()): void {
    if (pressed) this.pressedAt = now;
    this.held = pressed;
    this.dirty = true;
  }

  /** A tap on an ULT that is not charged: the button shakes. */
  deny(now = performance.now()): void {
    this.deniedAt = now;
    this.dirty = true;
  }

  setCharge(meter: number, ready: boolean): void {
    this.meter = meter;
    this.ready = ready;
    this.dirty = true;
  }

  /** Call every animation frame; it redraws only when something moves or has changed. */
  frame(now: number): void {
    const animating =
      this.ready ||
      now - this.pressedAt < BUTTON[this.kind].effectMs ||
      now - this.deniedAt < DENY_MS;
    if (!animating && !this.dirty) return;
    // One more frame after an animation ends, to clear its last picture.
    this.dirty = animating;
    this.draw(now);
  }

  private draw(now: number): void {
    const { g } = this;
    if (!g) return;
    const { r, size, effectMs } = BUTTON[this.kind];
    const centre = (size - 1) / 2;
    const since = now - this.pressedAt;
    const pressed = since < TAP_MS[this.kind] || (this.kind === 'punch' && this.held);
    const pulse = this.ready ? 0.5 + 0.5 * Math.sin(now / 180) : 0;
    const denied = now - this.deniedAt;
    const cx = centre + (denied < DENY_MS ? Math.round(Math.sin(denied / 22) * 2) : 0);
    const cy = centre + (pressed ? 1 : 0);
    g.clearRect(0, 0, size, size);

    disc(g, cx, centre + 2, r + 2, 'rgba(0,0,0,.45)');
    disc(g, cx, cy, r + 2, C.line);
    disc(g, cx, cy, r + 1, pressed ? C.rimHi : C.rim);
    disc(g, cx, cy, r - 1, pressed ? C.fillHi : C.fill);
    ring(g, cx, cy, r - 2, 1, 'rgba(255,255,255,.06)', 0.75, 1);
    ring(g, cx, cy, r - 2, 1, 'rgba(255,255,255,.06)', 0, 0.25);
    if (pulse > 0) disc(g, cx, cy, r - 3, `rgba(238,42,42,${0.12 * pulse})`);

    if (this.kind === 'punch') {
      this.icon(g, FIST, cx, cy, { '#': C.line, o: C.icon, s: C.iconSh, h: C.iconHi });
      if (since < effectMs) {
        const k = since / effectMs;
        ring(g, centre, centre, Math.round(r + 2 + k * 8), 2, `rgba(232,226,210,${0.6 * (1 - k)})`);
      }
      return;
    }

    // the charge ring, in the red of the ult bar on the big screen
    ring(g, cx, centre, r + 5, 3, C.track);
    ring(g, cx, centre, r + 5, 3, this.ready && pulse > 0.5 ? C.redHi : C.red, 0, Math.min(1, this.meter));
    ring(g, cx, centre, r + 6, 1, C.line);
    ring(g, cx, centre, r + 2, 1, C.line);
    this.icon(g, BOLT, cx, cy, this.ready
      ? { '#': C.line, o: C.gold, h: C.goldHi }
      : { '#': C.line, o: C.off, h: C.iconSh });
    if (since < effectMs) {
      const k = since / effectMs;
      for (let i = 0; i < 3; i++) {
        const alpha = (1 - k) * (0.7 - i * 0.2);
        ring(g, centre, centre, Math.round(r + 6 + k * 30 + i * 6), 2, `rgba(255,120,100,${alpha})`);
      }
    }
  }

  private icon(g: G, rows: string[], cx: number, cy: number, colors: Record<string, string>): void {
    const scale = 3;
    const x = cx - Math.round((rows[0]!.length * scale) / 2);
    const y = cy - Math.round((rows.length * scale) / 2);
    bitmap(g, rows, x, y, colors, scale);
  }
}
