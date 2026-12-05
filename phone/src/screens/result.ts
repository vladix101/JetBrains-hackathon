// Result screen (8.2): outcome, why you won or lost, funnel button, reward code, play again.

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
  const title = el('h1', 'result__title');
  const outcome = el('p', 'result__outcome');

  const verdict = el('div', 'verdict');
  const heading = el('code', 'verdict__title');
  const why = el('h2', 'verdict__why');
  const traits = el('p', 'verdict__traits');
  const message = el('p', 'verdict__message');
  verdict.append(heading, why, traits, message);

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
  node.append(title, outcome, verdict, reward, actions);

  return {
    node,
    update(state) {
      if (!state.finished) return;
      const { result, slot } = state.finished;
      const won = result.winnerSlot === slot;
      node.dataset.outcome = won ? 'win' : 'loss';
      title.textContent = won ? 'YOU WIN!' : 'YOU LOSE';
      outcome.textContent = won ? 'Build successful' : 'Build failed';

      const winnerId = result.fighters[result.winnerSlot === 1 ? '1' : '2'].characterId;
      const victory = ctx.characters().find((c) => c.id === winnerId)?.victory;
      const reason = won
        ? victory && { title: victory.title, traits: '', message: victory.message }
        : { title: result.loser.defeat.error, traits: result.loser.defeat.traits, message: result.loser.defeat.message };
      verdict.hidden = !reason;
      heading.textContent = reason?.title ?? '';
      why.textContent = won ? 'Why you won' : 'Why you lost';
      traits.textContent = reason?.traits ?? '';
      traits.hidden = !reason?.traits;
      message.textContent = reason?.message ?? '';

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
