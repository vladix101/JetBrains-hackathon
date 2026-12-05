// The roulette between two different arena choices. Pure, so it can be unit-tested.

/** Share of the time spent rolling; the rest shows the winner. */
export const ROLL_SHARE = 0.7;
const HOPS = 15;

/**
 * Which of `count` cards is lit `elapsed` ms into a shuffle of `duration` ms. The hops slow down
 * and the last one lands on `winner`.
 */
export function shuffleIndex(elapsed: number, duration: number, winner: number, count: number): number {
  const progress = Math.min(1, Math.max(0, elapsed / (duration * ROLL_SHARE)));
  const hop = Math.floor((1 - (1 - progress) ** 2) * HOPS);
  return (((winner - HOPS + hop) % count) + count) % count;
}
