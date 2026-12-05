// Character select (8.2): one fighter in the spotlight with its neighbours beside it,
// stats on the left, details on the right, READY at the bottom.
// Design source: temp-assets/CharacterSelectScene.ts.

import type { CharacterId, Slot } from '@merge-conflict/shared/constants';
import type { PickState } from '@merge-conflict/shared/protocol';
import { carouselOffset, wrapIndex } from '../carousel';
import { portraitUrl, type CharacterCard } from '../characters';
import { button, el } from '../dom';
import type { AppState } from '../state';
import { screenNode, type Screen, type ScreenContext } from './screen';

const STATS = ['speed', 'power', 'defense', 'range'] as const;
const STAT_MAX = 5;
const PLAYER_TAGS: Record<Slot, string> = { 1: 'WORKS ON MY MACHINE', 2: 'NOT ON MINE' };

function buildFighter(character: CharacterCard): HTMLElement {
  const fighter = el('div', 'fighter');
  fighter.dataset.character = character.id;
  const body = el('div', 'fighter__body');
  const image = el('img', 'fighter__image');
  image.alt = '';
  image.draggable = false;
  // No art yet: the initial letter stays visible as an obvious placeholder.
  image.addEventListener('load', () => body.classList.add('has-art'));
  image.addEventListener('error', () => image.remove());
  image.src = portraitUrl(character.id);
  body.append(el('span', 'fighter__initial', character.name.charAt(0).toUpperCase()), image);
  fighter.append(body);
  return fighter;
}

function buildStat(name: (typeof STATS)[number], value: number): HTMLElement {
  const row = el('div', `stat stat--${name}`);
  const blocks = el('span', 'stat__blocks');
  blocks.setAttribute('aria-label', `${value} of ${STAT_MAX}`);
  for (let i = 0; i < STAT_MAX; i++) {
    blocks.append(el('span', i < value ? 'stat__block is-filled' : 'stat__block'));
  }
  row.append(el('span', 'stat__label', name), blocks);
  return row;
}

export function characterSelectScreen(ctx: ScreenContext): Screen {
  const node = screenNode('select');

  const badge = el('span', 'select__badge');
  const tag = el('span', 'select__tag');
  const player = el('div', 'select__player');
  player.append(badge, tag);
  const opponent = el('p', 'select__opponent');
  const header = el('header', 'select__header');
  header.append(player, el('h1', 'select__title', 'SELECT YOUR IDE'), opponent);

  const stats = el('div', 'panel__body');
  const statsPanel = el('aside', 'panel panel--stats');
  statsPanel.append(el('h2', 'panel__heading', 'STATS'), stats);

  const tagline = el('p', 'panel__tagline');
  const ult = el('p', 'panel__ult');
  const infoPanel = el('aside', 'panel panel--info');
  infoPanel.append(el('h2', 'panel__heading', 'STYLE'), tagline, el('h2', 'panel__heading', 'ULTIMATE'), ult);

  const carousel = el('div', 'carousel');
  const previous = button('arrow arrow--prev', '', () => rotate(-1));
  previous.setAttribute('aria-label', 'Previous fighter');
  const next = button('arrow arrow--next', '', () => rotate(1));
  next.setAttribute('aria-label', 'Next fighter');
  const name = el('span', 'nameplate__name');
  const sub = el('span', 'nameplate__sub');
  const nameText = el('div', 'nameplate__text');
  nameText.append(name, sub);
  const nameplate = el('div', 'nameplate');
  nameplate.append(previous, nameText, next);
  const stage = el('div', 'select__stage');
  stage.append(el('div', 'spotlight'), carousel, nameplate);

  const ready = button('select__ready', 'READY!', () => confirm());

  node.append(header, statsPanel, stage, infoPanel, ready, el('div', 'scanlines'));

  let selected: CharacterId | null = null;
  let readySent = false;
  let lastState: AppState | null = null;
  let roster: CharacterCard[] | null = null;
  let shownDetails: CharacterCard | null = null;

  const picks = () => {
    const phase = lastState?.phase?.phase === 'CHARACTER_SELECT' ? lastState.phase : null;
    if (!phase) return null;
    const slot = lastState?.you?.slot;
    const mine: PickState = phase.slots.find((s) => s.slot === slot) ?? { characterId: null, locked: false };
    const other: PickState | undefined = phase.opponent ?? phase.slots.find((s) => s.slot !== slot);
    return { slot, mine, other };
  };

  // The choice is final once READY is pressed.
  const isReady = () => readySent || Boolean(picks()?.mine.locked);

  function rotate(step: -1 | 1): void {
    if (isReady() || !roster) return;
    const index = roster.findIndex((c) => c.id === selected);
    const target = roster[wrapIndex(index + step, roster.length)]!.id;
    if (!ctx.send({ t: 'select', characterId: target })) return;
    selected = target;
    render();
  }

  function confirm(): void {
    if (isReady() || !selected) return;
    // `select` first, so the server locks exactly what is in the spotlight.
    readySent = ctx.send({ t: 'select', characterId: selected }) && ctx.send({ t: 'lock', locked: true });
    render();
  }

  function render(): void {
    const current = picks();
    if (!current) return;
    const { slot, mine, other } = current;

    const characters = ctx.characters();
    if (characters !== roster) {
      roster = characters;
      carousel.replaceChildren(...characters.map(buildFighter));
    }

    if (!selected) {
      selected = mine.characterId ?? characters[0]!.id;
      // Tell the server what is on screen, so a timeout does not pick something else.
      if (!mine.characterId) ctx.send({ t: 'select', characterId: selected });
    }
    // The server's pick wins once locked (including an automatic one on timeout).
    if (mine.locked && mine.characterId) selected = mine.characterId;

    const index = Math.max(0, characters.findIndex((c) => c.id === selected));
    const character = characters[index]!;
    [...carousel.children].forEach((child, i) => {
      (child as HTMLElement).dataset.offset = String(carouselOffset(i, index, characters.length));
    });

    node.dataset.slot = String(slot ?? '');
    node.dataset.character = character.id;
    badge.textContent = slot ? `${slot}P` : '';
    tag.textContent = slot ? PLAYER_TAGS[slot] : '';

    if (character !== shownDetails) {
      shownDetails = character;
      name.textContent = character.name;
      sub.textContent = [character.title, character.language].filter(Boolean).join(' / ');
      stats.replaceChildren(...STATS.map((stat) => buildStat(stat, character.ui[stat])));
      tagline.textContent = character.tagline;
      ult.textContent = character.ult.name;
    }

    const rival = slot === 1 ? 'P2' : 'P1';
    const rivalPick = characters.find((c) => c.id === other?.characterId)?.name;
    const status = other?.locked ? 'READY!' : 'IS CHOOSING';
    opponent.textContent = `${rival} ${status}${rivalPick ? ` · ${rivalPick}` : other?.locked ? '' : '...'}`;
    opponent.classList.toggle('is-ready', Boolean(other?.locked));

    const done = isReady();
    node.classList.toggle('is-ready', done);
    previous.disabled = done;
    next.disabled = done;
    ready.disabled = done;
    ready.textContent = !done ? 'READY!' : other?.locked ? "LET'S FIGHT!" : `WAITING FOR ${rival}...`;
  }

  return {
    node,
    update(state) {
      lastState = state;
      render();
    },
  };
}
