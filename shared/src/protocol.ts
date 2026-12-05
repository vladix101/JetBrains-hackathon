// Controller messages (docs/SPEC.md, 3.3, 3.4, 3.6) and display messages (3.5, 3.7).

import type { ArenaId, CharacterId, FighterState, Slot, StatusName } from './constants';

export type C2S =
  | { t: 'hello'; v: 1; clientId: string; slot: Slot | null }
  | { t: 'select'; characterId: CharacterId }
  | { t: 'selectArena'; arenaId: ArenaId }
  | { t: 'lock'; locked: boolean }
  | { t: 'input'; seq: number; bits: number }
  | { t: 'queue' }
  | { t: 'leave' }
  /** `auto`: a heartbeat sent by the page itself, not a sign that the player is there. */
  | { t: 'ping'; ts: number; auto?: boolean };

export interface LobbyPhase {
  t: 'phase';
  phase: 'LOBBY';
  slots: { slot: Slot; status: 'EMPTY' | 'READY' }[];
  queueLength: number;
  banner: null | 'LETS_FIGHT';
}

export interface PickState {
  characterId: CharacterId | null;
  locked: boolean;
}

export interface CharacterSelectPhase {
  t: 'phase';
  phase: 'CHARACTER_SELECT';
  slots: (PickState & { slot: Slot })[];
  /** Controller messages only. */
  opponent?: PickState;
}

export interface ArenaPickState {
  arenaId: ArenaId | null;
  locked: boolean;
}

export interface ArenaSelectPhase {
  t: 'phase';
  phase: 'ARENA_SELECT';
  slots: (ArenaPickState & { slot: Slot })[];
  /** Controller messages only. */
  opponent?: ArenaPickState;
  /** Present once both have locked in; `ms` until loading starts. */
  outcome?: { arenaId: ArenaId; shuffled: boolean; ms: number };
}

export interface LoadingPhase {
  t: 'phase';
  phase: 'LOADING';
  tip: { id: string; text: string };
  minMs: number;
  matchup: { p1: CharacterId; p2: CharacterId };
  arenaId: ArenaId;
}

export interface FightPhase {
  t: 'phase';
  phase: 'FIGHT';
  arenaId: ArenaId;
}

export interface ResultPhase {
  t: 'phase';
  phase: 'RESULT';
  winnerSlot: Slot;
  fighters: Record<'1' | '2', { characterId: CharacterId }>;
  loser: {
    slot: Slot;
    characterId: CharacterId;
    defeat: { error: string; traits: string; message: string };
  };
  rounds: [number, number];
  untilMs: number;
  /** `code` is only present in the winner's controller message. */
  funnel: { url: string; label: string; code?: string };
  arenaId: ArenaId;
}

export type PhaseMessage =
  | LobbyPhase
  | CharacterSelectPhase
  | ArenaSelectPhase
  | LoadingPhase
  | FightPhase
  | ResultPhase;

export interface YouMessage {
  t: 'you';
  status: 'SLOT' | 'QUEUED' | 'IDLE';
  slot?: Slot;
  queuePos?: number;
  reason?: string;
}

export interface HudMessage {
  t: 'hud';
  hp: number;
  maxHp: number;
  meter: number;
  ultReady: boolean;
  effects: { name: StatusName; msLeft: number }[];
}

export type S2CController =
  | YouMessage
  | PhaseMessage
  | HudMessage
  | { t: 'haptic'; pattern: number[] }
  | { t: 'pong'; ts: number }
  | { t: 'error'; code: string; message: string };

export type D2S =
  | { t: 'hello'; v: 1; role: 'display' }
  | { t: 'devInput'; slot: Slot; bits: number }
  | { t: 'ping'; ts: number };

export interface RoundInfo {
  n: number;
  phase: 'INTRO' | 'FIGHT' | 'KO';
  framesLeft: number;
  wins: [number, number];
}

export interface FighterSnapshot {
  slot: Slot;
  char: CharacterId;
  x: number;
  /** Height above the floor, positive up. */
  y: number;
  face: 1 | -1;
  st: FighterState;
  /** Frames spent in this state. */
  sf: number;
  /** Total frames of a finite state, else 0. */
  sd: number;
  /** Which hit of the combo a PUNCH is (1-3), else 0. */
  combo: number;
  hp: number;
  max: number;
  meter: number;
  fx: StatusName[];
  /** Hitstop frames left. */
  freeze: number;
}

export interface EntitySnapshot {
  id: number;
  kind: string;
  owner: Slot;
  x: number;
  /** Height of the box bottom above the floor. */
  y: number;
  w: number;
  h: number;
  age: number;
  armedIn?: number;
}

export interface GameEvent {
  e:
    | 'hit' | 'block' | 'ult_start' | 'status_on' | 'status_off'
    | 'ko' | 'round_start' | 'round_end' | 'warmup_done';
  slot?: Slot;
  x?: number;
  y?: number;
  dmg?: number;
  blocked?: boolean;
  char?: CharacterId;
  status?: StatusName;
  n?: number;
}

export interface SnapMessage {
  t: 'snap';
  tick: number;
  round: RoundInfo;
  f: [FighterSnapshot, FighterSnapshot];
  ent: EntitySnapshot[];
  ev: GameEvent[];
}

export type S2CDisplay = PhaseMessage | SnapMessage | { t: 'pong'; ts: number };
