/**
 * Freehand stroke geometry helpers backed by `perfect-freehand`.
 * Pure functions so sketching, multi-stroke grouping, and hit-testing are unit-testable.
 */
import { getStroke } from 'perfect-freehand'
import type { CanvasDrawNode, CanvasStroke } from './canvas-types.js'

const STROKE_OPTIONS = {
  thinning: 0.45,
  smoothing: 0.55,
  streamline: 0.45,
  simulatePressure: false,
} as const

/** Convert a closed polygon outline from `perfect-freehand` into a smooth quadratic SVG path. */
export function strokeOutlineToSvgPath(points: readonly (readonly number[])[]): string {
  const len = points.length
  if (len === 0) return ''
  const first = points[0]
  if (first === undefined) return ''
  if (len === 1) {
    const x = first[0] ?? 0
    const y = first[1] ?? 0
    return `M ${x.toFixed(2)} ${y.toFixed(2)} Z`
  }
  const second = points[1] ?? first
  const parts: string[] = [
    `M ${(first[0] ?? 0).toFixed(2)} ${(first[1] ?? 0).toFixed(2)}`,
    `Q ${(first[0] ?? 0).toFixed(2)} ${(first[1] ?? 0).toFixed(2)} ${(((first[0] ?? 0) + (second[0] ?? 0)) / 2).toFixed(2)} ${(((first[1] ?? 0) + (second[1] ?? 0)) / 2).toFixed(2)}`,
  ]
  for (let i = 1; i < len; i++) {
    const curr = points[i]
    const next = points[(i + 1) % len]
    if (curr === undefined || next === undefined) continue
    const cx = curr[0] ?? 0
    const cy = curr[1] ?? 0
    const nx = next[0] ?? 0
    const ny = next[1] ?? 0
    parts.push(`Q ${cx.toFixed(2)} ${cy.toFixed(2)} ${((cx + nx) / 2).toFixed(2)} ${((cy + ny) / 2).toFixed(2)}`)
  }
  parts.push('Z')
  return parts.join(' ')
}

/** Generate the SVG path `d` string for one stored stroke in node-local coordinates. */
export function renderStrokeSvgPath(stroke: CanvasStroke): string {
  if (stroke.points.length === 0) return ''
  if (stroke.points.length === 1) {
    const pt = stroke.points[0]
    if (pt === undefined) return ''
    const r = Math.max(1, stroke.size / 2)
    return `M ${(pt[0] - r).toFixed(2)} ${pt[1].toFixed(2)} a ${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(r * 2).toFixed(2)} 0 a ${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(-r * 2).toFixed(2)} 0 Z`
  }
  const hasRealPressure = stroke.points.some(p => p[2] > 0 && Math.abs(p[2] - 0.5) > 0.01)
  const outline = getStroke(stroke.points, {
    ...STROKE_OPTIONS,
    size: stroke.size,
    simulatePressure: !hasRealPressure,
  })
  return strokeOutlineToSvgPath(outline)
}

/** Compute tight world bounds (with stroke-radius padding) around a list of world points. */
export function strokeWorldBounds(
  worldPoints: readonly (readonly [number, number, number])[],
  size: number,
): { minX: number; minY: number; maxX: number; maxY: number } {
  const pad = Math.max(4, size * 0.8)
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of worldPoints) {
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: pad * 2, maxY: pad * 2 }
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad }
}

export interface NormalizedDrawNodeBox {
  x: number
  y: number
  width: number
  height: number
  stroke: CanvasStroke
}

/** Shift world-space stroke points into a tight local box suitable for a DrawNode. */
export function normalizePointsToDrawNode(
  worldPoints: readonly (readonly [number, number, number])[],
  color: string,
  size: number,
  id: string,
): NormalizedDrawNodeBox {
  const bounds = strokeWorldBounds(worldPoints, size)
  const x = bounds.minX
  const y = bounds.minY
  const width = Math.max(12, bounds.maxX - bounds.minX)
  const height = Math.max(12, bounds.maxY - bounds.minY)
  const localPoints: [number, number, number][] = worldPoints.map(([px, py, pressure]) => [
    px - x,
    py - y,
    pressure,
  ])
  return {
    x,
    y,
    width,
    height,
    stroke: { id, points: localPoints, color, size },
  }
}

/** Compute the minimum edge distance between a point's bounds and an existing node's bounds. */
export function boundsGap(
  a: { minX: number; minY: number; maxX: number; maxY: number },
  b: { minX: number; minY: number; maxX: number; maxY: number },
): number {
  const dx = Math.max(0, a.minX - b.maxX, b.minX - a.maxX)
  const dy = Math.max(0, a.minY - b.maxY, b.minY - a.maxY)
  return Math.hypot(dx, dy)
}

/**
 * Merge a new world-space stroke into an existing DrawNode so rapid multi-stroke
 * sketches (e.g. stick figures) remain one movable/selectable unit.
 */
export function mergeStrokeIntoDrawNode(
  node: CanvasDrawNode,
  worldPoints: readonly (readonly [number, number, number])[],
  color: string,
  size: number,
  strokeId: string,
): CanvasDrawNode {
  const prevW = typeof node.width === 'number' && node.width > 0 ? node.width : 12
  const prevH = typeof node.height === 'number' && node.height > 0 ? node.height : 12
  const nextBounds = strokeWorldBounds(worldPoints, size)
  const minX = Math.min(node.position.x, nextBounds.minX)
  const minY = Math.min(node.position.y, nextBounds.minY)
  const maxX = Math.max(node.position.x + prevW, nextBounds.maxX)
  const maxY = Math.max(node.position.y + prevH, nextBounds.maxY)

  const shiftX = node.position.x - minX
  const shiftY = node.position.y - minY

  const shiftedExisting: CanvasStroke[] = node.data.strokes.map(stroke => ({
    ...stroke,
    points: stroke.points.map(([px, py, pressure]) => [px + shiftX, py + shiftY, pressure]),
  }))
  const newStroke: CanvasStroke = {
    id: strokeId,
    color,
    size,
    points: worldPoints.map(([px, py, pressure]) => [px - minX, py - minY, pressure]),
  }

  const width = Math.max(12, maxX - minX)
  const height = Math.max(12, maxY - minY)

  return {
    ...node,
    position: { x: minX, y: minY },
    width,
    height,
    style: { ...node.style, width, height },
    data: {
      ...node.data,
      strokes: [...shiftedExisting, newStroke],
    },
  }
}

/** Hit-test a world-space point against any stroke segment inside a DrawNode. */
export function pointHitsDrawNode(
  worldX: number,
  worldY: number,
  node: CanvasDrawNode,
  radius: number,
): boolean {
  const lx = worldX - node.position.x
  const ly = worldY - node.position.y
  for (const stroke of node.data.strokes) {
    const threshold = Math.max(radius, stroke.size * 0.75)
    const thresholdSq = threshold * threshold
    const pts = stroke.points
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]
      if (a === undefined) continue
      const b = pts[i + 1] ?? a
      if (distanceToSegmentSq(lx, ly, a[0], a[1], b[0], b[1]) <= thresholdSq) {
        return true
      }
    }
  }
  return false
}

function distanceToSegmentSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const abx = bx - ax
  const aby = by - ay
  const lenSq = abx * abx + aby * aby
  if (lenSq === 0) return (px - ax) * (px - ax) + (py - ay) * (py - ay)
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq))
  const cx = ax + t * abx
  const cy = ay + t * aby
  return (px - cx) * (px - cx) + (py - cy) * (py - cy)
}
