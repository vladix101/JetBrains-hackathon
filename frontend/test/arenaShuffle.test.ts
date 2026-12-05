import { describe, expect, it } from 'vitest';
import { ROLL_SHARE, shuffleIndex } from '../src/scenes/arenaShuffle';

describe('arena shuffle', () => {
  const duration = 4000;

  it.each([0, 1])('lands on winner %i and stays there', (winner) => {
    expect(shuffleIndex(duration * ROLL_SHARE, duration, winner, 2)).toBe(winner);
    expect(shuffleIndex(duration * 3, duration, winner, 2)).toBe(winner);
  });

  it('keeps hopping between the cards until then', () => {
    const seen = new Set<number>();
    for (let t = 0; t < duration * ROLL_SHARE; t += 50) seen.add(shuffleIndex(t, duration, 0, 2));
    expect([...seen].sort()).toEqual([0, 1]);
  });
});
