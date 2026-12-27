import { describe, expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { CanvasMutationQueue } from '../src/canvas-mutations.js'
import { CanvasMirror } from '../src/canvas-state.js'
import { parseCanvasStatePush } from '../src/canvas-state-route.js'
import { compileStoryboardToMutations } from '../src/canvas-storyboard.js'
import { compileIncrementalOps, registerCanvasTools } from '../src/canvas-tools.js'
import { applyCanvasMutationBatch } from '../src/client/canvas/canvas-mutation-applier.js'
import { rectsOverlap, nodeLayoutRect } from '../src/client/canvas/canvas-layout.js'
import type { CanvasImageNode, CanvasVideoNode } from '../src/client/canvas/canvas-types.js'
import type { CanvasMutationBatch } from '../src/shared.js'

const sampleAttachment: ImageAttachmentRef = {
  attachmentId: 'sha256:hero-ref',
  mediaType: 'image/png',
  bytes: 1234,
  width: 1024,
  height: 1024,
  name: 'hero.png',
}

describe('compileStoryboardToMutations', () => {
  it('compiles characters, multi-shot keyframes, end frames, videos, semantic edges, and auto_layout', () => {
    const compiled = compileStoryboardToMutations(
      {
        title: 'Cyber Short',
        ratio: '16:9',
        characters: [
          { ref_id: 'hero', title: 'Mira', prompt: 'cyberpunk courier', source_attachment_id: 'sha256:hero-ref' },
        ],
        shots: [
          {
            ref_id: 's1',
            title: 'Shot 1 · Rooftop',
            image_prompt: 'rainy neon rooftop wide shot',
            video_prompt: 'slow dolly in',
            seconds: 5,
            character_refs: ['hero'],
          },
          {
            ref_id: 's2',
            title: 'Shot 2 · Alley',
            image_prompt: 'narrow alley tracking',
            end_image_prompt: 'stops at glowing door',
            video_prompt: 'handheld follow',
            seconds: 6,
            character_refs: ['hero'],
            reference_shot_refs: ['s1'],
          },
        ],
      },
      {
        idPrefix: 't1',
        resolveAttachment: id => (id === 'sha256:hero-ref' ? sampleAttachment : undefined),
      },
    )

    expect(compiled.sectionNodeId).toBe('agent-sec-t1')
    expect(compiled.createdNodeCount).toBe(7) // 1 section + 1 style + 2 first frames + 1 end frame + 2 videos
    expect(compiled.createdEdgeCount).toBe(9) // 1->s1img, 1->s1vid, 1->s2img, 1->s2end, 1->s2vid, s1img->s2img, s1img->s1vid, s2img->s2vid, s2end->s2vid
    expect(compiled.ops.at(-2)).toEqual({ op: 'auto_layout' })
    expect(compiled.ops.at(-1)?.op).toBe('focus_nodes')

    const flat = compileStoryboardToMutations(
      {
        title: 'Flat',
        wrap_in_section: false,
        shots: [{ ref_id: 's1', title: 'Shot 1', image_prompt: 'sky', video_prompt: 'pan' }],
      },
      { idPrefix: 'flat1' },
    )
    expect(flat.sectionNodeId).toBeUndefined()
    expect(flat.createdNodeCount).toBe(2)
  })

  it('rejects invalid refs, cycles, missing attachments, and oversized shot lists', () => {
    expect(() => compileStoryboardToMutations({ shots: [] })).toThrow(/at least 1/i)
    expect(() => compileStoryboardToMutations({
      characters: [{ ref_id: 'c1', title: 'Hero', prompt: 'x', source_attachment_id: 'sha256:missing' }],
      shots: [{ ref_id: 's1', title: 'Shot 1' }],
    })).toThrow(/not found/i)

    expect(() => compileStoryboardToMutations({
      shots: [
        { ref_id: 's1', title: 'Shot 1', reference_shot_refs: ['s2'] },
        { ref_id: 's2', title: 'Shot 2', reference_shot_refs: ['s1'] },
      ],
    })).toThrow(/cycle/i)

    expect(() => compileStoryboardToMutations({
      shots: Array.from({ length: 13 }, (_, idx) => ({ ref_id: `s${idx}`, title: `Shot ${idx}` })),
    })).toThrow(/at most 12/i)
  })
})

describe('applyCanvasMutationBatch', () => {
  it('lays out a storyboard as draft-only, non-overlapping nodes (zero auto-billing)', () => {
    const compiled = compileStoryboardToMutations(
      {
        title: 'Neon City',
        characters: [{ ref_id: 'hero', title: 'Mira', prompt: 'silver jacket', source_attachment_id: 'sha256:hero-ref' }],
        shots: [
          { ref_id: 's1', title: 'Shot 1', image_prompt: 'opening', video_prompt: 'pan left', character_refs: ['hero'] },
          { ref_id: 's2', title: 'Shot 2', image_prompt: 'chase', video_prompt: 'zoom in', character_refs: ['hero'], reference_shot_refs: ['s1'] },
        ],
      },
      {
        idPrefix: 'sb1',
        resolveAttachment: () => sampleAttachment,
      },
    )

    const batch: CanvasMutationBatch = {
      mutationId: 'mut-1',
      seq: 1,
      createdAt: Date.now(),
      ops: compiled.ops,
    }
    const result = applyCanvasMutationBatch({ nodes: [], edges: [] }, batch, { lang: 'zh' })
    expect(result.changed).toBe(true)
    expect(result.skippedOps).toEqual([])
    expect(result.nodes).toHaveLength(6) // 1 section + 1 style + 2 keyframes + 2 videos
    expect(result.edges).toHaveLength(7)
    expect(result.rehydrateNodeIds).toEqual([compiled.nodeIdsByRef.hero?.promptNodeId])

    // Every video node MUST remain idle draft; every image node has no generating state.
    for (const node of result.nodes) {
      if (node.type === 'video') expect(node.data.status).toBe('idle')
      if (node.type === 'image') expect(node.data.generating).toBeUndefined()
    }

    // Auto-layout must leave zero overlapping non-section nodes, enclosed by the storyboard section.
    const innerNodes = result.nodes.filter(n => n.type !== 'section')
    for (let i = 0; i < innerNodes.length; i++) {
      for (let j = i + 1; j < innerNodes.length; j++) {
        expect(rectsOverlap(nodeLayoutRect(innerNodes[i]!), nodeLayoutRect(innerNodes[j]!), 8, 8)).toBe(false)
      }
    }
  })

  it('skips invalid workflow edges, marks downstream videos stale on edits, and protects generated media from deletion', () => {
    const imgNode: CanvasImageNode = {
      id: 'img-real',
      type: 'image',
      position: { x: 0, y: 0 },
      width: 320,
      height: 180,
      data: {
        kind: 'image',
        src: 'data:image/png;base64,AAA=',
        attachment: sampleAttachment,
        attachmentId: sampleAttachment.attachmentId,
        naturalWidth: 1024,
        naturalHeight: 1024,
        prompt: 'old prompt',
      },
    }
    const vid1: CanvasVideoNode = {
      id: 'vid-done',
      type: 'video',
      position: { x: 450, y: 0 },
      width: 340,
      height: 208,
      data: {
        kind: 'video',
        title: 'Shot 1',
        prompt: 'motion',
        size: '16:9',
        status: 'completed',
      },
    }
    const vid2: CanvasVideoNode = {
      id: 'vid-draft',
      type: 'video',
      position: { x: 450, y: 260 },
      width: 340,
      height: 208,
      data: {
        kind: 'video',
        title: 'Shot 2',
        prompt: 'motion 2',
        size: '16:9',
        status: 'idle',
      },
    }

    const batch: CanvasMutationBatch = {
      mutationId: 'mut-2',
      seq: 2,
      createdAt: Date.now(),
      ops: [
        { op: 'connect', sourceId: 'vid-done', targetId: 'vid-draft' }, // invalid video->video
        { op: 'update_node', nodeId: 'img-real', prompt: 'updated prompt' }, // marks vid-done stale
        { op: 'remove_nodes', nodeIds: ['img-real', 'vid-done', 'vid-draft'] }, // protects media, removes draft
      ],
    }

    const result = applyCanvasMutationBatch(
      {
        nodes: [imgNode, vid1, vid2],
        edges: [{ id: 'e-first', source: 'img-real', target: 'vid-done', data: { role: 'first' } }],
      },
      batch,
      { lang: 'en' },
    )

    expect(result.skippedOps).toEqual([
      { index: 0, op: 'connect', reason: 'unsupported-pair' },
      { index: 2, op: 'remove_nodes', reason: 'media-protected:img-real' },
      { index: 2, op: 'remove_nodes', reason: 'media-protected:vid-done' },
    ])
    expect(result.removedNodeIds).toEqual(['vid-draft'])
    const updatedVid = result.nodes.find(n => n.id === 'vid-done') as CanvasVideoNode | undefined
    expect(updatedVid?.data.stale).toBe(true)

    // Explicit allowDeleteMedia=true permits deleting protected nodes when user asks.
    const forceDelete = applyCanvasMutationBatch(
      { nodes: result.nodes, edges: result.edges },
      { mutationId: 'mut-3', seq: 3, createdAt: Date.now(), ops: [{ op: 'remove_nodes', nodeIds: ['img-real'], allowDeleteMedia: true }] },
      { lang: 'en' },
    )
    expect(forceDelete.removedNodeIds).toEqual(['img-real'])
    expect(forceDelete.edges).toEqual([])
  })

  it('skips duplicate node IDs cleanly for idempotent replay', () => {
    const first = applyCanvasMutationBatch(
      { nodes: [], edges: [] },
      { mutationId: 'm-a', seq: 1, createdAt: Date.now(), ops: [{ op: 'add_node', id: 'note-1', nodeType: 'note', text: 'hi' }] },
      { lang: 'zh' },
    )
    const replay = applyCanvasMutationBatch(
      { nodes: first.nodes, edges: first.edges },
      { mutationId: 'm-b', seq: 2, createdAt: Date.now(), ops: [{ op: 'add_node', id: 'note-1', nodeType: 'note', text: 'hi' }] },
      { lang: 'zh' },
    )
    expect(replay.nodes).toHaveLength(1)
    expect(replay.skippedOps).toEqual([{ index: 0, op: 'add_node', reason: 'duplicate-node-id' }])
    expect(replay.changed).toBe(false)
  })

  it('tracks revisedNodeIds, stamps agentRevision, and marks completed videos stale without auto-billing', () => {
    const imgNode: CanvasImageNode = {
      id: 'img-1',
      type: 'image',
      position: { x: 0, y: 0 },
      width: 320,
      height: 180,
      data: {
        kind: 'image',
        src: 'data:image/png;base64,AAA=',
        attachment: sampleAttachment,
        attachmentId: sampleAttachment.attachmentId,
        naturalWidth: 1024,
        naturalHeight: 576,
        prompt: 'girl in red coat',
      },
    }
    const vidNode: CanvasVideoNode = {
      id: 'vid-1',
      type: 'video',
      position: { x: 420, y: 0 },
      width: 340,
      height: 208,
      data: {
        kind: 'video',
        title: 'Shot 1',
        prompt: 'camera pans left',
        size: '16:9',
        seconds: '5',
        status: 'completed',
      },
    }

    const result = applyCanvasMutationBatch(
      { nodes: [imgNode, vidNode], edges: [] },
      {
        mutationId: 'mut-review',
        seq: 10,
        createdAt: Date.now(),
        ops: [
          { op: 'update_node', nodeId: 'img-1', prompt: 'girl in navy coat matching shot 1', reviewNote: '统一外套颜色为深蓝色' },
          { op: 'update_node', nodeId: 'vid-1', prompt: 'slow dolly in without jitter', reviewNote: '修正镜头抖动' },
        ],
      },
      { lang: 'zh' },
    )

    expect(result.revisedNodeIds).toEqual(['img-1', 'vid-1'])
    const nextImg = result.nodes.find(n => n.id === 'img-1') as CanvasImageNode
    const nextVid = result.nodes.find(n => n.id === 'vid-1') as CanvasVideoNode
    expect(nextImg.data.generating).toBeUndefined()
    expect(nextImg.data.agentRevision).toMatchObject({
      note: '统一外套颜色为深蓝色',
      previousPrompt: 'girl in red coat',
    })
    expect(nextVid.data.status).toBe('completed')
    expect(nextVid.data.stale).toBe(true)
    expect(nextVid.data.agentRevision).toMatchObject({
      note: '修正镜头抖动',
      previousPrompt: 'camera pans left',
    })

    // Title-only edits should not trigger rework tracking.
    const titleOnly = applyCanvasMutationBatch(
      { nodes: [imgNode], edges: [] },
      { mutationId: 'mut-title', seq: 11, createdAt: Date.now(), ops: [{ op: 'update_node', nodeId: 'img-1', title: 'New Title' }] },
      { lang: 'zh' },
    )
    expect(titleOnly.revisedNodeIds).toEqual([])
    expect((titleOnly.nodes[0] as CanvasImageNode).data.agentRevision).toBeUndefined()
  })
})

describe('canvas orchestration tools', () => {
  function setupTools() {
    const registered = new Map<string, { execute: (args: unknown, exec: { agent?: unknown; signal: AbortSignal }) => Promise<Record<string, unknown>> }>()
    const ctx = {
      tools: {
        register: vi.fn((tool: { name: string; execute: (args: unknown, exec: { agent?: unknown; signal: AbortSignal }) => Promise<Record<string, unknown>> }) => {
          registered.set(tool.name, tool)
        }),
      },
    } as unknown as Context
    const mirror = new CanvasMirror()
    const mutations = new CanvasMutationQueue()
    registerCanvasTools(ctx, mirror, {
      persistSelectionImage: async () => sampleAttachment,
      mutations,
      resolveWorkspaceId: async cwd => (cwd === '/repo-a' ? 'ws-a' : undefined),
    })
    return { registered, mirror, mutations }
  }

  it('fails fast without enqueuing when no canvas is open', async () => {
    const { registered, mutations } = setupTools()
    const tool = registered.get('layout_canvas_storyboard')!
    const res = await tool.execute(
      { shots: [{ ref_id: 's1', title: 'Shot 1', image_prompt: 'neon city' }] },
      { signal: new AbortController().signal },
    )
    expect(res.applied).toBe(false)
    expect(res.connected).toBe(false)
    expect(String(res.message)).toMatch(/not open/i)
    expect(mutations.pendingCount('editor-1')).toBe(0)
  })

  it('returns structured DAG topology from canvas_state and dispatches layout_canvas_storyboard to the matching workspace canvas', async () => {
    const { registered, mirror, mutations } = setupTools()
    mirror.apply(parseCanvasStatePush({
      clientInstance: 'editor-ws-a',
      workspaceId: 'ws-a',
      connected: true,
      nodeCount: 1,
      nodes: [{ id: 'img-1', kind: 'image', name: 'Hero Frame', status: 'ready', hasImage: true }],
      edgeCount: 0,
      edges: [],
      updatedAt: Date.now(),
    })!)

    const stateRes = await registered.get('canvas_state')!.execute(
      {},
      { agent: { session: { header: { cwd: '/repo-a' }, deriveMessages: () => [] } }, signal: new AbortController().signal },
    )
    expect(stateRes.connected).toBe(true)
    expect(stateRes.workspaceId).toBe('ws-a')
    expect(stateRes.nodes).toEqual([expect.objectContaining({ id: 'img-1', kind: 'image' })])

    const poll = mutations.waitForMutations('editor-ws-a', 0, 2_000)
    const sbPromise = registered.get('layout_canvas_storyboard')!.execute(
      { shots: [{ ref_id: 's1', title: 'Shot 1', existing_image_node_id: 'img-1', video_prompt: 'dolly in' }] },
      { agent: { session: { header: { cwd: '/repo-a' }, deriveMessages: () => [] } }, signal: new AbortController().signal },
    )
    const batches = await poll
    expect(batches).toHaveLength(1)
    mutations.acknowledge({
      clientInstance: 'editor-ws-a',
      mutationId: batches[0]!.mutationId,
      ok: true,
      appliedNodeIds: batches[0]!.ops.filter(o => o.op === 'add_node').map(o => o.id),
      appliedEdgeIds: ['edge-img-1->vid'],
    })
    const sbRes = await sbPromise
    expect(sbRes.applied).toBe(true)
    expect(sbRes.connected).toBe(true)
    expect(sbRes.timedOut).toBe(false)
  })

  it('maps temp_id references cleanly in compileIncrementalOps', () => {
    const compiled = compileIncrementalOps(
      [
        { op: 'add_node', temp_id: 'p1', node_type: 'prompt', title: 'Style', prompt: 'watercolor' },
        { op: 'add_node', temp_id: 'i1', node_type: 'image', title: 'Frame 1', ratio: '16:9' },
        { op: 'connect', source_id: 'p1', target_id: 'i1', role: 'style' },
      ],
      () => undefined,
    )
    const promptOp = compiled.ops[0]!
    const imageOp = compiled.ops[1]!
    const connectOp = compiled.ops[2]!
    expect(promptOp.op === 'add_node' && imageOp.op === 'add_node' && connectOp.op === 'connect').toBe(true)
    if (promptOp.op === 'add_node' && imageOp.op === 'add_node' && connectOp.op === 'connect') {
      expect(connectOp.sourceId).toBe(promptOp.id)
      expect(connectOp.targetId).toBe(imageOp.id)
    }
  })

  it('compiles review_note on update_node and supports view_canvas node_ids original lookup', async () => {
    const compiled = compileIncrementalOps(
      [{ op: 'update_node', node_id: 'img-2', prompt: 'fixed lighting', review_note: '统一暖光色温' }],
      () => undefined,
    )
    expect(compiled.ops).toEqual([
      { op: 'update_node', nodeId: 'img-2', prompt: 'fixed lighting', reviewNote: '统一暖光色温' },
    ])

    const { registered, mirror } = setupTools()
    mirror.apply(parseCanvasStatePush({
      clientInstance: 'editor-review',
      connected: true,
      nodeCount: 2,
      nodes: [
        { id: 'img-1', kind: 'image', name: 'Shot 1', attachment: sampleAttachment, attachmentId: sampleAttachment.attachmentId, hasImage: true },
        { id: 'img-2', kind: 'image', name: 'Shot 2', attachment: sampleAttachment, attachmentId: sampleAttachment.attachmentId, hasImage: true },
      ],
      updatedAt: Date.now(),
    })!, { data: new Uint8Array([1, 2, 3]), mediaType: 'image/png' })

    const viewRes = await registered.get('view_canvas')!.execute(
      { node_ids: ['img-1', 'img-2', 'missing-id'] },
      { signal: new AbortController().signal },
    )
    expect(viewRes.attachment).toBeDefined()
    expect(viewRes.nodeAttachments).toHaveLength(2)
    expect((viewRes.nodeAttachments as Array<{ nodeId: string }>).map(x => x.nodeId)).toEqual(['img-1', 'img-2'])
  })
})
