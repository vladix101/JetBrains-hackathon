import { describe, expect, it } from 'vitest';
import { carouselOffset, wrapIndex } from '../src/carousel';

describe('carousel', () => {
  it('wraps around in both directions', () => {
    expect(wrapIndex(-1, 4)).toBe(3);
    expect(wrapIndex(4, 4)).toBe(0);
  });

  it('puts one neighbour on each side of the selection', () => {
    const offsets = (selected: number) => [0, 1, 2, 3].map((i) => carouselOffset(i, selected, 4));
    expect(offsets(0)).toEqual([0, 1, 2, -1]);
    expect(offsets(3)).toEqual([1, 2, -1, 0]);
  });
});
