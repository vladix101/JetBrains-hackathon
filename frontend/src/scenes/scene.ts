// What every scene gets and does. Scenes follow the `phase` messages (7.2).

import type { Audio } from '../audio';
import type { Characters } from '../data';
import type { TerminalArena } from '../render/arena';
import type { Sprites } from '../render/fighters';

export interface SceneContext {
  arena: TerminalArena;
  sprites: Sprites;
  audio: Audio;
  characters(): Characters;
  /** Base of the join URLs (7.3); empty until the server config has arrived. */
  joinBase(): string;
  debug: boolean;
}

export interface Scene {
  draw(ctx: CanvasRenderingContext2D, now: number): void;
}

export const msToTicks = (ms: number) => (ms * 60) / 1000;
