// Queue screen (8.2).

import { el } from '../dom';
import { screenNode, type Screen } from './screen';

export function queueScreen(): Screen {
  const node = screenNode('queue');
  const position = el('h1', 'headline');
  const note = el('p', 'subline');
  node.append(position, note);
  return {
    node,
    update(state) {
      const pos = state.you?.queuePos;
      position.textContent = pos ? `You're #${pos} in line` : "You're in line";
      note.textContent = state.you?.reason === 'slot_taken' ? 'That player spot was already taken.' : '';
    },
  };
}
