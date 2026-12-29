/** Minimal screen-space pan. Oversized objects stay centred in the usable area. */
export function axisShift(start: number, length: number, min: number, max: number): number {
  if (length > max - min) return (min + max - length) / 2 - start
  return Math.max(min, Math.min(start, max - length)) - start
}
