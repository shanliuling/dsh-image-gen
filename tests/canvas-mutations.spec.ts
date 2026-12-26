import { afterEach, describe, expect, it } from 'vitest'
import { createServer, type Server } from 'node:http'
import { CanvasMutationQueue, CANVAS_MUTATION_MAX_PENDING } from '../src/canvas-mutations.js'
import { parseCanvasMutationAck, serveCanvasMutations } from '../src/canvas-mutations-route.js'
import { CanvasMirror } from '../src/canvas-state.js'
import { parseCanvasStatePush } from '../src/canvas-state-route.js'

function registerConnectedClient(mirror: CanvasMirror, clientInstance: string): void {
  mirror.apply(parseCanvasStatePush({
    clientInstance,
    connected: true,
    nodeCount: 0,
    updatedAt: Date.now(),
  })!)
}

describe('CanvasMutationQueue', () => {
  it('wakes a suspended long-poll immediately when a mutation is enqueued and resolves on ACK', async () => {
    const queue = new CanvasMutationQueue()
    const pollPromise = queue.waitForMutations('editor-1', 0, 5_000)

    const enqueuePromise = queue.enqueueAndWait(
      'editor-1',
      [{ op: 'add_node', id: 'n1', nodeType: 'note', text: 'hello' }],
      { summary: 'Add note', timeoutMs: 2_000 },
    )

    const batches = await pollPromise
    expect(batches).toHaveLength(1)
    expect(batches[0]?.summary).toBe('Add note')
    expect(batches[0]?.ops).toEqual([{ op: 'add_node', id: 'n1', nodeType: 'note', text: 'hello' }])

    const mutationId = batches[0]!.mutationId
    const acked = queue.acknowledge({
      clientInstance: 'editor-1',
      mutationId,
      ok: true,
      appliedNodeIds: ['n1'],
      appliedEdgeIds: [],
    })
    expect(acked).toBe(true)

    const result = await enqueuePromise
    expect(result.timedOut).toBe(false)
    expect(result.ack?.appliedNodeIds).toEqual(['n1'])
    expect(queue.pendingCount('editor-1')).toBe(0)
  })

  it('returns timedOut=true when no ACK arrives within timeoutMs', async () => {
    const queue = new CanvasMutationQueue()
    const result = await queue.enqueueAndWait(
      'editor-silent',
      [{ op: 'auto_layout' }],
      { timeoutMs: 60 },
    )
    expect(result.timedOut).toBe(true)
    expect(result.ack).toBeUndefined()
    expect(queue.pendingCount('editor-silent')).toBe(1)
  })

  it('drops pending batches and releases waiters on dropClient', async () => {
    const queue = new CanvasMutationQueue()
    const waiting = queue.enqueueAndWait('editor-drop', [{ op: 'auto_layout' }], { timeoutMs: 5_000 })
    queue.dropClient('editor-drop')
    const result = await waiting
    expect(result.timedOut).toBe(true)
    expect(queue.pendingCount('editor-drop')).toBe(0)
  })

  it('enforces the per-client pending queue limit', async () => {
    const queue = new CanvasMutationQueue()
    const results = await Promise.all(
      Array.from({ length: CANVAS_MUTATION_MAX_PENDING }, (_, idx) =>
        queue.enqueueAndWait('editor-cap', [{ op: 'add_node', id: `n-${idx}`, nodeType: 'note' }], { timeoutMs: 50 }),
      ),
    )
    expect(results).toHaveLength(CANVAS_MUTATION_MAX_PENDING)
    await expect(
      queue.enqueueAndWait('editor-cap', [{ op: 'auto_layout' }], { timeoutMs: 50 }),
    ).rejects.toThrow(/full/i)
  })
})

describe('parseCanvasMutationAck', () => {
  it('accepts valid ACKs and rejects malformed payloads', () => {
    expect(parseCanvasMutationAck({
      clientInstance: 'editor-1',
      mutationId: 'm-1',
      ok: true,
      appliedNodeIds: ['n1'],
      appliedEdgeIds: ['e1'],
      removedNodeIds: [],
      skippedOps: [{ index: 2, op: 'connect', reason: 'duplicate-edge' }],
    })).toBeDefined()

    expect(parseCanvasMutationAck(null)).toBeUndefined()
    expect(parseCanvasMutationAck({ clientInstance: '', mutationId: 'm-1', ok: true, appliedNodeIds: [], appliedEdgeIds: [] })).toBeUndefined()
    expect(parseCanvasMutationAck({ clientInstance: 'e', mutationId: 'm-1', ok: 'yes', appliedNodeIds: [], appliedEdgeIds: [] })).toBeUndefined()
    expect(parseCanvasMutationAck({
      clientInstance: 'e',
      mutationId: 'm-1',
      ok: true,
      appliedNodeIds: [],
      appliedEdgeIds: [],
      skippedOps: [{ index: 0, op: 'generate_video', reason: 'nope' }],
    })).toBeUndefined()
  })
})

describe('serveCanvasMutations route', () => {
  let server: Server
  let serverUrl: string
  let mirror: CanvasMirror
  let queue: CanvasMutationQueue

  afterEach(async () => {
    if (server !== undefined) await new Promise<void>(resolve => server.close(() => resolve()))
  })

  async function start(): Promise<void> {
    mirror = new CanvasMirror()
    queue = new CanvasMutationQueue()
    server = createServer((req, res) => {
      void serveCanvasMutations(req, res, { mirror, queue, maxBodyBytes: 64 * 1024 }).catch(() => {
        res.statusCode = 500
        res.end()
      })
    })
    await new Promise<void>(resolve => {
      server.listen(0, '127.0.0.1', () => {
        serverUrl = `http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}`
        resolve()
      })
    })
  }

  it('rejects cross-origin requests and unsupported methods', async () => {
    await start()
    expect((await fetch(`${serverUrl}?clientInstance=e1`, { headers: { origin: 'http://evil.example.com' } })).status).toBe(403)
    expect((await fetch(serverUrl, { method: 'DELETE' })).status).toBe(405)
    expect((await fetch(serverUrl, { method: 'POST', body: '{}' })).status).toBe(415)
  })

  it('returns known=false immediately when the clientInstance is not registered in the mirror', async () => {
    await start()
    const res = await fetch(`${serverUrl}?clientInstance=unknown&waitMs=5000`)
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({ known: false, mutations: [] })
  })

  it('delivers queued mutations over GET and completes enqueueAndWait via POST ACK', async () => {
    await start()
    registerConnectedClient(mirror, 'editor-live')

    const pollPromise = fetch(`${serverUrl}?clientInstance=editor-live&afterSeq=0&waitMs=5000`)
      .then(r => r.json() as Promise<{ known: boolean; mutations: Array<{ mutationId: string; ops: unknown[] }> }>)

    const enqueuePromise = queue.enqueueAndWait(
      'editor-live',
      [{ op: 'add_node', id: 'vid-1', nodeType: 'video', title: 'Shot 1', ratio: '16:9', seconds: '5' }],
      { timeoutMs: 3_000 },
    )

    const polled = await pollPromise
    expect(polled.known).toBe(true)
    expect(polled.mutations).toHaveLength(1)
    const mutationId = polled.mutations[0]!.mutationId

    const ackRes = await fetch(serverUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        clientInstance: 'editor-live',
        mutationId,
        ok: true,
        appliedNodeIds: ['vid-1'],
        appliedEdgeIds: [],
      }),
    })
    expect(ackRes.status).toBe(200)

    const outcome = await enqueuePromise
    expect(outcome.timedOut).toBe(false)
    expect(outcome.ack?.ok).toBe(true)
  })
})
