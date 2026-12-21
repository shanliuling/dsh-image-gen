import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CHARACTER_REFERENCE_CATALOG,
  buildCharacterReferencePrompt,
  characterReferenceImageCandidates,
  findCharacterReference,
  listCharacterReferences,
} from '../src/character-reference.js'
import { createInspirationRoute, drainCacheWrites } from '../src/inspiration-route.js'

describe('character reference catalog', () => {
  it('normalizes the upstream three-library indexes into one searchable catalog', () => {
    expect(CHARACTER_REFERENCE_CATALOG.counts).toEqual({ portrait: 1499, costume: 3224, pose: 1439 })
    expect(listCharacterReferences('portrait', '短发').length).toBeGreaterThan(100)
    expect(listCharacterReferences('costume', '水手服').length).toBeGreaterThan(0)
    expect(listCharacterReferences('pose', '正面').length).toBeGreaterThan(100)
  })

  it('hides sensitive entries by default and allows an explicit opt-in', () => {
    const hidden = listCharacterReferences('pose', '', false)
    const all = listCharacterReferences('pose', '', true)
    expect(all.length).toBe(CHARACTER_REFERENCE_CATALOG.counts.pose)
    expect(hidden.length).toBeLessThan(all.length)
    expect(hidden.every(item => item.sensitive !== true)).toBe(true)
  })

  it('keeps image resolution behind a kind and id route with multiple fallbacks', () => {
    const portrait = findCharacterReference('portrait', 'f71f980dde3')
    expect(portrait?.thumbnailUrl).toContain('/thumbs/portrait/f71f980dde3.webp')
    expect(characterReferenceImageCandidates('portrait', 'f71f980dde3', 'original')).toEqual([
      expect.stringContaining('/img/portrait/f71f980dde3.webp'),
      expect.stringContaining('ai-pose-gallery.anhao.app/img/portrait/f71f980dde3.webp'),
      expect.stringContaining('ai-pose-gallery.pages.dev/img/portrait/f71f980dde3.webp'),
      expect.stringContaining('raw.githubusercontent.com/anhao/ai-pose-gallery-zh/'),
    ])
  })

  it('keeps external costume sources outside the bundled CDN path', () => {
    expect(characterReferenceImageCandidates('costume', 'charadb-O306', 'thumbnail')).toEqual([
      'https://charadb-2fi.pages.dev/thumb/O306.webp',
    ])
  })
})

describe('character recipe prompt', () => {
  it('labels the ordered reference roles and preserves the selected pose variant', () => {
    const portrait = findCharacterReference('portrait', 'f71f980dde3')!
    const costume = findCharacterReference('costume', 'SPR-0001')!
    const pose = findCharacterReference('pose', 'full_sexy_P001_front')!
    const prompt = buildCharacterReferencePrompt({ portrait, costume, pose, poseVariant: 'depth' }, '站在雨夜街头')
    expect(prompt).toContain('第1张是人像参考图')
    expect(prompt).toContain('第2张是服装参考图')
    expect(prompt).toContain('第3张是姿势参考图')
    expect(prompt).toContain('Depth 深度图')
    expect(prompt).toContain('站在雨夜街头')
  })
})

describe('character reference route', () => {
  let server: Server | undefined

  afterEach(async () => {
    await drainCacheWrites()
    if (server === undefined) return
    await new Promise<void>(resolve => server!.close(() => resolve()))
    server = undefined
  })

  it('serves catalog metadata and only proxies a known role/id/variant', async () => {
    const upstream = vi.fn<typeof fetch>(async () => new Response(new Uint8Array(128).fill(4), {
      status: 200,
      headers: { 'content-type': 'image/webp' },
    }))
    const route = createInspirationRoute({ fetch: upstream })
    server = createServer((req, res) => { void route(req, res) })
    await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve))
    const address = server.address() as AddressInfo
    const base = `http://127.0.0.1:${String(address.port)}`
    const catalog = await fetch(`${base}/character/catalog`)
    expect(catalog.status).toBe(200)
    const publicCatalog = await catalog.json() as { counts: { pose: number }; items: Array<Record<string, unknown>> }
    expect(publicCatalog.counts.pose).toBe(1439)
    expect(publicCatalog.items[0]).toHaveProperty('searchText')
    expect(publicCatalog.items[0]).not.toHaveProperty('thumbnailUrl')
    expect(publicCatalog.items[0]).not.toHaveProperty('imageUrl')
    expect(publicCatalog.items[0]).not.toHaveProperty('depthThumbnailUrl')
    expect(publicCatalog.items[0]).not.toHaveProperty('depthImageUrl')
    const image = await fetch(`${base}/character/portrait/f71f980dde3/original`)
    expect(image.status).toBe(200)
    expect(image.headers.get('content-type')).toBe('image/webp')
    expect(upstream).toHaveBeenCalledWith(expect.stringContaining('/img/portrait/f71f980dde3.webp'), expect.any(Object))
    const blocked = await fetch(`${base}/character/portrait/unknown/original`)
    expect(blocked.status).toBe(404)
  })

  it('proxies an external costume image at its original source URL', async () => {
    const upstream = vi.fn<typeof fetch>(async () => new Response(new Uint8Array(128).fill(8), {
      status: 200,
      headers: { 'content-type': 'image/webp' },
    }))
    const route = createInspirationRoute({ fetch: upstream })
    server = createServer((req, res) => { void route(req, res) })
    await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve))
    const address = server.address() as AddressInfo
    const base = `http://127.0.0.1:${String(address.port)}`
    const image = await fetch(`${base}/character/costume/charadb-O306/thumbnail`)
    expect(image.status).toBe(200)
    expect(upstream).toHaveBeenCalledWith('https://charadb-2fi.pages.dev/thumb/O306.webp', expect.any(Object))
  })
})
