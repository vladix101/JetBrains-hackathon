// The snake's neck sway (PyCharm ult design): a wave runs down the neck, the coil stays put.

import type { Manifest } from '../assets';

const RAMP_TICKS = 18;
const PERIOD_MS = 150;

/** Horizontal shift of a frame row, in sprite pixels, `elapsed` ticks into the ult. */
export function swayOffset(sway: NonNullable<Manifest['sway']>, row: number, elapsed: number): number {
  const height = sway.neck - sway.top;
  const k = Math.min(1, Math.max(0, (sway.neck - row) / height));
  const strength = Math.min(1, elapsed / RAMP_TICKS);
  const ms = (elapsed * 1000) / 60;
  // `row - top` keeps the phase the design has on its cropped snake.
  return Math.round(Math.sin(ms / PERIOD_MS - (row - sway.top) * 0.06) * sway.amplitude * strength * k);
}
