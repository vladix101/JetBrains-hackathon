// Controller messages (docs/SPEC.md, 3.3, 3.4, 3.6).
// Display messages (3.5, 3.7) are not typed yet; they belong to the frontend work.

import type { CharacterId, Slot, StatusName } from './constants';

export type C2S =
  | { t: 'hello'; v: 1; clientId: string; slot: Slot | null }
  | { t: 'select'; characterId: CharacterId }
  | { t: 'lock'; locked: boolean }
  | { t: 'input'; seq: number; bits: number }
  | { t: 'queue' }
  | { t: 'leave' }
  | { t: 'ping'; ts: number };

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
  deadlineMs: number;
  slots: (PickState & { slot: Slot })[];
  /** Controller messages only. */
  opponent?: PickState;
}

export interface LoadingPhase {
  t: 'phase';
  phase: 'LOADING';
  tip: { id: string; text: string };
  minMs: number;
  matchup: { p1: CharacterId; p2: CharacterId };
}

export interface FightPhase {
  t: 'phase';
  phase: 'FIGHT';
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
}

export type PhaseMessage =
  | LobbyPhase
  | CharacterSelectPhase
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
