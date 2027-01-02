import { afterEach, describe, expect, it, vi } from 'vitest'
import { exportSelectionPreview } from '../src/client/canvas/canvas-export.js'
import { CANVAS_SYNC_HEARTBEAT_MS, expandSelectionForSync, startCanvasSync, type CanvasSyncSource } from '../src/client/canvas/canvas-sync.js'
import type { CanvasImageNode, CanvasNode } from '../src/client/canvas/canvas-types.js'
import { CANVAS_ASSET_ROUTE, CANVAS_STATE_ROUTE } from '../src/shared.js'

vi.mock('../src/client/canvas/canvas-export.js', async original => ({
  ...await original<typeof import('../src/client/canvas/canvas-export.js')>(),
  exportSelectionPreview: vi.fn(async () => 'data:image/jpeg;base64,AQID'),
}))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function makeImageNode(n: number, selected: boolean): CanvasImageNode {
  return {
    id: `img-${n}`,
    type: 'image',
    position: { x: n * 100, y: 0 },
    width: 300,
    height: 300,
    selected,
    data: {
      kind: 'image',
      name: `image-${n}`,
      src: `data:image/png;base64,AA${n}=`,
      naturalWidth: 1024,
      naturalHeight: 1024,
    },
  }
}

function fixture(count: number, selectedCount = count) {
  let nodes: CanvasNode[] = Array.from({ length: count }, (_, n) => makeImageNode(n, n < selectedCount))
  const listeners = new Set<(acknowledgeDelivery?: boolean) => void>()
  const source: CanvasSyncSource = {
    id: 'rf-test',
    getNodes: () => nodes,
    getSelectedNodes: () => nodes.filter(node => node.selected),
    subscribe: listener => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }

  const pushes: any[] = []
  const onPost = vi.fn()
  const heartbeats: string[] = []
  const heartbeatState = { known: true }
  let uploads = 0
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith('data:')) return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png' } })
    if (url === CANVAS_STATE_ROUTE) {
      pushes.push(JSON.parse(String(init?.body)))
      onPost()
      return Response.json({ ok: true })
    }
    if (url.startsWith(`${CANVAS_STATE_ROUTE}?`)) {
      heartbeats.push(String(url))
      return Response.json({ known: heartbeatState.known })
    }
    if (!init?.method || init.method === 'GET') return Response.json({ maxImageBytes: 5_000_000 })
    uploads += 1
    return Response.json({
      attachment: { attachmentId: `sha256:${uploads}`, mediaType: 'image/png', bytes: 3, width: 1024, height: 1024 },
    })
  })
  vi.stubGlobal('fetch', fetchMock)

  return {
    source,
    pushes,
    onPost,
    heartbeats,
    heartbeatState,
    acknowledge() {
      for (const listener of listeners) listener(true)
    },
    setNodes(next: CanvasNode[]) {
      nodes = next
      for (const listener of listeners) listener()
    },
  }
}

describe('React Flow canvas selection sync', () => {
  it('sends a second acknowledgement even when the previous state POST was still in flight', async () => {
    vi.useFakeTimers()
    const f = fixture(1)
    const stop = startCanvasSync(f.source)
    await vi.advanceTimersByTimeAsync(2000)
    const before = f.pushes.length
    f.onPost.mockImplementationOnce(f.acknowledge)
    f.acknowledge()
    await vi.advanceTimersByTimeAsync(2000)
    expect(f.pushes).toHaveLength(before + 2)
    stop()
  })

  it('acknowledges a repeated delivery without re-encoding the selected image or disabling normal deduplication', async () => {
    vi.useFakeTimers()
    const f = fixture(1)
    const stop = startCanvasSync(f.source)
    await vi.advanceTimersByTimeAsync(2000)
    const before = f.pushes.length
    const exports = vi.mocked(exportSelectionPreview).mock.calls.length
    f.setNodes([makeImageNode(0, true)])
    await vi.advanceTimersByTimeAsync(1000)
    expect(f.pushes).toHaveLength(before)
    f.acknowledge()
    await vi.advanceTimersByTimeAsync(1000)
    expect(f.pushes).toHaveLength(before + 1)
    expect(f.pushes.at(-1).selectionStatus).toBe('ready')
    expect(vi.mocked(exportSelectionPreview).mock.calls).toHaveLength(exports)
    stop()
  })

  it('uploads selected originals as durable references', async () => {
    vi.useFakeTimers()
    const f = fixture(4)
    const stop = startCanvasSync(f.source)
    await vi.advanceTimersByTimeAsync(2000)
    const ready = f.pushes.findLast(p => p.selectionStatus === 'ready')
    expect(ready?.selection.items.map((item: any) => item.attachment?.attachmentId)).toEqual([
      'sha256:1', 'sha256:2', 'sha256:3', 'sha256:4',
    ])
    stop()
  })

  it('includes a rendered preview screenshot for mixed selections (image + draw)', async () => {
    vi.useFakeTimers()
    const f = fixture(1, 1)
    const stop = startCanvasSync(f.source)
    f.setNodes([
      makeImageNode(0, true),
      {
        id: 'draw-1',
        type: 'draw',
        position: { x: 10, y: 10 },
        width: 100,
        height: 100,
        selected: true,
        data: { kind: 'draw', strokes: [{ id: 's1', color: '#ef4444', size: 6, points: [[0, 0, 0.5], [50, 50, 0.5]] }] },
      },
    ])
    await vi.advanceTimersByTimeAsync(2000)
    expect(f.pushes.some(push => push.selectionImage === 'data:image/jpeg;base64,AQID')).toBe(true)
    stop()
  })

  it('includes a rendered preview screenshot for image-only selections', async () => {
    vi.useFakeTimers()
    const f = fixture(2, 2)
    const stop = startCanvasSync(f.source)
    await vi.advanceTimersByTimeAsync(2000)
    const ready = f.pushes.findLast(p => p.selectionStatus === 'ready')
    expect(ready?.selectionImage).toBe('data:image/jpeg;base64,AQID')
    stop()
  })

  it('re-exports the preview and pushes state when a selected node moves or changes geometry', async () => {
    vi.useFakeTimers()
    const previewSpy = vi.mocked(exportSelectionPreview)
    previewSpy.mockClear()
    const f = fixture(1, 1)
    const stop = startCanvasSync(f.source)
    await vi.advanceTimersByTimeAsync(2000)
    const callsBefore = previewSpy.mock.calls.length
    const pushesBefore = f.pushes.length
    expect(callsBefore).toBe(1)

    f.setNodes([{ ...makeImageNode(0, true), position: { x: 240, y: 120 } }])
    await vi.advanceTimersByTimeAsync(2000)
    expect(previewSpy.mock.calls.length).toBeGreaterThan(callsBefore)
    expect(f.pushes.length).toBeGreaterThan(pushesBefore)
    stop()
  })

  it('forces a full state push when the heartbeat reports an unknown instance', async () => {
    vi.useFakeTimers()
    const f = fixture(1, 0)
    const stop = startCanvasSync(f.source)
    await vi.advanceTimersByTimeAsync(700)
    const pushesBefore = f.pushes.length
    f.heartbeatState.known = false
    await vi.advanceTimersByTimeAsync(CANVAS_SYNC_HEARTBEAT_MS)
    expect(f.heartbeats).toHaveLength(1)
    expect(f.pushes.length).toBeGreaterThan(pushesBefore)
    expect(f.pushes.at(-1)).toMatchObject({ connected: true, nodeCount: 1 })
    stop()
  })

  it('does not re-push when the heartbeat reports a known instance', async () => {
    vi.useFakeTimers()
    const f = fixture(1, 0)
    const stop = startCanvasSync(f.source)
    await vi.advanceTimersByTimeAsync(700)
    const pushesBefore = f.pushes.length
    await vi.advanceTimersByTimeAsync(CANVAS_SYNC_HEARTBEAT_MS)
    expect(f.heartbeats).toHaveLength(1)
    expect(f.pushes).toHaveLength(pushesBefore)
    stop()
  })

  it('reports nodeId, prompt/video kinds, workflow edges, and workspaceId', async () => {
    vi.useFakeTimers()
    const nodes: CanvasNode[] = [
      {
        id: 'style-1',
        type: 'prompt',
        position: { x: 0, y: 0 },
        width: 248,
        height: 210,
        data: { kind: 'prompt', title: 'Cyber Hero', prompt: 'neon jacket', imageSrc: 'data:image/png;base64,AA==' },
      },
      {
        id: 'vid-1',
        type: 'video',
        position: { x: 400, y: 0 },
        width: 340,
        height: 208,
        data: { kind: 'video', title: 'Shot 1', prompt: 'camera pans', size: '16:9', seconds: '5', status: 'idle', stale: true },
      },
    ]
    const edges = [{ id: 'e-1', source: 'style-1', target: 'vid-1', data: { role: 'style' } }]
    const listeners = new Set<() => void>()
    const pushes: any[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url === CANVAS_STATE_ROUTE) {
        pushes.push(JSON.parse(String(init?.body)))
        return Response.json({ ok: true })
      }
      return Response.json({ known: true })
    }))

    const stop = startCanvasSync({
      id: 'rf-dag',
      getNodes: () => nodes,
      getSelectedNodes: () => [],
      getEdges: () => edges,
      getWorkspaceId: () => 'ws-studio-1',
      subscribe: l => {
        listeners.add(l)
        return () => { listeners.delete(l) }
      },
    })
    await vi.advanceTimersByTimeAsync(700)
    const latest = pushes.at(-1)
    expect(latest.workspaceId).toBe('ws-studio-1')
    expect(latest.edgeCount).toBe(1)
    expect(latest.edges).toEqual([{ id: 'e-1', source: 'style-1', target: 'vid-1', role: 'style' }])
    expect(latest.nodes).toEqual([
      expect.objectContaining({ id: 'style-1', kind: 'prompt', name: 'Cyber Hero', hasImage: true }),
      expect.objectContaining({ id: 'vid-1', kind: 'video', name: 'Shot 1', status: 'idle', ratio: '16:9', seconds: '5', stale: true }),
    ])
    stop()
  })

  it('succeeds without upload errors when selecting empty draft image nodes and section nodes', async () => {
    vi.useFakeTimers()
    const nodes: CanvasNode[] = [
      {
        id: 'sec-1',
        type: 'section',
        position: { x: 0, y: 0 },
        width: 640,
        height: 360,
        selected: true,
        data: { kind: 'section', title: 'Tokyo Storyboard', color: 'blue' },
      },
      {
        id: 'draft-img-1',
        type: 'image',
        position: { x: 40, y: 60 },
        width: 320,
        height: 180,
        selected: true,
        data: {
          kind: 'image',
          sectionId: 'sec-1',
          src: '',
          title: 'Shot 1 · First Frame',
          ratio: '16:9',
          naturalWidth: 320,
          naturalHeight: 180,
          prompt: 'neon street rain',
        },
      },
    ]
    const statuses: Array<{ phase: string; error?: string }> = []
    const pushes: Array<Record<string, unknown>> = []
    let postAssetUploads = 0
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url === CANVAS_STATE_ROUTE) {
        pushes.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
        return Response.json({ ok: true })
      }
      if (url === CANVAS_ASSET_ROUTE && init?.method === 'POST') {
        postAssetUploads += 1
        return Response.json({ error: 'should-not-upload-empty-draft' }, { status: 400 })
      }
      return Response.json({ maxImageBytes: 5_000_000, known: true })
    }))

    const stop = startCanvasSync({
      id: 'rf-draft-sel',
      getNodes: () => nodes,
      getSelectedNodes: () => nodes.filter(n => n.selected === true),
      subscribe: () => () => {},
    }, status => statuses.push(status))

    await vi.advanceTimersByTimeAsync(2000)
    expect(postAssetUploads).toBe(0)
    expect(statuses.some(s => s.phase === 'error')).toBe(false)
    const ready = pushes.findLast(p => p.selectionStatus === 'ready')
    expect(ready).toBeDefined()
    expect(ready?.selectionImage).toBe('data:image/jpeg;base64,AQID')
    stop()
  })

  it('reuses valid host attachment refs directly and falls back to inline data.src if an older attachment 404s', async () => {
    vi.useFakeTimers()
    const liveAttachment = {
      attachmentId: 'sha256:live-host-img',
      mediaType: 'image/png' as const,
      bytes: 120,
      width: 1024,
      height: 1024,
    }
    const staleAttachment = {
      attachmentId: 'sha256:expired-session-img',
      mediaType: 'image/png' as const,
      bytes: 120,
      width: 1024,
      height: 1024,
    }
    const nodes: CanvasNode[] = [
      {
        id: 'img-live',
        type: 'image',
        position: { x: 0, y: 0 },
        width: 320,
        height: 180,
        selected: true,
        data: {
          kind: 'image',
          src: 'data:image/png;base64,AQID',
          attachment: liveAttachment,
          attachmentId: liveAttachment.attachmentId,
          naturalWidth: 1024,
          naturalHeight: 1024,
        },
      },
      {
        id: 'img-stale-ref',
        type: 'image',
        position: { x: 360, y: 0 },
        width: 320,
        height: 180,
        selected: true,
        data: {
          kind: 'image',
          src: 'data:image/png;base64,BAUG',
          attachment: staleAttachment,
          attachmentId: staleAttachment.attachmentId,
          naturalWidth: 1024,
          naturalHeight: 1024,
        },
      },
    ]

    let postUploads = 0
    const pushes: Array<{ selectionStatus?: string; selection?: { items?: Array<{ id?: string; attachment?: { attachmentId: string } }> } }> = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith('data:')) {
        return new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), { headers: { 'content-type': '' } })
      }
      if (url.includes('/image?ref=')) {
        // First image is alive on host; second image 404s so it must fall back to data.src + /canvas-asset.
        if (postUploads === 0 && !url.includes('expired')) {
          // decode base64url to check which attachment is requested
          const refParam = new URL(url, 'http://localhost').searchParams.get('ref') ?? ''
          const padded = refParam.replace(/-/g, '+').replace(/_/g, '/')
          const json = Buffer.from(padded, 'base64').toString('utf8')
          if (json.includes('sha256:live-host-img')) {
            return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png' } })
          }
        }
        return new Response('not found', { status: 404 })
      }
      if (url === CANVAS_STATE_ROUTE) {
        pushes.push(JSON.parse(String(init?.body)) as typeof pushes[number])
        return Response.json({ ok: true })
      }
      if (url === CANVAS_ASSET_ROUTE && init?.method === 'POST') {
        postUploads += 1
        return Response.json({
          attachment: { attachmentId: 'sha256:healed-from-src', mediaType: 'image/png', bytes: 4, width: 1024, height: 1024 },
        })
      }
      return Response.json({ maxImageBytes: 5_000_000, known: true })
    }))

    const stop = startCanvasSync({
      id: 'rf-fallback',
      getNodes: () => nodes,
      getSelectedNodes: () => nodes,
      subscribe: () => () => {},
    })
    await vi.advanceTimersByTimeAsync(2000)
    // Only the stale attachment required a POST upload; the live attachment was reused directly!
    expect(postUploads).toBe(1)
    const ready = pushes.findLast(p => p.selectionStatus === 'ready')
    expect(ready?.selection?.items?.map(i => i.attachment?.attachmentId)).toEqual([
      'sha256:live-host-img',
      'sha256:healed-from-src',
    ])
    stop()
  })

  it('gracefully falls back to legacy payload shape when an un-restarted host returns HTTP 400', async () => {
    vi.useFakeTimers()
    const nodes: CanvasNode[] = [
      {
        id: 'vid-1',
        type: 'video',
        position: { x: 0, y: 0 },
        width: 340,
        height: 208,
        selected: true,
        data: { kind: 'video', title: 'Shot 1', prompt: 'pan', size: '16:9', status: 'idle' },
      },
    ]
    const statuses: Array<{ phase: string; error?: string }> = []
    const postedBodies: Array<Record<string, unknown>> = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url === CANVAS_STATE_ROUTE && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>
        postedBodies.push(body)
        // Simulate older host rejecting new `edges` / `kind: 'video'` fields with 400:
        if ('edges' in body) return Response.json({ error: 'invalid-canvas-state' }, { status: 400 })
        return Response.json({ ok: true })
      }
      return Response.json({ maxImageBytes: 5_000_000, known: true })
    }))

    const stop = startCanvasSync({
      id: 'rf-legacy-host',
      getNodes: () => nodes,
      getSelectedNodes: () => nodes,
      getEdges: () => [],
      getWorkspaceId: () => 'ws-1',
      subscribe: () => () => {},
    }, s => statuses.push(s))

    await vi.advanceTimersByTimeAsync(2000)
    expect(statuses.some(s => s.phase === 'error')).toBe(false)
    expect(statuses.at(-1)?.phase).toBe('ready')
    expect(postedBodies.some(b => !('edges' in b))).toBe(true)
    stop()
  })

  it('expands a selected section frame to include all its member nodes in reading order for AI visual review', () => {
    const nodes: CanvasNode[] = [
      {
        id: 'sec-1',
        type: 'section',
        position: { x: 0, y: 0 },
        width: 900,
        height: 400,
        selected: true,
        data: { kind: 'section', title: 'Neon Story', color: 'blue' },
      },
      {
        id: 'vid-2',
        type: 'video',
        position: { x: 420, y: 80 },
        width: 340,
        height: 208,
        selected: false,
        data: { kind: 'video', sectionId: 'sec-1', title: 'Shot 2', prompt: 'pan', size: '16:9', status: 'completed' },
      },
      {
        id: 'img-1',
        type: 'image',
        position: { x: 40, y: 80 },
        width: 320,
        height: 180,
        selected: false,
        data: { kind: 'image', sectionId: 'sec-1', src: 'data:image/png;base64,AA==', naturalWidth: 1024, naturalHeight: 576 },
      },
      {
        id: 'outside',
        type: 'note',
        position: { x: 1200, y: 80 },
        width: 200,
        height: 120,
        selected: false,
        data: { kind: 'note', text: 'unrelated' },
      },
    ]

    const expanded = expandSelectionForSync(nodes, [nodes[0]!])
    expect(expanded.map(n => n.id)).toEqual(['img-1', 'vid-2', 'sec-1'])
  })

  it('summarizes minimal text label nodes with kind=text and text preview', async () => {
    vi.useFakeTimers()
    const nodes: CanvasNode[] = [
      {
        id: 'txt-1',
        type: 'text',
        position: { x: 20, y: 20 },
        width: 220,
        height: 52,
        selected: true,
        data: { kind: 'text', text: 'Shot 1 — Face reference', fontSize: 18 },
      },
    ]
    const pushes: Array<{ nodes?: Array<{ id?: string; kind: string; text?: string }> }> = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url === CANVAS_STATE_ROUTE && init?.method === 'POST') {
        pushes.push(JSON.parse(String(init.body)) as { nodes?: Array<{ id?: string; kind: string; text?: string }> })
        return Response.json({ ok: true })
      }
      return Response.json({ maxImageBytes: 5_000_000, known: true })
    }))

    const stop = startCanvasSync({
      id: 'rf-text-node',
      getNodes: () => nodes,
      getSelectedNodes: () => nodes,
      subscribe: () => () => {},
    })

    await vi.advanceTimersByTimeAsync(700)
    expect(pushes.at(-1)?.nodes).toEqual([
      expect.objectContaining({ id: 'txt-1', kind: 'text', text: 'Shot 1 — Face reference' }),
    ])
    stop()
  })

  it('syncs standalone annotation arrows with kind=arrow and zero workflow edges, refreshing when endpoints move', async () => {
    vi.useFakeTimers()
    let nodes: CanvasNode[] = [
      {
        id: 'arrow-1',
        type: 'arrow',
        position: { x: 0, y: 0 },
        width: 140,
        height: 90,
        selected: true,
        data: { kind: 'arrow', startX: 16, startY: 16, endX: 124, endY: 74, color: '#ef4444', strokeWidth: 3 },
      },
    ]
    const listeners = new Set<() => void>()
    const pushes: Array<{ edgeCount?: number; nodes?: Array<{ id?: string; kind: string }> }> = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url === CANVAS_STATE_ROUTE && init?.method === 'POST') {
        pushes.push(JSON.parse(String(init.body)) as { edgeCount?: number; nodes?: Array<{ id?: string; kind: string }> })
        return Response.json({ ok: true })
      }
      return Response.json({ maxImageBytes: 5_000_000, known: true })
    }))

    const stop = startCanvasSync({
      id: 'rf-arrow-node',
      getNodes: () => nodes,
      getSelectedNodes: () => nodes,
      getEdges: () => [],
      subscribe: listener => {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      },
    })

    await vi.advanceTimersByTimeAsync(700)
    const first = pushes.at(-1)
    expect(first?.edgeCount).toBe(0)
    expect(first?.nodes).toEqual([expect.objectContaining({ id: 'arrow-1', kind: 'arrow' })])

    const countBefore = pushes.length
    nodes = [
      {
        ...nodes[0]!,
        type: 'arrow',
        data: { kind: 'arrow', startX: 16, startY: 16, endX: 100, endY: 40, color: '#ef4444', strokeWidth: 3 },
      },
    ]
    for (const listener of listeners) listener()
    await vi.advanceTimersByTimeAsync(700)
    expect(pushes.length).toBeGreaterThan(countBefore)
    stop()
  })
})
