// Loading screen (8.2): "LOADING...", the tip of the day and a mock progress bar.
// Design source: temp-assets/LoadingScene.ts.

import { LoadingProgress, SEGMENTS, tipAnimation, titleDots } from '@merge-conflict/shared/loading';
import { el } from '../dom';
import { screenNode, type Screen } from './screen';

const FRAME_MS = 30;

export function loadingScreen(): Screen {
  const node = screenNode('loading');

  const dots = el('span', 'loading__dots');
  const title = el('h1', 'loading__title', 'LOADING');
  title.append(dots);

  const header = el('header', 'tip-panel__header');
  header.append(el('span', 'tip-panel__bulb'), el('h2', 'tip-panel__heading', 'TIP OF THE DAY'));
  const typed = el('span', 'tip__typed');
  const caret = el('span', 'tip__caret');
  // The not yet typed text stays in place, invisible, so lines never re-wrap.
  const rest = el('span', 'tip__rest');
  const tip = el('p', 'tip');
  tip.append(typed, caret, rest);
  const row = el('div', 'tip-panel__row');
  row.append(el('span', 'tip-panel__mark', '+'), tip);
  const panel = el('div', 'tip-panel');
  panel.append(header, row);

  const label = el('span', 'loading__label');
  const percent = el('span', 'loading__percent');
  const status = el('div', 'loading__status');
  status.append(label, percent);
  const segments = Array.from({ length: SEGMENTS }, () => el('span', 'loading__segment'));
  const bar = el('div', 'loading__bar');
  bar.setAttribute('role', 'progressbar');
  bar.append(...segments);
  const file = el('p', 'loading__file');
  const progressArea = el('div', 'loading__progress');
  progressArea.append(status, bar, file);

  node.append(title, panel, progressArea, el('div', 'scanlines'));

  let text = '';
  let progress: LoadingProgress | null = null;
  let startedAt = 0;
  let timer: ReturnType<typeof setInterval> | undefined;

  const frame = () => {
    if (!progress) return;
    const elapsed = performance.now() - startedAt;
    progress.advance(elapsed);

    const { chars, highlight, caret: caretOn } = tipAnimation(elapsed, text.length);
    typed.textContent = text.slice(0, chars);
    rest.textContent = text.slice(chars);
    caret.classList.toggle('is-on', caretOn);
    row.style.setProperty('--highlight', String(highlight));

    dots.textContent = titleDots(elapsed);
    label.textContent = progress.ready ? progress.label : `${progress.label}${titleDots(elapsed)}`;
    percent.textContent = `${Math.floor(progress.progress)}%`;
    file.textContent = progress.file;
    progressArea.classList.toggle('is-ready', progress.ready);
    progressArea.style.setProperty('--phase', progress.color);
    const filled = progress.filledSegments;
    segments.forEach((segment, i) => segment.classList.toggle('is-filled', i < filled));
  };

  return {
    node,
    update(state) {
      const phase = state.phase?.phase === 'LOADING' ? state.phase : null;
      if (!phase || progress) return;
      text = phase.tip.text;
      tip.setAttribute('aria-label', text);
      progress = new LoadingProgress(phase.minMs);
      startedAt = performance.now();
      timer = setInterval(frame, FRAME_MS);
      frame();
    },
    destroy() {
      clearInterval(timer);
    },
  };
}
