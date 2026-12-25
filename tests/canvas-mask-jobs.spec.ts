import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  cancelAllCanvasMaskJobs,
  cancelCanvasMaskJob,
  isMaskJobRunning,
  startCanvasMaskJob,
  subscribeCanvasMaskJobs,
  type CanvasMaskJobEvent,
} from '../src/client/canvas/canvas-mask-jobs.js'
import type { CanvasImageNode } from '../src/client/canvas/canvas-types.js'

afterEach(() => {
  cancelAllCanvasMaskJobs()
  vi.unstubAllGlobals()
})

const sourceNode: CanvasImageNode = {
  id: 'img-src',
  type: 'image',
  position: { x: 0, y: 0 },
  width: 300,
  height: 300,
  data: {
    kind: 'image',
    src: 'data:image/png;base64,AA==',
    naturalWidth: 256,
    naturalHeight: 256,
  },
}

describe('canvas background mask jobs', () => {
  it('tracks running jobs and emits cancelled immediately on cancel', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
    const events: CanvasMaskJobEvent[] = []
    const unsubscribe = subscribeCanvasMaskJobs(event => {
      events.push(event)
      return true
    })

    startCanvasMaskJob({
      jobId: 'job-1',
      sourceNodeId: sourceNode.id,
      derivedNodeId: 'img-derived-1',
      sourceNode,
      kind: 'erase',
      strokes: [{ id: 's1', color: '#ef4444', size: 12, points: [[10, 10, 0.5], [20, 20, 0.5]] }],
      instruction: '',
      label: '擦除',
      lang: 'zh',
      editTarget: {
        profile: { provider: 'google', configured: true, supportsEditing: true } as any,
        form: { provider: 'google', model: 'gemini', quality: '1K', resolution: '1K', generationQuality: 'standard' },
      },
    })

    expect(isMaskJobRunning('job-1')).toBe(true)
    cancelCanvasMaskJob('job-1')
    expect(isMaskJobRunning('job-1')).toBe(false)
    expect(events).toEqual([{ type: 'cancelled', jobId: 'job-1', derivedNodeId: 'img-derived-1' }])
    unsubscribe()
  })

  it('emits failed without leaving the job stuck when loading the source fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network down') }))
    const events: CanvasMaskJobEvent[] = []
    const unsubscribe = subscribeCanvasMaskJobs(event => {
      events.push(event)
      return true
    })

    startCanvasMaskJob({
      jobId: 'job-fail',
      sourceNodeId: sourceNode.id,
      derivedNodeId: 'img-derived-fail',
      sourceNode,
      kind: 'redraw',
      strokes: [{ id: 's1', color: '#ef4444', size: 12, points: [[10, 10, 0.5], [20, 20, 0.5]] }],
      instruction: '换成花',
      label: '重绘：换成花',
      lang: 'zh',
      editTarget: {
        profile: { provider: 'google', configured: true, supportsEditing: true } as any,
        form: { provider: 'google', model: 'gemini', quality: '1K', resolution: '1K', generationQuality: 'standard' },
      },
    })

    await vi.waitFor(() => expect(events).toHaveLength(1))
    expect(isMaskJobRunning('job-fail')).toBe(false)
    expect(events[0]).toMatchObject({ type: 'failed', jobId: 'job-fail', derivedNodeId: 'img-derived-fail', error: 'network down' })
    unsubscribe()
  })
})
