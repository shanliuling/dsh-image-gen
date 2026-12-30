import { afterEach, describe, expect, it, vi } from 'vitest'
import { storedGalleryTab } from '../src/client/gallery-view.js'

afterEach(() => vi.unstubAllGlobals())

function stubStorage(map: Record<string, string>) {
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => map[key] ?? null,
    setItem: (key: string, value: string) => { map[key] = value },
  })
}

describe('storedGalleryTab', () => {
  it('restores canvas and all active tabs, migrating retired studio to canvas', () => {
    for (const tab of ['gallery', 'canvas', 'inspiration', 'favorites', 'video-studio'] as const) {
      stubStorage({ 'k': tab })
      expect(storedGalleryTab('k', 'gallery')).toBe(tab)
    }
    stubStorage({ 'k': 'studio' })
    expect(storedGalleryTab('k', 'gallery')).toBe('canvas')
  })

  it('falls back to the provided default for unknown or missing values', () => {
    stubStorage({ 'k': 'deprecated-tab' })
    expect(storedGalleryTab('k', 'canvas')).toBe('canvas')
    stubStorage({})
    expect(storedGalleryTab('k', 'gallery')).toBe('gallery')
  })

  it('falls back gracefully when localStorage throws', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked') } })
    expect(storedGalleryTab('k', 'canvas')).toBe('canvas')
  })
})
