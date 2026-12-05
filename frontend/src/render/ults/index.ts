// Choreographed ults. Each is tied to one cast and may outlive the ULT state,
// since waves and lightning aftermath linger.

import type { Slot } from '@merge-conflict/shared/constants';
import type { FighterSnapshot, SnapMessage } from '@merge-conflict/shared/protocol';
import type { SceneContext } from '../../scenes/scene';
import type { Pose } from '../fighters';
import type { Vfx } from '../vfx';
import { KunaiBarrage } from './kunai';
import { Leak } from './leak';
import { SnakeCharm } from './snakeCharm';
import { Storm } from './storm';

export interface UltEffect {
  readonly slot: Slot;
  /** Called with every snapshot; `pose` is the caster's. */
  update(snap: SnapMessage, pose: Pose, vfx: Vfx, now: number): void;
  done(now: number): boolean;
  /** Entities the effect draws itself. */
  claims(entityId: number): boolean;
  drawBack(ctx: CanvasRenderingContext2D, now: number): void;
  drawFront(ctx: CanvasRenderingContext2D, now: number): void;
}

/** Null for characters without choreography; their ults are drawn generically. */
export function createUltEffect(context: SceneContext, f: FighterSnapshot, now: number): UltEffect | null {
  const art = context.sprites.art[f.char];
  const fx = art?.manifest.ultFx;
  if (!art || !fx) return null;
  const def = context.characters()[f.char];
  switch (fx.kind) {
    case 'snake_charm':
      return new SnakeCharm(art, fx, def, f.slot, now);
    case 'storm':
      return new Storm(art, fx, f.slot, now);
    case 'leak':
      return new Leak(art, def, f.slot, now);
    case 'kunai':
      return new KunaiBarrage(art, fx, def, f.slot, now);
  }
}

export const clamp = (v: number, min = 0, max = 1) => Math.max(min, Math.min(max, v));

export function noise(n: number): number {
  const k = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return k - Math.floor(k);
}
