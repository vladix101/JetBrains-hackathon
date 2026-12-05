import { INPUT } from '@merge-conflict/shared/constants';
import { describe, expect, it } from 'vitest';
import { stickRadius, stickToBits } from '../src/input/joystick';

const R = 100;
const { LEFT, RIGHT, UP, DOWN } = INPUT;

describe('stickToBits', () => {
  it('is neutral inside the dead zone', () => {
    expect(stickToBits(0, 0, R)).toBe(0);
    expect(stickToBits(24, 0, R)).toBe(0);
    expect(stickToBits(0, -24, R)).toBe(0);
  });

  it('needs more than 35% sideways', () => {
    expect(stickToBits(35, 0, R)).toBe(0);
    expect(stickToBits(36, 0, R)).toBe(RIGHT);
    expect(stickToBits(-36, 0, R)).toBe(LEFT);
  });

  it('needs more than 50% up or down', () => {
    expect(stickToBits(0, -50, R)).toBe(0);
    expect(stickToBits(0, -51, R)).toBe(UP);
    expect(stickToBits(0, 50, R)).toBe(0);
    expect(stickToBits(0, 51, R)).toBe(DOWN);
  });

  it('combines diagonals', () => {
    expect(stickToBits(-60, -60, R)).toBe(LEFT | UP);
    expect(stickToBits(60, -60, R)).toBe(RIGHT | UP);
    expect(stickToBits(-60, 60, R)).toBe(LEFT | DOWN);
    expect(stickToBits(60, 60, R)).toBe(RIGHT | DOWN);
  });

  it('keeps working past the rim', () => {
    expect(stickToBits(500, 0, R)).toBe(RIGHT);
  });
});

describe('stickRadius', () => {
  it('scales with the short side and is clamped', () => {
    expect(stickRadius(844, 390)).toBe(70);
    expect(stickRadius(300, 200)).toBe(50);
    expect(stickRadius(2000, 1200)).toBe(110);
  });
});
