import { describe, expect, it } from 'vitest'
import type { Edge } from '@xyflow/react'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import {
  planDraftImageWaves,
  planDraftVideoQueue,
  planTargetedRework,
  runWavesWithConcurrency,
} from '../src/client/canvas/canvas-batch-runner.js'
import type {
  CanvasImageNode,
  CanvasPromptNode,
  CanvasVideoNode,
} from '../src/client/canvas/canvas-types.js'

const sampleAtt: ImageAttachmentRef = {
  attachmentId: 'sha256:done',
  mediaType: 'image/png',
  bytes: 120,
  width: 1024,
  height: 576,
  name: 'done.png',
}

function makePrompt(id: string, prompt: string, x = 0, y = 0): CanvasPromptNode {
  return {
    id,
    type: 'prompt',
    position: { x, y },
    width: 248,
    height: 210,
    data: { kind: 'prompt', title: id, prompt },
  }
}

function makeImage(
  id: string,
  opts: { prompt?: string; src?: string; attachment?: ImageAttachmentRef; generating?: boolean; x?: number; y?: number } = {},
): CanvasImageNode {
  return {
    id,
    type: 'image',
    position: { x: opts.x ?? 0, y: opts.y ?? 0 },
    width: 320,
    height: 180,
    data: {
      kind: 'image',
      src: opts.src ?? '',
      naturalWidth: 1024,
      naturalHeight: 576,
      ...(opts.prompt === undefined ? {} : { prompt: opts.prompt }),
      ...(opts.attachment === undefined ? {} : { attachment: opts.attachment, attachmentId: opts.attachment.attachmentId }),
      ...(opts.generating ? { generating: { startedAt: Date.now() } } : {}),
    },
  }
}

function makeVideo(
  id: string,
  opts: {
    prompt?: string
    status?: CanvasVideoNode['data']['status']
    stale?: boolean
    seconds?: string
    x?: number
    y?: number
  } = {},
): CanvasVideoNode {
  return {
    id,
    type: 'video',
    position: { x: opts.x ?? 0, y: opts.y ?? 0 },
    width: 340,
    height: 208,
    data: {
      kind: 'video',
      title: id,
      prompt: opts.prompt ?? 'slow pan',
      size: '16:9',
      seconds: opts.seconds ?? '5',
      status: opts.status ?? 'idle',
      ...(opts.stale ? { stale: true } : {}),
    },
  }
}

function edge(source: string, target: string, role: string): Edge {
  return { id: `e-${source}-${target}`, source, target, data: { role } }
}

describe('planDraftImageWaves', () => {
  it('groups independent drafts into a single wave sorted by reading order', () => {
    const plan = planDraftImageWaves(
      [
        makeImage('i2', { prompt: 'second', x: 400, y: 0 }),
        makeImage('i1', { prompt: 'first', x: 0, y: 0 }),
        makeImage('i3', { prompt: 'third', x: 0, y: 260 }),
      ],
      [],
    )
    expect(plan.waves).toHaveLength(1)
    expect(plan.ordered.map(n => n.id)).toEqual(['i1', 'i2', 'i3'])
    expect(plan.skippedMissingPrompt).toEqual([])
  })

  it('layers reference-chained drafts into sequential waves', () => {
    const plan = planDraftImageWaves(
      [
        makeImage('i1', { prompt: 'shot 1', x: 0, y: 0 }),
        makeImage('i2', { prompt: 'shot 2', x: 400, y: 0 }),
        makeImage('i3', { prompt: 'shot 3', x: 800, y: 0 }),
        makeImage('i4', { prompt: 'parallel branch', x: 400, y: 260 }),
      ],
      [
        edge('i1', 'i2', 'reference'),
        edge('i2', 'i3', 'reference'),
        edge('i1', 'i4', 'reference'),
      ],
    )
    expect(plan.waves.map(w => w.map(n => n.id))).toEqual([
      ['i1'],
      ['i2', 'i4'],
      ['i3'],
    ])
  })

  it('treats upstream style prompt as sufficient, skips blank drafts, and excludes generated/running images', () => {
    const plan = planDraftImageWaves(
      [
        makePrompt('style-1', 'cyberpunk neon'),
        makeImage('inherited', { prompt: '' }),
        makeImage('blank', { prompt: '' }),
        makeImage('already-done', { prompt: 'x', attachment: sampleAtt }),
        makeImage('already-src', { prompt: 'x', src: 'data:image/png;base64,AA==' }),
        makeImage('running', { prompt: 'x', generating: true }),
      ],
      [edge('style-1', 'inherited', 'style')],
    )
    expect(plan.ordered.map(n => n.id)).toEqual(['inherited'])
    expect(plan.skippedMissingPrompt.map(n => n.id)).toEqual(['blank'])
  })

  it('filters by selectedIds and terminates safely on cyclic reference edges', () => {
    const plan = planDraftImageWaves(
      [
        makeImage('a', { prompt: 'a', x: 0, y: 0 }),
        makeImage('b', { prompt: 'b', x: 400, y: 0 }),
        makeImage('c', { prompt: 'c', x: 800, y: 0 }),
      ],
      [edge('a', 'b', 'reference'), edge('b', 'a', 'reference')],
      new Set(['a', 'b']),
    )
    expect(plan.ordered.map(n => n.id)).toEqual(['a', 'b'])
  })
})

describe('planDraftVideoQueue', () => {
  it('counts only unsubmitted drafts in a selection that includes failed shots', () => {
    const nodes = [makeVideo('outside'), makeVideo('new', { seconds: '2' }),
      makeVideo('old', { status: 'failed' }), makeVideo('stale', { status: 'completed', stale: true })]
    const plan = planDraftVideoQueue(nodes, [], new Set(['new', 'old', 'stale']))
    expect(plan.ready.map(n => n.id)).toEqual(['new'])
    expect(plan.totalSeconds).toBe(2)
  })

  it('separates ready videos from videos waiting on empty draft keyframes and computes totalSeconds', () => {
    const plan = planDraftVideoQueue(
      [
        makeImage('img-ready', { attachment: sampleAtt }),
        makeImage('img-draft', { prompt: 'still empty' }),
        makeVideo('v-ready-idle', { status: 'idle', seconds: '5', x: 0, y: 0 }),
        makeVideo('v-ready-failed', { status: 'failed', seconds: '6', x: 400, y: 0 }),
        makeVideo('v-timeout', { status: 'timeout', seconds: '5' }),
        makeVideo('v-ready-stale', { status: 'completed', stale: true, seconds: '4', x: 800, y: 0 }),
        makeVideo('v-waiting', { status: 'idle', seconds: '8', x: 0, y: 300 }),
        makeVideo('v-done', { status: 'completed', seconds: '10' }),
        makeVideo('v-running', { status: 'processing', seconds: '10' }),
        makeVideo('v-blank', { status: 'idle', prompt: '' }),
      ],
      [
        edge('img-ready', 'v-ready-idle', 'first'),
        edge('img-draft', 'v-waiting', 'first'),
      ],
    )
    expect(plan.ready.map(v => v.id)).toEqual(['v-ready-idle'])
    expect(plan.waitingOnDraftFrames.map(v => v.id)).toEqual(['v-waiting'])
    expect(plan.skippedMissingPrompt.map(v => v.id)).toEqual(['v-blank'])
    expect(plan.totalSeconds).toBe(5)
  })
})

describe('runWavesWithConcurrency', () => {
  it('respects wave barriers, concurrency limit, and isolates single failures', async () => {
    const events: string[] = []
    let active = 0
    let maxActive = 0

    const summary = await runWavesWithConcurrency(
      [
        [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
        [{ id: 'd' }],
      ],
      2,
      async item => {
        active += 1
        maxActive = Math.max(maxActive, active)
        events.push(`start:${item.id}`)
        await new Promise(resolve => setTimeout(resolve, 15))
        active -= 1
        events.push(`end:${item.id}`)
        if (item.id === 'b') return false
        return true
      },
    )

    expect(maxActive).toBeLessThanOrEqual(2)
    expect(events.indexOf('start:d')).toBeGreaterThan(events.indexOf('end:a'))
    expect(events.indexOf('start:d')).toBeGreaterThan(events.indexOf('end:b'))
    expect(events.indexOf('start:d')).toBeGreaterThan(events.indexOf('end:c'))
    expect(summary.completedIds.sort()).toEqual(['a', 'c', 'd'])
    expect(summary.failedIds).toEqual(['b'])
    expect(summary.cancelledIds).toEqual([])
    expect(summary.aborted).toBe(false)
  })

  it('stops launching unstarted items once aborted', async () => {
    const controller = new AbortController()
    const started: string[] = []

    const summary = await runWavesWithConcurrency(
      [[{ id: '1' }, { id: '2' }, { id: '3' }]],
      1,
      async item => {
        started.push(item.id)
        if (item.id === '1') controller.abort()
        return true
      },
      { signal: controller.signal },
    )

    expect(started).toEqual(['1'])
    expect(summary.completedIds).toEqual(['1'])
    expect(summary.cancelledIds).toEqual(['2', '3'])
    expect(summary.aborted).toBe(true)
  })
})

describe('planTargetedRework', () => {
  it('includes already-generated images in wave order and unlocks videos whose draft frame is in the same rework batch', () => {
    const plan = planTargetedRework(
      [
        makeImage('img-done-1', { prompt: 'revised hero', attachment: sampleAtt, x: 0, y: 0 }),
        makeImage('img-done-2', { prompt: 'revised shot 2', src: 'data:image/png;base64,AA==', x: 400, y: 0 }),
        makeImage('img-draft-3', { prompt: 'revised draft 3', x: 800, y: 0 }),
        makeImage('img-untouched', { prompt: 'keep me', attachment: sampleAtt, x: 0, y: 300 }),
        makeVideo('vid-done-1', { prompt: 'revised camera pan', status: 'completed', seconds: '6', x: 0, y: 400 }),
        makeVideo('vid-on-draft-3', { prompt: 'revised shot 3 motion', status: 'idle', seconds: '4', x: 800, y: 400 }),
        makeVideo('vid-running', { prompt: 'busy', status: 'processing', seconds: '5', x: 1200, y: 400 }),
      ],
      [
        edge('img-done-1', 'img-done-2', 'reference'),
        edge('img-done-1', 'vid-done-1', 'first'),
        edge('img-draft-3', 'vid-on-draft-3', 'first'),
      ],
      new Set(['img-done-1', 'img-done-2', 'img-draft-3', 'vid-done-1', 'vid-on-draft-3', 'vid-running']),
    )

    expect(plan.images.waves.map(w => w.map(n => n.id))).toEqual([
      ['img-done-1', 'img-draft-3'],
      ['img-done-2'],
    ])
    expect(plan.videos.ready.map(v => v.id)).toEqual(['vid-done-1', 'vid-on-draft-3'])
    expect(plan.videos.waitingOnDraftFrames).toEqual([])
    expect(plan.videos.totalSeconds).toBe(10)
    expect(plan.totalCount).toBe(5)
  })
})
