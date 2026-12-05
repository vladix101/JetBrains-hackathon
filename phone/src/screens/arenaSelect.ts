// Arena select (8.2), built like character select: one arena in the spotlight with its neighbours
// beside it, arrows to rotate, READY below. Two different choices are shuffled by the server.

import { ARENA_IDS, ARENA_NAMES, type ArenaId } from '@merge-conflict/shared/constants';
import { carouselOffset, wrapIndex } from '../carousel';
import { button, el } from '../dom';
import type { AppState } from '../state';
import { screenNode, type Screen, type ScreenContext } from './screen';

function buildArena(id: ArenaId): HTMLElement {
  const arena = el('div', 'arena-slide');
  arena.dataset.arena = id;
  arena.append(el('span', 'arena-slide__art'));
  return arena;
}

export function arenaSelectScreen(ctx: ScreenContext): Screen {
  const node = screenNode('arena');

  const badge = el('span', 'select__badge');
  const player = el('div', 'select__player');
  player.append(badge);
  const opponent = el('p', 'select__opponent');
  const header = el('header', 'select__header');
  header.append(player, el('h1', 'select__title', 'SELECT ARENA'), opponent);

  const slides = ARENA_IDS.map(buildArena);
  const carousel = el('div', 'carousel');
  carousel.append(...slides);
  const previous = button('arrow arrow--prev', '', () => rotate(-1));
  previous.setAttribute('aria-label', 'Previous arena');
  const next = button('arrow arrow--next', '', () => rotate(1));
  next.setAttribute('aria-label', 'Next arena');
  const name = el('span', 'nameplate__name');
  const nameText = el('div', 'nameplate__text');
  nameText.append(name);
  const nameplate = el('div', 'nameplate');
  nameplate.append(previous, nameText, next);
  const stage = el('div', 'select__stage');
  stage.append(el('div', 'spotlight'), carousel, nameplate);

  const ready = button('select__ready', 'READY!', () => confirm());

  node.append(header, stage, ready, el('div', 'scanlines'));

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

  function rotate(step: -1 | 1): void {
    if (isReady() || !selected) return;
    const target = ARENA_IDS[wrapIndex(ARENA_IDS.indexOf(selected) + step, ARENA_IDS.length)]!;
    if (!ctx.send({ t: 'selectArena', arenaId: target })) return;
    selected = target;
    render();
  }

  function confirm(): void {
    if (isReady() || !selected) return;
    // `selectArena` first, so the server locks exactly what is in the spotlight.
    readySent = ctx.send({ t: 'selectArena', arenaId: selected }) && ctx.send({ t: 'lock', locked: true });
    render();
  }

  function render(): void {
    const current = picks();
    if (!current) return;
    const { slot, mine, other, outcome } = current;

    if (!selected) {
      selected = mine?.arenaId ?? ARENA_IDS[0];
      // Tell the server what is on screen, so the opponent sees it.
      if (!mine?.arenaId) ctx.send({ t: 'selectArena', arenaId: selected });
    }
    // The server's pick wins once locked.
    if (mine?.locked && mine.arenaId) selected = mine.arenaId;

    const index = ARENA_IDS.indexOf(selected);
    slides.forEach((slide, i) => {
      slide.dataset.offset = String(carouselOffset(i, index, ARENA_IDS.length));
    });
    name.textContent = ARENA_NAMES[selected];

    node.dataset.slot = String(slot ?? '');
    node.dataset.arena = selected;
    badge.textContent = slot ? `${slot}P` : '';

    const rival = slot === 1 ? 'P2' : 'P1';
    const rivalPick = other?.arenaId ? ARENA_NAMES[other.arenaId] : null;
    const status = other?.locked ? 'READY!' : 'IS CHOOSING';
    opponent.textContent = `${rival} ${status}${rivalPick ? ` · ${rivalPick}` : other?.locked ? '' : '...'}`;
    opponent.classList.toggle('is-ready', Boolean(other?.locked));

    const done = isReady();
    node.classList.toggle('is-ready', done);
    previous.disabled = done;
    next.disabled = done;
    ready.disabled = done;
    // The winner of a shuffle is not shown here, so the big screen can reveal it.
    ready.textContent = outcome ? (outcome.shuffled ? 'SHUFFLING...' : "LET'S FIGHT!")
      : done ? `WAITING FOR ${rival}...`
      : 'READY!';
  }

  return {
    node,
    update(state) {
      lastState = state;
      render();
    },
  };
}
