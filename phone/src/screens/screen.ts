// Every screen is a DOM node plus an update function. Class names are the hooks
// for the visual design; screens never set colors or sizes themselves.

import type { C2S } from '@merge-conflict/shared/protocol';
import type { AppState } from '../state';
import type { CharacterCard } from '../characters';
import { el } from '../dom';

export interface ScreenContext {
  send(msg: C2S): boolean;
  characters(): CharacterCard[];
}

export interface Screen {
  node: HTMLElement;
  update(state: AppState): void;
  destroy?(): void;
}

export function screenNode(name: string): HTMLElement {
  return el('section', `screen screen--${name}`);
}
