import { describe, expect, it } from 'vitest'
import {
  canvasNodeCommitBlocker,
  parseCanvasUploadPayload,
  parseStudioGeneratePayload,
  waitWithAbort,
} from '../src/client/canvas/canvas-erase-overlay.js'
import type { CanvasImageNode } from '../src/client/canvas/canvas-types.js'

const attachment = {
  attachmentId: 'sha256:edited',
  mediaType: 'image/png' as const,
  bytes: 10,
  width: 32,
  height: 24,
}

describe('canvas erase payload validation', () => {
  it('accepts a studio response only when its attachment is structurally valid', () => {
    expect(parseStudioGeneratePayload({ attachment })).toEqual({ attachment })
    expect(parseStudioGeneratePayload(null)).toBeNull()
    expect(parseStudioGeneratePayload({ attachment: null })).toBeNull()
    expect(parseStudioGeneratePayload({ attachment: { ...attachment, width: 0 } })).toBeNull()
  })

  it('preserves a server error string', () => {
    expect(parseStudioGeneratePayload({ error: 'provider rejected it' })).toEqual({ error: 'provider rejected it' })
  })

  it('rejects null and malformed upload payloads', () => {
    expect(parseCanvasUploadPayload({ attachment })).toEqual({ attachment })
    expect(parseCanvasUploadPayload(null)).toBeNull()
    expect(parseCanvasUploadPayload({ attachment: null })).toBeNull()
    expect(parseCanvasUploadPayload({ attachment: { ...attachment, attachmentId: '' } })).toBeNull()
  })
})

describe('waitWithAbort', () => {
  it('stops this caller waiting without settling the shared promise', async () => {
    let finish!: (value: string) => void
    let settled = false
    const shared = new Promise<string>(resolve => { finish = resolve })
    void shared.then(() => { settled = true })
    const controller = new AbortController()
    const waiting = waitWithAbort(shared, controller.signal)
    controller.abort()
    await expect(waiting).rejects.toBe(controller.signal.reason)
    expect(settled).toBe(false)
    finish('done')
    await expect(shared).resolves.toBe('done')
    expect(settled).toBe(true)
  })
})

describe('canvasNodeCommitBlocker', () => {
  const node: CanvasImageNode = {
    id: 'img-1',
    type: 'image',
    position: { x: 0, y: 0 },
    width: 300,
    height: 200,
    data: {
      kind: 'image',
      attachment,
      attachmentId: attachment.attachmentId,
      src: 'data:image/png;base64,AA==',
      naturalWidth: 32,
      naturalHeight: 24,
      locked: false,
    },
  }

  it('blocks a missing or changed target and a locked target', () => {
    expect(canvasNodeCommitBlocker(undefined, 'sha256:edited')).toBe('changed')
    expect(canvasNodeCommitBlocker(node, 'sha256:other')).toBe('changed')
    expect(canvasNodeCommitBlocker({ ...node, data: { ...node.data, locked: true } }, 'sha256:edited')).toBe('locked')
    expect(canvasNodeCommitBlocker(node, 'sha256:edited')).toBeNull()
  })
})
