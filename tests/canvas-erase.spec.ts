import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  canvasNodeCommitBlocker,
  loadEditedImageFromBlob,
  parseCanvasUploadPayload,
  parseStudioGeneratePayload,
  waitWithAbort,
} from '../src/client/canvas/canvas-erase-overlay.js'
import type { CanvasImageNode } from '../src/client/canvas/canvas-types.js'

afterEach(() => {
  vi.unstubAllGlobals()
})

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

describe('loadEditedImageFromBlob', () => {
  function stubImageDecode(bitmapW: number, bitmapH: number) {
    const close = vi.fn()
    const drawImage = vi.fn()
    const getImageData = vi.fn((_x: number, _y: number, w: number, h: number) => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(w * h * 4),
    }))
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({
        imageSmoothingEnabled: false,
        imageSmoothingQuality: 'low',
        drawImage,
        getImageData,
      }),
    }
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: bitmapW, height: bitmapH, close })))
    vi.stubGlobal('document', { createElement: vi.fn(() => canvas) })
    return { close, drawImage, canvas }
  }

  it('resizes a matching-aspect higher-resolution result to the original dimensions', async () => {
    const { close, drawImage, canvas } = stubImageDecode(2048, 2048)
    const result = await loadEditedImageFromBlob(new Blob([new Uint8Array([1])]), { width: 1024, height: 1024 }, new AbortController().signal)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.image.width).toBe(1024)
      expect(result.image.height).toBe(1024)
    }
    expect(canvas.width).toBe(1024)
    expect(canvas.height).toBe(1024)
    expect(drawImage).toHaveBeenCalledWith(expect.objectContaining({ width: 2048, height: 2048 }), 0, 0, 1024, 1024)
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('rejects a result whose aspect ratio differs from the original', async () => {
    const { close, drawImage } = stubImageDecode(1024, 512)
    const result = await loadEditedImageFromBlob(new Blob([new Uint8Array([1])]), { width: 1024, height: 1024 }, new AbortController().signal)
    expect(result).toEqual({ ok: false, width: 1024, height: 512 })
    expect(drawImage).not.toHaveBeenCalled()
    expect(close).toHaveBeenCalledTimes(1)
  })
})
