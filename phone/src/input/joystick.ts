// Floating stick to input bits (8.3).

import { INPUT } from '@merge-conflict/shared/constants';
import { el } from '../dom';

export const BASE_RADIUS = 70;
const DEAD_ZONE = 0.25;
const SIDE_THRESHOLD = 0.35;
const VERTICAL_THRESHOLD = 0.5;

/** dx/dy are screen pixels from the stick origin; y grows downwards. */
export function stickToBits(dx: number, dy: number, radius: number): number {
  if (Math.hypot(dx, dy) < radius * DEAD_ZONE) return 0;
  let bits = 0;
  if (dx < -radius * SIDE_THRESHOLD) bits |= INPUT.LEFT;
  if (dx > radius * SIDE_THRESHOLD) bits |= INPUT.RIGHT;
  if (dy < -radius * VERTICAL_THRESHOLD) bits |= INPUT.UP;
  if (dy > radius * VERTICAL_THRESHOLD) bits |= INPUT.DOWN;
  return bits;
}

/** ASSUMPTION: 70 px on a 390 px short side, scaled and clamped. */
export function stickRadius(width: number, height: number): number {
  const scaled = (BASE_RADIUS * Math.min(width, height)) / 390;
  return Math.max(50, Math.min(110, scaled));
}

export class Joystick {
  /** The whole touch area (left half of the screen). */
  readonly zone = el('div', 'stick-zone');
  private base = el('div', 'stick-base');
  private knob = el('div', 'stick-knob');
  private pointerId: number | null = null;
  private originX = 0;
  private originY = 0;
  private radius = BASE_RADIUS;
  private bits = 0;

  constructor(private onChange: (bits: number) => void) {
    for (const dir of ['left', 'right', 'up', 'down']) {
      this.base.append(el('span', `stick-dir stick-dir--${dir}`));
    }
    this.base.append(this.knob);
    this.zone.append(this.base);
    this.zone.style.setProperty('--stick-radius', `${stickRadius(window.innerWidth, window.innerHeight)}px`);

    this.zone.addEventListener('pointerdown', (e) => this.down(e));
    this.zone.addEventListener('pointermove', (e) => this.move(e));
    this.zone.addEventListener('pointerup', (e) => this.up(e));
    this.zone.addEventListener('lostpointercapture', (e) => this.up(e));
  }

  /** Visual only (REVERSED). The server inverts the input, never the client (4.7). */
  setMirrored(mirrored: boolean): void {
    this.base.classList.toggle('is-mirrored', mirrored);
  }

  release(): void {
    this.pointerId = null;
    this.zone.classList.remove('is-active');
    // Back to the resting position in the middle of the zone.
    for (const name of ['--stick-x', '--stick-y']) this.zone.style.removeProperty(name);
    this.drawKnob(0, 0);
    this.setBits(0);
  }

  private down(e: PointerEvent): void {
    if (this.pointerId !== null) return;
    e.preventDefault();
    this.pointerId = e.pointerId;
    this.zone.setPointerCapture?.(e.pointerId);
    this.originX = e.clientX;
    this.originY = e.clientY;
    this.radius = stickRadius(window.innerWidth, window.innerHeight);
    const rect = this.zone.getBoundingClientRect();
    this.zone.style.setProperty('--stick-radius', `${this.radius}px`);
    this.zone.style.setProperty('--stick-x', `${e.clientX - rect.left}px`);
    this.zone.style.setProperty('--stick-y', `${e.clientY - rect.top}px`);
    this.zone.classList.add('is-active');
    this.drawKnob(0, 0);
  }

  private move(e: PointerEvent): void {
    if (e.pointerId !== this.pointerId) return;
    const dx = e.clientX - this.originX;
    const dy = e.clientY - this.originY;
    this.drawKnob(dx, dy);
    this.setBits(stickToBits(dx, dy, this.radius));
  }

  private up(e: PointerEvent): void {
    if (e.pointerId === this.pointerId) this.release();
  }

  private drawKnob(dx: number, dy: number): void {
    const scale = Math.min(1, this.radius / (Math.hypot(dx, dy) || 1));
    // The mirrored base flips its children, which is the intended REVERSED look.
    this.knob.style.setProperty('--knob-x', `${dx * scale}px`);
    this.knob.style.setProperty('--knob-y', `${dy * scale}px`);
  }

  private setBits(bits: number): void {
    this.base.dataset.left = String((bits & INPUT.LEFT) !== 0);
    this.base.dataset.right = String((bits & INPUT.RIGHT) !== 0);
    this.base.dataset.up = String((bits & INPUT.UP) !== 0);
    this.base.dataset.down = String((bits & INPUT.DOWN) !== 0);
    if (bits === this.bits) return;
    this.bits = bits;
    this.onChange(bits);
  }
}
