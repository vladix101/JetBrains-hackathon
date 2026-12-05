// Keep the screen awake (8.1).
// NoSleep.js uses navigator.wakeLock where available (HTTPS) and falls back to a
// hidden looping video on plain HTTP. Best effort.

import NoSleep from 'nosleep.js';

export function keepAwake(): void {
  const noSleep = new NoSleep();
  let pending = false;
  const enable = async () => {
    if (pending || noSleep.isEnabled) return;
    pending = true;
    try {
      await noSleep.enable();
    } catch {
      // retried on the next touch
    } finally {
      pending = false;
    }
  };
  // The video fallback may only start from a user gesture.
  for (const type of ['pointerup', 'click']) {
    document.addEventListener(type, () => void enable(), { capture: true });
  }
}
