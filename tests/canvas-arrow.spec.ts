import { describe, expect, it } from 'vitest'
import {
  ARROW_MIN_LENGTH,
  arrowHeadGeometry,
  arrowWorldEndpoints,
  normalizeArrowPoints,
  pointHitsArrowNode,
} from '../src/client/canvas/canvas-arrow.js'

describe('canvas-arrow geometry', () => {
  it('round-trips world endpoints across diagonal, reverse, horizontal, and vertical arrows', () => {
    const cases = [
      { x1: 100, y1: 120, x2: 260, y2: 210, sw: 3 },
      { x1: 300, y1: 240, x2: 110, y2: 90, sw: 4 },
      { x1: 40, y1: 100, x2: 200, y2: 100, sw: 2 },
      { x1: 150, y1: 20, x2: 150, y2: 180, sw: 6 },
    ]
    for (const c of cases) {
      const box = normalizeArrowPoints(c.x1, c.y1, c.x2, c.y2, c.sw)
      expect(box.width).toBeGreaterThanOrEqual(32)
      expect(box.height).toBeGreaterThanOrEqual(32)
      expect(box.startX).toBeGreaterThanOrEqual(16)
      expect(box.startY).toBeGreaterThanOrEqual(16)
      expect(box.endX).toBeLessThanOrEqual(box.width - 16)
      expect(box.endY).toBeLessThanOrEqual(box.height - 16)
      const roundTrip = arrowWorldEndpoints({
        position: { x: box.x, y: box.y },
        data: { startX: box.startX, startY: box.startY, endX: box.endX, endY: box.endY },
      })
      expect(roundTrip).toEqual({ x1: c.x1, y1: c.y1, x2: c.x2, y2: c.y2 })
    }
  })

  it('computes arrowhead triangles, clamps short arrows, and rejects zero-length segments', () => {
    expect(arrowHeadGeometry(10, 10, 10, 10, 3)).toBeNull()

    const normal = arrowHeadGeometry(0, 0, 100, 0, 3)!
    expect(normal.tipX).toBeCloseTo(100)
    expect(normal.tipY).toBeCloseTo(0)
    expect(normal.shaftEndX).toBeLessThan(100)
    expect(normal.leftY).toBeGreaterThan(0)
    expect(normal.rightY).toBeLessThan(0)

    const short = arrowHeadGeometry(0, 0, ARROW_MIN_LENGTH, 0, 8)!
    expect(short.tipX - short.leftX).toBeLessThanOrEqual(ARROW_MIN_LENGTH * 0.45 + 0.001)
    expect(short.shaftEndX).toBeGreaterThan(0)
  })

  it('hit-tests along the shaft and tip without matching empty bounding-box corners', () => {
    const box = normalizeArrowPoints(0, 0, 200, 200, 3)
    const node = {
      position: { x: box.x, y: box.y },
      data: { startX: box.startX, startY: box.startY, endX: box.endX, endY: box.endY, strokeWidth: 3 },
    }
    expect(pointHitsArrowNode(100, 100, node, 12)).toBe(true)
    expect(pointHitsArrowNode(200, 200, node, 12)).toBe(true)
    expect(pointHitsArrowNode(106, 94, node, 12)).toBe(true)
    // Top-right and bottom-left corners are far from the diagonal shaft.
    expect(pointHitsArrowNode(190, 10, node, 12)).toBe(false)
    expect(pointHitsArrowNode(10, 190, node, 12)).toBe(false)
  })
})
