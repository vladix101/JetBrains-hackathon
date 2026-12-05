// Result screen (8.2): outcome, defeat panel, funnel button, reward code, play again.

import { button, el } from '../dom';
import { screenNode, type Screen, type ScreenContext } from './screen';

function legacyCopy(text: string): boolean {
  const area = el('textarea', 'copy-buffer');
  area.value = text;
  area.readOnly = true;
  document.body.append(area);
  area.select();
  area.setSelectionRange(0, text.length);
  const ok = document.execCommand('copy');
  area.remove();
  return ok;
}

async function copyText(text: string): Promise<boolean> {
  try {
    // Only available on HTTPS.
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return legacyCopy(text);
  }
}

export function resultScreen(ctx: ScreenContext): Screen {
  const node = screenNode('result');
  const outcome = el('h1', 'headline result__outcome');

  const defeat = el('div', 'defeat');
  const error = el('code', 'defeat__error');
  const traits = el('p', 'defeat__traits');
  const message = el('p', 'defeat__message');
  defeat.append(error, el('h2', 'defeat__why', 'Why you lost'), traits, message);

  const reward = el('div', 'reward');
  const codeValue = el('code', 'reward__code');
  const codeHint = el('span', 'reward__hint');
  const copy = button('button reward__button', '', () => {
    void copyText(codeValue.textContent ?? '').then((ok) => {
      codeHint.textContent = ok ? 'Copied ✓' : 'Press and hold the code to copy';
    });
  });
  copy.append(codeValue, codeHint);
  reward.append(el('p', 'subline', 'Your reward code'), copy);

  const funnel = el('a', 'button button--primary result__funnel');
  funnel.target = '_blank';
  funnel.rel = 'noopener noreferrer';

  const again = button('button result__again', 'Play again', () => {
    if (ctx.send({ t: 'queue' })) again.disabled = true;
  });

  const actions = el('div', 'result__actions');
  actions.append(funnel, again);
  node.append(outcome, defeat, reward, actions);

  return {
    node,
    update(state) {
      if (!state.finished) return;
      const { result, slot } = state.finished;
      const won = result.winnerSlot === slot;
      node.dataset.outcome = won ? 'win' : 'loss';
      outcome.textContent = won ? 'Build successful' : 'Build failed';

      defeat.hidden = won;
      error.textContent = result.loser.defeat.error;
      traits.textContent = result.loser.defeat.traits;
      message.textContent = result.loser.defeat.message;

      const code = won ? result.funnel.code : undefined;
      reward.hidden = !code;
      if (code && codeValue.textContent !== code) {
        codeValue.textContent = code;
        codeHint.textContent = 'Tap to copy';
      }

      funnel.textContent = result.funnel.label;
      if (/^https?:\/\//i.test(result.funnel.url)) funnel.href = result.funnel.url;
    },
  };
}
