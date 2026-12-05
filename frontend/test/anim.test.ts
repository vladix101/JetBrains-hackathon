import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Manifest } from '../src/assets';
import { frameIndex } from '../src/render/anim';

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const manifest = read('../public/assets/characters/intellij/manifest.json') as Manifest;
const intellij = (read('../../data/characters.json').characters as any[]).find((c) => c.id === 'intellij');

const at = (sf: number, sd: number) => ({ sf, sd, elapsed: 0 });

describe('frameIndex', () => {
  it('loops by fps from the time the state was first seen', () => {
    const idle = { frames: 4, fps: 6, loop: true };
    expect(frameIndex(idle, { sf: 0, sd: 0, elapsed: 0 })).toBe(0);
    expect(frameIndex(idle, { sf: 0, sd: 0, elapsed: 10 })).toBe(1);
    expect(frameIndex(idle, { sf: 0, sd: 0, elapsed: 40 })).toBe(0);
  });

  it('stays on the last frame when it does not loop', () => {
    expect(frameIndex({ frames: 6, fps: 8, loop: false }, { sf: 0, sd: 0, elapsed: 999 })).toBe(5);
  });

  it('stretches fps 0 over the state duration', () => {
    const hit = { frames: 3, fps: 0, loop: false };
    expect(frameIndex(hit, at(0, 12))).toBe(0);
    expect(frameIndex(hit, at(6, 12))).toBe(1);
    expect(frameIndex(hit, at(30, 12))).toBe(2);
  });

  it('shows the punch hit frames exactly while the hitbox is live', () => {
    const { startup, active, recovery } = intellij.punch;
    const sd = startup + active + recovery;
    for (let sf = 0; sf < sd; sf++) {
      const frame = frameIndex(manifest.states.PUNCH!, { ...at(sf, sd), startup, active });
      expect([2, 3].includes(frame)).toBe(sf >= startup && sf < startup + active);
    }
  });

  it('shows the ult cast frame when the projectile spawns', () => {
    const { startup, recovery } = intellij.ult;
    const ult = (sf: number) =>
      frameIndex(manifest.states.ULT!, { ...at(sf, startup + recovery), startup, active: 0 });
    expect(ult(startup - 1)).toBeLessThan(3);
    expect(ult(startup)).toBe(3);
    expect(ult(startup + recovery - 1)).toBe(5);
  });
});
