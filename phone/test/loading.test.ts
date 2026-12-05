import { LoadingProgress, SEGMENTS, tipAnimation } from '@merge-conflict/shared/loading';
import { describe, expect, it } from 'vitest';

const DURATION = 7000;

describe('LoadingProgress', () => {
  // Fixed "random" values: fast, slow, always stalling.
  it.each([0.99, 0.5, 0])('is full and READY before the screen ends (random %s)', (value) => {
    const bar = new LoadingProgress(DURATION, () => value);
    bar.advance(DURATION - 50);
    expect(bar.ready).toBe(true);
    expect(bar.label).toBe('READY!');
    expect(bar.filledSegments).toBe(SEGMENTS);
  });

  it('is not READY early', () => {
    const bar = new LoadingProgress(DURATION, () => 0.5);
    bar.advance(4000);
    expect(bar.ready).toBe(false);
    expect(bar.progress).toBeGreaterThan(0);
  });
});

describe('tipAnimation', () => {
  it('types the tip, then drops the highlight and the caret', () => {
    expect(tipAnimation(0, 60)).toEqual({ chars: 0, highlight: 1, caret: false });
    expect(tipAnimation(450, 60).chars).toBe(30);
    expect(tipAnimation(5000, 60)).toEqual({ chars: 60, highlight: 0, caret: false });
  });
});
