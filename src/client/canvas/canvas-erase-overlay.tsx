/**
 * Engine-independent in-place erase and local redraw overlay for one selected
 * canvas ImageNode. Reuses existing `mask-composite.ts`, `mask-edit.ts`, and
 * `png-encode.ts` algorithms so pixels outside the painted area stay
 * byte-identical to the original.
 */
import { useCallback, useEffect, useRef, useState, type FC, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { CANVAS_ASSET_ROUTE, STUDIO_ROUTE } from '../../shared.js'
import { blobToDataUrl } from '../browser-image-utils.js'
import { saveGalleryItem } from '../gallery-store.js'
import { fetchAttachmentBlob } from '../image-cache.js'
import { pickLocaleText, type UiLanguage } from '../locale-language.js'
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
  REDRAW_MAX_CHARS,
  redrawPrompt,
} from '../mask-edit.js'
import { encodeRgbaPng } from '../png-encode.js'
import { renderStrokeSvgPath } from './canvas-stroke.js'
import type { CanvasEraseTarget, CanvasImageNode, CanvasStroke } from './canvas-types.js'

export type MaskEditKind = 'erase' | 'redraw'
type BrushLevel = 's' | 'm' | 'l' | 'xl'
const BRUSH_LEVELS: readonly BrushLevel[] = ['s', 'm', 'l', 'xl']
const BRUSH_FRACTIONS: Record<BrushLevel, number> = { s: 0.015, m: 0.03, l: 0.06, xl: 0.1 }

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

interface EraseCopy {
  thickness: string
  brushLevels: Record<BrushLevel, string>
  undo: string
  clear: string
  run: string
  redrawRun: string
  cancel: string
  close: string
  erasing: string
  redrawing: string
  redrawPlaceholder: string
  redrawCaption: string
  emptyMask: string
  ratioUnsupported: string
  editUnsupported: string
  requestFailed: string
  safetyRejected: string
  resultTooLarge: string
  galleryPrompt: string
  redrawGalleryPrompt: (instruction: string) => string
  originalUnavailable: string
  imageChanged: string
  imageLocked: string
  gallerySaveFailed: string
  retrySave: string
  seconds: (seconds: number) => string
  aspectMismatch: (w: number, h: number, rw: number, rh: number) => string
}

const COPY: Record<'zh' | 'en', EraseCopy> = {
  zh: {
    thickness: '粗细',
    brushLevels: { s: '细', m: '中', l: '粗', xl: '特粗' },
    undo: '撤销',
    clear: '清除',
    run: '执行擦除',
    redrawRun: '执行重绘',
    cancel: '取消',
    close: '关闭',
    erasing: '正在擦除',
    redrawing: '正在重绘',
    redrawPlaceholder: '改成什么？例如：一朵粉色的小花',
    redrawCaption: '新内容会限制在涂抹范围内，想画大一点的东西就涂大一点',
    emptyMask: '请先涂抹要擦除的区域',
    ratioUnsupported: '当前渠道不支持这张图片的比例，请换用支持「自动」比例的渠道',
    editUnsupported: '请先在工作台选择支持图生图的渠道',
    requestFailed: '擦除请求失败',
    safetyRejected: '渠道的安全审核拒绝了这次请求。破坏、暴力、真实人物或敏感内容常被拦截，可以换一张图、换个说法，或改用其他渠道。',
    resultTooLarge: '结果图片超出大小限制，原图没有被修改',
    galleryPrompt: '擦除涂抹区域',
    redrawGalleryPrompt: (instruction: string) => `局部重绘：${instruction}`,
    originalUnavailable: '无法读取原图，请重新加载图片后重试。',
    imageChanged: '图片已在其他地方修改，请检查后重试。',
    imageLocked: '图片已锁定，解除锁定后重试。',
    gallerySaveFailed: '图片已更新，但保存到画廊失败。',
    retrySave: '重试保存',
    seconds: (seconds: number) => `${seconds} 秒`,
    aspectMismatch: (w, h, rw, rh) => `渠道返回的图片比例与原图不一致（原图 ${w}×${h}，返回 ${rw}×${rh}），原图没有被修改`,
  },
  en: {
    thickness: 'Stroke',
    brushLevels: { s: 'S', m: 'M', l: 'L', xl: 'XL' },
    undo: 'Undo',
    clear: 'Clear',
    run: 'Erase selection',
    redrawRun: 'Redraw selection',
    cancel: 'Cancel',
    close: 'Close',
    erasing: 'Erasing',
    redrawing: 'Redrawing',
    redrawPlaceholder: 'Change it to… e.g. a small pink flower',
    redrawCaption: 'New content stays inside the painted area — paint a larger area for larger objects.',
    emptyMask: 'Paint over the area to erase first',
    ratioUnsupported: 'This channel does not support the image aspect ratio. Use a channel with automatic ratio.',
    editUnsupported: 'Choose a workbench channel that supports image editing first',
    requestFailed: 'Erase request failed',
    safetyRejected: "The channel's safety review rejected this request. Try another image, different wording, or another channel.",
    resultTooLarge: 'The result image exceeds the size limit. The original image was not modified.',
    galleryPrompt: 'Erased painted area',
    redrawGalleryPrompt: (instruction: string) => `Redraw: ${instruction}`,
    originalUnavailable: 'Could not read the original image. Reload it and try again.',
    imageChanged: 'The image changed elsewhere. Review it and try again.',
    imageLocked: 'The image is locked. Unlock it and try again.',
    gallerySaveFailed: 'The image was updated, but saving it to the gallery failed.',
    retrySave: 'Retry save',
    seconds: (seconds: number) => `${seconds}s`,
    aspectMismatch: (w, h, rw, rh) => `Returned image aspect ratio differs from original (${w}×${h} vs ${rw}×${rh}). Original was kept.`,
  },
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

export interface CanvasEraseOverlayProps {
  node: CanvasImageNode
  kind: MaskEditKind
  lang: UiLanguage
  editTarget?: CanvasEraseTarget | undefined
  getLiveNode(id: string): CanvasImageNode | undefined
  onCommit(nodeId: string, updated: {
    galleryId: string
    attachment: ImageAttachmentRef
    src: string
    name: string
    kind: MaskEditKind
    label: string
  }): void
  onClose(): void
}

export const CanvasEraseOverlay: FC<CanvasEraseOverlayProps> = ({
  node,
  kind,
  lang,
  editTarget,
  getLiveNode,
  onCommit,
  onClose,
}) => {
  const copy = lang === 'zh' ? COPY.zh : COPY.en
  const [phase, setPhase] = useState<'painting' | 'running' | 'error' | 'save-error'>('painting')
  const [brushLevel, setBrushLevel] = useState<BrushLevel>('m')
  const [strokes, setStrokes] = useState<CanvasStroke[]>([])
  const [activeStroke, setActiveStroke] = useState<CanvasStroke | null>(null)
  const [instruction, setInstruction] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [elapsed, setElapsed] = useState(0)
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({
    w: Math.max(1, node.data.naturalWidth),
    h: Math.max(1, node.data.naturalHeight),
  })
  const [previewSrc, setPreviewSrc] = useState<string>(node.data.src)
  const [galleryRetry, setGalleryRetry] = useState<CanvasGallerySave | null>(null)
  const [retryingSave, setRetryingSave] = useState(false)

  const svgRef = useRef<SVGSVGElement | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const drawingRef = useRef(false)
  const sourceKeyRef = useRef(node.data.attachment?.attachmentId ?? node.data.src)

  // Ensure we always have a displayable image URL inside the overlay.
  useEffect(() => {
    if (previewSrc.length > 0) return
    if (node.data.attachment === undefined) return
    let active = true
    let objectUrl: string | undefined
    void fetchAttachmentBlob(node.data.attachment).then(blob => {
      if (!active) return
      objectUrl = URL.createObjectURL(blob)
      setPreviewSrc(objectUrl)
    }).catch(() => {})
    return () => {
      active = false
      if (objectUrl !== undefined) URL.revokeObjectURL(objectUrl)
    }
  }, [node.data.attachment, previewSrc])

  useEffect(() => () => { abortRef.current?.abort() }, [])

  useEffect(() => {
    if (phase !== 'running') { setElapsed(0); return }
    const start = Date.now()
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000)
    return () => window.clearInterval(timer)
  }, [phase])

  const pointerToImagePoint = useCallback((event: ReactPointerEvent<SVGSVGElement>): [number, number, number] => {
    const svg = svgRef.current
    if (svg === null) return [0, 0, 0.5]
    const rect = svg.getBoundingClientRect()
    const scaleX = naturalSize.w / Math.max(1, rect.width)
    const scaleY = naturalSize.h / Math.max(1, rect.height)
    const x = Math.max(0, Math.min(naturalSize.w, (event.clientX - rect.left) * scaleX))
    const y = Math.max(0, Math.min(naturalSize.h, (event.clientY - rect.top) * scaleY))
    const pressure = event.pressure > 0 ? event.pressure : 0.5
    return [x, y, pressure]
  }, [naturalSize.h, naturalSize.w])

  const brushSize = Math.max(6, Math.min(naturalSize.w, naturalSize.h) * BRUSH_FRACTIONS[brushLevel])

  const handlePointerDown = (event: ReactPointerEvent<SVGSVGElement>): void => {
    if (phase !== 'painting' || event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    drawingRef.current = true
    const pt = pointerToImagePoint(event)
    setActiveStroke({
      id: `mask-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      points: [pt],
      color: 'rgba(239, 68, 68, 0.58)',
      size: brushSize,
    })
  }

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>): void => {
    if (!drawingRef.current || activeStroke === null) return
    event.preventDefault()
    const pt = pointerToImagePoint(event)
    setActiveStroke(current => current === null ? null : { ...current, points: [...current.points, pt] })
  }

  const handlePointerUp = (event: ReactPointerEvent<SVGSVGElement>): void => {
    if (!drawingRef.current) return
    drawingRef.current = false
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    if (activeStroke !== null) {
      setStrokes(current => [...current, activeStroke])
      setActiveStroke(null)
    }
  }

  const runEdit = useCallback(async (): Promise<void> => {
    if (strokes.length === 0) {
      setErrorMessage(copy.emptyMask)
      setPhase('error')
      return
    }
    if (editTarget === undefined || !editTarget.profile.supportsEditing) {
      setErrorMessage(copy.editUnsupported)
      setPhase('error')
      return
    }
    const trimmed = instruction.trim()
    if (kind === 'redraw' && trimmed.length === 0) return

    const controller = new AbortController()
    abortRef.current = controller
    setPhase('running')
    setErrorMessage('')

    try {
      const sourceBlob = node.data.attachment !== undefined
        ? await waitWithAbort(fetchAttachmentBlob(node.data.attachment), controller.signal)
        : await (await fetch(node.data.src, { signal: controller.signal })).blob()
      if (sourceBlob.size === 0) throw new Error(copy.originalUnavailable)

      const original = await loadImageFromBlob(sourceBlob, controller.signal)
      const alphaImage = rasterizeStrokesToAlpha(original.width, original.height, strokes)
      const rawMask = maskFromAlpha(alphaImage)
      const filledMask = fillMaskHoles(rawMask)
      const markedPixels = markImage(original, filledMask)
      const markedPng = await encodeRgbaPng({ width: original.width, height: original.height, data: markedPixels })
      const markedBase64 = uint8ToBase64(markedPng)
      const prompt = kind === 'redraw' ? redrawPrompt(trimmed) : ERASE_PROMPT

      const built = buildMaskEditRequest(editTarget.profile, editTarget.form, {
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

      const blocker = canvasNodeCommitBlocker(getLiveNode(node.id), sourceKeyRef.current)
      if (blocker === 'locked') throw new Error(copy.imageLocked)
      if (blocker === 'changed') throw new Error(copy.imageChanged)

      const galleryId = `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      const finalBlob = new Blob([outputPng as unknown as BlobPart], { type: 'image/png' })
      const finalDataUrl = await blobToDataUrl(finalBlob)
      const name = uploaded.attachment.name ?? `${galleryId}.png`

      const edgeLabel = kind === 'redraw'
        ? pickLocaleText(lang, { zh: `重绘：${trimmed}`, en: `Redraw: ${trimmed}` })
        : pickLocaleText(lang, { zh: '擦除', en: 'Erase' })
      onCommit(node.id, {
        galleryId,
        attachment: uploaded.attachment,
        src: finalDataUrl,
        name,
        kind,
        label: edgeLabel,
      })

      const galleryRecord: CanvasGallerySave = {
        id: galleryId,
        attachment: uploaded.attachment,
        prompt: kind === 'redraw' ? copy.redrawGalleryPrompt(trimmed) : copy.galleryPrompt,
        provider: built.request.provider,
        ...(built.request.channel === undefined ? {} : { channel: built.request.channel }),
        model: built.request.model,
        createdAt: Date.now(),
        ...(node.data.attachmentId === undefined ? {} : { sourceAttachmentIds: [node.data.attachmentId] }),
        ...(editTarget.workspaceId === undefined ? {} : { workspaceId: editTarget.workspaceId }),
        ...(editTarget.workspacePath === undefined ? {} : { workspacePath: editTarget.workspacePath }),
      }

      try {
        await saveGalleryItem(galleryRecord)
        onClose()
      } catch {
        setGalleryRetry(galleryRecord)
        setPhase('save-error')
      }
    } catch (error) {
      if (controller.signal.aborted) {
        setPhase('painting')
        return
      }
      const message = error instanceof Error ? error.message : copy.requestFailed
      setErrorMessage(isSafetyRejection(message) ? copy.safetyRejected : message)
      setPhase('error')
    } finally {
      if (abortRef.current === controller) abortRef.current = null
    }
  }, [copy, editTarget, getLiveNode, instruction, kind, node.data.attachment, node.data.attachmentId, node.data.src, node.id, onClose, onCommit, strokes])

  const retrySave = async (): Promise<void> => {
    if (galleryRetry === null || retryingSave) return
    setRetryingSave(true)
    try {
      await saveGalleryItem(galleryRetry)
      setGalleryRetry(null)
      onClose()
    } catch {
      setPhase('save-error')
    } finally {
      setRetryingSave(false)
    }
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        if (phase === 'running') abortRef.current?.abort()
        else onClose()
      } else if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'z' && phase === 'painting') {
        event.preventDefault()
        event.stopPropagation()
        setStrokes(current => current.slice(0, -1))
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [onClose, phase])

  const onInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    event.stopPropagation()
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      if (strokes.length > 0 && instruction.trim().length > 0) void runEdit()
    }
  }

  const canRun = strokes.length > 0 && (kind === 'erase' || instruction.trim().length > 0)

  return (
    <div className="dsh-ig-rf-erase-backdrop" role="dialog" aria-modal="true" onPointerDown={e => e.stopPropagation()}>
      <div className="dsh-ig-rf-erase-stage">
        <div className="dsh-ig-rf-erase-canvas-wrap">
          {previewSrc.length > 0 && (
            <img
              src={previewSrc}
              alt={node.data.name ?? ''}
              draggable={false}
              onLoad={e => {
                const img = e.currentTarget
                if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                  setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight })
                }
              }}
            />
          )}
          <svg
            ref={svgRef}
            className="dsh-ig-rf-erase-svg"
            viewBox={`0 0 ${naturalSize.w} ${naturalSize.h}`}
            preserveAspectRatio="none"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            {strokes.map(stroke => (
              <path key={stroke.id} d={renderStrokeSvgPath(stroke)} fill={stroke.color} />
            ))}
            {activeStroke !== null && (
              <path d={renderStrokeSvgPath(activeStroke)} fill={activeStroke.color} />
            )}
          </svg>
          {phase === 'running' && (
            <div className="dsh-ig-rf-erase-running">
              <div className="dsh-ig-canvas-erase-spinner" />
              <span>{kind === 'redraw' ? copy.redrawing : copy.erasing} · {copy.seconds(elapsed)}</span>
              <button type="button" onClick={() => abortRef.current?.abort()}>{copy.cancel}</button>
            </div>
          )}
        </div>

        <div className={`dsh-ig-canvas-erase-panel dsh-ig-rf-erase-panel${kind === 'redraw' ? ' is-redraw' : ''}${phase === 'error' || phase === 'save-error' ? ' is-error' : ''}`}>
          {phase === 'save-error' ? (
            <>
              <span className="dsh-ig-canvas-erase-error">{copy.gallerySaveFailed}</span>
              <button type="button" disabled={retryingSave} onClick={() => void retrySave()}>{copy.retrySave}</button>
              <button type="button" onClick={onClose}>{copy.close}</button>
            </>
          ) : phase === 'error' ? (
            <>
              <span className="dsh-ig-canvas-erase-error" title={errorMessage}>{errorMessage}</span>
              <button type="button" onClick={() => { setErrorMessage(''); setPhase('painting') }}>{copy.close}</button>
            </>
          ) : (
            <>
              <div className="dsh-ig-canvas-erase-row">
                {kind === 'redraw' && (
                  <input
                    className="dsh-ig-canvas-erase-input"
                    value={instruction}
                    maxLength={REDRAW_MAX_CHARS}
                    placeholder={copy.redrawPlaceholder}
                    autoFocus
                    onChange={e => setInstruction(e.target.value)}
                    onKeyDown={onInputKeyDown}
                    onKeyUp={e => e.stopPropagation()}
                  />
                )}
                <span className="dsh-ig-canvas-erase-label">{copy.thickness}</span>
                {BRUSH_LEVELS.map(level => (
                  <button
                    key={level}
                    type="button"
                    className={brushLevel === level ? 'is-active' : ''}
                    onClick={() => setBrushLevel(level)}
                  >
                    {copy.brushLevels[level]}
                  </button>
                ))}
                <span className="dsh-ig-canvas-erase-divider" />
                <button type="button" disabled={strokes.length === 0 || phase === 'running'} onClick={() => setStrokes(c => c.slice(0, -1))}>{copy.undo}</button>
                <button type="button" disabled={strokes.length === 0 || phase === 'running'} onClick={() => setStrokes([])}>{copy.clear}</button>
                <button type="button" className="is-primary" disabled={!canRun || phase === 'running'} onClick={() => void runEdit()}>
                  {kind === 'redraw' ? copy.redrawRun : copy.run}
                </button>
                <button type="button" onClick={() => { if (phase === 'running') abortRef.current?.abort(); else onClose() }}>{copy.cancel}</button>
              </div>
              {kind === 'redraw' && <div className="dsh-ig-canvas-erase-caption">{copy.redrawCaption}</div>}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
