// Shown after another tab with the same clientId took over (8.2).

import { button, el } from '../dom';
import { screenNode, type Screen } from './screen';

export function replacedScreen(useHere: () => void): Screen {
  const node = screenNode('replaced');
  node.append(
    el('h1', 'headline', 'Opened somewhere else.'),
    el('p', 'subline', 'The game is open in another tab.'),
    button('button button--primary', 'Use here', useHere),
  );
  return { node, update() {} };
}
