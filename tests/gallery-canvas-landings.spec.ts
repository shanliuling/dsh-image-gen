import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { landCanvasItems } from '../src/client/canvas/studio-canvas.js'
import { fetchAttachmentBlob } from '../src/client/image-cache.js'
import {
  clearTlLandings,
  registerTlLandingConsumer,
  sendTlLanding,
  type TlLandingItem,
} from '../src/client/tl/tl-canvas-bridge.js'

vi.mock('../src/client/image-cache.js', () => ({ fetchAttachmentBlob: vi.fn(), clearAttachmentCache: vi.fn() }))
vi.mock('../src/client/browser-image-utils.js', () => ({
  blobToDataUrl: async (blob: Blob) => `data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`,
}))

const image: TlLandingItem = {
  galleryId: 'g-123',
  prompt: 'a cat',
  provider: 'google',
  model: 'gemini-image',
  attachment: { attachmentId: 'sha256:cat', mediaType: 'image/png', bytes: 3, width: 32, height: 24 },
}

beforeEach(() => vi.mocked(fetchAttachmentBlob).mockReset().mockResolvedValue(new Blob(['png'], { type: 'image/png' })))
afterEach(() => {
  clearTlLandings()
  vi.restoreAllMocks()
})

describe('canvas landing queue and sendTlLanding', () => {
  it('returns queued when no canvas is mounted and delivers when a canvas registers later', async () => {
    const received: TlLandingItem[] = []
    expect(sendTlLanding(image)).toBe('queued')
    const stop = registerTlLandingConsumer(async items => {
      received.push(...items)
      return true
    })
    await vi.waitFor(() => expect(received).toHaveLength(1))
    expect(received[0]?.galleryId).toBe(image.galleryId)
    stop()
  })

  it('returns live when a canvas is already mounted', async () => {
    const received: TlLandingItem[] = []
    const stop = registerTlLandingConsumer(async items => {
      received.push(...items)
      return true
    })
    expect(sendTlLanding(image)).toBe('live')
    await vi.waitFor(() => expect(received).toHaveLength(1))
    stop()
  })

  it('creates an image node with provenance and deduplicates existing galleryId', async () => {
    const first = await landCanvasItems([], [image], { x: 400, y: 300 }, () => true)
    expect(first.nodes).toHaveLength(1)
    expect(first.nodes[0]).toMatchObject({
      type: 'image',
      data: {
        galleryId: image.galleryId,
        attachmentId: 'sha256:cat',
        prompt: 'a cat',
        provider: 'google',
        model: 'gemini-image',
        src: 'data:image/png;base64,cG5n',
      },
    })

    const second = await landCanvasItems(first.nodes, [{ ...image, focus: true }], { x: 400, y: 300 }, () => true)
    expect(second.nodes).toHaveLength(0)
    expect(second.focusIds).toEqual([first.nodes[0]!.id])
    expect(fetchAttachmentBlob).toHaveBeenCalledTimes(1)
  })

  it('returns no nodes if invalidated during fetch', async () => {
    let finish!: (blob: Blob) => void
    vi.mocked(fetchAttachmentBlob).mockReturnValue(new Promise(resolve => { finish = resolve }))
    let active = true
    const pending = landCanvasItems([], [image], { x: 0, y: 0 }, () => active)
    active = false
    finish(new Blob(['png'], { type: 'image/png' }))
    const result = await pending
    expect(result.nodes).toHaveLength(0)
  })
})
