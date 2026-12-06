// The row of everything there is to pick, along the bottom of both select screens (7.2).

import type { Slot } from '@merge-conflict/shared/constants';
import { bevel, COLOR, panel, slotColor, text, WIDTH } from '../render/ui';

export const CARD = { y: 870, w: 200, h: 156, gap: 20 };
/** How long a newly browsed choice takes to slide into its panel. */
export const SLIDE_MS = 160;

/** Card `index` of `count`, marked with the players looking at it; `content` paints its inside. */
export function rosterCard(
  ctx: CanvasRenderingContext2D, index: number, count: number, on: Slot[], content: (x: number) => void,
): void {
  const total = count * CARD.w + (count - 1) * CARD.gap;
  const x = (WIDTH - total) / 2 + index * (CARD.w + CARD.gap);
  const border = on.length === 1 ? slotColor(on[0]!) : on.length ? COLOR.warn : COLOR.frame;
  panel(ctx, x, CARD.y, CARD.w, CARD.h, border);
  content(x);
  for (const slot of on) {
    const tagX = slot === 1 ? x + 10 : x + CARD.w - 58;
    bevel(ctx, tagX, CARD.y + 10, 48, 32, slotColor(slot));
    text(ctx, `${slot}P`, tagX + 24, CARD.y + 27, { size: 18 });
  }
}
