import { describe, expect, it } from 'vitest'
import {
  boundsGap,
  mergeStrokeIntoDrawNode,
  normalizePointsToDrawNode,
  pointHitsDrawNode,
  renderStrokeSvgPath,
  strokeOutlineToSvgPath,
} from '../src/client/canvas/canvas-stroke.js'
import type { CanvasDrawNode } from '../src/client/canvas/canvas-types.js'

describe('canvas stroke helpers (perfect-freehand)', () => {
  it('renders an empty path for empty points and a closed SVG path for valid strokes', () => {
    expect(strokeOutlineToSvgPath([])).toBe('')
    expect(renderStrokeSvgPath({ id: 's1', points: [], color: '#ef4444', size: 6 })).toBe('')
    const dotPath = renderStrokeSvgPath({ id: 's2', points: [[10, 10, 0.5]], color: '#ef4444', size: 6 })
    expect(dotPath).toContain('M ')
    expect(dotPath).toContain('Z')
    const linePath = renderStrokeSvgPath({
      id: 's3',
      points: [[0, 0, 0.4], [20, 10, 0.6], [40, 20, 0.8]],
      color: '#18181b',
      size: 6,
    })
    expect(linePath).toContain('Q ')
    expect(linePath).toContain('Z')
  })

  it('normalizes world coordinates into a tight local DrawNode box', () => {
    const box = normalizePointsToDrawNode(
      [[100, 200, 0.5], [150, 240, 0.5]],
      '#ef4444',
      6,
      'stroke-1',
    )
    expect(box.x).toBeLessThan(100)
    expect(box.y).toBeLessThan(200)
    expect(box.width).toBeGreaterThan(50)
    expect(box.height).toBeGreaterThan(40)
    expect(box.stroke.points[0]?.[0]).toBeCloseTo(100 - box.x)
    expect(box.stroke.points[0]?.[1]).toBeCloseTo(200 - box.y)
  })

  it('merges a rapid follow-up stroke and shifts existing points cleanly', () => {
    const first = normalizePointsToDrawNode([[100, 100, 0.5], [120, 120, 0.5]], '#18181b', 6, 's1')
    const initialNode: CanvasDrawNode = {
      id: 'draw-1',
      type: 'draw',
      position: { x: first.x, y: first.y },
      width: first.width,
      height: first.height,
      data: { kind: 'draw', strokes: [first.stroke] },
    }
    const merged = mergeStrokeIntoDrawNode(initialNode, [[80, 110, 0.5], [110, 150, 0.5]], '#ef4444', 6, 's2')
    expect(merged.data.strokes).toHaveLength(2)
    expect(merged.position.x).toBeLessThan(initialNode.position.x)
    expect((merged.width ?? 0)).toBeGreaterThan((initialNode.width ?? 0))
    expect((merged.height ?? 0)).toBeGreaterThan((initialNode.height ?? 0))
    // Original point (100, 100) keeps its exact world position after shifting.
    const shiftedX = merged.position.x + (merged.data.strokes[0]?.points[0]?.[0] ?? 0)
    const shiftedY = merged.position.y + (merged.data.strokes[0]?.points[0]?.[1] ?? 0)
    expect(shiftedX).toBeCloseTo(100)
    expect(shiftedY).toBeCloseTo(100)
  })

  it('hit-tests strokes accurately for the eraser tool', () => {
    const first = normalizePointsToDrawNode([[100, 100, 0.5], [200, 100, 0.5]], '#ef4444', 6, 's1')
    const node: CanvasDrawNode = {
      id: 'draw-1',
      type: 'draw',
      position: { x: first.x, y: first.y },
      width: first.width,
      height: first.height,
      data: { kind: 'draw', strokes: [first.stroke] },
    }
    expect(pointHitsDrawNode(150, 102, node, 10)).toBe(true)
    expect(pointHitsDrawNode(150, 180, node, 10)).toBe(false)
  })

  it('computes gaps between world bounds accurately', () => {
    const a = { minX: 0, minY: 0, maxX: 100, maxY: 100 }
    const b = { minX: 130, minY: 140, maxX: 200, maxY: 200 }
    expect(boundsGap(a, b)).toBeCloseTo(50)
    expect(boundsGap(a, { minX: 50, minY: 50, maxX: 120, maxY: 120 })).toBe(0)
  })
})
