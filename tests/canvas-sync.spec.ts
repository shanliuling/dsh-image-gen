import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Editor } from 'tldraw'
import { CANVAS_SYNC_HEARTBEAT_MS, startCanvasSync } from '../src/client/tl/canvas-sync.js'
import { CANVAS_STATE_ROUTE } from '../src/shared.js'

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

function fixture(count: number, selectedCount = count) {
  const shapes = Array.from({ length: count }, (_, n) => ({ id: `shape:${n}`, type: 'image', meta: {}, props: { assetId: `asset:${n}`, w: 1024, h: 1024 } }))
  const selected = shapes.slice(0, selectedCount)
  const assets = shapes.map((s, n) => ({ id: s.props.assetId, type: 'image', props: { src: `data:image/png;base64,AA${n}=`, name: `image-${n}`, w: 1024, h: 1024 } }))
  let listener: (event: unknown) => void = () => {}
  const editor = {
    id: 'editor-test', getCurrentPageShapes: () => shapes, getSelectedShapes: () => selected,
    getSelectedShapeIds: () => selected.map(s => s.id), getSelectionPageBounds: () => ({ w: 2048, h: 2048 }),
    getAsset: (id: string) => assets.find(a => a.id === id),
    resolveAssetUrl: async (id: string) => assets.find(a => a.id === id)?.props.src,
    store: { listen: (fn: typeof listener) => { listener = fn; return () => {} } },
    toImageDataUrl: vi.fn().mockResolvedValueOnce({ url: 'data:image/png;base64,' + 'A'.repeat(7_000_000) }).mockResolvedValue({ url: 'data:image/jpeg;base64,AQID' }),
  }
  const pushes: any[] = []
  const heartbeats: string[] = []
  const heartbeatState = { known: true, reject: false }
  let uploads = 0
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith('data:')) return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png' } })
    if (url === CANVAS_STATE_ROUTE) {
      pushes.push(JSON.parse(String(init?.body)))
      return Response.json({ ok: true })
    }
    if (url.startsWith(`${CANVAS_STATE_ROUTE}?`)) {
      heartbeats.push(String(url))
      if (heartbeatState.reject) throw new Error('heartbeat-failed')
      return Response.json({ known: heartbeatState.known })
    }
    if (!init?.method || init.method === 'GET') return Response.json({ maxImageBytes: 5_000_000 })
    uploads++
    return Response.json({ attachment: { attachmentId: `sha256:${uploads}`, mediaType: 'image/png', bytes: 3, width: 1024, height: 1024 } })
  })
  vi.stubGlobal('fetch', fetchMock)
  return { editor: editor as unknown as Editor, exportImage: editor.toImageDataUrl, pushes, heartbeats, heartbeatState, fetchMock, change: () => listener({ changes: { added: {}, removed: {}, updated: { shape: [{ typeName: 'shape' }, { typeName: 'shape' }] } } }) }
}

function browserEventTargets() {
  const documentTarget = Object.assign(new EventTarget(), { visibilityState: 'hidden' })
  const windowTarget = new EventTarget()
  vi.stubGlobal('document', documentTarget)
  vi.stubGlobal('window', windowTarget)
  return { documentTarget, windowTarget }
}

describe('canvas selection sync', () => {
  it.each([2, 4])('keeps a usable preview when %i selected images exceed the PNG budget', async count => {
    vi.useFakeTimers()
    const f = fixture(count)
    const stop = startCanvasSync(f.editor)
    await vi.advanceTimersByTimeAsync(2000)
    expect(f.pushes.some(push => push.selectionImage === 'data:image/jpeg;base64,AQID')).toBe(true)
    expect(f.exportImage.mock.calls.length).toBeGreaterThan(1)
    stop()
  })

  it('sends all four originals as durable references, independent of conversation history', async () => {
    vi.useFakeTimers()
    const f = fixture(4)
    const stop = startCanvasSync(f.editor)
    await vi.advanceTimersByTimeAsync(2000)
    const ready = f.pushes.findLast(p => p.selectionStatus === 'ready')
    expect(ready?.selection.items.map((item: any) => item.attachment?.attachmentId)).toEqual(['sha256:1', 'sha256:2', 'sha256:3', 'sha256:4'])
    stop()
  })

  it('forces a full state push when the heartbeat reports an unknown instance', async () => {
    vi.useFakeTimers()
    browserEventTargets()
    const f = fixture(1, 0)
    const stop = startCanvasSync(f.editor)
    await vi.advanceTimersByTimeAsync(700)
    const pushesBefore = f.pushes.length
    f.heartbeatState.known = false
    await vi.advanceTimersByTimeAsync(CANVAS_SYNC_HEARTBEAT_MS)
    expect(f.heartbeats).toHaveLength(1)
    expect(f.pushes.length).toBeGreaterThan(pushesBefore)
    expect(f.pushes.at(-1)).toMatchObject({ connected: true, nodeCount: 1 })
    expect(f.pushes.at(-1).nodes).toHaveLength(1)
    stop()
  })

  it('does not post again when the heartbeat reports a known instance', async () => {
    vi.useFakeTimers()
    browserEventTargets()
    const f = fixture(1, 0)
    const stop = startCanvasSync(f.editor)
    await vi.advanceTimersByTimeAsync(700)
    const pushesBefore = f.pushes.length
    await vi.advanceTimersByTimeAsync(CANVAS_SYNC_HEARTBEAT_MS)
    expect(f.heartbeats).toHaveLength(1)
    expect(f.pushes).toHaveLength(pushesBefore)
    stop()
  })

  it('swallows heartbeat failures and still runs the next tick', async () => {
    vi.useFakeTimers()
    browserEventTargets()
    const f = fixture(1, 0)
    const stop = startCanvasSync(f.editor)
    await vi.advanceTimersByTimeAsync(700)
    f.heartbeatState.reject = true
    await vi.advanceTimersByTimeAsync(CANVAS_SYNC_HEARTBEAT_MS)
    expect(f.heartbeats).toHaveLength(1)
    f.heartbeatState.reject = false
    await vi.advanceTimersByTimeAsync(CANVAS_SYNC_HEARTBEAT_MS)
    expect(f.heartbeats).toHaveLength(2)
    stop()
  })

  it('stops heartbeat requests after dispose', async () => {
    vi.useFakeTimers()
    browserEventTargets()
    const f = fixture(1, 0)
    const stop = startCanvasSync(f.editor)
    await vi.advanceTimersByTimeAsync(700)
    stop()
    const heartbeatsBefore = f.heartbeats.length
    await vi.advanceTimersByTimeAsync(CANVAS_SYNC_HEARTBEAT_MS * 2)
    expect(f.heartbeats).toHaveLength(heartbeatsBefore)
  })

  it('checks immediately when the document becomes visible', async () => {
    vi.useFakeTimers()
    const { documentTarget } = browserEventTargets()
    const f = fixture(1, 0)
    const stop = startCanvasSync(f.editor)
    await vi.advanceTimersByTimeAsync(700)
    expect(f.heartbeats).toHaveLength(0)
    documentTarget.visibilityState = 'visible'
    documentTarget.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0)
    expect(f.heartbeats).toHaveLength(1)
    stop()
  })
})
