// Connecting screen (8.2).

import { el } from '../dom';
import { screenNode, type Screen } from './screen';

export function connectingScreen(): Screen {
  const node = screenNode('connecting');
  const error = el('p', 'error-text');
  node.append(el('h1', 'headline', 'Connecting…'), error);
  return {
    node,
    update(state) {
      error.textContent = state.error ?? '';
    },
  };
}
