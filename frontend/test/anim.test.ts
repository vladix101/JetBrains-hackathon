import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Manifest } from '../src/assets';
import { frameIndex } from '../src/render/anim';

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const manifestOf = (id: string) => read(`../public/assets/characters/${id}/manifest.json`) as Manifest;
const characters = read('../../data/characters.json').characters as any[];
const withArt = ['intellij', 'pycharm', 'webstorm', 'clion', 'goland'];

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

});

describe.each(withArt)('%s manifest', (id) => {
  const manifest = manifestOf(id);
  const character = characters.find((c) => c.id === id);

  it.each([1, 2, 3])('shows the hit frames of combo hit %i exactly while the hitbox is live', (combo) => {
    const { startup, active, recovery } = [character.punch, ...character.combo][combo - 1];
    const state = manifest.states[combo === 1 ? 'PUNCH' : (`PUNCH${combo}` as 'PUNCH2' | 'PUNCH3')]!;
    const hitFrames = state.segments!.active!;
    const sd = startup + active + recovery;
    for (let sf = 0; sf < sd; sf++) {
      const frame = frameIndex(state, { ...at(sf, sd), startup, active });
      expect(hitFrames.includes(frame)).toBe(sf >= startup && sf < startup + active);
    }
  });

  it('has airborne frames that last the whole jump', () => {
    const jump = manifest.states.JUMP!;
    const { jumpVelocity, gravity } = read('../../data/globals.json').physics;
    const airTicks = (2 * jumpVelocity) / gravity;
    const frame = (elapsed: number) => frameIndex(jump, { sf: 0, sd: 0, elapsed });
    expect(frame(0)).toBe(0);
    // the last frame comes up shortly before landing, and not much earlier
    expect(frame(airTicks - 8)).toBeLessThan(jump.frames - 1);
    expect(frame(airTicks - 1)).toBe(jump.frames - 1);
  });

  it('changes to the casting frames when the ult takes effect', () => {
    const { startup, recovery, active = 0 } = character.ult;
    const sd = startup + active + recovery;
    const cast = id === 'webstorm' ? 2 : 3; // the design's spawn frame
    const ult = (sf: number) => frameIndex(manifest.states.ULT!, { ...at(sf, sd), startup, active });
    expect(ult(startup - 1)).toBeLessThan(cast);
    expect(ult(startup)).toBe(cast);
    expect(ult(sd - 1)).toBe(id === 'goland' ? 7 : 5);
  });
});
