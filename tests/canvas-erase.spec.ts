import { describe, expect, it } from 'vitest'
import type { TLAssetId, TLImageShape } from 'tldraw'
import { canvasCommitBlocker, canvasEditedImageShape, parseCanvasUploadPayload, parseStudioGeneratePayload, waitWithAbort } from '../src/client/tl/canvas-erase.js'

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

describe('canvasCommitBlocker', () => {
  const shape = { type: 'image', isLocked: false, props: { assetId: 'asset:source' } } as TLImageShape

  it('blocks a missing or changed target and a locked target', () => {
    expect(canvasCommitBlocker(undefined, 'asset:source' as TLAssetId)).toBe('changed')
    expect(canvasCommitBlocker({ ...shape, props: { ...shape.props, assetId: 'asset:other' as TLAssetId } }, 'asset:source' as TLAssetId)).toBe('changed')
    expect(canvasCommitBlocker({ ...shape, isLocked: true }, 'asset:source' as TLAssetId)).toBe('locked')
    expect(canvasCommitBlocker(shape, 'asset:source' as TLAssetId)).toBeNull()
  })
})

describe('canvasEditedImageShape', () => {
  it('derives a landing-style id and preserves the replaced shape geometry and order', () => {
    const shape = {
      id: 'shape:ig-original',
      typeName: 'shape',
      type: 'image',
      x: 12.5,
      y: -40,
      rotation: 0,
      parentId: 'page:page',
      index: 'a2',
      isLocked: false,
      props: { assetId: 'asset:ig-original', w: 300, h: 200, crop: null, flipX: false, flipY: false },
      meta: { galleryId: 'original-gallery', attachmentId: 'sha256:original', prompt: 'source prompt' },
    } as TLImageShape
    const replacement = canvasEditedImageShape({
      shape,
      galleryId: 'erase-123-abcd',
      assetId: 'asset:ig-erase-123-abcd',
      attachmentId: 'sha256:edited',
      name: 'edited.png',
    })
    expect(replacement.id).toBe('shape:ig-erase-123-abcd')
    expect(replacement).toMatchObject({
      x: 12.5,
      y: -40,
      rotation: 0,
      parentId: 'page:page',
      index: 'a2',
      props: { assetId: 'asset:ig-erase-123-abcd', w: 300, h: 200 },
      meta: { galleryId: 'erase-123-abcd', attachmentId: 'sha256:edited', name: 'edited.png', prompt: 'source prompt' },
    })
  })
})
