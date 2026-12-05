// Loading screen (Phaser 3, 1920x1080, pixel-art arcade style, same look as CharacterSelectScene).
// Black background with a pixel-banded radial glow, and only the central elements: "LOADING..." headline, "Tip of the Day" panel
// and the loading bar. No game title/branding here (that is on the QR/start screen), no official logos.
//
// - Mock loading bar: loops through fake "indexing" phases forever. It only completes when finish() is called.
// - Tips: shows ONE tip at a time from tips.ts, rotates every `tipInterval` ms. Transition is styled like a
//   VCS diff: the old tip is struck through on a red "deleted" line, then the new tip is typed in on a green
//   "added" line that fades back to normal in pixel steps.
// Needs game config `pixelArt: true` (see main.ts). All animation is stepped (timer ticks), no smooth tweens.
//
// Driving it:
//   - scene.finish()            fill the bar, show READY, emit 'loaded' (e.g. when the match is ready)
//   - scene.nextTips()          show the next tip now
// Events (scene.events): 'loaded'
import Phaser from 'phaser';
import { FONT_BODY, FONT_TITLE, TEXT_SHADOW } from './fonts';
import { BLACK, P, bevelBlock, pixelEllipse, pixelFrame, scanlines } from './pixelui';
import { TIPS } from './tips';

export interface LoadingSceneData {
  /** Tip list, defaults to TIPS from tips.ts. */
  tips?: string[];
  /** ms between tip rotations (default TIP_INTERVAL_MS). */
  tipInterval?: number;
  /** Dev keys: F = finish, N = next tip (default true). */
  keyboard?: boolean;
}

const W = 1920;
const H = 1080;
const CX = W / 2;

// Tip panel ("Tip of the Day" dialog)
const PANEL = { x: CX - 760, y: 316, w: 1520, h: 432 };
const PANEL_HEADER_H = 84;
const ROW_H = PANEL.h - PANEL_HEADER_H - 40;
const ROW_TEXT_X = PANEL.x + 200;
const TIP_SIZE = 44;
/** How long one tip stays on screen before it is replaced (ms). Tune here. */
export const TIP_INTERVAL_MS = 10000;
const ROW_WRAP = PANEL.x + PANEL.w - 48 - ROW_TEXT_X;

// Loading bar
const BAR = { x: CX - 600, y: 856, w: 1200, h: 64 };
const SEGMENTS = 36;
const SEG_W = 28;
const SEG_GAP = 4;

const COL = {
  bg: 0x000000,
  line: 0x232b42,
  border: 0x3d4a6b,
  text: '#f2f4ff',
  muted: '#8a94b0',
  dim: '#5b6585',
  yellow: '#ffd23f',
  added: 0x1d5c3a,
  addedMark: 0x4ee08f,
  removed: 0x6b1f2a,
  removedMark: 0xff4f5e,
};

/** Fake indexing phases. Color = fighter accent from characters.ts. Pure jokes, no product claims. */
const PHASES: { label: string; color: number; files: string[] }[] = [
  { label: 'INDEXING FIGHTERS', color: 0x21d789, files: ['src/fighters/pycharm.py', 'src/fighters/intellij.kt', 'src/fighters/webstorm.ts', 'src/fighters/clion.cpp'] },
  { label: 'WARMING UP THE JVM', color: 0xfe315d, files: ['jvm/heap.bin', 'jvm/jit-cache', 'build/gradle.lock', 'jvm/coffee.class'] },
  { label: 'RESOLVING MERGE CONFLICTS', color: 0xffd23f, files: ['<<<<<<< HEAD', '=======', '>>>>>>> main', 'arena.ts (both modified)'] },
  { label: 'INSTALLING NODE_MODULES', color: 0x07c3f2, files: ['node_modules/left-pad', 'node_modules/is-even', 'node_modules/is-odd', 'node_modules/.cache'] },
  { label: 'COMPILING TEMPLATES', color: 0x8fb8de, files: ['arena.cpp', 'combo.hpp', 'templates.hpp (still going)', 'a.out'] },
];

/** Body text style, same as the character select screen: pixel font, black outline + blue drop shadow. */
function bodyStyle(size: number, color: string, outline = true): Phaser.Types.GameObjects.Text.TextStyle {
  const sh = Math.max(2, Math.round(size / 10));
  return {
    fontFamily: FONT_BODY,
    fontSize: `${size}px`,
    color,
    stroke: '#000000',
    strokeThickness: outline ? Math.max(4, Math.round(size / 6)) : 0,
    shadow: { offsetX: sh, offsetY: sh, color: TEXT_SHADOW, blur: 0, stroke: outline, fill: true },
  };
}

/** Draws a tiny pixel icon from rows of characters ('.' = empty, others = palette key). */
function pixelIcon(g: Phaser.GameObjects.Graphics, x: number, y: number, rows: string[], pal: Record<string, number>, px = P): void {
  rows.forEach((row, r) => {
    [...row].forEach((ch, c) => {
      const col = pal[ch];
      if (col !== undefined) g.fillStyle(col).fillRect(x + c * px, y + r * px, px, px);
    });
  });
}

const ICON_BULB = [
  '..kkkk..',
  '.kyyyyk.',
  'kyywyyyk',
  'kywyyyyk',
  'kyyyyyyk',
  '.kyyyyk.',
  '..kyyk..',
  '..kggk..',
  '..kggk..',
  '...kk...',
];
interface TipRow {
  y: number; // center y
  top: number; // top of the (final) text block
  lineH: number;
  bg: Phaser.GameObjects.Graphics;
  badge: Phaser.GameObjects.Text;
  text: Phaser.GameObjects.Text;
  caret: Phaser.GameObjects.Rectangle;
  lines: string[];
  timers: Phaser.Time.TimerEvent[];
}

export class LoadingScene extends Phaser.Scene {
  private tips: string[] = TIPS;
  private tipInterval = TIP_INTERVAL_MS;
  private tipStart = 0;
  private rows: TipRow[] = [];
  private rotateTimer?: Phaser.Time.TimerEvent;
  private measure!: Phaser.GameObjects.Text;

  private phase = 0;
  private progress = 0;
  private stallUntil = 0;
  private shimmer = 0;
  private finished = false;
  private barG!: Phaser.GameObjects.Graphics;
  private barLabel!: Phaser.GameObjects.Text;
  private barPct!: Phaser.GameObjects.Text;
  private barFile!: Phaser.GameObjects.Text;
  private dots = 0;
  private titleDots!: Phaser.GameObjects.Text;
  private tipCounter!: Phaser.GameObjects.Text;

  constructor() {
    super('Loading');
  }

  init(data: LoadingSceneData): void {
    this.tips = data.tips?.length ? data.tips : TIPS;
    this.tipInterval = data.tipInterval ?? TIP_INTERVAL_MS;
    this.tipStart = 0;
    this.rows = [];
    this.phase = 0;
    this.progress = 0;
    this.finished = false;
    if (data.keyboard !== false) {
      this.input.keyboard?.on('keydown-F', () => this.finish());
      this.input.keyboard?.on('keydown-N', () => this.nextTips());
    }
  }

  create(): void {
    this.cameras.main.setBackgroundColor(COL.bg);
    this.measure = this.add.text(-9999, -9999, '', bodyStyle(TIP_SIZE, COL.text)).setVisible(false);
    this.drawGlow();
    this.drawTitle();
    this.drawTipPanel();
    this.drawLoadingBar();
    scanlines(this, W, H);

    this.showTips(true);
    // Stepped timers instead of tweens: everything moves in visible pixel "ticks".
    this.time.addEvent({ delay: 90, loop: true, callback: () => this.tickProgress() });
    this.time.addEvent({ delay: 60, loop: true, callback: () => { this.shimmer++; this.renderBar(); } });
    this.time.addEvent({ delay: 140, loop: true, callback: () => this.tickFile() });
    this.time.addEvent({ delay: 400, loop: true, callback: () => this.tickDots() });
  }

  // ---------------------------------------------------------------- public API

  /** Complete the bar, show READY and emit 'loaded'. Until this is called the bar loops forever. */
  finish(): void {
    if (this.finished) return;
    this.finished = true;
    this.stallUntil = 0;
  }

  /** Show the next tip right now. */
  nextTips(): void {
    this.showTips(false);
  }

  /**
   * Background: black with a soft radial glow in the center, posterized into hard pixel bands
   * (dark blue outside -> purple inside). Pulses slowly between 3 sizes in steps.
   */
  private drawGlow(): void {
    const g = this.add.graphics();
    const BANDS = [0x05060f, 0x080a1c, 0x0c0e28, 0x110f34, 0x16113f, 0x1b1349, 0x211552, 0x26175a];
    const R = 820;
    const sizes = [1, 1.03, 1.06, 1.03];
    let step = 0;
    const draw = () => {
      g.clear();
      const k = sizes[step % sizes.length];
      BANDS.forEach((col, i) => {
        const r = Math.round((R * k * (1 - i / BANDS.length)) / P) * P;
        pixelEllipse(g, CX, H / 2, r, r, col, 1);
      });
    };
    draw();
    this.time.addEvent({ delay: 700, loop: true, callback: () => { step++; draw(); } });
  }

  /** Big "LOADING..." headline (no game branding here, that lives on the QR/start screen). */
  private drawTitle(): void {
    const t = this.add.text(CX, 220, 'LOADING', { fontFamily: FONT_TITLE, fontSize: '104px' }).setOrigin(0.5);
    this.titleDots = this.add.text(t.x + t.width / 2 + 8, t.y, '', { fontFamily: FONT_TITLE, fontSize: '104px' }).setOrigin(0, 0.5);
  }

  // ---------------------------------------------------------------- tips

  private drawTipPanel(): void {
    const g = this.add.graphics();
    pixelFrame(g, PANEL.x, PANEL.y, PANEL.w, PANEL.h, { border: COL.border, fill: 0x0e1220 });
    const hy = PANEL.y + PANEL_HEADER_H / 2 + 4;
    pixelIcon(g, PANEL.x + 40, hy - 20, ICON_BULB, { k: BLACK, y: 0xffd23f, g: 0x8a94b0, w: 0xffffff });
    this.add.text(PANEL.x + 92, hy, 'TIP OF THE DAY', bodyStyle(34, COL.yellow)).setOrigin(0, 0.5);
    this.tipCounter = this.add.text(PANEL.x + PANEL.w - 40, hy, '', bodyStyle(24, COL.muted)).setOrigin(1, 0.5);
    g.fillStyle(BLACK).fillRect(PANEL.x + 3 * P, PANEL.y + PANEL_HEADER_H, PANEL.w - 6 * P, P);
    g.fillStyle(COL.line).fillRect(PANEL.x + 3 * P, PANEL.y + PANEL_HEADER_H + P, PANEL.w - 6 * P, P);

    for (let i = 0; i < 1; i++) {
      const y = PANEL.y + PANEL_HEADER_H + 20 + ROW_H / 2;
      const row: TipRow = {
        y,
        top: y,
        lineH: 40,
        bg: this.add.graphics(),
        badge: this.add.text(PANEL.x + 110, y, '', bodyStyle(48, COL.text)).setOrigin(0.5),
        text: this.add.text(ROW_TEXT_X, y, '', { ...bodyStyle(TIP_SIZE, COL.text), lineSpacing: 16 }),
        caret: this.add.rectangle(0, 0, 28, 46, 0xf2f4ff).setOrigin(0, 0.5).setVisible(false),
        lines: [],
        timers: [],
      };
      this.rows.push(row);
    }
  }

  /** Show the next tip (one at a time) and run the transition. */
  private showTips(first: boolean): void {
    this.rotateTimer?.remove();
    const n = this.tips.length;
    const tipIdx = this.tipStart;
    this.tipStart = (this.tipStart + 1) % n;
    this.swapRow(this.rows[0], tipIdx, first ? 150 : 0);
    this.rotateTimer = this.time.delayedCall(this.tipInterval, () => this.showTips(false));
  }

  private clearRowTimers(row: TipRow): void {
    row.timers.forEach((t) => t.remove());
    row.timers = [];
  }

  private swapRow(row: TipRow, tipIdx: number, delay: number): void {
    this.clearRowTimers(row);
    row.timers.push(this.time.delayedCall(delay, () => {
      if (!row.lines.length) {
        this.typeRow(row, tipIdx);
        return;
      }
      // 1) "deleted line": red background, strike-through wipes left to right in 8 steps
      const steps = 8;
      let step = 0;
      row.badge.setColor('#ff9aa5');
      row.timers.push(this.time.addEvent({
        delay: 45,
        repeat: steps - 1,
        callback: () => {
          step++;
          this.drawRowBg(row, COL.removed, COL.removedMark, 1);
          this.drawStrike(row, step / steps);
          if (step === steps) row.timers.push(this.time.delayedCall(160, () => this.typeRow(row, tipIdx)));
        },
      }));
    }));
  }

  /** 2) "added line": green background, text typed in with a block caret, then the green fades in pixel steps. */
  private typeRow(row: TipRow, tipIdx: number): void {
    const full = this.tips[tipIdx];
    // Pre-wrap the full tip once, so the partial text never re-wraps while typing.
    row.text.setText(full).setWordWrapWidth(ROW_WRAP, true);
    row.lines = row.text.getWrappedText(full).map((l) => l.trimEnd());
    const target = row.lines.join('\n');
    row.text.setWordWrapWidth(null).setText(target);
    row.lineH = row.text.height / row.lines.length;
    row.top = Math.round(row.y - row.text.height / 2);
    row.text.setY(row.top).setText('');
    row.badge.setText(`#${tipIdx + 1}`).setColor(COL.yellow);
    this.tipCounter.setText(`${tipIdx + 1} / ${this.tips.length}`);
    this.drawRowBg(row, COL.added, COL.addedMark, 1);
    row.caret.setVisible(true);

    let shown = 0;
    const perTick = 3;
    const ticks = Math.ceil(target.length / perTick);
    row.timers.push(this.time.addEvent({
      delay: 30,
      repeat: ticks - 1,
      callback: () => {
        shown = Math.min(target.length, shown + perTick);
        const part = target.slice(0, shown);
        row.text.setText(part);
        this.placeCaret(row, part);
        if (shown >= target.length) this.settleRow(row);
      },
    }));
  }

  private settleRow(row: TipRow): void {
    let blinks = 0;
    row.timers.push(this.time.addEvent({
      delay: 160,
      repeat: 5,
      callback: () => {
        blinks++;
        row.caret.setVisible(blinks % 2 === 0 && blinks < 6);
        // green "added" highlight fades out in 4 hard steps, gutter marker stays (like a VCS change marker)
        const alpha = [1, 0.7, 0.45, 0.25, 0.1, 0][blinks - 1] ?? 0;
        this.drawRowBg(row, COL.added, COL.addedMark, alpha);
      },
    }));
  }

  private placeCaret(row: TipRow, part: string): void {
    const lines = part.split('\n');
    const last = lines[lines.length - 1];
    this.measure.setText(last || ' ');
    const w = last ? this.measure.width - 4 : 0;
    row.caret.setPosition(ROW_TEXT_X + w + 4, Math.round(row.top + row.lineH * (lines.length - 0.5) - 2));
  }

  private drawRowBg(row: TipRow, fill: number, mark: number, alpha: number): void {
    const x = PANEL.x + 3 * P;
    const w = PANEL.w - 6 * P;
    const top = row.y - ROW_H / 2 + P;
    row.bg.clear();
    if (alpha > 0) row.bg.fillStyle(fill, alpha).fillRect(x, top, w, ROW_H - 2 * P);
    row.bg.fillStyle(mark, alpha > 0 ? 1 : 0.55).fillRect(x, top, 2 * P, ROW_H - 2 * P); // change marker
  }

  private drawStrike(row: TipRow, frac: number): void {
    row.lines.forEach((l, i) => {
      this.measure.setText(l);
      const w = Math.round((this.measure.width * frac) / P) * P;
      const y = Math.round((row.top + row.lineH * (i + 0.5)) / P) * P;
      row.bg.fillStyle(BLACK).fillRect(ROW_TEXT_X - P, y - P, w + 2 * P, 3 * P);
      row.bg.fillStyle(COL.removedMark).fillRect(ROW_TEXT_X, y, w, P);
    });
  }

  // ---------------------------------------------------------------- loading bar

  private drawLoadingBar(): void {
    const g = this.add.graphics();
    pixelFrame(g, BAR.x, BAR.y, BAR.w, BAR.h, { border: COL.border, fill: BLACK });
    this.barLabel = this.add.text(BAR.x, BAR.y - 30, '', bodyStyle(30, COL.text)).setOrigin(0, 0.5);
    this.barPct = this.add.text(BAR.x + BAR.w, BAR.y - 30, '0%', bodyStyle(30, COL.text)).setOrigin(1, 0.5);
    this.barFile = this.add.text(BAR.x, BAR.y + BAR.h + 24, '', bodyStyle(18, COL.dim, false)).setOrigin(0, 0.5);
    this.barG = this.add.graphics();
    this.renderBar();
  }

  private tickProgress(): void {
    const now = this.time.now;
    if (this.finished) {
      if (this.progress < 100) {
        this.progress = Math.min(100, this.progress + 6);
        if (this.progress === 100) {
          this.barLabel.setText('READY!').setColor('#4ee08f');
          this.events.emit('loaded');
        }
      }
      this.renderBar();
      return;
    }
    if (now < this.stallUntil) return;
    if (this.progress >= 100) {
      // phase done: next fake phase, start over (never really finishes)
      this.phase = (this.phase + 1) % PHASES.length;
      this.progress = 0;
      this.stallUntil = now + 250;
    } else if (this.progress >= 97 && Math.random() < 0.5) {
      this.stallUntil = now + 900; // the classic "stuck at 99%"
      this.progress = Math.min(99, this.progress + 1);
    } else {
      this.progress = Math.min(100, this.progress + Math.random() * 2.4);
      if (Math.random() < 0.03) this.stallUntil = now + 500 + Math.random() * 900;
    }
    this.renderBar();
  }

  private renderBar(): void {
    if (!this.barG) return;
    const ph = PHASES[this.phase];
    const color = this.finished && this.progress >= 100 ? 0x4ee08f : ph.color;
    const filled = Math.floor((this.progress / 100) * SEGMENTS);
    const g = this.barG.clear();
    const x0 = BAR.x + (BAR.w - SEGMENTS * (SEG_W + SEG_GAP) + SEG_GAP) / 2;
    const y0 = BAR.y + 4 * P;
    const h = BAR.h - 8 * P;
    const shine = filled > 0 ? this.shimmer % (filled + 6) : -1;
    for (let i = 0; i < SEGMENTS; i++) {
      const x = x0 + i * (SEG_W + SEG_GAP);
      if (i < filled) {
        bevelBlock(g, x, y0, SEG_W, h, i === shine ? Phaser.Display.Color.IntegerToColor(color).lighten(30).color : color);
      } else if (i === filled && !this.finished && Math.floor(this.shimmer / 4) % 2 === 0) {
        g.fillStyle(color, 0.35).fillRect(x, y0, SEG_W, h); // blinking leading segment
      } else {
        g.fillStyle(0x1b2133).fillRect(x, y0, SEG_W, h);
      }
    }
    if (!this.finished || this.progress < 100) {
      this.barLabel.setText(`${ph.label}${'.'.repeat(this.dots)}`).setColor(COL.text);
    }
    this.barPct.setText(`${Math.floor(this.progress)}%`);

  }

  private tickFile(): void {
    if (this.finished) {
      this.barFile.setText('');
      return;
    }
    const files = PHASES[this.phase].files;
    this.barFile.setText(files[Math.floor(Math.random() * files.length)]);
  }

  private tickDots(): void {
    this.dots = (this.dots + 1) % 4;
    this.titleDots.setText('.'.repeat(this.dots));
  }
}
