// Timed-out screen (8.2).

import { el } from '../dom';
import { screenNode, type Screen } from './screen';

export function idleScreen(): Screen {
  const node = screenNode('idle');
  const headline = el('h1', 'headline');
  node.append(headline, el('p', 'subline', 'Scan the QR code again.'));
  return {
    node,
    update(state) {
      const reason = state.you?.reason;
      headline.textContent =
        reason === 'idle_timeout' ? 'Timed out.' : reason === 'forfeit' ? 'Match forfeited.' : 'You left the game.';
    },
  };
}
