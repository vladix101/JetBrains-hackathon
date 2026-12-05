// Waiting screen (8.2).

import { button, el } from '../dom';
import { screenNode, type Screen, type ScreenContext } from './screen';

export function lobbyScreen(ctx: ScreenContext): Screen {
  const node = screenNode('lobby');
  const headline = el('h1', 'headline');
  const subline = el('p', 'subline');
  // The server drops a promoted phone that stays silent for queueConfirmMs (6.4),
  // and the lobby sends nothing by itself, so the player confirms with a tap.
  const confirm = button('button button--primary', "I'm here", () => {
    if (ctx.send({ t: 'ping', ts: Date.now() })) confirm.hidden = true;
  });
  confirm.hidden = true;
  node.append(headline, subline, confirm);

  let wasPromoted = false;
  return {
    node,
    update(state) {
      const slot = state.you?.slot;
      node.dataset.slot = String(slot ?? '');
      const lobby = state.phase?.phase === 'LOBBY' ? state.phase : null;
      const both = lobby?.slots.filter((s) => s.status === 'READY').length === 2;
      headline.textContent = state.promoted ? `You're up! You are Player ${slot}` : `You are P${slot}`;
      subline.textContent = lobby?.banner === 'LETS_FIGHT' || both ? "Let's fight!" : 'Waiting for challenger…';
      if (state.promoted !== wasPromoted) {
        wasPromoted = state.promoted;
        confirm.hidden = !state.promoted;
      }
    },
  };
}
