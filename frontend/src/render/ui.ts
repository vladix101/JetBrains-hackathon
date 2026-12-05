// Pixel-arcade drawing helpers, following the character select design (temp-assets/).

import QRCode from 'qrcode';

export const WIDTH = 1920;
export const HEIGHT = 1080;
export const FLOOR_Y = 900;

export const COLOR = {
  text: '#f2f4ff',
  muted: '#8a94b0',
  good: '#4ee08f',
  bad: '#ff4f5e',
  warn: '#ffd23e',
  p1: '#e8323c',
  p2: '#2f6bff',
  frame: '#3d4a6b',
  fill: '#0e1220',
  empty: '#1b2133',
  shadow: '#000088',
};

export const slotColor = (slot: 1 | 2) => (slot === 1 ? COLOR.p1 : COLOR.p2);

const BODY = '"JetBrains Mono", monospace';

export interface TextOptions {
  size: number;
  color?: string;
  align?: CanvasTextAlign;
  weight?: 400 | 700 | 800;
  /**
   * The color font of the design; its colors are built in, so `color` has no effect.
   * `reversed` runs its gradient from orange at the top to white at the bottom.
   */
  title?: boolean | 'reversed';
  /** Black outline and blue drop shadow, as in the design. */
  outline?: boolean;
  maxWidth?: number;
}

export function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, o: TextOptions): void {
  const { size, color = COLOR.text, align = 'center', weight = 800, title = false, outline = !title } = o;
  const family = title === 'reversed' ? 'ArcadeTitleReversed' : 'ArcadeTitle';
  ctx.font = title ? `${size}px ${family}, ${BODY}` : `${weight} ${size}px ${BODY}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (outline) {
    const offset = Math.max(2, Math.round(size / 14));
    ctx.fillStyle = COLOR.shadow;
    ctx.fillText(value, x + offset, y + offset, o.maxWidth);
    ctx.strokeStyle = '#000';
    ctx.lineWidth = Math.max(4, Math.round(size / 8));
    ctx.lineJoin = 'miter';
    ctx.miterLimit = 2;
    ctx.strokeText(value, x, y, o.maxWidth);
  }
  ctx.fillStyle = color;
  ctx.fillText(value, x, y, o.maxWidth);
}

/** Greedy word wrap; draws centred lines and returns the y below the last one. */
export function paragraph(
  ctx: CanvasRenderingContext2D, value: string, x: number, y: number, width: number, o: TextOptions,
): number {
  ctx.font = `${o.weight ?? 800} ${o.size}px ${BODY}`;
  const lines: string[] = [];
  let line = '';
  for (const word of value.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  const height = o.size * 1.4;
  lines.forEach((l, i) => text(ctx, l, x, y + i * height, o));
  return y + lines.length * height;
}

export function panel(
  ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number,
  border: string = COLOR.frame, fill = 'rgba(14,18,32,0.92)',
): void {
  ctx.fillStyle = '#000';
  ctx.fillRect(x - 4, y - 4, w + 8, h + 8);
  ctx.fillStyle = border;
  ctx.fillRect(x, y, w, h);
  ctx.clearRect(x + 6, y + 6, w - 12, h - 12);
  ctx.fillStyle = fill;
  ctx.fillRect(x + 6, y + 6, w - 12, h - 12);
}

/** A filled block with a lighter top and darker bottom edge. */
export function bevel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  const edge = Math.max(2, Math.round(h / 10));
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(x, y, w, edge);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(x, y + h - edge * 1.5, w, edge * 1.5);
}

export function dim(ctx: CanvasRenderingContext2D, alpha: number): void {
  ctx.fillStyle = `rgba(5,7,12,${alpha})`;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
}

const qrCache = new Map<string, HTMLCanvasElement>();
const QUIET_ZONE = 4;

function qrCanvas(content: string, size: number): HTMLCanvasElement {
  const key = `${size}:${content}`;
  let canvas = qrCache.get(key);
  if (canvas) return canvas;
  const { modules } = QRCode.create(content, { errorCorrectionLevel: 'M' });
  const cell = Math.floor(size / (modules.size + QUIET_ZONE * 2));
  canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#000';
  const start = Math.floor((size - cell * modules.size) / 2);
  for (let row = 0; row < modules.size; row++) {
    for (let col = 0; col < modules.size; col++) {
      if (modules.get(row, col)) ctx.fillRect(start + col * cell, start + row * cell, cell, cell);
    }
  }
  qrCache.set(key, canvas);
  return canvas;
}

/** High contrast, quiet zone included, whole pixels per module. */
export function qr(ctx: CanvasRenderingContext2D, content: string, x: number, y: number, size: number): void {
  ctx.drawImage(qrCanvas(content, size), x, y);
}

export function secondsLeft(untilEpochMs: number): number {
  return Math.max(0, Math.ceil((untilEpochMs - Date.now()) / 1000));
}
