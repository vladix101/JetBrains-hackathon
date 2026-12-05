// Vibration (8.1). Android only; never rely on it.

export function vibrate(pattern: number[]): void {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // blocked before the first user gesture on some browsers
  }
}
