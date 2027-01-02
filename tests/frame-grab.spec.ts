import { describe, expect, it } from 'vitest'
import { frameTime } from '../src/client/frame-grab.js'

describe('video frame selection', () => {
  it('keeps the displayed first frame, including a short metadata seek', () => {
    for (const time of [0, 0.01, 0.05, 1.497]) expect(frameTime('current', time)).toBe(time)
  })
  it('defaults to the start for an unmounted or loading player and reserves undefined for tail', () => {
    for (const time of [undefined, -1, NaN, Infinity]) expect(frameTime('current', time)).toBe(0)
    expect(frameTime('tail', 0)).toBeUndefined()
    expect(frameTime('tail', 1.497)).toBeUndefined()
  })
})
