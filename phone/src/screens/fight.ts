// Fight controller (8.3).

import { INPUT } from '@merge-conflict/shared/constants';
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
  const hold = (bit: number) => (pressed: boolean) => {
    buttonBits = pressed ? buttonBits | bit : buttonBits & ~bit;
    push();
  };
  const punch = new HoldButton('punch', 'PUNCH', hold(INPUT.PUNCH));
  const ult = new HoldButton('ult', 'ULT', hold(INPUT.ULT));
  ult.setEnabled(false);

  const slotBadge = el('span', 'hud__slot');
  const hpBar = el('div', 'hud__hp');
  const hpText = el('span', 'hud__hp-text');
  hpBar.append(el('div', 'hud__hp-fill'), hpText);
  const link = el('span', 'hud__link');
  const hud = el('header', 'hud');
  hud.append(slotBadge, hpBar, link);

  const banner = el('div', 'banner', 'Hypnotized!');
  banner.hidden = true;

  const buttons = el('div', 'button-zone');
  buttons.append(ult.node, punch.node);
  const pad = el('div', 'pad');
  pad.append(stick.zone, buttons);

  const rotate = el('div', 'rotate-overlay');
  rotate.append(el('div', 'rotate-overlay__icon', '⟳'), el('p', 'headline', 'Rotate your phone'));

  node.append(hud, banner, pad, rotate);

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

  let reversedTimer: ReturnType<typeof setTimeout> | undefined;
  const setReversed = (msLeft: number) => {
    clearTimeout(reversedTimer);
    stick.setMirrored(msLeft > 0);
    banner.hidden = msLeft <= 0;
    if (msLeft > 0) reversedTimer = setTimeout(() => setReversed(0), msLeft);
  };

  let lastHud: unknown = null;
  return {
    node,
    update(state) {
      const slot = state.you?.slot;
      node.dataset.slot = String(slot ?? '');
      slotBadge.textContent = `P${slot ?? '?'}`;
      link.dataset.connected = String(state.connected);
      link.textContent = state.connected ? 'online' : 'offline';

      const hudMsg = state.hud;
      // Only react to new hud messages, so the banner timer is not restarted.
      if (hudMsg === lastHud) return;
      lastHud = hudMsg;
      const hp = hudMsg ? Math.max(0, hudMsg.hp / hudMsg.maxHp) : 1;
      hpBar.style.setProperty('--value', String(hp));
      hpText.textContent = hudMsg ? `${Math.ceil(hudMsg.hp)} / ${hudMsg.maxHp}` : '';
      const ready = hudMsg?.ultReady ?? false;
      ult.node.style.setProperty('--meter', String(Math.min(1, (hudMsg?.meter ?? 0) / 100)));
      ult.node.classList.toggle('is-ready', ready);
      ult.setEnabled(ready);
      setReversed(hudMsg?.effects.find((e) => e.name === 'REVERSED')?.msLeft ?? 0);
    },
    destroy() {
      releaseAll();
      input.stop();
      clearTimeout(reversedTimer);
      window.removeEventListener('blur', releaseAll);
      document.removeEventListener('visibilitychange', onVisibility);
      portrait.removeEventListener('change', onOrientation);
    },
  };
}
