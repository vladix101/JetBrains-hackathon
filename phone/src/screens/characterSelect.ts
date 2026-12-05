// Character cards and lock-in (8.2).

import type { CharacterId } from '@merge-conflict/shared/constants';
import type { PickState } from '@merge-conflict/shared/protocol';
import { portraitUrl, type CharacterCard } from '../characters';
import { button, el } from '../dom';
import { screenNode, type Screen, type ScreenContext } from './screen';

const STATS = ['speed', 'power', 'defense', 'range'] as const;
const MAX_STAT = 5;

function buildCard(character: CharacterCard, onTap: () => void): HTMLButtonElement {
  const card = button('card', '', onTap);
  card.dataset.character = character.id;

  const portrait = el('div', 'card__portrait');
  const image = el('img', 'card__image');
  image.alt = '';
  image.draggable = false;
  // No art yet: the initial letter stays visible as an obvious placeholder.
  image.addEventListener('error', () => image.remove());
  image.src = portraitUrl(character.id);
  portrait.append(el('span', 'card__initial', character.name.charAt(0).toUpperCase()), image);

  const stats = el('div', 'card__stats');
  for (const stat of STATS) {
    const bar = el('span', 'stat__bar');
    bar.style.setProperty('--value', String(character.ui[stat] / MAX_STAT));
    const row = el('div', `stat stat--${stat}`);
    row.append(el('span', 'stat__label', stat), bar);
    stats.append(row);
  }

  card.append(
    portrait,
    el('span', 'card__name', character.name),
    el('span', 'card__title', character.title),
    el('span', 'card__ult', character.ult.name ? `ULT: ${character.ult.name}` : ''),
    stats,
    el('span', 'card__tagline', character.tagline),
  );
  return card;
}

export function characterSelectScreen(ctx: ScreenContext): Screen {
  const node = screenNode('select');
  const opponent = el('p', 'select__opponent');
  const cards = el('div', 'select__cards');
  let mine: PickState = { characterId: null, locked: false };
  const lock = button('button button--primary select__lock', 'LOCK IN', () => {
    ctx.send({ t: 'lock', locked: !mine.locked });
  });
  node.append(opponent, cards, lock);

  let shown: CharacterCard[] | null = null;
  const nameOf = (id: CharacterId) => ctx.characters().find((c) => c.id === id)?.name ?? id;

  return {
    node,
    update(state) {
      const phase = state.phase?.phase === 'CHARACTER_SELECT' ? state.phase : null;
      if (!phase) return;

      const characters = ctx.characters();
      if (characters !== shown) {
        shown = characters;
        cards.replaceChildren(
          ...characters.map((c) => buildCard(c, () => ctx.send({ t: 'select', characterId: c.id }))),
        );
      }

      const slot = state.you?.slot;
      mine = phase.slots.find((s) => s.slot === slot) ?? { characterId: null, locked: false };
      const other = phase.opponent ?? phase.slots.find((s) => s.slot !== slot);

      for (const card of cards.querySelectorAll<HTMLButtonElement>('.card')) {
        const id = card.dataset.character;
        card.classList.toggle('is-selected', id === mine.characterId);
        card.classList.toggle('is-opponent', id === other?.characterId);
        card.setAttribute('aria-pressed', String(id === mine.characterId));
        card.disabled = mine.locked;
      }

      opponent.textContent = other?.characterId
        ? `Opponent: ${nameOf(other.characterId)}${other.locked ? ' — LOCKED IN' : ''}`
        : 'Opponent is choosing…';

      lock.textContent = mine.locked ? 'LOCKED IN ✓' : 'LOCK IN';
      lock.setAttribute('aria-pressed', String(mine.locked));
      // Unlocking is only allowed until both players are locked (6.5).
      lock.disabled = !mine.characterId || (mine.locked && Boolean(other?.locked));
    },
  };
}
