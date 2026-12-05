// PUNCH and ULT hold buttons (8.3). Each tracks its own pointers, so they work
// while the other thumb is on the stick.

import { el } from '../dom';

export class HoldButton {
  readonly node: HTMLButtonElement;
  private pointers = new Set<number>();
  private enabled = true;
  private pressed = false;

  constructor(
    name: string,
    label: string,
    private onChange: (pressed: boolean) => void,
    /** A tap while the button is disabled. */
    onDenied?: () => void,
  ) {
    this.node = el('button', `action-button action-button--${name}`);
    this.node.type = 'button';
    // The buttons show pictures only; the label names them for screen readers.
    this.node.setAttribute('aria-label', label);

    this.node.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!this.enabled) {
        onDenied?.();
        return;
      }
      this.node.setPointerCapture?.(e.pointerId);
      this.pointers.add(e.pointerId);
      this.update();
    });
    const end = (e: PointerEvent) => {
      if (this.pointers.delete(e.pointerId)) this.update();
    };
    this.node.addEventListener('pointerup', end);
    this.node.addEventListener('lostpointercapture', end);
  }

  /** A disabled button never reports a press; disabling releases a held one. */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    // aria-disabled instead of `disabled`, so pointerup still arrives.
    this.node.setAttribute('aria-disabled', String(!enabled));
    if (!enabled) this.release();
  }

  release(): void {
    this.pointers.clear();
    this.update();
  }

  private update(): void {
    const pressed = this.pointers.size > 0;
    this.node.classList.toggle('is-pressed', pressed);
    if (pressed === this.pressed) return;
    this.pressed = pressed;
    this.onChange(pressed);
  }
}
