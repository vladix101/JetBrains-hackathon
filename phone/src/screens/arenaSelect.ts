// Arena select (8.2): tap a card, then READY. Two different choices are shuffled by the server.

import { ARENA_IDS, ARENA_NAMES, type ArenaId } from '@merge-conflict/shared/constants';
import { button, el } from '../dom';
import type { AppState } from '../state';
import { screenNode, type Screen, type ScreenContext } from './screen';

export function arenaSelectScreen(ctx: ScreenContext): Screen {
  const node = screenNode('arena');

  const badge = el('span', 'select__badge');
  const player = el('div', 'select__player');
  player.append(badge);
  const opponent = el('p', 'select__opponent');
  const header = el('header', 'select__header');
  header.append(player, el('h1', 'select__title', 'SELECT ARENA'), opponent);

  const cards = ARENA_IDS.map((id) => {
    const card = button('arena-card', '', () => choose(id));
    card.dataset.arena = id;
    card.append(el('span', 'arena-card__art'), el('span', 'arena-card__name', ARENA_NAMES[id]));
    return card;
  });
  const list = el('div', 'arena-list');
  list.append(...cards);

  const ready = button('select__ready', 'READY!', () => confirm());

  node.append(header, list, ready, el('div', 'scanlines'));

  let selected: ArenaId | null = null;
  let readySent = false;
  let lastState: AppState | null = null;

  const picks = () => {
    const phase = lastState?.phase?.phase === 'ARENA_SELECT' ? lastState.phase : null;
    if (!phase) return null;
    const slot = lastState?.you?.slot;
    const mine = phase.slots.find((s) => s.slot === slot);
    const other = phase.opponent ?? phase.slots.find((s) => s.slot !== slot);
    return { slot, mine, other, outcome: phase.outcome };
  };

  // The choice is final once READY is pressed.
  const isReady = () => readySent || Boolean(picks()?.mine?.locked);

  function choose(id: ArenaId): void {
    if (isReady() || !ctx.send({ t: 'selectArena', arenaId: id })) return;
    selected = id;
    render();
  }

  function confirm(): void {
    if (isReady() || !selected) return;
    // `selectArena` first, so the server locks exactly what is highlighted.
    readySent = ctx.send({ t: 'selectArena', arenaId: selected }) && ctx.send({ t: 'lock', locked: true });
    render();
  }

  function render(): void {
    const current = picks();
    if (!current) return;
    const { slot, mine, other, outcome } = current;

    // After a reload, and once locked, the server's pick wins.
    if (mine?.arenaId && (mine.locked || !selected)) selected = mine.arenaId;
    for (const card of cards) {
      card.setAttribute('aria-pressed', String(card.dataset.arena === selected));
      card.disabled = isReady();
    }

    node.dataset.slot = String(slot ?? '');
    badge.textContent = slot ? `${slot}P` : '';

    const rival = slot === 1 ? 'P2' : 'P1';
    const rivalPick = other?.arenaId ? ARENA_NAMES[other.arenaId] : null;
    const status = other?.locked ? 'READY!' : 'IS CHOOSING';
    opponent.textContent = `${rival} ${status}${rivalPick ? ` · ${rivalPick}` : other?.locked ? '' : '...'}`;
    opponent.classList.toggle('is-ready', Boolean(other?.locked));

    ready.disabled = isReady() || !selected;
    // The winner of a shuffle is not shown here, so the big screen can reveal it.
    ready.textContent = outcome ? (outcome.shuffled ? 'SHUFFLING...' : "LET'S FIGHT!")
      : isReady() ? `WAITING FOR ${rival}...`
      : selected ? 'READY!' : 'PICK AN ARENA';
  }

  return {
    node,
    update(state) {
      lastState = state;
      render();
    },
  };
}
