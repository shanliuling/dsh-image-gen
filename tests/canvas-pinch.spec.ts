import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createCanvasPinchMarker } from '../src/client/canvas/canvas-pinch.js'

const pinch = { type: 'wheel', ctrlKey: true }
const scroll = { type: 'wheel', ctrlKey: false }
function setup() {
  const element = { setAttribute: vi.fn(), removeAttribute: vi.fn() }
  const ref: { current: typeof element | null } = { current: element }
  return { element, ref, marker: createCanvasPinchMarker(ref) }
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

it('detects a pinch during a pane drag even without another move-start', () => {
  const { element, marker } = setup()
  marker.move({ type: 'mousedown', ctrlKey: false })
  marker.move({ type: 'mousemove', ctrlKey: true })
  marker.move(null)
  expect(element.setAttribute).not.toHaveBeenCalled()
  marker.move(pinch)
  expect(element.setAttribute).toHaveBeenCalledWith('data-pinching', '')
  vi.advanceTimersByTime(150)
  expect(element.removeAttribute).toHaveBeenCalledWith('data-pinching')
})

it('keeps the hint until the last pinch settles, independently of plain scrolling', () => {
  const { element, marker } = setup()
  marker.move(scroll)
  expect(vi.getTimerCount()).toBe(0)
  vi.advanceTimersByTime(100)
  marker.move(pinch)
  vi.advanceTimersByTime(60) // The earlier scroll has ended.
  expect(element.removeAttribute).not.toHaveBeenCalled()
  marker.move(pinch)
  vi.advanceTimersByTime(100)
  marker.move(scroll)
  vi.advanceTimersByTime(49)
  expect(element.removeAttribute).not.toHaveBeenCalled()
  expect(element.setAttribute).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(1)
  expect(element.removeAttribute).toHaveBeenCalledTimes(1)
})

it('cancels the timer and clears the original wrapper even after detach', () => {
  const { element, ref, marker } = setup()
  marker.move(pinch)
  ref.current = null
  marker.clear()
  expect(vi.getTimerCount()).toBe(0)
  expect(element.removeAttribute).toHaveBeenCalledWith('data-pinching')
})
