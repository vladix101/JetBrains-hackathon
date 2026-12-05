// Fullscreen on touch devices (8.1). Browsers only allow it from a user gesture,
// so it is entered on a tap, and again on the next tap after the user leaves it.
// iPhone Safari has no page fullscreen; there this does nothing.

type PrefixedElement = HTMLElement & { webkitRequestFullscreen?: () => void };
type PrefixedDocument = Document & { webkitFullscreenElement?: Element | null };

function enterFullscreen(): void {
  const doc = document as PrefixedDocument;
  if (doc.fullscreenElement || doc.webkitFullscreenElement) return;
  const root = document.documentElement as PrefixedElement;
  try {
    if (root.requestFullscreen) {
      // Refusals are fine: the page works the same without fullscreen.
      root.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    } else {
      root.webkitRequestFullscreen?.();
    }
  } catch {
    // unsupported
  }
}

export function fullscreenOnTap(): void {
  // Not on desktop, where a click taking over the monitor is unwanted.
  if (!window.matchMedia('(pointer: coarse)').matches) return;
  document.addEventListener(
    'click',
    (e) => {
      // Links open a new tab; leave the gesture to them.
      if (e.target instanceof Element && e.target.closest('a')) return;
      enterFullscreen();
    },
    { capture: true },
  );
  // The controller's buttons and stick cancel `click`, so listen for the lift too.
  document.addEventListener(
    'pointerup',
    (e) => {
      if (e.target instanceof Element && e.target.closest('.pad')) enterFullscreen();
    },
    { capture: true },
  );
}
