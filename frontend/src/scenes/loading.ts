// Loading (7.2): "LOADING...", the tip of the day and a mock progress bar.
// Port of temp-assets/LoadingScene.ts to the canvas; same coordinates (1920x1080).
// The server decides how long it lasts.

import { LoadingProgress, READY_COLOR, SEGMENTS, tipAnimation, titleDots } from '@merge-conflict/shared/loading';
import type { LoadingPhase } from '@merge-conflict/shared/protocol';
import { COLOR, HEIGHT, text, WIDTH } from '../render/ui';
import type { Scene, SceneContext } from './scene';

const P = 4; // one "UI pixel"
const BLACK = '#0c0c16';
const CENTER_X = WIDTH / 2;
const YELLOW = '#ffd23f';

const PANEL = { x: CENTER_X - 760, y: 316, w: 1520, h: 432 };
const HEADER_H = 84;
const ROW = { y: PANEL.y + HEADER_H + 20, h: PANEL.h - HEADER_H - 40 };
const TIP_X = PANEL.x + 200;
const TIP_WIDTH = PANEL.x + PANEL.w - 48 - TIP_X;
const TIP_SIZE = 44;
const TIP_LINE_H = 68;

const BAR = { x: CENTER_X - 600, y: 856, w: 1200, h: 64 };
const SEG_W = 28;
const SEG_GAP = 4;

const GLOW = ['#05060f', '#080a1c', '#0c0e28', '#110f34', '#16113f', '#1b1349', '#211552', '#26175a'];
const GLOW_RADIUS = 820;
const GLOW_SIZES = [1, 1.03, 1.06, 1.03];

const BULB = ['..kkkk..', '.kyyyyk.', 'kyywyyyk', 'kywyyyyk', 'kyyyyyyk', '.kyyyyk.', '..kyyk..', '..kggk..', '..kggk..', '...kk...'];
const BULB_COLORS: Record<string, string> = { k: BLACK, y: YELLOW, g: '#8a94b0', w: '#ffffff' };

const snap = (v: number) => Math.round(v / P) * P;

/** Rectangle with notched corners, the pixel-art "rounded" box. */
function notched(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(x + P, y, w - 2 * P, h);
  ctx.fillRect(x, y + P, P, h - 2 * P);
  ctx.fillRect(x + w - P, y + P, P, h - 2 * P);
}

function frame(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string): void {
  notched(ctx, x, y, w, h, BLACK);
  notched(ctx, x + P, y + P, w - 2 * P, h - 2 * P, COLOR.frame);
  ctx.fillStyle = '#5a6a94';
  ctx.fillRect(x + 2 * P, y + P, w - 4 * P, P);
  ctx.fillStyle = '#2c3552';
  ctx.fillRect(x + 2 * P, y + h - 2 * P, w - 4 * P, P);
  ctx.fillStyle = BLACK;
  ctx.fillRect(x + 2 * P, y + 2 * P, w - 4 * P, h - 4 * P);
  ctx.fillStyle = fill;
  ctx.fillRect(x + 3 * P, y + 3 * P, w - 6 * P, h - 6 * P);
}

/** Black with a radial glow in hard pixel bands, pulsing in steps. */
function drawGlow(ctx: CanvasRenderingContext2D, elapsed: number): void {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const scale = GLOW_SIZES[Math.floor(elapsed / 700) % GLOW_SIZES.length]!;
  GLOW.forEach((color, i) => {
    const r = snap(GLOW_RADIUS * scale * (1 - i / GLOW.length));
    ctx.fillStyle = color;
    for (let dy = -r; dy < r; dy += P) {
      const t = (dy + P / 2) / r;
      const half = snap(r * Math.sqrt(Math.max(0, 1 - t * t)));
      ctx.fillRect(CENTER_X - half, HEIGHT / 2 + dy, half * 2, P);
    }
  });
}

export class LoadingScene implements Scene {
  private startedAt = performance.now();
  private progress: LoadingProgress;
  private lines: string[] | null = null;

  constructor(_context: SceneContext, private state: LoadingPhase) {
    this.progress = new LoadingProgress(state.minMs);
  }

  draw(ctx: CanvasRenderingContext2D, now: number): void {
    // `now` is the frame's timestamp, which can be a little older than the scene.
    const elapsed = Math.max(0, now - this.startedAt);
    this.progress.advance(elapsed);
    drawGlow(ctx, elapsed);
    this.drawTitle(ctx, elapsed);
    this.drawTip(ctx, elapsed);
    this.drawBar(ctx, elapsed);
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    for (let y = 0; y < HEIGHT; y += P) ctx.fillRect(0, y, WIDTH, P / 2);
  }

  private drawTitle(ctx: CanvasRenderingContext2D, elapsed: number): void {
    const style = { size: 104, title: true } as const;
    text(ctx, 'LOADING', CENTER_X, 220, style);
    // text() left the title font set, so the width is that of the title.
    const right = CENTER_X + ctx.measureText('LOADING').width / 2;
    text(ctx, titleDots(elapsed), right + 8, 220, { ...style, align: 'left' });
  }

  private drawTip(ctx: CanvasRenderingContext2D, elapsed: number): void {
    frame(ctx, PANEL.x, PANEL.y, PANEL.w, PANEL.h, COLOR.fill);

    const headerY = PANEL.y + HEADER_H / 2 + 4;
    BULB.forEach((row, r) => {
      [...row].forEach((key, c) => {
        const color = BULB_COLORS[key];
        if (!color) return;
        ctx.fillStyle = color;
        ctx.fillRect(PANEL.x + 40 + c * P, headerY - 20 + r * P, P, P);
      });
    });
    text(ctx, 'TIP OF THE DAY', PANEL.x + 92, headerY, { size: 34, color: YELLOW, align: 'left' });
    ctx.fillStyle = '#000';
    ctx.fillRect(PANEL.x + 3 * P, PANEL.y + HEADER_H, PANEL.w - 6 * P, P);
    ctx.fillStyle = '#232b42';
    ctx.fillRect(PANEL.x + 3 * P, PANEL.y + HEADER_H + P, PANEL.w - 6 * P, P);

    this.lines ??= this.wrap(ctx, this.state.tip.text.toUpperCase());
    const full = this.lines.join('\n');
    const { chars, highlight, caret } = tipAnimation(elapsed, full.length);

    const x = PANEL.x + 3 * P;
    ctx.fillStyle = `rgba(29,92,58,${highlight})`;
    ctx.fillRect(x, ROW.y + P, PANEL.w - 6 * P, ROW.h - 2 * P);
    ctx.fillStyle = READY_COLOR; // change marker, like in a diff
    ctx.fillRect(x, ROW.y + P, 2 * P, ROW.h - 2 * P);
    const middle = ROW.y + ROW.h / 2;
    text(ctx, '+', PANEL.x + 110, middle, { size: 48, color: YELLOW });

    const top = middle - ((this.lines.length - 1) * TIP_LINE_H) / 2;
    const typed = full.slice(0, chars).split('\n');
    typed.forEach((line, i) => text(ctx, line, TIP_X, top + i * TIP_LINE_H, { size: TIP_SIZE, align: 'left' }));
    if (caret) {
      const last = typed.length - 1;
      ctx.font = this.tipFont();
      ctx.fillStyle = COLOR.text;
      ctx.fillRect(TIP_X + ctx.measureText(typed[last]!).width + 4, top + last * TIP_LINE_H - 23, 28, 46);
    }
  }

  private tipFont(): string {
    return `800 ${TIP_SIZE}px "JetBrains Mono", monospace`;
  }

  /** Wrapped once from the full text, so typing never re-wraps. */
  private wrap(ctx: CanvasRenderingContext2D, value: string): string[] {
    ctx.font = this.tipFont();
    const lines: string[] = [];
    let line = '';
    for (const word of value.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > TIP_WIDTH) {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    lines.push(line);
    return lines;
  }

  private drawBar(ctx: CanvasRenderingContext2D, elapsed: number): void {
    const { progress } = this;
    frame(ctx, BAR.x, BAR.y, BAR.w, BAR.h, '#000');
    const label = progress.ready ? progress.label : `${progress.label}${titleDots(elapsed)}`;
    text(ctx, label, BAR.x, BAR.y - 30, { size: 30, align: 'left', color: progress.ready ? READY_COLOR : COLOR.text });
    text(ctx, `${Math.floor(progress.progress)}%`, BAR.x + BAR.w, BAR.y - 30, { size: 30, align: 'right' });
    text(ctx, progress.file, BAR.x, BAR.y + BAR.h + 24, { size: 18, color: '#5b6585', align: 'left', outline: false });

    const filled = progress.filledSegments;
    const shimmer = Math.floor(elapsed / 60);
    const shine = filled > 0 ? shimmer % (filled + 6) : -1;
    const left = BAR.x + (BAR.w - SEGMENTS * (SEG_W + SEG_GAP) + SEG_GAP) / 2;
    const y = BAR.y + 4 * P;
    const h = BAR.h - 8 * P;
    for (let i = 0; i < SEGMENTS; i++) {
      const x = left + i * (SEG_W + SEG_GAP);
      const blinking = i === filled && !progress.ready && Math.floor(shimmer / 4) % 2 === 0;
      ctx.fillStyle = i < filled || blinking ? progress.color : COLOR.empty;
      ctx.globalAlpha = blinking ? 0.35 : 1;
      ctx.fillRect(x, y, SEG_W, h);
      ctx.globalAlpha = 1;
      if (i >= filled) continue;
      ctx.fillStyle = i === shine ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0)';
      ctx.fillRect(x, y, SEG_W, h);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(x, y, SEG_W, P);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(x, y + h - P, SEG_W, P);
    }
  }
}
