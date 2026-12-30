import { imageUrlFor } from '../src/shared.js'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { Context } from '@deepseek-ai/cordis'
import type { Edge } from '@xyflow/react'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { describe, expect, it, vi } from 'vitest'
import { createDerivationEdge, nextDerivedPosition } from '../src/client/canvas/canvas-lineage.js'
import { autoLayoutCanvas, findFreePosition, nodeLayoutRect, rectsOverlap } from '../src/client/canvas/canvas-layout.js'
import { sanitizeNodesForStorage } from '../src/client/canvas/canvas-storage.js'
import type {
  CanvasImageNode,
  CanvasNode,
  CanvasPromptNode,
  CanvasVideoNode,
} from '../src/client/canvas/canvas-types.js'
import {
  videoPreviewFrames,
  buildInitialFramesDraft,
  composeEffectivePrompt,
  findDownstreamVideoIds,
  inferVideoRatio,
  isValidWorkflowConnection,
  markDownstreamVideosStale,
  resolveUpstreamInputs,
  sortByReadingOrder,
} from '../src/client/canvas/canvas-video-workflow.js'
import {
  clearTlLandings,
  registerTlInspirationLandingConsumer,
  registerTlVideoLandingConsumer,
  sendTlInspirationLanding,
  sendTlVideoLanding,
  type TlInspirationLandingItem,
  type TlVideoLandingItem,
} from '../src/client/tl/tl-canvas-bridge.js'
import type { VideoAsset } from '../src/shared.js'
import { createVideoPlans } from '../src/video-plans.js'
import { storeVideo, type StoredVideo } from '../src/video-store.js'
import { videoStudioHandler } from '../src/video-studio-route.js'

function attachmentRef(id: string, width = 1280, height = 720): ImageAttachmentRef {
  return {
    attachmentId: id as ImageAttachmentRef['attachmentId'],
    mediaType: 'image/png',
    bytes: 1024,
    width,
    height,
  }
}

function makeImageNode(id: string, x: number, y: number, name = id): CanvasImageNode {
  return {
    id,
    type: 'image',
    position: { x, y },
    width: 320,
    height: 180,
    data: {
      kind: 'image',
      src: `data:image/png;base64,${id}`,
      name,
      attachment: attachmentRef(id),
      attachmentId: id,
      naturalWidth: 1280,
      naturalHeight: 720,
    },
  }
}

function makePromptNode(id: string, x: number, y: number, prompt: string, title = id): CanvasPromptNode {
  return {
    id,
    type: 'prompt',
    position: { x, y },
    width: 240,
    height: 140,
    data: { kind: 'prompt', title, prompt },
  }
}

function makeVideoNode(id: string, x: number, y: number, status: CanvasVideoNode['data']['status'] = 'idle'): CanvasVideoNode {
  return {
    id,
    type: 'video',
    position: { x, y },
    width: 340,
    height: 208,
    data: {
      kind: 'video',
      title: id,
      prompt: 'camera pans slowly',
      size: '16:9',
      seconds: '5',
      status,
    },
  }
}

function mockRequest(method: string, url: string, body?: unknown, contentType = 'application/json') {
  const payload = body === undefined ? '' : JSON.stringify(body)
  const req = Readable.from(payload.length > 0 ? [Buffer.from(payload)] : []) as unknown as IncomingMessage
  req.method = method
  req.url = url
  req.headers = {
    host: '127.0.0.1:3000',
    ...(body !== undefined ? { 'content-type': contentType } : {}),
  }
  let statusCode = 200
  let raw = ''
  const res = {
    headersSent: false,
    writableEnded: false,
    destroyed: false,
    writeHead(code: number) {
      statusCode = code
      this.headersSent = true
      return this
    },
    end(chunk?: string) {
      if (chunk) raw += chunk
      this.writableEnded = true
      return this
    },
  } as unknown as ServerResponse
  return {
    req,
    res,
    result: () => ({ statusCode, body: raw ? JSON.parse(raw) as { error?: string } : undefined }),
  }
}

it('merges linked and picked video previews per slot and removes just the cleared slot', () => {
  const firstFrame = { attachmentId: 'hat' } as ImageAttachmentRef
  const lastFrame = { attachmentId: 'grass' } as ImageAttachmentRef
  for (const firstSrc of ['connected-hat', undefined]) {
    for (const lastSrc of ['connected-grass', undefined]) {
      expect(videoPreviewFrames({ firstSrc, lastSrc }, { firstFrame, lastFrame })).toEqual({
        firstSrc: firstSrc ?? imageUrlFor(firstFrame), lastSrc: lastSrc ?? imageUrlFor(lastFrame),
      })
    }
  }
  expect(videoPreviewFrames({}, { firstFrame }).lastSrc).toBeUndefined()
})

describe('canvas-video-workflow pure graph helpers', () => {
  it('sorts nodes in reading order with 120px row tolerance and id tie-break', () => {
    const items = [
      { id: 'b', position: { x: 400, y: 100 } },
      { id: 'c', position: { x: 100, y: 300 } },
      { id: 'a2', position: { x: 100, y: 150 } },
      { id: 'a1', position: { x: 100, y: 120 } },
    ]
    expect(sortByReadingOrder(items).map(i => i.id)).toEqual(['a1', 'a2', 'b', 'c'])
  })

  it('infers nearest supported video aspect ratios', () => {
    expect(inferVideoRatio(1920, 1080)).toBe('16:9')
    expect(inferVideoRatio(1080, 1920)).toBe('9:16')
    expect(inferVideoRatio(1024, 1024)).toBe('1:1')
    expect(inferVideoRatio(1200, 900)).toBe('4:3')
    expect(inferVideoRatio(900, 1200)).toBe('3:4')
  })

  it('validates drag-to-connect roles and rejects invalid/duplicate/full connections', () => {
    const p1 = makePromptNode('p1', 0, 0, 'cinematic')
    const i1 = makeImageNode('i1', 0, 200)
    const i2 = makeImageNode('i2', 0, 420)
    const i3 = makeImageNode('i3', 0, 640)
    const v1 = makeVideoNode('v1', 420, 200)
    const v2 = makeVideoNode('v2', 900, 200)

    expect(isValidWorkflowConnection(p1, i1, [])).toEqual({ ok: true, role: 'style' })
    expect(isValidWorkflowConnection(p1, v1, [])).toEqual({ ok: true, role: 'style' })
    expect(isValidWorkflowConnection(i1, i2, [])).toEqual({ ok: true, role: 'reference' })
    expect(isValidWorkflowConnection(i1, v1, [])).toEqual({ ok: true, role: 'first' })

    const firstEdge = createDerivationEdge('i1', 'v1', '首帧', { role: 'first' })
    expect(isValidWorkflowConnection(i1, v1, [firstEdge])).toEqual({ ok: false, reason: 'duplicate-edge' })
    expect(isValidWorkflowConnection(i2, v1, [firstEdge])).toEqual({ ok: true, role: 'last' })

    const lastEdge = createDerivationEdge('i2', 'v1', '尾帧', { role: 'last' })
    expect(isValidWorkflowConnection(i3, v1, [firstEdge, lastEdge])).toEqual({ ok: false, reason: 'video-frames-full' })
    expect(isValidWorkflowConnection(v1, v1, [])).toEqual({ ok: false, reason: 'self-loop' })
    expect(isValidWorkflowConnection(v1, v2, [])).toEqual({ ok: false, reason: 'unsupported-pair' })
  })

  it('resolves upstream style cards in reading order alongside first/last frames', () => {
    const pLate = makePromptNode('p2', 300, 0, 'warm sunset')
    const pEarly = makePromptNode('p1', 0, 20, 'anime cel shading')
    const first = makeImageNode('img-first', 0, 250)
    const last = makeImageNode('img-last', 0, 500)
    const video = makeVideoNode('vid-1', 450, 250)
    const nodes: CanvasNode[] = [pLate, pEarly, first, last, video]
    const edges: Edge[] = [
      createDerivationEdge('p2', 'vid-1', 'Style', { role: 'style' }),
      createDerivationEdge('p1', 'vid-1', 'Style', { role: 'style' }),
      createDerivationEdge('img-first', 'vid-1', 'First', { role: 'first' }),
      createDerivationEdge('img-last', 'vid-1', 'Last', { role: 'last' }),
    ]

    const resolved = resolveUpstreamInputs('vid-1', nodes, edges)
    expect(resolved.styleNodes.map(s => s.node.id)).toEqual(['p1', 'p2'])
    expect(resolved.combinedStylePrefix).toBe('anime cel shading, warm sunset')
    expect(resolved.firstFrame?.node.id).toBe('img-first')
    expect(resolved.lastFrame?.node.id).toBe('img-last')
    expect(composeEffectivePrompt(resolved.combinedStylePrefix, 'hero walks forward'))
      .toBe('anime cel shading, warm sunset, hero walks forward')
    expect(composeEffectivePrompt('anime cel shading', 'anime cel shading, hero walks'))
      .toBe('anime cel shading, hero walks')
  })

  it('collects styleReferenceImages in reading order and ignores text-only prompt cards', () => {
    const pTextOnly = makePromptNode('p-text', 0, 0, 'warm film grain')
    const pWithImg2: CanvasPromptNode = {
      ...makePromptNode('p-img-2', 300, 0, 'cyberpunk neon'),
      data: { kind: 'prompt', title: 'Style B', prompt: 'cyberpunk neon', imageSrc: 'data:image/png;base64,BBB' },
    }
    const pWithImg1: CanvasPromptNode = {
      ...makePromptNode('p-img-1', 100, 20, 'heroine in red coat'),
      data: { kind: 'prompt', title: 'Heroine', prompt: 'heroine in red coat', attachment: attachmentRef('hero-att') },
    }
    const targetImg = makeImageNode('img-target', 600, 100)
    const nodes: CanvasNode[] = [pTextOnly, pWithImg2, pWithImg1, targetImg]
    const edges: Edge[] = [
      createDerivationEdge('p-img-2', 'img-target', 'Style', { role: 'style' }),
      createDerivationEdge('p-text', 'img-target', 'Style', { role: 'style' }),
      createDerivationEdge('p-img-1', 'img-target', 'Style', { role: 'style' }),
    ]

    const resolved = resolveUpstreamInputs('img-target', nodes, edges)
    expect(resolved.styleNodes.map(s => s.node.id)).toEqual(['p-text', 'p-img-1', 'p-img-2'])
    expect(resolved.styleReferenceImages.map(s => s.node.id)).toEqual(['p-img-1', 'p-img-2'])
    expect(resolved.combinedStylePrefix).toBe('warm film grain, heroine in red coat, cyberpunk neon')
  })

  it('marks only downstream completed VideoNodes as stale without mutating inputs', () => {
    const style = makePromptNode('p1', 0, 0, 'noir')
    const img = makeImageNode('img1', 260, 0)
    const doneVid = makeVideoNode('v-done', 600, 0, 'completed')
    const idleVid = makeVideoNode('v-idle', 600, 260, 'idle')
    const runningVid = makeVideoNode('v-run', 600, 520, 'processing')
    const nodes: CanvasNode[] = [style, img, doneVid, idleVid, runningVid]
    const edges: Edge[] = [
      createDerivationEdge('p1', 'img1', 'Style', { role: 'style' }),
      createDerivationEdge('img1', 'v-done', 'First', { role: 'first' }),
      createDerivationEdge('img1', 'v-idle', 'First', { role: 'first' }),
      createDerivationEdge('img1', 'v-run', 'First', { role: 'first' }),
    ]

    expect(findDownstreamVideoIds('p1', nodes, edges)).toEqual(['v-done'])
    const next = markDownstreamVideosStale('p1', nodes, edges)
    expect((next.find(n => n.id === 'v-done') as CanvasVideoNode).data.stale).toBe(true)
    expect((next.find(n => n.id === 'v-idle') as CanvasVideoNode).data.stale).toBeUndefined()
    expect((next.find(n => n.id === 'v-run') as CanvasVideoNode).data.stale).toBeUndefined()
    expect(doneVid.data.stale).toBeUndefined()
  })

  it('builds single-frame and multi-frame VideoStudio drafts correctly', () => {
    const a = attachmentRef('att-1', 1080, 1920)
    const b = attachmentRef('att-2', 1080, 1920)

    const single = buildInitialFramesDraft([a], 'ws-1')
    expect(single).toEqual({ prompt: '', size: '9:16', firstFrame: a, workspaceId: 'ws-1' })

    const multi = buildInitialFramesDraft([a, b], 'ws-1')
    expect(multi).toEqual({
      prompt: '',
      size: '9:16',
      shots: ['Shot 1', 'Shot 2'],
      shotSeconds: [5, 5],
      shotFrames: [a, b],
      workspaceId: 'ws-1',
    })
  })
})

describe('videoStudioHandler ?merge=1 validation', () => {
  const handler = videoStudioHandler({ effect: () => () => {} } as never, () => ({}) as never)

  it('rejects non-POST requests with 405', async () => {
    const { req, res, result } = mockRequest('GET', '/api/video-studio?merge=1')
    await handler(req, res)
    expect(result().statusCode).toBe(405)
  })

  it('rejects fewer than 2 clips', async () => {
    const { req, res, result } = mockRequest('POST', '/api/video-studio?merge=1', {
      clipIds: ['clip-0001'],
      title: 'Test',
    })
    await handler(req, res)
    expect(result().statusCode).toBe(400)
    expect(result().body?.error).toContain('2 to 32')
  })

  it('rejects duplicate clip IDs', async () => {
    const { req, res, result } = mockRequest('POST', '/api/video-studio?merge=1', {
      clipIds: ['clip-0001', 'clip-0001'],
      title: 'Test',
    })
    await handler(req, res)
    expect(result().statusCode).toBe(400)
    expect(result().body?.error).toContain('Duplicate')
  })

  it('rejects non-JSON content types', async () => {
    const { req, res, result } = mockRequest('POST', '/api/video-studio?merge=1', { clipIds: ['clip-0001', 'clip-0002'] }, 'text/plain')
    await handler(req, res)
    expect(result().statusCode).toBe(415)
  })
})

describe('canvas readiness fixes: storage sanitization & gallery video bridge', () => {
  it('keeps a resumable job attached to its original image node through persistence', () => {
    const node = makeImageNode('poster', 0, 0)
    const job = { id: 'a'.repeat(32), nodeId: node.id, prompt: 'poster',
      options: { provider: 'google' as const, model: 'test', count: 1 as const, ratio: '1:1' } }
    node.data.generating = { startedAt: 1234, job }
    expect(sanitizeNodesForStorage([node])[0]?.data.generating).toEqual({ startedAt: 1234, job })
  })

  it('strips transient generating state from ImageNodes on storage sanitization (with or without error)', () => {
    const inFlight: CanvasImageNode = {
      ...makeImageNode('img-run', 0, 0),
      data: {
        ...makeImageNode('img-run', 0, 0).data,
        generating: { startedAt: 1000 },
      },
    }
    const errored: CanvasImageNode = {
      ...makeImageNode('img-err', 360, 0),
      data: {
        ...makeImageNode('img-err', 360, 0).data,
        prompt: 'keep my prompt',
        generating: { startedAt: 1000, error: 'HTTP 500 boom' },
      },
    }
    const sanitized = sanitizeNodesForStorage([inFlight, errored])
    const sRun = sanitized[0] as CanvasImageNode
    const sErr = sanitized[1] as CanvasImageNode
    expect('generating' in sRun.data).toBe(false)
    expect(sRun.data.generating).toBeUndefined()
    expect('generating' in sErr.data).toBe(false)
    expect(sErr.data.generating).toBeUndefined()
    expect(sErr.data.prompt).toBe('keep my prompt')
    expect(sErr.data.name).toBe('img-err')
  })

  it('queues gallery videos before canvas mount, delivers live when mounted, and clears on clearTlLandings', async () => {
    clearTlLandings()
    const videoA: VideoAsset = {
      id: `vid-a-${randomUUID()}`,
      model: 'mock-video',
      prompt: 'rainy street',
      width: 1280,
      height: 720,
      seconds: 5,
      size: '16:9',
      createdAt: Date.now(),
      bytes: 1234,
      warnings: [],
    }
    const videoB: VideoAsset = { ...videoA, id: `vid-b-${randomUUID()}`, prompt: 'sunny beach' }

    // 1. Queued before consumer mounts.
    expect(sendTlVideoLanding({ video: videoA, focus: true })).toBe('queued')
    const received: TlVideoLandingItem[][] = []
    const unregister = registerTlVideoLandingConsumer(async items => {
      received.push([...items])
      return true
    })
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(received).toHaveLength(1)
    expect(received[0]?.map(i => i.video.id)).toEqual([videoA.id])

    // 2. Delivered live while consumer is mounted.
    expect(sendTlVideoLanding({ video: videoB })).toBe('live')
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(received).toHaveLength(2)
    expect(received[1]?.map(i => i.video.id)).toEqual([videoB.id])
    unregister()

    // 3. Clearing queued videos prevents delivery on subsequent mount.
    const videoC: VideoAsset = { ...videoA, id: `vid-c-${randomUUID()}`, prompt: 'cleared shot' }
    expect(sendTlVideoLanding({ video: videoC })).toBe('queued')
    clearTlLandings()
    const receivedAfterClear: TlVideoLandingItem[][] = []
    const unregister2 = registerTlVideoLandingConsumer(async items => {
      receivedAfterClear.push([...items])
      return true
    })
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(receivedAfterClear).toHaveLength(0)
    unregister2()
  })
})

describe('videoStudioHandler real HTTP integration', () => {
  it('serves real ?poll, ?plan=read, and ?merge=1 validation + stored-clip lookup over loopback HTTP', async () => {
    const home = await mkdtemp(join(tmpdir(), 'dsh-canvas-route-'))
    vi.stubEnv('DSH_HOME', home)
    const ctx = new Context()
    const server = createServer()
    const plans = createVideoPlans(ctx, () => ({}) as never)
    const fiber = ctx.plugin((owner: Context) => {
      server.on('request', videoStudioHandler(owner, () => ({}) as never, plans))
    })
    await fiber.await()
    server.listen(0, '127.0.0.1')
    try {
      await once(server, 'listening')
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('Missing server address')
      const baseUrl = `http://127.0.0.1:${address.port}`

      // Real GET /?poll
      const pollRes = await fetch(`${baseUrl}/?poll`)
      expect(pollRes.status).toBe(200)
      expect(pollRes.headers.get('cache-control')).toBe('no-store')
      expect(await pollRes.json()).toEqual({ tasks: [] })

      // Real POST /?plan=<uuid> read
      const planId = randomUUID()
      await mkdir(join(home, 'image-gen', 'video-plans'), { recursive: true })
      await writeFile(
        join(home, 'image-gen', 'video-plans', `${planId}.json`),
        JSON.stringify({
          owner: 'video-studio',
          plan: {
            id: planId,
            cardId: planId,
            revision: 1,
            model: 'mock-video',
            sourceEndpoint: 'https://example.invalid',
            input: { prompt: 'persisted shot', size: '16:9' },
          },
        }),
      )
      const planRes = await fetch(`${baseUrl}/?plan=${planId}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'read' }),
      })
      expect(planRes.status).toBe(200)
      expect(await planRes.json()).toMatchObject({ id: planId, revision: 1, model: 'mock-video' })

      // Real POST /?merge=1 security & validation checks
      const crossRes = await fetch(`${baseUrl}/?merge=1`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
        body: JSON.stringify({ clipIds: ['clip-0001', 'clip-0002'] }),
      })
      expect(crossRes.status).toBe(403)

      const nonJsonRes = await fetch(`${baseUrl}/?merge=1`, {
        method: 'POST',
        body: 'plain text',
      })
      expect(nonJsonRes.status).toBe(415)

      const tooFewRes = await fetch(`${baseUrl}/?merge=1`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ clipIds: ['clip-0001'] }),
      })
      expect(tooFewRes.status).toBe(400)

      const dupRes = await fetch(`${baseUrl}/?merge=1`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ clipIds: ['clip-0001', 'clip-0001'] }),
      })
      expect(dupRes.status).toBe(400)

      const missingRes = await fetch(`${baseUrl}/?merge=1`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ clipIds: ['missing_clip_1', 'missing_clip_2'], title: 'Missing' }),
      })
      expect(missingRes.status).toBe(400)
      expect((await missingRes.json() as { error?: string }).error).toContain('Missing video clips')

      // Real storeVideo records reach mergeVideos (rejects invalid synthetic container cleanly).
      const id1 = randomUUID()
      const id2 = randomUUID()
      await storeVideo({
        owner: 'video-studio',
        asset: { id: id1, model: 'mock', prompt: 'a', width: 640, height: 360, seconds: 2, createdAt: 1, bytes: 16, warnings: [] },
        savedTo: 'clip1.mp4',
      } as StoredVideo)
      await storeVideo({
        owner: 'video-studio',
        asset: { id: id2, model: 'mock', prompt: 'b', width: 640, height: 360, seconds: 2, createdAt: 2, bytes: 16, warnings: [] },
        savedTo: 'clip2.mp4',
      } as StoredVideo)
      const mergeStoredRes = await fetch(`${baseUrl}/?merge=1`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ clipIds: [id1, id2], title: 'Stored merge' }),
      })
      expect(mergeStoredRes.status).toBe(400)
      expect((await mergeStoredRes.json() as { error?: string }).error).toContain('Could not join the clips')
    } finally {
      server.close()
      await fiber.dispose()
      vi.unstubAllEnvs()
      await rm(home, { recursive: true, force: true })
    }
  })
})

describe('canvas-layout collision avoidance & topological auto-layout', () => {
  it('places new nodes without overlap and wraps cleanly', () => {
    const firstPos = findFreePosition({ x: 100, y: 100 }, { w: 320, h: 180 }, [])
    expect(firstPos).toEqual({ x: 100, y: 100 })

    const n1 = makeImageNode('n1', firstPos.x, firstPos.y)
    const p2 = findFreePosition({ x: 100, y: 100 }, { w: 320, h: 180 }, [n1])
    const n2 = makeImageNode('n2', p2.x, p2.y)
    const p3 = findFreePosition({ x: 100, y: 100 }, { w: 320, h: 180 }, [n1, n2])
    const n3 = makeImageNode('n3', p3.x, p3.y)

    const placed = [n1, n2, n3]
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        expect(rectsOverlap(nodeLayoutRect(placed[i]!), nodeLayoutRect(placed[j]!), 20, 24)).toBe(false)
      }
    }
  })

  it('shifts derived nodes vertically to avoid unrelated obstacles in the same column', () => {
    const src = makeVideoNode('src', 0, 0, 'completed')
    const blocker = makeVideoNode('blocker', 488, 0, 'completed') // right at src.x + src.w + 148
    const pos = nextDerivedPosition(src, { w: 320, h: 180 }, [], [src, blocker])
    expect(pos.x).toBe(488)
    expect(pos.y).toBeGreaterThanOrEqual(blocker.position.y + (blocker.height ?? 208) + 36)
  })

  it('organizes a cluttered graph into non-overlapping left-to-right columns with isolated grid below', () => {
    const style = makePromptNode('style', 100, 100, 'warm light', 'Style 1')
    const img = makeImageNode('img', 110, 105, 'Hero')
    const v1 = makeVideoNode('v1', 120, 110, 'completed')
    const tail = makeImageNode('tail', 125, 115, 'Tail')
    const v2 = makeVideoNode('v2', 130, 120, 'idle')
    const iso1 = makeVideoNode('iso1', 100, 100, 'completed')
    const iso2 = makeVideoNode('iso2', 102, 102, 'completed')
    const nodes: CanvasNode[] = [style, img, v1, tail, v2, iso1, iso2]
    const edges: Edge[] = [
      createDerivationEdge('style', 'img', 'Style', { role: 'style' }),
      createDerivationEdge('v1', 'tail', 'Tail', { role: 'tail' }),
      createDerivationEdge('tail', 'v2', 'First', { role: 'first' }),
    ]

    const laid = autoLayoutCanvas(nodes, edges)
    const byId = new Map(laid.map(n => [n.id, n]))
    expect(byId.get('style')!.position.x).toBeLessThan(byId.get('img')!.position.x)
    expect(byId.get('v1')!.position.x).toBeLessThan(byId.get('tail')!.position.x)
    expect(byId.get('tail')!.position.x).toBeLessThan(byId.get('v2')!.position.x)

    // Zero pairwise overlaps across every single node on the canvas.
    for (let i = 0; i < laid.length; i++) {
      for (let j = i + 1; j < laid.length; j++) {
        expect(rectsOverlap(nodeLayoutRect(laid[i]!), nodeLayoutRect(laid[j]!), 20, 24)).toBe(false)
      }
    }
  })
})

describe('inspiration-to-canvas landing bridge', () => {
  it('queues before mount, delivers live while mounted, and clears on clearTlLandings', async () => {
    clearTlLandings()
    const itemA: TlInspirationLandingItem = { id: 'src:1', title: 'Noir rain', prompt: 'noir neon rain', asStyleCard: true, focus: true }
    const itemB: TlInspirationLandingItem = { id: 'baoyu:2', title: 'Baoyu', prompt: 'flat editorial cover', asStyleCard: false }

    expect(sendTlInspirationLanding(itemA)).toBe('queued')
    const received: TlInspirationLandingItem[][] = []
    const off = registerTlInspirationLandingConsumer(async items => {
      received.push([...items])
      return true
    })
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(received).toHaveLength(1)
    expect(received[0]?.[0]?.id).toBe('src:1')

    expect(sendTlInspirationLanding(itemB)).toBe('live')
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(received).toHaveLength(2)
    expect(received[1]?.[0]?.id).toBe('baoyu:2')
    off()

    expect(sendTlInspirationLanding({ id: 'src:3', title: 'Cleared', prompt: 'x' })).toBe('queued')
    clearTlLandings()
    const afterClear: TlInspirationLandingItem[][] = []
    const off2 = registerTlInspirationLandingConsumer(async items => {
      afterClear.push([...items])
      return true
    })
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(afterClear).toHaveLength(0)
    off2()
  })
})
