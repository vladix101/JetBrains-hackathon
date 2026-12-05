// Everything the phone knows, derived only from server messages.
// Pure: no DOM, no sockets, so it can be unit-tested.

import type { Slot } from '@merge-conflict/shared/constants';
import type {
  HudMessage, PhaseMessage, ResultPhase, S2CController, YouMessage,
} from '@merge-conflict/shared/protocol';

export interface FinishedMatch {
  result: ResultPhase;
  /** Kept because the slot is released while the result is still on screen. */
  slot: Slot;
}

export interface AppState {
  connected: boolean;
  you: YouMessage | null;
  phase: PhaseMessage | null;
  hud: HudMessage | null;
  finished: FinishedMatch | null;
  error: string | null;
  /** Another tab took over this clientId; stay disconnected until the player takes it back. */
  replaced: boolean;
  /** True from a queue promotion until the player confirms or the match moves on. */
  promoted: boolean;
  wasQueued: boolean;
}

export const initialState: AppState = {
  connected: false,
  you: null,
  phase: null,
  hud: null,
  finished: null,
  error: null,
  replaced: false,
  promoted: false,
  wasQueued: false,
};

export type ScreenName =
  | 'connecting' | 'replaced' | 'queue' | 'idle' | 'lobby'
  | 'characterSelect' | 'arenaSelect' | 'loading' | 'fight' | 'result';

export function isKicked(state: AppState): boolean {
  return state.you?.status === 'IDLE' && state.you.reason === 'idle_timeout';
}

/** The player wants to play in this tab again. */
export function reclaim(state: AppState): AppState {
  return { ...state, replaced: false, error: null };
}

export function setConnected(state: AppState, connected: boolean): AppState {
  if (connected) return { ...state, connected: true, error: null };
  // A kicked phone does not reconnect, so keep showing why.
  if (isKicked(state)) return { ...state, connected: false };
  // The server resends `you` and `phase` after a reconnect.
  return { ...state, connected: false, you: null, phase: null, hud: null };
}

export function applyMessage(state: AppState, msg: S2CController): AppState {
  switch (msg.t) {
    case 'you':
      return applyYou(state, msg);
    case 'phase':
      return applyPhase(state, msg);
    case 'hud':
      return { ...state, hud: msg };
    case 'error':
      return { ...state, error: msg.message, replaced: state.replaced || msg.code === 'replaced' };
    default:
      return state;
  }
}

function applyYou(state: AppState, you: YouMessage): AppState {
  const promoted = you.status === 'SLOT' && (state.wasQueued || state.promoted);
  const dropResult = you.status === 'QUEUED' || promoted || you.reason === 'idle_timeout';
  let finished = dropResult ? null : state.finished;
  // After a reconnect during RESULT, `phase` may arrive before `you`.
  if (!state.you && !promoted && you.status === 'SLOT' && you.slot && state.phase?.phase === 'RESULT') {
    finished = { result: state.phase, slot: you.slot };
  }
  return {
    ...state,
    you,
    error: null,
    promoted,
    wasQueued: you.status === 'QUEUED',
    finished,
  };
}

function applyPhase(state: AppState, phase: PhaseMessage): AppState {
  const next: AppState = { ...state, phase };
  if (phase.phase === 'RESULT') {
    if (state.you?.status === 'SLOT' && state.you.slot) {
      next.finished = { result: phase, slot: state.you.slot };
    }
  } else if (phase.phase !== 'LOBBY' && state.you?.status === 'SLOT') {
    // Only for players of the new match: a released phone keeps its old result.
    next.finished = null;
    next.promoted = false;
  }
  // A new fight starts with a fresh HUD.
  if (phase.phase === 'LOADING') next.hud = null;
  return next;
}

export function selectScreen(state: AppState): ScreenName {
  if (state.replaced) return 'replaced';
  if (isKicked(state)) return 'idle';
  const { you, phase, finished } = state;
  if (!state.connected || !you) return 'connecting';
  if (you.status === 'QUEUED') return 'queue';
  // ASSUMPTION: a slot released after a match keeps the result up, so the funnel
  // button, reward code and "Play again" stay reachable.
  if (you.status === 'IDLE') return finished ? 'result' : 'idle';
  switch (phase?.phase) {
    case 'LOBBY': return 'lobby';
    case 'CHARACTER_SELECT': return 'characterSelect';
    case 'ARENA_SELECT': return 'arenaSelect';
    case 'LOADING': return 'loading';
    case 'FIGHT': return 'fight';
    // A freshly promoted phone may still hold the previous match's RESULT phase.
    case 'RESULT': return finished ? 'result' : 'lobby';
    default: return 'connecting';
  }
}
