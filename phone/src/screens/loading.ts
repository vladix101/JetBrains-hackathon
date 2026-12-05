// Tip screen (8.2).

import { el } from '../dom';
import { screenNode, type Screen } from './screen';

export function loadingScreen(): Screen {
  const node = screenNode('loading');
  const tip = el('p', 'tip');
  node.append(el('p', 'subline', 'TIP'), tip);
  return {
    node,
    update(state) {
      if (state.phase?.phase === 'LOADING') tip.textContent = state.phase.tip.text;
    },
  };
}
