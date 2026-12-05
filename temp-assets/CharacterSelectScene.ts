// Character select screen (Phaser 3, 1920x1080, pixel-art arcade style).
// Layout: stat bars on the LEFT, strengths/weaknesses on the RIGHT, spotlighted fighter in the
// CENTER with the other fighters shrunk and greyed out next to it (carousel), READY button at the bottom.
// Needs game config `pixelArt: true` (nearest-neighbour scaling, see main.ts).
//
// Driving it:
//   - keyboard (fallback / dev): Left/Right or A/D = rotate, Enter/Space = ready
//   - from the network layer: scene.prev(), scene.next(), scene.confirm(), scene.setOpponentReady(true)
// Events (scene.events): 'selection-changed' (CharacterDef), 'ready' (CharacterDef), 'both-ready' (CharacterDef)
import Phaser from 'phaser';
import { CHARACTERS, STAT_LABELS, STAT_MAX, type CharacterDef } from './characters';
import { FONT_BODY, FONT_TITLE, TEXT_SHADOW } from './fonts';
import { ensurePlaceholderTextures, placeholderKey, PLACEHOLDER_SCALE } from './placeholders';
import {
  BLACK, P, bevelBlock, notchedRect, pixelArrow, pixelCone, pixelEllipse, pixelFrame, pixelateTexture, scanlines,
} from './pixelui';

export interface CharacterSelectData {
  player?: 'P1' | 'P2';
  /** Tag shown next to the player badge (from the start screen copy). */
  playerTag?: string;
  initialIndex?: number;
  /** Enable keyboard controls (default true). */
  keyboard?: boolean;
}

const W = 1920;
const H = 1080;
const CENTER_X = W / 2;
const FEET_Y = 800; // feet of the spotlighted fighter
const PANEL_W = 500;
const PANEL_H = 600;
const PANEL_Y = 200;
const COL = {
  bg: 0x07090f,
  panelBorder: 0x3d4a6b,
  emptyBlock: 0x1b2133,
  text: '#f2f4ff',
  muted: '#8a94b0',
  good: '#4ee08f',
  bad: '#ff4f5e',
  p1: 0xe8323c, // arcade convention: 1P red, 2P blue
  p2: 0x2f6bff,
};

// Carousel slots by offset from the selected index. Scales keep the pixel grid whole (5 px / 2 px per sprite pixel).
const SLOT = {
  center: { dx: 0, y: FEET_Y, scale: 1.25, alpha: 1 },
  side: { dx: 300, y: FEET_Y - 80, scale: 0.5, alpha: 1 },
  far: { dx: 480, y: FEET_Y - 80, scale: 0.25, alpha: 0 },
};
const SIDE_TINT = 0x3a4152; // greyed-out "in the shadow" look

/** Body text style: pixel font, colored, black outline + blue drop shadow like the title font. */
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

export class CharacterSelectScene extends Phaser.Scene {
  private roster: CharacterDef[] = CHARACTERS;
  private index = 0;
  private player: 'P1' | 'P2' = 'P1';
  private playerTag = '';
  private isReady = false;
  private opponentReady = false;

  private fighters: Phaser.GameObjects.Image[] = [];
  private spot!: Phaser.GameObjects.Graphics;
  private statsPanel!: Phaser.GameObjects.Container;
  private infoPanel!: Phaser.GameObjects.Container;
  private nameText!: Phaser.GameObjects.Text;
  private subText!: Phaser.GameObjects.Text;
  private opponentText!: Phaser.GameObjects.Text;
  private arrows: Phaser.GameObjects.Graphics[] = [];
  private readyBg!: Phaser.GameObjects.Graphics;
  private readyLabel!: Phaser.GameObjects.Text;
  private blinkOn = true;
  private bobUp = false;

  constructor() {
    super('CharacterSelect');
  }

  init(data: CharacterSelectData): void {
    this.player = data.player ?? 'P1';
    this.playerTag = data.playerTag ?? (this.player === 'P1' ? 'WORKS ON MY MACHINE' : 'NOT ON MINE');
    this.index = Phaser.Math.Clamp(data.initialIndex ?? 0, 0, this.roster.length - 1);
    this.isReady = false;
    this.opponentReady = false;
    this.fighters = [];
    this.arrows = [];
    if (data.keyboard ?? true) {
      this.events.once(Phaser.Scenes.Events.CREATE, () => this.bindKeyboard());
    }
  }

  preload(): void {
    this.load.image('arena-bg', 'assets/arena/arena-bg.png');
    for (const c of this.roster) {
      if (c.spriteKey) this.load.image(c.spriteKey, `assets/characters/${c.spriteKey}.png`);
    }
  }

  create(): void {
    ensurePlaceholderTextures(this, this.roster);

    // Background: arena art pixelated x4 and darkened so the spotlight pops.
    pixelateTexture(this, 'arena-bg', 'arena-bg-px', 4);
    this.add.image(0, 0, 'arena-bg-px').setOrigin(0, 0).setScale(4);
    this.add.rectangle(0, 0, W, H, COL.bg, 0.74).setOrigin(0, 0);

    this.createHeader();
    this.spot = this.add.graphics();
    this.createCarousel();
    this.statsPanel = this.add.container(64, PANEL_Y);
    this.infoPanel = this.add.container(W - 64 - PANEL_W, PANEL_Y);
    this.createNamePlate();
    this.createReadyButton();
    scanlines(this, W, H);

    // Arcade-style stepped animation (no smooth tweens, so the pixel grid stays intact).
    this.time.addEvent({ delay: 420, loop: true, callback: () => this.tick() });

    this.refresh(false);
  }

  // ---------- public API (call from the network/controller layer) ----------

  next(): void {
    this.select(this.index + 1, 1);
  }

  prev(): void {
    this.select(this.index - 1, -1);
  }

  select(i: number, dir: -1 | 0 | 1 = 0): void {
    if (this.isReady) return; // locked after READY
    const n = this.roster.length;
    this.index = ((i % n) + n) % n;
    this.refresh(true);
    if (dir !== 0) this.kickArrow(dir);
    this.events.emit('selection-changed', this.current);
  }

  confirm(): void {
    if (this.isReady) return;
    this.isReady = true;
    this.flash(this.fighters[this.index]);
    this.drawReadyButton();
    this.events.emit('ready', this.current);
    this.checkBothReady();
  }

  setOpponentReady(ready: boolean): void {
    this.opponentReady = ready;
    this.updateOpponentText();
    this.drawReadyButton();
    this.checkBothReady();
  }

  get current(): CharacterDef {
    return this.roster[this.index];
  }

  // ---------- building blocks ----------

  private get opponent(): 'P1' | 'P2' {
    return this.player === 'P1' ? 'P2' : 'P1';
  }

  private createHeader(): void {
    // Title uses the color font: its colors are baked into the glyphs, so no fill/stroke here.
    this.add.text(CENTER_X, 76, 'SELECT YOUR IDE', { fontFamily: FONT_TITLE, fontSize: '56px' }).setOrigin(0.5);

    const badge = this.add.graphics();
    bevelBlock(badge, 64, 44, 96, 64, this.player === 'P1' ? COL.p1 : COL.p2);
    this.add.text(112, 78, this.player === 'P1' ? '1P' : '2P', bodyStyle(32, '#ffffff')).setOrigin(0.5);
    this.add.text(180, 78, this.playerTag, bodyStyle(16, COL.muted)).setOrigin(0, 0.5);

    this.opponentText = this.add.text(W - 64, 78, '', bodyStyle(18, COL.muted)).setOrigin(1, 0.5);
    this.updateOpponentText();
  }

  private updateOpponentText(): void {
    this.opponentText.setText(this.opponentReady ? `${this.opponent} READY!` : `${this.opponent} IS CHOOSING...`);
    this.opponentText.setColor(this.opponentReady ? COL.good : COL.muted);
  }

  private createCarousel(): void {
    for (const c of this.roster) {
      const key = c.spriteKey ?? placeholderKey(c);
      const img = this.add.image(CENTER_X, FEET_Y, key).setOrigin(0.5, 1);
      img.setData('base', c.spriteKey ? 1 : PLACEHOLDER_SCALE);
      this.fighters.push(img);
    }
  }

  /** Stepped spotlight cone from above + glowing floor ellipse in the fighter's color. */
  private drawSpotlight(color: number): void {
    const g = this.spot.clear();
    pixelCone(g, CENTER_X, 0, FEET_Y, 72, 300, 0xffffff, 0.035);
    pixelCone(g, CENTER_X, 0, FEET_Y, 56, 248, 0xffffff, 0.045);
    pixelCone(g, CENTER_X, 0, FEET_Y, 40, 196, 0xffffff, 0.055);
    pixelEllipse(g, CENTER_X, FEET_Y, 300, 40, color, 0.22);
    pixelEllipse(g, CENTER_X, FEET_Y, 216, 28, color, 0.35);
    pixelEllipse(g, CENTER_X, FEET_Y, 136, 16, 0xffffff, 0.25);
  }

  private createNamePlate(): void {
    this.nameText = this.add.text(CENTER_X, 872, '', bodyStyle(44, COL.text)).setOrigin(0.5);
    this.subText = this.add.text(CENTER_X, 930, '', bodyStyle(18, COL.muted)).setOrigin(0.5);

    for (const dir of [-1, 1] as const) {
      const g = this.add.graphics({ x: CENTER_X + dir * 360, y: 872 });
      pixelArrow(g, 0, 0, dir, 40, 0xffffff);
      g.setInteractive(new Phaser.Geom.Rectangle(-48, -48, 96, 96), Phaser.Geom.Rectangle.Contains);
      g.on('pointerdown', () => (dir < 0 ? this.prev() : this.next()));
      g.setData('homeX', g.x);
      this.arrows.push(g);
    }
  }

  private kickArrow(dir: -1 | 1): void {
    const g = this.arrows[dir < 0 ? 0 : 1];
    g.x = g.getData('homeX') + dir * 16;
    this.time.delayedCall(120, () => (g.x = g.getData('homeX')));
  }

  private createReadyButton(): void {
    this.readyBg = this.add.graphics({ x: CENTER_X, y: 1004 });
    this.readyLabel = this.add.text(CENTER_X, 1004, '', bodyStyle(44, '#ffffff')).setOrigin(0.5);
    const zone = this.add.zone(CENTER_X, 1004, 560, 104).setInteractive({ useHandCursor: true });
    zone.on('pointerdown', () => this.confirm());
  }

  private drawReadyButton(): void {
    const c = this.current;
    const w = 560;
    const h = 104;
    const g = this.readyBg.clear();
    if (!this.isReady) {
      notchedRect(g, -w / 2 + 2 * P, -h / 2 + 2 * P, w, h, BLACK); // hard drop shadow
      bevelBlock(g, -w / 2, -h / 2, w, h, c.color);
      this.readyLabel.setText('READY!').setStyle(bodyStyle(44, '#ffffff')).setVisible(this.blinkOn);
    } else {
      pixelFrame(g, -w / 2, -h / 2, w, h, { border: c.color, fill: 0x0e1220 });
      const label = this.opponentReady ? "LET'S FIGHT!" : `WAITING FOR ${this.opponent}...`;
      this.readyLabel.setText(label).setStyle(bodyStyle(this.opponentReady ? 36 : 24, c.colorCss)).setVisible(true);
    }
  }

  private buildStatsPanel(c: CharacterDef): void {
    const p = this.statsPanel.removeAll(true);
    const g = this.add.graphics();
    pixelFrame(g, 0, 0, PANEL_W, PANEL_H, { border: COL.panelBorder, fillAlpha: 0.92 });
    p.add(g);
    p.add(this.add.text(36, 36, 'STATS', bodyStyle(24, COL.muted)));
    const bars = this.add.graphics();
    STAT_LABELS.forEach((s, row) => {
      const y = 100 + row * 120;
      p.add(this.add.text(36, y, s.label, bodyStyle(28, COL.text)));
      p.add(this.add.text(PANEL_W - 36, y + 8, s.hint, bodyStyle(14, COL.muted, false)).setOrigin(1, 0));
      const value = Phaser.Math.Clamp(c.stats[s.key], 0, STAT_MAX);
      for (let i = 0; i < STAT_MAX; i++) {
        const x = 36 + i * 88;
        if (i < value) {
          bevelBlock(bars, x, y + 44, 80, 44, c.color);
        } else {
          bars.fillStyle(BLACK).fillRect(x, y + 44, 80, 44);
          bars.fillStyle(COL.emptyBlock).fillRect(x + P, y + 44 + P, 80 - 2 * P, 44 - 2 * P);
        }
      }
    });
    p.add(bars);
  }

  private buildInfoPanel(c: CharacterDef): void {
    const p = this.infoPanel.removeAll(true);
    const g = this.add.graphics();
    pixelFrame(g, 0, 0, PANEL_W, PANEL_H, { border: COL.panelBorder, fillAlpha: 0.92 });
    p.add(g);
    let y = 36;
    const add = (text: string, size: number, color: string, gap: number, outline = true) => {
      const t = this.add.text(36, y, text.toUpperCase(), {
        ...bodyStyle(size, color, outline),
        wordWrap: { width: PANEL_W - 72, useAdvancedWrap: true },
        lineSpacing: Math.round(size / 2),
      });
      p.add(t);
      y += t.height + gap;
    };
    add('STRENGTHS', 26, COL.good, 16);
    c.strengths.forEach((s) => add(`+ ${s}`, 18, COL.text, 12));
    y += 20;
    add('WEAKNESSES', 26, COL.bad, 16);
    c.weaknesses.forEach((s) => add(`- ${s}`, 18, COL.text, 12));
    y += 20;
    add('ULTIMATE', 18, COL.muted, 12);
    add(c.ultimate.name, 22, c.colorCss, 12);
    add(c.ultimate.description, 14, COL.muted, 0, false);
  }

  private refresh(changed: boolean): void {
    const c = this.current;
    const n = this.roster.length;
    this.fighters.forEach((img, i) => {
      let off = (i - this.index + n) % n;
      if (off > n / 2) off -= n; // -1 = left neighbour, +1 = right neighbour
      const slot = off === 0 ? SLOT.center : Math.abs(off) === 1 ? SLOT.side : SLOT.far;
      img.setDepth(off === 0 ? 10 : 5 - Math.abs(off));
      img.setPosition(CENTER_X + Math.sign(off) * slot.dx, slot.y);
      img.setScale(slot.scale * img.getData('base')).setAlpha(slot.alpha);
      if (off === 0) img.clearTint();
      else img.setTint(SIDE_TINT);
    });
    if (changed) this.flash(this.fighters[this.index]);

    this.drawSpotlight(c.color);
    this.nameText.setText(c.name.toUpperCase()).setColor(c.colorCss);
    this.subText.setText(`${c.title} / ${c.language}`.toUpperCase());
    this.buildStatsPanel(c);
    this.buildInfoPanel(c);
    this.drawReadyButton();
  }

  /** Short white flash, like an arcade "selected" hit. */
  private flash(img: Phaser.GameObjects.Image): void {
    img.setTintFill(0xffffff);
    this.time.delayedCall(70, () => {
      if (img === this.fighters[this.index]) img.clearTint();
    });
  }

  /** Stepped idle: hero bobs one sprite pixel, READY text blinks. */
  private tick(): void {
    this.bobUp = !this.bobUp;
    this.fighters[this.index].y = FEET_Y - (this.bobUp ? 5 : 0);
    if (!this.isReady) {
      this.blinkOn = !this.blinkOn;
      this.readyLabel.setVisible(this.blinkOn);
    }
  }

  private checkBothReady(): void {
    if (this.isReady && this.opponentReady) this.events.emit('both-ready', this.current);
  }

  private bindKeyboard(): void {
    const kb = this.input.keyboard;
    if (!kb) return;
    kb.on('keydown-LEFT', () => this.prev());
    kb.on('keydown-A', () => this.prev());
    kb.on('keydown-RIGHT', () => this.next());
    kb.on('keydown-D', () => this.next());
    kb.on('keydown-ENTER', () => this.confirm());
    kb.on('keydown-SPACE', () => this.confirm());
  }
}
