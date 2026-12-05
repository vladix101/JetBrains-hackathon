// Join URL construction (7.3).

import type { Slot } from '@merge-conflict/shared/constants';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** A tunnel or LAN origin is what phones should use; localhost is not, so ask the server then. */
export function joinBase(location: { hostname: string; origin: string }, lanBaseUrl: string | null): string {
  const base = LOCAL_HOSTS.has(location.hostname) && lanBaseUrl ? lanBaseUrl : location.origin;
  return base.replace(/\/+$/, '');
}

/** Without a slot this is the queue-only link. */
export function joinUrl(base: string, slot?: Slot): string {
  return slot ? `${base}/play/?slot=${slot}` : `${base}/play/`;
}
