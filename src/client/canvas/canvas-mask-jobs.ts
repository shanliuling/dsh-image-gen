/**
 * Module-scoped background runner for canvas mask erase and local redraw jobs.
 * Decouples network requests and pixel compositing from the modal lifecycle so
 * users can keep working on the canvas or switch tabs while a job runs.
 */
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { CANVAS_ASSET_ROUTE, STUDIO_ROUTE } from '../../shared.js'
import { blobToDataUrl } from '../browser-image-utils.js'
import { saveGalleryItem } from '../gallery-store.js'
import { fetchAttachmentBlob } from '../image-cache.js'
import type { UiLanguage } from '../locale-language.js'
import {
  blendAlpha,
  checkAspect,
  compositeMasked,
  defaultBlendRadii,
  fillMaskHoles,
  maskDistance,
  matchBoundaryColor,
  type RgbaImage,
} from '../mask-composite.js'
import {
  buildMaskEditRequest,
  ERASE_PROMPT,
  isSafetyRejection,
  markImage,
  maskFromAlpha,
  redrawPrompt,
} from '../mask-edit.js'
import { encodeRgbaPng } from '../png-encode.js'
import { canvasBucketKey, loadCanvasDocument, openCanvasBroadcast, saveCanvasDocument } from './canvas-storage.js'
import { renderStrokeSvgPath } from './canvas-stroke.js'
import type { CanvasEraseTarget, CanvasImageNode, CanvasStroke } from './canvas-types.js'

export type MaskEditKind = 'erase' | 'redraw'

type CanvasGallerySave = Parameters<typeof saveGalleryItem>[0]

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isImageAttachmentRef(value: unknown): value is ImageAttachmentRef {
  if (!isObjectRecord(value)) return false
  return typeof value.attachmentId === 'string'
    && value.attachmentId.length > 0
    && typeof value.mediaType === 'string'
    && typeof value.bytes === 'number'
    && Number.isFinite(value.bytes)
    && typeof value.width === 'number'
    && Number.isFinite(value.width)
    && typeof value.height === 'number'
    && Number.isFinite(value.height)
    && value.width > 0
    && value.height > 0
}

export function parseStudioGeneratePayload(value: unknown): { attachment: ImageAttachmentRef } | { error: string } | null {
  if (!isObjectRecord(value)) return null
  if (isImageAttachmentRef(value.attachment)) return { attachment: value.attachment }
  if (typeof value.error === 'string') return { error: value.error }
  return null
}

export function parseCanvasUploadPayload(value: unknown): { attachment: ImageAttachmentRef } | null {
  if (!isObjectRecord(value) || !isImageAttachmentRef(value.attachment)) return null
  return { attachment: value.attachment }
}

/** Stop this caller waiting on cancellation while a shared attachment request continues. */
export function waitWithAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason)
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(signal.reason)
    const cleanup = (): void => signal.removeEventListener('abort', onAbort)
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      value => { cleanup(); resolve(value) },
      error => { cleanup(); reject(error) },
    )
  })
}

export function canvasNodeCommitBlocker(
  node: CanvasImageNode | undefined,
  expectedSourceKey: string,
): 'changed' | 'locked' | null {
  if (node === undefined) return 'changed'
  const currentKey = node.data.attachment?.attachmentId ?? node.data.src
  if (currentKey !== expectedSourceKey) return 'changed'
  if (node.data.locked === true) return 'locked'
  return null
}

async function loadImageFromBlob(blob: Blob, signal: AbortSignal): Promise<RgbaImage> {
  signal.throwIfAborted()
  const bitmap = await createImageBitmap(blob)
  try {
    signal.throwIfAborted()
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')
    if (ctx === null) throw new Error('canvas-2d-unavailable')
    ctx.drawImage(bitmap, 0, 0)
    const imageData = ctx.getImageData(0, 0, bitmap.width, bitmap.height)
    return { width: bitmap.width, height: bitmap.height, data: imageData.data }
  } finally {
    bitmap.close()
  }
}

/**
 * 校验渠道返回图与原图比例一致后，按原图精确像素尺寸重采样。
 * 原因：Gemini / 中转渠道常返回同比例但更高分辨率的结果（如 1024→2048），
 * 而 `matchBoundaryColor` 要求两图宽高完全一致，直接送入会导致合并失败。
 */
export async function loadEditedImageFromBlob(
  blob: Blob,
  target: { width: number; height: number },
  signal: AbortSignal,
): Promise<{ ok: true; image: RgbaImage } | { ok: false; width: number; height: number }> {
  signal.throwIfAborted()
  const bitmap = await createImageBitmap(blob)
  try {
    signal.throwIfAborted()
    const aspect = checkAspect(target, { width: bitmap.width, height: bitmap.height })
    if (!aspect.ok) {
      return { ok: false, width: bitmap.width, height: bitmap.height }
    }
    const canvas = document.createElement('canvas')
    canvas.width = target.width
    canvas.height = target.height
    const ctx = canvas.getContext('2d')
    if (ctx === null) throw new Error('canvas-2d-unavailable')
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, 0, 0, target.width, target.height)
    const imageData = ctx.getImageData(0, 0, target.width, target.height)
    return { ok: true, image: { width: target.width, height: target.height, data: imageData.data } }
  } finally {
    bitmap.close()
  }
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunk = 0x8000
  const parts: string[] = []
  for (let i = 0; i < bytes.length; i += chunk) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunk)))
  }
  return btoa(parts.join(''))
}

function rasterizeStrokesToAlpha(
  width: number,
  height: number,
  strokes: readonly CanvasStroke[],
): RgbaImage {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx === null) throw new Error('canvas-2d-unavailable')
  ctx.clearRect(0, 0, width, height)
  ctx.fillStyle = '#ff0000'
  for (const stroke of strokes) {
    const path = renderStrokeSvgPath(stroke)
    if (path.length === 0) continue
    ctx.fill(new Path2D(path))
  }
  const imageData = ctx.getImageData(0, 0, width, height)
  return { width, height, data: imageData.data }
}

async function readMaxImageBytes(signal: AbortSignal): Promise<number> {
  const response = await fetch(CANVAS_ASSET_ROUTE, { credentials: 'same-origin', signal })
  if (!response.ok) return 20 * 1024 * 1024
  const body = await response.json() as { maxImageBytes?: unknown }
  return typeof body.maxImageBytes === 'number' && Number.isSafeInteger(body.maxImageBytes) && body.maxImageBytes > 0
    ? body.maxImageBytes
    : 20 * 1024 * 1024
}

export interface CanvasMaskJobRequest {
  jobId: string
  sourceNodeId: string
  derivedNodeId: string
  sourceNode: CanvasImageNode
  kind: MaskEditKind
  strokes: readonly CanvasStroke[]
  instruction: string
  label: string
  lang: UiLanguage
  editTarget: CanvasEraseTarget
}

export type CanvasMaskJobEvent =
  | {
      type: 'succeeded'
      jobId: string
      derivedNodeId: string
      sourceNodeId: string
      galleryId: string
      attachment: ImageAttachmentRef
      src: string
      name: string
      label: string
      workspaceId?: string | undefined
    }
  | {
      type: 'failed'
      jobId: string
      derivedNodeId: string
      error: string
      workspaceId?: string | undefined
    }
  | {
      type: 'cancelled'
      jobId: string
      derivedNodeId: string
      workspaceId?: string | undefined
    }

type CanvasMaskJobListener = (event: CanvasMaskJobEvent) => boolean

const runningJobs = new Map<string, { controller: AbortController; derivedNodeId: string; workspaceId?: string | undefined }>()
const listeners = new Set<CanvasMaskJobListener>()

function jobCopy(lang: UiLanguage) {
  if (lang === 'zh') {
    return {
      originalUnavailable: '无法读取原图，请重新加载图片后重试。',
      ratioUnsupported: '当前渠道不支持这张图片的比例，请换用支持「自动」比例的渠道',
      editUnsupported: '请先选择支持图生图的渠道',
      requestFailed: '请求失败',
      safetyRejected: '渠道的安全审核拒绝了这次请求，可换一张图、换个说法或改用其他渠道。',
      resultTooLarge: '结果图片超出大小限制，原图没有被修改',
      galleryPrompt: '擦除涂抹区域',
      redrawGalleryPrompt: (instruction: string) => `局部重绘：${instruction}`,
      aspectMismatch: (w: number, h: number, rw: number, rh: number) =>
        `渠道返回的图片比例与原图不一致（原图 ${w}×${h}，返回 ${rw}×${rh}），原图没有被修改`,
    }
  }
  return {
    originalUnavailable: 'Could not read the original image. Reload it and try again.',
    ratioUnsupported: 'This channel does not support the image aspect ratio. Use a channel with automatic ratio.',
    editUnsupported: 'Choose a channel that supports image editing first',
    requestFailed: 'Request failed',
    safetyRejected: "The channel's safety review rejected this request. Try another image, wording, or channel.",
    resultTooLarge: 'The result image exceeds the size limit. The original image was not modified.',
    galleryPrompt: 'Erased painted area',
    redrawGalleryPrompt: (instruction: string) => `Redraw: ${instruction}`,
    aspectMismatch: (w: number, h: number, rw: number, rh: number) =>
      `Returned image aspect ratio differs from original (${w}×${h} vs ${rw}×${rh}). Original was kept.`,
  }
}

export function isMaskJobRunning(jobId: string): boolean {
  return runningJobs.has(jobId)
}

export function subscribeCanvasMaskJobs(listener: CanvasMaskJobListener): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

async function patchPersistedCanvasForJob(event: CanvasMaskJobEvent): Promise<void> {
  const doc = await loadCanvasDocument(event.workspaceId, { migrateLegacy: false })
  if (doc === null) return
  let nextNodes = doc.nodes
  let nextEdges = doc.edges
  if (event.type === 'succeeded') {
    nextNodes = doc.nodes.map(node => {
      if (node.id !== event.derivedNodeId || node.type !== 'image') return node
      const { pending: _pending, ...restData } = node.data
      return {
        ...node,
        data: {
          ...restData,
          galleryId: event.galleryId,
          attachmentId: String(event.attachment.attachmentId),
          attachment: event.attachment,
          src: event.src,
          name: event.name,
          naturalWidth: event.attachment.width,
          naturalHeight: event.attachment.height,
          prompt: event.label,
        },
      }
    })
    nextEdges = doc.edges.map(edge =>
      edge.target === event.derivedNodeId
        ? { ...edge, animated: false, className: 'dsh-ig-rf-lineage-edge' }
        : edge,
    )
  } else if (event.type === 'failed') {
    nextNodes = doc.nodes.map(node => {
      if (node.id !== event.derivedNodeId || node.type !== 'image' || node.data.pending === undefined) return node
      return {
        ...node,
        data: {
          ...node.data,
          pending: { ...node.data.pending, status: 'error', error: event.error },
        },
      }
    })
    nextEdges = doc.edges.map(edge =>
      edge.target === event.derivedNodeId
        ? { ...edge, animated: false, className: 'dsh-ig-rf-lineage-edge' }
        : edge,
    )
  } else {
    nextNodes = doc.nodes.filter(node => node.id !== event.derivedNodeId)
    nextEdges = doc.edges.filter(edge => edge.source !== event.derivedNodeId && edge.target !== event.derivedNodeId)
  }
  const updatedDoc = { ...doc, nodes: nextNodes, edges: nextEdges, updatedAt: Date.now() }
  await saveCanvasDocument(updatedDoc, event.workspaceId)
  const channel = openCanvasBroadcast()
  if (channel !== null) {
    try {
      channel.postMessage({
        type: 'updated',
        sender: `mask-job-${event.jobId}`,
        bucketKey: canvasBucketKey(event.workspaceId),
        document: updatedDoc,
      })
    } catch { /* ignore */ }
    channel.close()
  }
}

function emitJobEvent(event: CanvasMaskJobEvent): void {
  let handled = false
  for (const listener of listeners) {
    if (listener(event)) handled = true
  }
  if (!handled) {
    void patchPersistedCanvasForJob(event)
  }
}

/** Cancel one running background erase/redraw job and remove its placeholder. */
export function cancelCanvasMaskJob(jobId: string): void {
  const entry = runningJobs.get(jobId)
  if (entry === undefined) return
  runningJobs.delete(jobId)
  entry.controller.abort()
  emitJobEvent({ type: 'cancelled', jobId, derivedNodeId: entry.derivedNodeId, workspaceId: entry.workspaceId })
}

/** Abort every running background mask job (used when clearing the canvas). */
export function cancelAllCanvasMaskJobs(): void {
  const entries = [...runningJobs.entries()]
  runningJobs.clear()
  for (const [jobId, entry] of entries) {
    entry.controller.abort()
    emitJobEvent({ type: 'cancelled', jobId, derivedNodeId: entry.derivedNodeId, workspaceId: entry.workspaceId })
  }
}

/** Launch one erase/redraw job in the background; survives tab switches and unmounts. */
export function startCanvasMaskJob(req: CanvasMaskJobRequest): void {
  const controller = new AbortController()
  runningJobs.set(req.jobId, { controller, derivedNodeId: req.derivedNodeId, workspaceId: req.editTarget.workspaceId })
  const copy = jobCopy(req.lang)

  void (async () => {
    try {
      const sourceBlob = req.sourceNode.data.attachment !== undefined
        ? await waitWithAbort(fetchAttachmentBlob(req.sourceNode.data.attachment), controller.signal)
        : await (await fetch(req.sourceNode.data.src, { signal: controller.signal })).blob()
      if (sourceBlob.size === 0) throw new Error(copy.originalUnavailable)

      const original = await loadImageFromBlob(sourceBlob, controller.signal)
      const alphaImage = rasterizeStrokesToAlpha(original.width, original.height, req.strokes)
      const rawMask = maskFromAlpha(alphaImage)
      const filledMask = fillMaskHoles(rawMask)
      const markedPixels = markImage(original, filledMask)
      const markedPng = await encodeRgbaPng({ width: original.width, height: original.height, data: markedPixels })
      const markedBase64 = uint8ToBase64(markedPng)
      const prompt = req.kind === 'redraw' ? redrawPrompt(req.instruction) : ERASE_PROMPT

      const built = buildMaskEditRequest(req.editTarget.profile, req.editTarget.form, {
        width: original.width,
        height: original.height,
      }, markedBase64, prompt)
      if (!built.ok) {
        throw new Error(built.reason === 'ratio-unsupported' ? copy.ratioUnsupported : copy.editUnsupported)
      }

      const maxBytes = await readMaxImageBytes(controller.signal)
      const response = await fetch(STUDIO_ROUTE, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(built.request),
        signal: controller.signal,
      })
      const payload = parseStudioGeneratePayload(await response.json().catch(() => null))
      if (!response.ok || payload === null || 'error' in payload) {
        const msg = payload !== null && 'error' in payload ? payload.error : `${copy.requestFailed} (${response.status})`
        throw new Error(msg)
      }

      const resultBlob = await waitWithAbort(fetchAttachmentBlob(payload.attachment), controller.signal)
      const loaded = await loadEditedImageFromBlob(resultBlob, original, controller.signal)
      if (!loaded.ok) {
        throw new Error(copy.aspectMismatch(original.width, original.height, loaded.width, loaded.height))
      }
      const edited = loaded.image

      const radii = defaultBlendRadii(original.width, original.height)
      const distance = maskDistance(filledMask)
      const alpha = blendAlpha(filledMask, radii)
      const colorMatched = matchBoundaryColor(original, edited, distance, radii)
      const composited = compositeMasked(original, colorMatched, alpha)
      const outputPng = await encodeRgbaPng({ width: original.width, height: original.height, data: composited })
      if (outputPng.byteLength > maxBytes) throw new Error(copy.resultTooLarge)

      const uploadResponse = await fetch(CANVAS_ASSET_ROUTE, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'image/png' },
        body: outputPng as unknown as BodyInit,
        signal: controller.signal,
      })
      const uploaded = parseCanvasUploadPayload(await uploadResponse.json().catch(() => null))
      if (!uploadResponse.ok || uploaded === null) {
        throw new Error(copy.requestFailed)
      }

      const galleryId = req.derivedNodeId.replace(/^img-/, '') || `${req.kind}-${Date.now()}`
      const finalBlob = new Blob([outputPng as unknown as BlobPart], { type: 'image/png' })
      const finalDataUrl = await blobToDataUrl(finalBlob)
      controller.signal.throwIfAborted()
      const name = uploaded.attachment.name ?? `${galleryId}.png`

      const galleryRecord: CanvasGallerySave = {
        id: galleryId,
        attachment: uploaded.attachment,
        prompt: req.kind === 'redraw' ? copy.redrawGalleryPrompt(req.instruction) : copy.galleryPrompt,
        provider: built.request.provider,
        ...(built.request.channel === undefined ? {} : { channel: built.request.channel }),
        model: built.request.model,
        createdAt: Date.now(),
        ...(req.sourceNode.data.attachmentId === undefined ? {} : { sourceAttachmentIds: [req.sourceNode.data.attachmentId] }),
        ...(req.editTarget.workspaceId === undefined ? {} : { workspaceId: req.editTarget.workspaceId }),
        ...(req.editTarget.workspacePath === undefined ? {} : { workspacePath: req.editTarget.workspacePath }),
      }

      // Best-effort gallery save: never block canvas landing if gallery write fails.
      void saveGalleryItem(galleryRecord).catch(() => {})

      if (!runningJobs.has(req.jobId)) return
      runningJobs.delete(req.jobId)
      emitJobEvent({
        type: 'succeeded',
        jobId: req.jobId,
        derivedNodeId: req.derivedNodeId,
        sourceNodeId: req.sourceNodeId,
        galleryId,
        attachment: uploaded.attachment,
        src: finalDataUrl,
        name,
        label: req.label,
        workspaceId: req.editTarget.workspaceId,
      })
    } catch (error) {
      if (controller.signal.aborted || !runningJobs.has(req.jobId)) return
      runningJobs.delete(req.jobId)
      const message = error instanceof Error ? error.message : copy.requestFailed
      emitJobEvent({
        type: 'failed',
        jobId: req.jobId,
        derivedNodeId: req.derivedNodeId,
        error: isSafetyRejection(message) ? copy.safetyRejected : message,
        workspaceId: req.editTarget.workspaceId,
      })
    }
  })()
}
