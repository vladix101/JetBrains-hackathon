import type { ResultPhase, S2CController } from '@merge-conflict/shared/protocol';
import { describe, expect, it } from 'vitest';
import { applyMessage, initialState, reclaim, selectScreen, setConnected, type AppState } from '../src/state';

const connected = setConnected(initialState, true);
const run = (...messages: S2CController[]): AppState => messages.reduce(applyMessage, connected);

const slot: S2CController = { t: 'you', status: 'SLOT', slot: 1 };
const queued: S2CController = { t: 'you', status: 'QUEUED', queuePos: 2 };
const released: S2CController = { t: 'you', status: 'IDLE' };
const kicked: S2CController = { t: 'you', status: 'IDLE', reason: 'idle_timeout' };
const lobby: S2CController = { t: 'phase', phase: 'LOBBY', slots: [], queueLength: 0, banner: null };
const fight: S2CController = { t: 'phase', phase: 'FIGHT', arenaId: 'city' };
const result: ResultPhase = {
  t: 'phase',
  phase: 'RESULT',
  winnerSlot: 2,
  fighters: { '1': { characterId: 'clion' }, '2': { characterId: 'pycharm' } },
  loser: { slot: 1, characterId: 'clion', defeat: { error: 'e', traits: 't', message: 'm' } },
  rounds: [0, 2],
  untilMs: 0,
  funnel: { url: 'https://www.jetbrains.com/', label: 'Try' },
  arenaId: 'city',
};

describe('screen selection', () => {
  it('shows connecting until both `you` and `phase` arrive', () => {
    expect(selectScreen(initialState)).toBe('connecting');
    expect(selectScreen(run(slot))).toBe('connecting');
    expect(selectScreen(run(slot, lobby))).toBe('lobby');
  });

  it('shows arena select', () => {
    const arenaSelect: S2CController = { t: 'phase', phase: 'ARENA_SELECT', slots: [] };
    expect(selectScreen(run(slot, arenaSelect))).toBe('arenaSelect');
  });

  it('lets `you` override the phase', () => {
    expect(selectScreen(run(queued, fight))).toBe('queue');
    expect(selectScreen(run(kicked, lobby))).toBe('idle');
  });

  it('flags a promotion from the queue until the match moves on', () => {
    expect(run(slot).promoted).toBe(false);
    expect(run(queued, slot, lobby).promoted).toBe(true);
    expect(run(queued, slot, lobby, fight).promoted).toBe(false);
  });

  it('keeps the result when the slot is released, in either message order', () => {
    expect(selectScreen(run(slot, result, released, lobby))).toBe('result');
    expect(selectScreen(run(slot, result, lobby, released))).toBe('result');
    expect(run(slot, result, released).finished?.slot).toBe(1);
  });

  it('leaves the result on re-queue or on an idle kick', () => {
    expect(selectScreen(run(slot, result, queued))).toBe('queue');
    expect(selectScreen(run(slot, result, kicked))).toBe('idle');
  });

  it('keeps a released result when the next match starts', () => {
    expect(selectScreen(run(slot, result, released, lobby, fight))).toBe('result');
  });

  it('restores the result whichever of `phase` and `you` arrives first', () => {
    expect(selectScreen(run(result, slot))).toBe('result');
  });

  it('does not give a promoted phone the previous result', () => {
    const state = run(queued, result, slot);
    expect(state.finished).toBeNull();
    expect(selectScreen(state)).toBe('lobby');
  });

  it('returns to connecting on a drop, except after a kick', () => {
    expect(selectScreen(setConnected(run(slot, fight), false))).toBe('connecting');
    expect(selectScreen(setConnected(run(kicked), false))).toBe('idle');
  });

  it('stays replaced after the drop until the player takes the tab back', () => {
    const replaced: S2CController = { t: 'error', code: 'replaced', message: 'Opened somewhere else.' };
    const dropped = setConnected(run(slot, fight, replaced), false);
    expect(dropped.replaced).toBe(true);
    expect(selectScreen(dropped)).toBe('replaced');
    expect(selectScreen(reclaim(dropped))).toBe('connecting');
  });

  it('keeps reconnecting after any other error', () => {
    const full: S2CController = { t: 'error', code: 'queue_full', message: 'full' };
    expect(run(full).replaced).toBe(false);
  });
});
