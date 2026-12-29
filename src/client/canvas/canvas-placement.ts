/** Minimal screen-space pan. Oversized objects stay centred in the usable area. */
export function axisShift(start: number, length: number, min: number, max: number): number {
  if (length > max - min) return (min + max - length) / 2 - start
  return Math.max(min, Math.min(start, max - length)) - start
}

/** Zoom out only when panning alone cannot fit a new card above the composer. */
export function revealCard(
  view: { x: number; y: number; zoom: number },
  card: { position: { x: number; y: number }; width?: number; height?: number },
  bounds: { left: number; right: number; top: number; bottom: number },
) {
  const { left, top, right, bottom } = bounds
  const { position, width = 0, height = 0 } = card
  const zoom = Math.max(0.1, Math.min(view.zoom, (right - left) / Math.max(1, width), (bottom - top) / Math.max(1, height)))
  // Preserve the current screen centre when the scale changes.
  const x = view.x + ((left + right) / 2 - view.x) * (1 - zoom / view.zoom)
  const y = view.y + ((top + bottom) / 2 - view.y) * (1 - zoom / view.zoom)
  return {
    x: x + axisShift(position.x * zoom + x, width * zoom, left, right),
    y: y + axisShift(position.y * zoom + y, height * zoom, top, bottom),
    zoom,
  }
}
