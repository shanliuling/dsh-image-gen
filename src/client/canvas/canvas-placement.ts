type ViewArea = { left: number; right: number; top: number; bottom: number }
export const MIN_CANVAS_ZOOM = 0.01
export const NODE_TOOLBAR_OFFSET = 34

/** Canvas coordinates relative to the visible controls, including the host studio toolbar. */
export function canvasArea(canvas: HTMLElement, reserveNodeToolbar = false): ViewArea {
  const rect = canvas.getBoundingClientRect()
  const area = { left: 12, top: 12, right: rect.width - 12, bottom: rect.height - 12 }
  // The outer header is zero-height, with its controls floating over the canvas.
  const header = canvas.closest('.dsh-ig-gallery-page-body')?.querySelectorAll('.dsh-ig-canvas-toolbar-left,.dsh-ig-canvas-toolbar-right')
  const overlays = [...header ?? [], ...canvas.querySelectorAll('.dsh-ig-rf-multi-pill,.dsh-ig-rf-toolbar,.sa-camera,.dsh-ig-rf-capsule')]
  for (const element of overlays) {
    const box = element.getBoundingClientRect()
    if (!box.width || !box.height || box.bottom <= rect.top || box.top >= rect.bottom) continue
    if (element.matches('.dsh-ig-canvas-toolbar-left,.dsh-ig-canvas-toolbar-right,.dsh-ig-rf-multi-pill')) {
      area.top = Math.max(area.top, box.bottom - rect.top + 12)
    } else if (element.classList.contains('dsh-ig-rf-toolbar') && getComputedStyle(element).flexDirection === 'column') {
      area.left = Math.max(area.left, box.right - rect.left + 12)
    } else {
      area.bottom = Math.min(area.bottom, box.top - rect.top - 12)
    }
  }
  if (reserveNodeToolbar) {
    const bar = canvas.querySelector('.dsh-ig-rf-node-actions')
    const height = (bar?.getBoundingClientRect().height || 42) + NODE_TOOLBAR_OFFSET
    if (area.bottom - area.top > height + 64) area.top += height
  }
  return area
}

export function fitCanvas(rect: { x: number; y: number; width: number; height: number }, area: ViewArea, maxZoom: number) {
  const zoom = Math.max(MIN_CANVAS_ZOOM, Math.min(maxZoom, (area.right - area.left) / Math.max(rect.width, 1),
    (area.bottom - area.top) / Math.max(rect.height, 1)))
  return {
    zoom,
    x: (area.left + area.right - (2 * rect.x + rect.width) * zoom) / 2,
    y: (area.top + area.bottom - (2 * rect.y + rect.height) * zoom) / 2,
  }
}

/** Minimal screen-space pan. Oversized objects stay centred in the usable area. */
export function axisShift(start: number, length: number, min: number, max: number): number {
  if (length > max - min) return (min + max - length) / 2 - start
  return Math.max(min, Math.min(start, max - length)) - start
}

/** Zoom out only when panning alone cannot fit a new card above the composer. */
export function revealCard(
  view: { x: number; y: number; zoom: number },
  card: { position: { x: number; y: number }; width?: number; height?: number },
  bounds: ViewArea,
) {
  const { left, top, right, bottom } = bounds
  const { position, width = 0, height = 0 } = card
  const zoom = Math.max(MIN_CANVAS_ZOOM, Math.min(view.zoom, (right - left) / Math.max(1, width), (bottom - top) / Math.max(1, height)))
  // Preserve the current screen centre when the scale changes.
  const x = view.x + ((left + right) / 2 - view.x) * (1 - zoom / view.zoom)
  const y = view.y + ((top + bottom) / 2 - view.y) * (1 - zoom / view.zoom)
  return {
    x: x + axisShift(position.x * zoom + x, width * zoom, left, right),
    y: y + axisShift(position.y * zoom + y, height * zoom, top, bottom),
    zoom,
  }
}
