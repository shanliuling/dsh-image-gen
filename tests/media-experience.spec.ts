import { afterEach, describe, expect, it, vi } from 'vitest'
import { readBrowse, saveBrowse } from '../src/client/inspiration-browse.js'
import { fitCanvas, revealCard } from '../src/client/canvas/canvas-placement.js'
import { taskMessage } from '../src/client/canvas/task-message.js'

describe('inspiration browsing', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('restores filters and position only in the same workspace and surface', () => {
    const memory = new Map()
    vi.stubGlobal('sessionStorage', { getItem: (key: string) => memory.get(key), setItem: (key: string, value: string) => memory.set(key, value) })
    const state = { ...readBrowse('A', false), search: '水彩', filters: true, onlyFavorites: true, visibleLimit: 156, scrollTop: 963, style: 'ink' }
    saveBrowse('A', false, state)
    expect(readBrowse('A', false)).toEqual(state)
    expect(readBrowse('B', false).search).toBe('')
    expect(readBrowse('A', true).search).toBe('')
    memory.forEach((_, key) => memory.set(key, '{'))
    expect(readBrowse('A', false).scrollTop).toBe(0)
  })
  it('keeps browsing usable when storage is blocked', () => {
    vi.stubGlobal('sessionStorage', undefined)
    const initial = readBrowse('A', false)
    expect(initial.visibleLimit).toBe(60)
    expect(() => saveBrowse('A', false, initial)).not.toThrow()
  })
})

describe('fit view with overlays', () => {
  it('pans a selected shot only as far as needed after adding the last frame', () => {
    const view = { x: 255, y: 273, zoom: 0.2 }
    const card = { position: { x: 0, y: 0 }, width: 305, height: 305 }
    const area = { left: 12, right: 437, top: 145, bottom: 334 }
    expect(revealCard(view, card, area)).toEqual(view)
    expect(revealCard(view, card, { ...area, bottom: 296 })).toEqual({ ...view, y: 235 })
  })
  it('fits all 21 existing nodes in the 449px sidebar below ten percent zoom', () => {
    const rect = { x: -1580, y: -930, width: 5380, height: 1600 }
    const area = { left: 12, right: 437, top: 68, bottom: 324 }
    const view = fitCanvas(rect, area, 1.25)
    expect(view.x + rect.x * view.zoom).toBeCloseTo(12)
    expect(view.x + (rect.x + rect.width) * view.zoom).toBeCloseTo(437)
  })
  it('centers all content between the top strip and the composer in a narrow panel', () => {
    const rect = { x: -120, y: -340, width: 610, height: 920 }
    const area = { left: 12, right: 434, top: 115, bottom: 320 }
    const camera = fitCanvas(rect, area, 1.25)
    expect(camera.y + rect.y * camera.zoom).toBeCloseTo(area.top)
    expect(camera.y + (rect.y + rect.height) * camera.zoom).toBeCloseTo(area.bottom)
    expect(camera.x + (rect.x + rect.width / 2) * camera.zoom).toBeCloseTo(223)
    expect(fitCanvas({ ...rect, width: 50, height: 50 }, area, 1.25).zoom).toBe(1.25)
  })
})

describe('task history', () => {
  it.each([
    ['Submit video HTTP 400: Invalid request: Model wan3.0-video requires the dedicated Alibaba Bailian API', '渠道'],
    ['HTTP 401 the API key ending in SECRET', '授权'],
    ['HTTP 402 payment required', '额度'],
    ['HTTP 429 monthly spending cap', '额度'],
    ['HTTP 429 too many requests', '频繁'],
    ['HTTP 502 Bad gateway', '稍后'],
    ['Failed to fetch', '网络'],
    ['ETIMEDOUT', '超时'],
  ])('explains %s without leaking request details', (reason, hint) => {
    const message = taskMessage(reason + ' /v1/videos?token=SECRET (request_id: abc123)', true)
    expect(message).toContain(hint)
    expect(message).not.toMatch(/SECRET|abc123|videos|API/)
  })
  it('preserves short local guidance and handles unfamiliar technical errors', () => {
    expect(taskMessage('请选择一张首帧图', true)).toBe('请选择一张首帧图')
    expect(taskMessage('Unknown error C:\\Users\\name\\files', true)).not.toContain('Users')
    expect(taskMessage('HTTP 503', false)).toContain('later')
  })
})
