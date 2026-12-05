// Fight controller (8.3): joystick, PUNCH and ULT, nothing else.

import { INPUT } from '@merge-conflict/shared/constants';
import { ButtonArt } from '../art/pad';
import { el } from '../dom';
import { HoldButton } from '../input/buttons';
import type { InputSender } from '../input/inputSender';
import { Joystick } from '../input/joystick';
import { screenNode, type Screen } from './screen';

export function fightScreen(input: InputSender): Screen {
  const node = screenNode('fight');

  let stickBits = 0;
  let buttonBits = 0;
  const push = () => input.set(stickBits | buttonBits);

  const stick = new Joystick((bits) => {
    stickBits = bits;
    push();
  });
  const punchArt = new ButtonArt('punch');
  const ultArt = new ButtonArt('ult');
  const hold = (bit: number, art: ButtonArt) => (pressed: boolean) => {
    art.setPressed(pressed);
    buttonBits = pressed ? buttonBits | bit : buttonBits & ~bit;
    push();
  };
  const punch = new HoldButton('punch', 'PUNCH', hold(INPUT.PUNCH, punchArt));
  const ult = new HoldButton('ult', 'ULT', hold(INPUT.ULT, ultArt), () => ultArt.deny());
  punch.node.append(punchArt.canvas);
  ult.node.append(ultArt.canvas);
  ult.setEnabled(false);

  const buttons = el('div', 'button-zone');
  buttons.append(ult.node, punch.node);
  const pad = el('div', 'pad');
  pad.append(stick.zone, buttons);

  const rotate = el('div', 'rotate-overlay');
  rotate.append(el('div', 'rotate-overlay__icon', '⟳'), el('p', 'headline', 'Rotate your phone'));

  node.append(pad, rotate);

  const releaseAll = () => {
    stick.release();
    punch.release();
    ult.release();
    input.reset();
  };
  const onVisibility = () => releaseAll();
  const portrait = window.matchMedia('(orientation: portrait)');
  const onOrientation = () => {
    rotate.hidden = !portrait.matches;
    pad.inert = portrait.matches;
    if (portrait.matches) releaseAll();
  };
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', onVisibility);
  pad.addEventListener('pointercancel', releaseAll);
  portrait.addEventListener('change', onOrientation);
  onOrientation();
  input.start();

  let frame = requestAnimationFrame(function draw(now) {
    punchArt.frame(now);
    ultArt.frame(now);
    frame = requestAnimationFrame(draw);
  });

  let reversedTimer: ReturnType<typeof setTimeout> | undefined;
  const setReversed = (msLeft: number) => {
    clearTimeout(reversedTimer);
    stick.setMirrored(msLeft > 0);
    if (msLeft > 0) reversedTimer = setTimeout(() => setReversed(0), msLeft);
  };

  let lastHud: unknown = null;
  return {
    node,
    update(state) {
      node.dataset.slot = String(state.you?.slot ?? '');

      const hudMsg = state.hud;
      // Only react to new hud messages, so the mirror timer is not restarted.
      if (hudMsg === lastHud) return;
      lastHud = hudMsg;
      const ready = hudMsg?.ultReady ?? false;
      ultArt.setCharge(Math.min(1, (hudMsg?.meter ?? 0) / 100), ready);
      ult.node.classList.toggle('is-ready', ready);
      ult.setEnabled(ready);
      setReversed(hudMsg?.effects.find((e) => e.name === 'REVERSED')?.msLeft ?? 0);
    },
    destroy() {
      releaseAll();
      input.stop();
      clearTimeout(reversedTimer);
      cancelAnimationFrame(frame);
      window.removeEventListener('blur', releaseAll);
      document.removeEventListener('visibilitychange', onVisibility);
      portrait.removeEventListener('change', onOrientation);
    },
  };
}
