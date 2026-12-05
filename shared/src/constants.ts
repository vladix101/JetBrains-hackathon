// Protocol constants (docs/SPEC.md, 3.2). Must stay identical to the Kotlin side.

export const PROTOCOL_VERSION = 1;

export const INPUT = {
  LEFT: 1,
  RIGHT: 2,
  UP: 4,
  PUNCH: 8,
  ULT: 16,
  DOWN: 32,
} as const;

export const CHARACTER_IDS = ['intellij', 'pycharm', 'webstorm', 'clion', 'goland'] as const;
export type CharacterId = (typeof CHARACTER_IDS)[number];

export const ARENA_IDS = ['city', 'terminal', 'japan', 'mountains', 'motherboard', 'sakura'] as const;
export type ArenaId = (typeof ARENA_IDS)[number];
export const ARENA_NAMES: Record<ArenaId, string> = {
  city: 'CITY ARENA',
  terminal: 'TERMINAL ARENA',
  japan: 'JAPAN ARENA',
  mountains: 'MOUNTAINS ARENA',
  motherboard: 'MOTHERBOARD ARENA',
  sakura: 'SAKURA ARENA',
};

export type Phase = 'LOBBY' | 'CHARACTER_SELECT' | 'ARENA_SELECT' | 'LOADING' | 'FIGHT' | 'RESULT';

export type FighterState =
  | 'IDLE' | 'WALK' | 'BACK' | 'BLOCK' | 'JUMP' | 'PUNCH' | 'ULT'
  | 'HITSTUN' | 'BLOCKSTUN' | 'KO' | 'WIN';

export type StatusName = 'REVERSED' | 'LEAK' | 'WARMUP' | 'GUARD_BROKEN';

export type Slot = 1 | 2;
