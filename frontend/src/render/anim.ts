// Which frame of a state to show (7.4). Pure, so it can be tested.

export interface Segments {
  startup: number[];
  active?: number[];
  recovery: number[];
}

export interface StateDef {
  /** Row in the character's sheet, or `file` for a separate horizontal strip. */
  row?: number;
  file?: string;
  fileLeft?: string;
  /** The size and feet of this state's frames, where they differ from the sheet's. */
  cell?: { width: number; height: number; anchor: { x: number; y: number } };
  frames: number;
  /** 0 = stretch the frames over the state's duration. */
  fps: number;
  loop: boolean;
  reverse?: boolean;
  /** Ties frames to the attack's timing, so the hit frames show while the hitbox is live. */
  segments?: Segments;
}

export interface FrameTiming {
  /** Frames spent in a finite state, and its length (from `snap`). */
  sf: number;
  sd: number;
  /** Ticks since the display first saw this state; drives the fps based animations. */
  elapsed: number;
  startup?: number;
  active?: number;
}

const TICK_HZ = 60;

function pick(frames: number[], progress: number): number {
  const i = Math.min(frames.length - 1, Math.max(0, Math.floor(progress * frames.length)));
  return frames[i] ?? 0;
}

export function frameIndex(def: StateDef, t: FrameTiming): number {
  const last = def.frames - 1;
  if (def.segments && t.sd > 0 && t.startup) {
    const { startup: before, active: during, recovery: after } = def.segments;
    if (t.sf < t.startup) return pick(before, t.sf / t.startup);
    const active = during ? (t.active ?? 0) : 0;
    if (during && t.sf < t.startup + active) return pick(during, (t.sf - t.startup) / active);
    const from = t.startup + active;
    return pick(after, (t.sf - from) / Math.max(1, t.sd - from));
  }

  let index: number;
  if (def.fps <= 0) {
    index = t.sd > 0 ? Math.min(last, Math.floor((t.sf / t.sd) * def.frames)) : 0;
  } else {
    const n = Math.floor((Math.max(0, t.elapsed) * def.fps) / TICK_HZ);
    index = def.loop ? n % def.frames : Math.min(n, last);
  }
  return def.reverse ? last - index : index;
}
