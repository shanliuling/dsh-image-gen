import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StudioTlCanvas } from '../src/client/tl/studio-tl-canvas.js'
import { GalleryCanvasButton } from '../src/client/tl/gallery-canvas-button.js'
import { GALLERY_IMAGE_MIME, startGalleryImageDrag } from '../src/client/tl/gallery-image-transfer.js'
import { RecentItem } from '../src/client/studio-helpers.js'
import { GalleryCard, GalleryVideoCard } from '../src/client/gallery-card.js'
import { fetchAttachmentBlob } from '../src/client/image-cache.js'
import { clearTlLandings, registerTlLandingConsumer } from '../src/client/tl/tl-canvas-bridge.js'
import { shotRows } from '../src/client/tl/canvas-media-actions.js'
import { linkGalleryImageToVideo, shotReferences } from '../src/client/tl/video-reference-drop.js'

// Execute the actual component event callbacks without a browser or a DSH host.
vi.mock('react', async original => ({ ...await original<typeof import('react')>(),
  memo: (fn: unknown) => fn, useId: () => 'test-canvas', useCallback: (fn: unknown) => fn,
  useRef: (current: unknown) => ({ current }), useMemo: (fn: () => unknown) => fn(), useState: (initial: unknown) => [initial, vi.fn()],
  useEffect: vi.fn(),
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
}))
vi.mock('tldraw', () => ({ Tldraw: () => null, DefaultToolbar: () => null, DefaultStylePanel: () => null, createShapeId: (id?: string) => `shape:${id ?? crypto.randomUUID()}`, AssetRecordType: { createId: () => 'asset:ref' } }))
vi.mock('../src/client/tl/tl-brand-theme.js', () => ({ applyBrandTheme: vi.fn(), syncTldrawThemeWithHost: () => vi.fn() }))
vi.mock('../src/client/tl/canvas-sync.js', () => ({ startCanvasSync: () => Object.assign(vi.fn(), { retry: vi.fn() }) }))
vi.mock('../src/client/image-cache.js', () => ({ fetchAttachmentBlob: vi.fn(), clearAttachmentCache: vi.fn() }))
vi.mock('../src/client/browser-image-utils.js', () => ({ blobToDataUrl: async () => 'data:image/png;base64,cG5n' }))

const item = { id: 'g-123', prompt: 'a cat', provider: 'google' as const, model: 'gemini', createdAt: 1,
  attachment: { attachmentId: 'sha256:cat', mediaType: 'image/png' as const, bytes: 3, width: 32, height: 24 } }
const stops: Array<() => void> = []
beforeEach(() => vi.mocked(fetchAttachmentBlob).mockReset().mockResolvedValue(new Blob(['png'], { type: 'image/png' })))
afterEach(() => { for (const stop of stops.splice(0).reverse()) stop(); clearTlLandings(); vi.unstubAllGlobals() })

/** The Tldraw element, inside the erase-target context provider. */
function tldrawOf(component: any): any {
  return component.props.children[0].props.children
}

function mountedCanvas() {
  const component: any = (StudioTlCanvas as any)({ lang: 'zh' })
  const shapes: any[] = [], assets = new Map()
  const editor = {
    id: 'test', run: (fn: () => void) => fn(), selectNone() {}, updateInstanceState() {},
    store: { allRecords: () => shapes }, getAsset: (id: string) => assets.get(id),
    createAssets: (values: any[]) => { for (const asset of values) assets.set(asset.id, asset) },
    createShapes: (values: any[]) => { shapes.push(...values.map(shape => ({ ...shape, typeName: 'shape' }))) },
    getViewportPageBounds: () => ({ minX: 0, minY: 0, maxX: 1200, maxY: 800, w: 1200, h: 800, center: { x: 600, y: 400 } }),
    getCurrentPageId: () => 'page:main', setCurrentPage: vi.fn(), select: vi.fn(), zoomToSelection: vi.fn(),
    getCurrentPageShapes: () => shapes, getShapePageBounds: () => ({ minX: 0, minY: 0, maxX: 0, maxY: 0 }),
  }
  stops.push(tldrawOf(component).props.onMount(editor))
  return { component, shapes }
}

function dropEvent(raw = '', types = raw.length > 0 ? [GALLERY_IMAGE_MIME] : []) {
  return {
    dataTransfer: { types, getData: (type: string) => type === GALLERY_IMAGE_MIME ? raw : '' },
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  }
}

function stubWindowDragend() {
  class TestDragEvent {
    constructor(public type: string) {}
  }
  const dispatchEvent = vi.fn()
  vi.stubGlobal('DragEvent', TestDragEvent)
  vi.stubGlobal('window', { dispatchEvent })
  return dispatchEvent
}

describe('history canvas action wiring', () => {
  it('builds stable shot ranges from a film storyboard and keeps clip metadata attached', () => {
    const film: any = { id: 'film', storyboard: { prompt: 'Film', shots: ['opening', 'finish'], shotSeconds: [7, 5] } }
    const first: any = { id: 'clip-1', seconds: 7, prompt: 'clip one' }
    const second: any = { id: 'clip-2', seconds: 5, prompt: 'clip two' }
    expect(shotRows(film, [{ asset: first, n: 1 }, { asset: second, n: 2 }])).toMatchObject([
      { index: 0, start: 0, end: 7, seconds: 7, prompt: 'opening', asset: first },
      { index: 1, start: 7, end: 12, seconds: 5, prompt: 'finish', asset: second },
    ])
  })

  it('keeps storyboard positions when a clip is missing from the library', () => {
    const film: any = { id: 'film', storyboard: { prompt: 'Film', shots: ['opening', 'finish'], shotSeconds: [7, 5] } }
    const second: any = { id: 'clip-2', seconds: 5, prompt: 'clip two' }
    expect(shotRows(film, [{ asset: second, n: 2 }])).toMatchObject([
      { index: 0, start: 0, end: 7, seconds: 7, prompt: 'opening' },
      { index: 1, start: 7, end: 12, seconds: 5, prompt: 'finish', asset: second },
    ])
    expect(shotRows(film, [{ asset: second, n: 2 }])[0]).not.toHaveProperty('asset')
  })

  it('enables shot references on standalone videos and preserves missing clip slots', () => {
    const single = { id: 'clip', seconds: 5, prompt: 'walk' } as any
    expect(shotRows(single, [])).toEqual([{ start: 0, end: 5, seconds: 5, prompt: 'walk', index: 0, asset: single }])
    const rows = shotRows({ ...single, clipIds: ['first', 'second'] }, [{ asset: single, n: 1 }])
    expect(rows).toHaveLength(2)
    expect(rows[1]?.asset).toBeUndefined()
  })

  it.each([true, false])('keeps gallery video drag out of batch management (%s)', isManageMode => {
    const card: any = (GalleryVideoCard as any)({ item: { id: 'film', prompt: 'dance', seconds: 12 }, index: 0,
      lang: 'zh', isManageMode, isSelected: false, t: (key: string) => key, actions: {} })
    expect(card.props.children[0].props.draggable).toBe(!isManageMode)
  })

  it('reuses a source across shots and replaces only the intended reference', async () => {
    const video: any = { id: 'shape:film', type: 'video', meta: { videoId: 'film' }, x: 500, y: 100, props: { w: 300, h: 400 } }
    const shapes: any[] = [video]
    const bindings: any[] = []
    const editor: any = {
      getCurrentPageShapes: () => shapes,
      getShape: (id: string) => shapes.find(shape => shape.id === id),
      getShapePageBounds: (id: string) => {
        const s = editor.getShape(id)
        return s && { x: s.x, y: s.y, w: s.props.w, h: s.props.h, maxX: s.x + s.props.w, maxY: s.y + s.props.h }
      },
      getBindingsToShape: (id: string) => bindings.filter(b => b.toId === id),
      getBindingsFromShape: (id: string) => bindings.filter(b => b.fromId === id),
      createAssets: vi.fn(), markHistoryStoppingPoint: vi.fn(), zoomToBounds: vi.fn(),
      run: (fn: () => void) => fn(),
      createShapes: (created: any[]) => { shapes.push(...created) },
      createBindings: (items: any[]) => bindings.push(...items),
      deleteShapes: (ids: string[]) => ids.forEach(id => shapes.splice(shapes.findIndex(s => s.id === id), 1)),
    }
    const first = { ...item, galleryId: item.id }
    expect(await linkGalleryImageToVideo(editor, video, first, 1)).toBe(true)
    await linkGalleryImageToVideo(editor, video, first, 1)
    expect(shapes.map(s => s.type)).toEqual(['video', 'image', 'arrow'])
    expect(bindings).toHaveLength(2)
    expect(shotReferences(editor, video)[0]?.arrow.meta).toMatchObject({ role: 'video-reference', targetVideoId: 'film', targetShotIndex: 2 })
    await linkGalleryImageToVideo(editor, video, first, 0)
    expect(shotReferences(editor, video)).toHaveLength(2)
    expect(fetchAttachmentBlob).toHaveBeenCalledOnce()
    const other = { ...first, galleryId: 'second' }
    await linkGalleryImageToVideo(editor, video, other, 1)
    expect(shotReferences(editor, video).map(link => [link.index, link.image.meta.galleryId])).toEqual([[0, item.id], [1, 'second']])
    expect(shapes.filter(s => s.type === 'image')).toHaveLength(2)
    expect(shapes.filter(s => s.type === 'arrow')).toHaveLength(2)
    const valid = vi.fn().mockReturnValueOnce(true).mockReturnValue(false)
    expect(await linkGalleryImageToVideo(editor, video, { ...first, galleryId: 'late' }, 1, valid)).toBe(false)
    expect(editor.createAssets).toHaveBeenCalledTimes(2)
    editor.deleteShapes([shotReferences(editor, video)[0]?.image.id])
    expect(shotReferences(editor, video).map(link => link.index)).toEqual([1])
  })

  it('accepts a cold reference drag and reads the original only after the drop', async () => {
    const c = mountedCanvas(), strings = new Map<string, string>()
    let finish!: (blob: Blob) => void
    vi.mocked(fetchAttachmentBlob).mockReturnValue(new Promise(resolve => { finish = resolve }))
    const transfer = {
      get types() { return [...strings.keys()] }, effectAllowed: 'none', dropEffect: 'none',
      getData: (type: string) => strings.get(type) ?? '',
      setData: (type: string, value: string) => { strings.set(type, value) },
      items: { clear: () => strings.clear(), add: vi.fn() },
    }
    expect(startGalleryImageDrag({ dataTransfer: transfer as unknown as DataTransfer, preventDefault: vi.fn() }, item, null)).toBe(true)
    expect(fetchAttachmentBlob).not.toHaveBeenCalled()
    const event = { dataTransfer: transfer, preventDefault: vi.fn(), stopPropagation: vi.fn() }
    c.component.props.onDragOverCapture(event)
    expect(event.preventDefault).toHaveBeenCalledOnce()
    expect(event.stopPropagation).toHaveBeenCalledOnce()
    expect(transfer.dropEffect).toBe('copy')
    c.component.props.onDropCapture(event)
    expect(fetchAttachmentBlob).toHaveBeenCalledWith(item.attachment)
    expect(c.shapes).toHaveLength(0)
    finish(new Blob(['png'], { type: 'image/png' }))
    await vi.waitFor(() => expect(c.shapes).toHaveLength(1))
    expect(c.shapes[0].meta.galleryId).toBe(item.id)
    expect(transfer.items.add).not.toHaveBeenCalled()
  })

  it.each([[], ['Files'], ['text/uri-list']].map(types => ({ types })))('does not intercept external drag-over types $types', ({ types }) => {
    const c = mountedCanvas()
    const event = { dataTransfer: { types, dropEffect: 'none' }, preventDefault: vi.fn(), stopPropagation: vi.fn() }
    c.component.props.onDragOverCapture(event)
    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(event.stopPropagation).not.toHaveBeenCalled()
  })

  it('does not accept reference drags after the canvas unmounts', () => {
    const c = mountedCanvas()
    stops.pop()!()
    const event = { dataTransfer: { types: [GALLERY_IMAGE_MIME] }, preventDefault: vi.fn(), stopPropagation: vi.fn() }
    c.component.props.onDragOverCapture(event)
    expect(event.preventDefault).not.toHaveBeenCalled()
  })

  it('keeps cold recent thumbnails draggable and the send action available', () => {
    const recent: any = (RecentItem as any)({ item, active: false, mode: 'select', lang: 'zh', actions: { select: vi.fn(), favorite: vi.fn(), toast: vi.fn() } })
    expect(recent.props.children[0].props.draggable).toBe(true)
    expect(recent.props.children[1].type).toBe(GalleryCanvasButton)
    expect(recent.props.children[1].props.disabled).toBeFalsy()
    expect(fetchAttachmentBlob).not.toHaveBeenCalled()
  })

  it.each([false, true])('only disables cold gallery dragging in manage mode (%s)', isManageMode => {
    const card: any = (GalleryCard as any)({ item, index: 0, lang: 'zh', isManageMode, isSelected: false, t: (key: string) => key,
      actions: { click: vi.fn(), toggleSelect: vi.fn(), requestDelete: vi.fn(), preview: vi.fn(), toast: vi.fn() } })
    const image = card.props.children[0].props.children.find((child: any) => child?.type === 'img')
    expect(image.props.draggable).toBe(!isManageMode)
    expect(fetchAttachmentBlob).not.toHaveBeenCalled()
  })

  it('intercepts plugin image drops before tldraw can interpret them as a URL or a duplicate file', async () => {
    const c = mountedCanvas()
    const event = dropEvent(JSON.stringify({ galleryId: item.id, ...item }))
    c.component.props.onDropCapture(event)
    expect(event.preventDefault).toHaveBeenCalledOnce()
    expect(event.stopPropagation).toHaveBeenCalledOnce()
    await vi.waitFor(() => expect(c.shapes).toHaveLength(1))
    expect(c.shapes[0].meta).toMatchObject({ galleryId: item.id, prompt: item.prompt, model: item.model })
    c.component.props.onDropCapture(event)
    await Promise.resolve()
    expect(c.shapes).toHaveLength(1)
  })

  it.each([
    { name: 'an external file drop', raw: '', types: ['Files'], intercepted: false },
    { name: 'a gallery drop carrying files', raw: JSON.stringify({ galleryId: item.id, ...item }), types: ['Files', GALLERY_IMAGE_MIME], intercepted: true },
  ])('dispatches window dragend for $name', async ({ raw, types, intercepted }) => {
    const c = mountedCanvas(), dispatchEvent = stubWindowDragend()
    const event = dropEvent(raw, types)
    c.component.props.onDropCapture(event)
    expect(dispatchEvent).toHaveBeenCalledOnce()
    expect(dispatchEvent.mock.calls[0]?.[0]).toMatchObject({ type: 'dragend' })
    if (intercepted) {
      expect(event.stopPropagation).toHaveBeenCalledOnce()
      await vi.waitFor(() => expect(c.shapes).toHaveLength(1))
    } else {
      expect(event.stopPropagation).not.toHaveBeenCalled()
    }
  })

  it.each([{ types: [GALLERY_IMAGE_MIME] }, { types: [] }])('does not dispatch window dragend for drop types $types', ({ types }) => {
    const c = mountedCanvas(), dispatchEvent = stubWindowDragend()
    c.component.props.onDropCapture(dropEvent('', types))
    expect(dispatchEvent).not.toHaveBeenCalled()
  })

  it.each(['', 'bad json', '{}'])('leaves external files and non-plugin drops to the original tldraw handler', raw => {
    const c = mountedCanvas(), event = dropEvent(raw)
    c.component.props.onDropCapture(event)
    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(event.stopPropagation).not.toHaveBeenCalled()
    expect(c.shapes).toHaveLength(0)
  })

  it.each(['close', 'clear'])('does not finish a drop if the canvas is %s during loading', async action => {
    const c = mountedCanvas()
    let finish!: (value: Blob) => void
    vi.mocked(fetchAttachmentBlob).mockReturnValue(new Promise(resolve => { finish = resolve }))
    c.component.props.onDropCapture(dropEvent(JSON.stringify({ galleryId: item.id, ...item })))
    if (action === 'close') stops.pop()!()
    else clearTlLandings()
    finish(new Blob(['png']))
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(c.shapes).toHaveLength(0)
  })

  it('disables the send button with a clear explanation when no canvas is mounted', () => {
    const button: any = GalleryCanvasButton({ item, lang: 'zh', onToast: vi.fn() })
    expect(button.props.disabled).toBe(true)
    expect(button.props.title).toBe('请先打开无限画布')
  })

  it('disables the action while the image is loading even if the canvas is ready', () => {
    mountedCanvas()
    const button: any = GalleryCanvasButton({ item, lang: 'en', disabled: true, onToast: vi.fn() })
    expect(button.props.disabled).toBe(true)
    expect(button.props.title).toBe('Wait for the image to load')
  })

  it('sends without triggering the card selection or preview click', async () => {
    const c = mountedCanvas(), onToast = vi.fn(), stopPropagation = vi.fn()
    const button: any = GalleryCanvasButton({ item, lang: 'zh', onToast })
    expect(button.props.disabled).toBeFalsy()
    button.props.onClick({ stopPropagation })
    expect(stopPropagation).toHaveBeenCalledOnce()
    await vi.waitFor(() => expect(c.shapes).toHaveLength(1))
    expect(onToast).toHaveBeenCalledWith('已发送到画布')
  })

  it('rechecks availability if the canvas closes between rendering the button and clicking', () => {
    const stop = registerTlLandingConsumer(async () => true)
    const onToast = vi.fn()
    const button: any = GalleryCanvasButton({ item, lang: 'zh', onToast })
    stop()
    button.props.onClick({ stopPropagation: vi.fn() })
    expect(onToast).toHaveBeenCalledWith('请先打开无限画布')
  })
})

describe('tldraw license wiring', () => {
  it('passes the configured license key to the editor', () => {
    const component: any = (StudioTlCanvas as any)({ lang: 'zh', licenseKey: 'tldraw-abc123' })
    const editor = tldrawOf(component)
    expect(editor.props.licenseKey).toBe('tldraw-abc123')
    expect(editor.key).toBe('tldraw-abc123')
  })

  it('leaves the license prop absent when no key is configured', () => {
    const component: any = (StudioTlCanvas as any)({ lang: 'zh' })
    const editor = tldrawOf(component)
    expect(editor.props).not.toHaveProperty('licenseKey')
    expect(editor.key).toBe('')
  })
})
