// Index math for the character select carousel.

export function wrapIndex(index: number, length: number): number {
  return ((index % length) + length) % length;
}

/** Position relative to the selected item: 0 = spotlight, -1 / 1 = neighbours, others hidden. */
export function carouselOffset(index: number, selected: number, length: number): number {
  const offset = wrapIndex(index - selected, length);
  return offset > length / 2 ? offset - length : offset;
}
