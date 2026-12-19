import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Editor } from 'tldraw'
import { videoUrl } from '../src/shared.js'
import { galleryVideoLanding } from '../src/client/tl/gallery-image-transfer.js'
import { landTlItems } from '../src/client/tl/studio-tl-canvas.js'
import { fetchAttachmentBlob } from '../src/client/image-cache.js'
import type { TlLandingItem } from '../src/client/tl/tl-canvas-bridge.js'

vi.mock('../src/client/image-cache.js', () => ({ fetchAttachmentBlob: vi.fn(), clearAttachmentCache: vi.fn() }))
vi.mock('../src/client/browser-image-utils.js', () => ({ blobToDataUrl: async (blob: Blob) => `data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}` }))

const image: TlLandingItem = {
  galleryId: 'g-123', prompt: 'a cat', provider: 'google', model: 'gemini-image',
  attachment: { attachmentId: 'sha256:cat', mediaType: 'image/png', bytes: 3, width: 32, height: 24 },
}

function canvas() {
  const assets = new Map<string, any>()
  const shapes: any[] = []
  const state = { page: 'page:main' }
  const editor = {
    store: { allRecords: () => shapes },
    getCurrentPageId: () => state.page,
    setCurrentPage: vi.fn((page: string) => { state.page = page }),
    select: vi.fn(),
    zoomToSelection: vi.fn(),
    getAsset: (id: string) => assets.get(id),
    createAssets: vi.fn((values: any[]) => { for (const asset of values) assets.set(asset.id, asset) }),
    createShapes: vi.fn((values: any[]) => { shapes.push(...values.map(shape => ({ ...shape, typeName: 'shape' }))) }),
    getViewportPageBounds: () => ({ minX: 0, minY: 0, maxX: 1200, maxY: 800, w: 1200, h: 800, center: { x: 600, y: 400 } }),
    getCurrentPageShapes: () => shapes.filter(s => s.page !== 'other'),
    getShapePageBounds: (id: string) => {
      const shape = shapes.find(s => s.id === id)
      return { minX: shape.x, minY: shape.y, maxX: shape.x + shape.props.w, maxY: shape.y + shape.props.h }
    },
    centerOnPoint: vi.fn(), zoomToBounds: vi.fn(),
  }
  return { editor: editor as unknown as Editor, shapes, assets }
}

beforeEach(() => vi.mocked(fetchAttachmentBlob).mockReset().mockResolvedValue(new Blob(['png'], { type: 'image/png' })))
afterEach(() => vi.restoreAllMocks())

describe('films on the shared canvas', () => {
  const video = galleryVideoLanding({
    id: image.galleryId, prompt: 'Film', provider: 'google', model: 'gemini-omni-1.2-flash',
    createdAt: 1, bytes: 50000, width: 720, height: 1280, seconds: 12, warnings: [],
    storyboard: { prompt: 'Full prompt', shots: ['A', 'B'], shotSeconds: [7, 5] }, clipIds: ['one', 'two'],
  })
  it('keeps just one paused film, separate from a same-id image, and focuses it on another page', async () => {
    const c = canvas()
    await landTlItems(c.editor, [image, video, video], () => true)
    expect(c.shapes).toHaveLength(2)
    expect(c.assets.size).toBe(2)
    const film = c.shapes[1]
    expect(film).toMatchObject({ type: 'video', props: { autoplay: false, playing: false },
      meta: { videoId: image.galleryId, prompt: 'Full prompt', seconds: 12, shotCount: 2 } })
    expect(film.meta).not.toHaveProperty('attachmentId')
    expect(c.assets.get(film.props.assetId).props.src).toBe(videoUrl(video.video.id))
    film.parentId = 'page:other'
    await landTlItems(c.editor, [{ ...video, focus: true }], () => true)
    expect(c.shapes).toHaveLength(2)
    expect(c.editor.setCurrentPage).toHaveBeenCalledWith('page:other')
    expect(c.editor.select).toHaveBeenCalledWith(film.id)
    expect(fetchAttachmentBlob).toHaveBeenCalledTimes(1)
  })
  it('uses the drop point in page coordinates and deduplicates repeated drops', async () => {
    const c = canvas()
    await landTlItems(c.editor, [video], () => true, undefined, { x: 340, y: 580 })
    await landTlItems(c.editor, [image], () => true, undefined, { x: -15, y: 205 })
    await landTlItems(c.editor, [image], () => true, undefined, { x: 205, y: 305 })
    expect(c.shapes).toHaveLength(2)
    expect(c.shapes[0].x + c.shapes[0].props.w / 2).toBe(340)
    expect(c.shapes[0].y + c.shapes[0].props.h / 2).toBe(580)
    expect(c.shapes[1].x + c.shapes[1].props.w / 2).toBe(-15)
    expect(c.editor.centerOnPoint).not.toHaveBeenCalled()
  })
  it('does not resurrect a video when the canvas was cleared', async () => {
    const c = canvas()
    expect(await landTlItems(c.editor, [video], () => false)).toBe(false)
    expect(c.assets.size).toBe(0)
    expect(c.shapes).toHaveLength(0)
  })
})

describe('history images landing in the persistent canvas', () => {
  it('creates an image with the original data and generation provenance', async () => {
    const c = canvas()
    expect(await landTlItems(c.editor, [image], () => true)).toBe(true)
    expect(c.shapes).toHaveLength(1)
    expect(c.shapes[0]).toMatchObject({ type: 'image', meta: { galleryId: image.galleryId, attachmentId: 'sha256:cat', prompt: 'a cat', provider: 'google', model: 'gemini-image', fromConversation: false } })
    expect([...c.assets.values()][0].props.src).toBe('data:image/png;base64,cG5n')
  })

  it('deduplicates repeated drops and clicks, including images moved to another page', async () => {
    const c = canvas()
    await landTlItems(c.editor, [image], () => true)
    c.shapes[0].page = 'other'
    await landTlItems(c.editor, [image], () => true)
    expect(c.shapes).toHaveLength(1)
    expect(fetchAttachmentBlob).toHaveBeenCalledTimes(1)
  })

  it('selects and zooms to a focused newly landed item', async () => {
    const c = canvas()
    expect(await landTlItems(c.editor, [{ ...image, focus: true }], () => true)).toBe(true)
    expect(c.editor.select).toHaveBeenCalledWith(c.shapes[0].id)
    expect(c.editor.zoomToSelection).toHaveBeenCalledWith({ animation: { duration: 240 } })
  })

  it('selects and zooms to a focused item that is already landed', async () => {
    const c = canvas()
    await landTlItems(c.editor, [image], () => true)
    vi.mocked(c.editor.select).mockClear()
    vi.mocked(c.editor.zoomToSelection).mockClear()
    expect(await landTlItems(c.editor, [{ ...image, focus: true }], () => true)).toBe(true)
    expect(c.shapes).toHaveLength(1)
    expect(c.editor.select).toHaveBeenCalledWith(c.shapes[0].id)
    expect(c.editor.zoomToSelection).toHaveBeenCalledOnce()
  })

  it('does not change the selection for items without focus', async () => {
    const c = canvas()
    expect(await landTlItems(c.editor, [image], () => true)).toBe(true)
    expect(c.editor.select).not.toHaveBeenCalled()
    expect(c.editor.zoomToSelection).not.toHaveBeenCalled()
  })

  it('switches to the page holding a focused item before selecting it', async () => {
    const c = canvas()
    await landTlItems(c.editor, [image], () => true)
    c.shapes[0].page = 'page:other'
    expect(await landTlItems(c.editor, [{ ...image, focus: true }], () => true)).toBe(true)
    expect(c.editor.setCurrentPage).toHaveBeenCalledWith('page:other')
    expect(c.editor.select).toHaveBeenCalledWith(c.shapes[0].id)
  })

  it('selects every focused item in a batch', async () => {
    const c = canvas()
    await landTlItems(c.editor, [{ ...image, focus: true }, { ...image, galleryId: 'g-456', focus: true }], () => true)
    expect(c.editor.select).toHaveBeenCalledWith(c.shapes[0].id, c.shapes[1].id)
  })

  it('deduplicates simultaneous drops of the same image after the fetch completes', async () => {
    const c = canvas()
    await Promise.all(Array.from({ length: 10 }, () => landTlItems(c.editor, [image], () => true)))
    expect(c.shapes).toHaveLength(1)
    expect(c.assets.size).toBe(1)
  })

  it('puts later images below occupied space instead of covering earlier ones', async () => {
    const c = canvas()
    await landTlItems(c.editor, [image], () => true)
    await landTlItems(c.editor, [{ ...image, galleryId: 'g-456' }], () => true)
    expect(c.shapes).toHaveLength(2)
    expect(c.shapes[1].y).toBeGreaterThanOrEqual(c.shapes[0].y + c.shapes[0].props.h + 40)
  })

  it('does not add assets or shapes if the canvas closes or is cleared during loading', async () => {
    const c = canvas()
    let finish!: (blob: Blob) => void
    vi.mocked(fetchAttachmentBlob).mockReturnValue(new Promise(resolve => { finish = resolve }))
    let active = true
    const pending = landTlItems(c.editor, [image], () => active)
    active = false
    finish(new Blob(['png'], { type: 'image/png' }))
    expect(await pending).toBe(false)
    expect(c.shapes).toHaveLength(0)
    expect(c.assets.size).toBe(0)
  })

  it('does not fetch an image for an already closed canvas', async () => {
    const c = canvas()
    expect(await landTlItems(c.editor, [image], () => false)).toBe(false)
    expect(fetchAttachmentBlob).not.toHaveBeenCalled()
  })

  it('does not leave a broken shape behind when the original is no longer readable', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(fetchAttachmentBlob).mockRejectedValue(new Error('404'))
    const c = canvas()
    const onUnreadable = vi.fn()
    await landTlItems(c.editor, [image], () => true, onUnreadable)
    expect(onUnreadable).toHaveBeenCalledOnce()
    expect(c.shapes).toHaveLength(0)
    expect(c.assets.size).toBe(0)
    // Retrying after the original becomes available succeeds.
    vi.mocked(fetchAttachmentBlob).mockResolvedValue(new Blob(['png'], { type: 'image/png' }))
    await landTlItems(c.editor, [image], () => true)
    expect(c.shapes).toHaveLength(1)
  })

  it('allows re-importing after the user deliberately deletes the existing shape', async () => {
    const c = canvas()
    await landTlItems(c.editor, [image], () => true)
    c.shapes.length = 0
    await landTlItems(c.editor, [image], () => true)
    expect(c.shapes).toHaveLength(1)
    expect(c.assets.size).toBe(1)
    expect(fetchAttachmentBlob).toHaveBeenCalledTimes(1)
  })

  it('lands the original separately when only its edited replacement remains', async () => {
    const c = canvas()
    const edited = {
      id: 'shape:ig-erase-1', typeName: 'shape', type: 'image', x: 20, y: 30,
      props: { assetId: 'asset:ig-erase-1', w: 32, h: 24 },
      meta: { galleryId: 'erase-1', attachmentId: 'sha256:edited' },
    }
    c.shapes.push(edited)
    expect(await landTlItems(c.editor, [image], () => true)).toBe(true)
    expect(c.shapes).toHaveLength(2)
    expect(c.shapes[0]).toBe(edited)
    expect(c.shapes[0].meta).toEqual({ galleryId: 'erase-1', attachmentId: 'sha256:edited' })
    expect(c.shapes[1]).toMatchObject({ meta: { galleryId: 'g-123', attachmentId: 'sha256:cat' } })
  })
})
