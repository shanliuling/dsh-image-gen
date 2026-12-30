import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { axisShift } from '../src/client/canvas/canvas-placement.js'
import { CanvasRecentGrid, recentGridMetrics } from '../src/client/gallery-grid.js'

describe('canvas space reserved for floating controls', () => {
  it('leaves an already visible node in place', () => {
    expect(axisShift(50, 320, 24, 396)).toBe(0)
  })

  it('reveals the full object at either edge without moving further than needed', () => {
    expect(axisShift(-40, 320, 24, 396)).toBe(64)
    expect(axisShift(220, 320, 24, 396)).toBe(-144)
    expect(axisShift(65, 42, 94, 470)).toBe(29)
  })

  it('centres an oversized node instead of oscillating between edges', () => {
    const shift = axisShift(30, 800, 24, 396)
    expect(30 + shift + 400).toBe(210)
    expect(axisShift(30 + shift, 800, 24, 396)).toBe(0)
  })
})

describe('canvas recent images', () => {
  it.each([[0, 1], [68, 1], [78, 1], [161, 1], [162, 2], [245, 2], [246, 3], [266, 3]])(
    'fits the inner width %i into %i columns',
    (width, expected) => {
      const { columns, estimate, gap } = recentGridMetrics(width)
      expect(columns).toBe(expected)
      expect(estimate).toBeGreaterThan(0)
      expect(gap).toBe(6)
      if (width > 0) expect(estimate * columns + gap * (columns - 1)).toBeCloseTo(width)
    },
  )

  it('keeps all indices available without ResizeObserver even above the threshold', () => {
    const rows = Array.from({ length: 121 }, (_, i) => ({ id: 'img-' + i }))
    const html = renderToStaticMarkup(createElement(CanvasRecentGrid, {
      rows,
      children: (item, index) => createElement('span', { key: item.id }, item.id + '/' + index),
    }))
    expect(html).toContain('img-120/120')
    expect(html.match(/<span>/g)).toHaveLength(121)
  })
})
