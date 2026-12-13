/**
 * In-canvas erase interaction for one selected image. Painting stays in
 * tldraw draw strokes while the request itself is composited locally so
 * pixels outside the painted region remain byte-identical to the original.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import {
  DefaultColorStyle,
  DefaultDashStyle,
  DefaultFillStyle,
  useEditor,
  useValue,
  type Editor,
  type TLAssetId,
  type TLDrawShape,
  type TLImageAsset,
  type TLImageShape,
  type TLShapeId,
} from 'tldraw'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import {
  CANVAS_ASSET_ROUTE,
  STUDIO_ROUTE,
  type StudioGenerateResponse,
  type StudioProvider,
  type StudioProviderProfile,
} from '../../shared.js'
import { blobToDataUrl } from '../browser-image-utils.js'
import { saveGalleryItem } from '../gallery-store.js'
import { fetchAttachmentBlob } from '../image-cache.js'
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
import { buildMaskEditRequest, ERASE_PROMPT, isSafetyRejection, markImage, maskFromAlpha, REDRAW_MAX_CHARS, redrawPrompt } from '../mask-edit.js'

export interface CanvasEraseForm {
  provider: StudioProvider
  channel?: string | undefined
  model: string
  quality: string
  resolution: string
  generationQuality: string
}

export interface CanvasEraseTarget {
  profile: StudioProviderProfile
  form: CanvasEraseForm
}

export interface CanvasEraseContextValue {
  lang: 'zh' | 'en'
  editTarget?: CanvasEraseTarget | undefined
  editTargetRef: { current: CanvasEraseTarget | undefined }
  sessionActive: boolean
  setSessionActive: (active: boolean) => void
}

export const CanvasEraseTargetContext = createContext<CanvasEraseContextValue>({
  lang: 'zh',
  editTargetRef: { current: undefined },
  sessionActive: false,
  setSessionActive: () => {},
})

type ErasePhase = 'idle' | 'painting' | 'running' | 'error'

type StylesForNextShape = ReturnType<Editor['getInstanceState']>['stylesForNextShape']
type OpacityForNextShape = ReturnType<Editor['getInstanceState']>['opacityForNextShape']
type EraseClearHandler = () => void

const eraseClearHandlers = new WeakMap<Editor, Set<EraseClearHandler>>()

function registerEraseClearHandler(editor: Editor, handler: EraseClearHandler): () => void {
  let handlers = eraseClearHandlers.get(editor)
  if (handlers === undefined) {
    handlers = new Set()
    eraseClearHandlers.set(editor, handlers)
  }
  handlers.add(handler)
  return () => {
    handlers.delete(handler)
    if (handlers.size === 0) eraseClearHandlers.delete(editor)
  }
}

/** End any erase interaction before a canvas-owned clear deletes the document. */
export function notifyCanvasEraseClear(editor: Editor): void {
  for (const handler of eraseClearHandlers.get(editor) ?? []) handler()
}

type MaskEditKind = 'erase' | 'redraw'

const BRUSH_LEVELS = ['s', 'm', 'l', 'xl'] as const
type BrushLevel = typeof BRUSH_LEVELS[number]
const BRUSH_FRACTIONS: Record<BrushLevel, number> = {
  s: 0.015,
  m: 0.03,
  l: 0.06,
  xl: 0.10,
}

interface EraseSession {
  imageId: TLShapeId
  kind: MaskEditKind
  markId: string
  strokeIds: TLShapeId[]
  brushLevel: BrushLevel
  previousTool: string
  previousStyles: StylesForNextShape
  previousOpacity: OpacityForNextShape
  committing: boolean
  disposeTagger: () => void
}

function brushScaleForStroke(editor: Editor, image: TLImageShape, stroke: TLDrawShape, fraction: number): number | undefined {
  const measuredWidth = editor.getShapeGeometry(stroke).bounds.w
  const baseWidth = measuredWidth / (2 * stroke.props.scale)
  const minSide = Math.min(image.props.w, image.props.h)
  if (!Number.isFinite(baseWidth) || baseWidth <= 0 || !Number.isFinite(minSide) || minSide <= 0) return undefined
  return (fraction * minSide) / baseWidth
}

interface EraseCopy {
  erase: string
  redraw: string
  unsupported: string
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
  exportFailed: string
  seconds: (seconds: number) => string
  aspectMismatch: (width: number, height: number, resultWidth: number, resultHeight: number) => string
}

const COPY: Record<'zh' | 'en', EraseCopy> = {
  zh: {
    erase: '擦除',
    redraw: '局部重绘',
    unsupported: '请先在工作台选择支持图生图的渠道',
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
    exportFailed: '无法读取涂抹区域，请重试。',
    seconds: (seconds: number) => `${seconds} 秒`,
    aspectMismatch: (width: number, height: number, resultWidth: number, resultHeight: number) => `渠道返回的图片比例与原图不一致（原图 ${width}×${height}，返回 ${resultWidth}×${resultHeight}），原图没有被修改`,
  },
  en: {
    erase: 'Erase',
    redraw: 'Local redraw',
    unsupported: 'Choose a workbench channel that supports image editing first',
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
    safetyRejected: "The channel's safety review rejected this request. Destruction, violence, real people or sensitive content are often blocked — try another image, different wording, or another channel.",
    resultTooLarge: 'The result image exceeds the size limit. The original image was not modified.',
    galleryPrompt: 'Erased painted area',
    redrawGalleryPrompt: (instruction: string) => `Redraw: ${instruction}`,
    originalUnavailable: 'Could not read the original image. Reload it and try again.',
    exportFailed: 'Could not read the painted area. Try again.',
    seconds: (seconds: number) => `${seconds}s`,
    aspectMismatch: (width: number, height: number, resultWidth: number, resultHeight: number) => `The channel returned a different aspect ratio (original ${width}×${height}, returned ${resultWidth}×${resultHeight}). The original image was not modified.`,
  },
}

function taggedStrokeIds(editor: Editor, imageId: TLShapeId): TLShapeId[] {
  return editor.getCurrentPageShapes()
    .filter(shape => shape.type === 'draw' && (shape.meta as { dshEraseFor?: unknown }).dshEraseFor === imageId)
    .map(shape => shape.id)
}

function existingSessionStrokeIds(editor: Editor, session: EraseSession): TLShapeId[] {
  const unordered = new Set(taggedStrokeIds(editor, session.imageId))
  const ordered: TLShapeId[] = []
  for (const id of session.strokeIds) {
    if (unordered.delete(id)) ordered.push(id)
  }
  return [...ordered, ...unordered]
}

function hasHistoryMark(editor: Editor, markId: string): boolean {
  const candidate = editor as Editor & { getMarkIdMatching?: (idSubstring: string) => string | null }
  return candidate.getMarkIdMatching?.(markId) != null
}

function isReplayingHistory(editor: Editor): boolean {
  const candidate = editor as Editor & { isReplayingHistory?: () => boolean }
  return candidate.isReplayingHistory?.() === true
}

function bailSessionStrokes(editor: Editor, session: EraseSession): void {
  let bailed = false
  try {
    if (hasHistoryMark(editor, session.markId)) {
      editor.bailToMark(session.markId)
      bailed = true
    }
  } catch (error) {
    console.warn('[dsh-image-gen] erase history bail failed:', error)
  }
  if (bailed) return
  const strokes = existingSessionStrokeIds(editor, session)
  if (strokes.length === 0) return
  try {
    editor.run(() => editor.deleteShapes(strokes), { history: 'ignore' })
  } catch (error) {
    console.warn('[dsh-image-gen] erase stroke cleanup failed:', error)
  }
}

function createRasterCanvas(width: number, height: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

function rasterContext(canvas: HTMLCanvasElement | OffscreenCanvas): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D {
  const context = typeof OffscreenCanvas !== 'undefined' && canvas instanceof OffscreenCanvas
    ? canvas.getContext('2d')
    : (canvas as HTMLCanvasElement).getContext('2d')
  if (!context) throw new Error('Canvas 2D unavailable')
  return context
}

function canvasToPngBlob(canvas: HTMLCanvasElement | OffscreenCanvas): Promise<Blob> {
  if (typeof OffscreenCanvas !== 'undefined' && canvas instanceof OffscreenCanvas) {
    return canvas.convertToBlob({ type: 'image/png' })
  }
  return new Promise((resolve, reject) => {
    ;(canvas as HTMLCanvasElement).toBlob(blob => {
      if (blob) resolve(blob)
      else reject(new Error('PNG encoding failed'))
    }, 'image/png')
  })
}

async function imageDataFromBlob(blob: Blob, width: number, height: number): Promise<RgbaImage> {
  const bitmap = await createImageBitmap(blob)
  try {
    const canvas = createRasterCanvas(width, height)
    const context = rasterContext(canvas)
    context.drawImage(bitmap, 0, 0, width, height)
    const pixels = context.getImageData(0, 0, width, height)
    return { width, height, data: pixels.data }
  } finally {
    bitmap.close()
  }
}

async function rgbaToPngBlob(image: RgbaImage): Promise<Blob> {
  const canvas = createRasterCanvas(image.width, image.height)
  const context = rasterContext(canvas)
  context.putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0)
  return canvasToPngBlob(canvas)
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.length > 0 ? error.message : fallback
}

function randomSuffix(): string {
  return Math.random().toString(36).slice(2, 7).padEnd(5, '0')
}

function RunningOverlay({ x, y, width, height, startedAt, label, copy, onCancel }: {
  x: number
  y: number
  width: number
  height: number
  startedAt: number
  label: string
  copy: EraseCopy
  onCancel: () => void
}) {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    const update = () => setElapsed(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)))
    update()
    const timer = window.setInterval(update, 500)
    return () => window.clearInterval(timer)
  }, [startedAt])
  return (
    <div className="dsh-ig-canvas-erase-running" style={{ left: x, top: y, width, height }}>
      <div className="dsh-ig-canvas-erase-running-card">
        <span className="dsh-ig-canvas-erase-spinner" aria-hidden="true" />
        <span>{label} · {copy.seconds(elapsed)}</span>
        <button type="button" onClick={onCancel}>{copy.cancel}</button>
      </div>
    </div>
  )
}

export function CanvasEraseInFront() {
  const editor = useEditor()
  const { lang, editTarget, editTargetRef, setSessionActive } = useContext(CanvasEraseTargetContext)
  const copy = COPY[lang]
  const [phase, setPhase] = useState<ErasePhase>('idle')
  const [errorMessage, setErrorMessage] = useState('')
  const [errorTitle, setErrorTitle] = useState('')
  const [runStartedAt, setRunStartedAt] = useState(0)
  const [instruction, setInstruction] = useState('')
  const sessionRef = useRef<EraseSession | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const redrawInputRef = useRef<HTMLInputElement | null>(null)
  const brushLevelRef = useRef<BrushLevel>('m')
  const [, setBrushLevelVersion] = useState(0)

  const endSession = useCallback((options: { mode: 'cancel' | 'commit'; restore: boolean }): void => {
    const session = sessionRef.current
    if (!session) return
    sessionRef.current = null
    if (options.mode === 'cancel') {
      bailSessionStrokes(editor, session)
      session.disposeTagger()
    } else {
      try {
        if (hasHistoryMark(editor, session.markId)) {
          // squashToMark only scans flushed undo entries; the squash removes this temporary stop.
          editor.markHistoryStoppingPoint('dsh-image-gen erase commit')
          editor.squashToMark(session.markId)
        }
      } catch (error) {
        console.warn('[dsh-image-gen] erase history squash failed:', error)
      }
      session.disposeTagger()
    }
    if (options.restore) {
      try {
        editor.updateInstanceState({ stylesForNextShape: session.previousStyles }, { history: 'ignore' })
        editor.setOpacityForNextShapes(session.previousOpacity, { history: 'ignore' })
      } catch (error) {
        console.warn('[dsh-image-gen] erase style restore failed:', error)
      }
      try {
        editor.setCurrentTool(session.previousTool)
      } catch (error) {
        console.warn('[dsh-image-gen] erase tool restore failed:', error)
      }
    }
  }, [editor])

  const view = useValue('dsh-image-gen erase target', () => {
    const session = sessionRef.current
    let shape: TLImageShape | undefined
    let fromSelection = false
    if (session) {
      const candidate = editor.getShape(session.imageId)
      if (candidate?.type === 'image') shape = candidate
    } else {
      if (!editor.isIn('select.idle')) return null
      const selected = editor.getSelectedShapes()
      if (selected.length !== 1 || selected[0]?.type !== 'image') return null
      shape = selected[0]
      fromSelection = true
    }
    if (shape === undefined || shape.props.assetId === null) return null
    const bounds = editor.getShapePageBounds(shape.id)
    if (bounds === undefined) return null
    const topLeft = editor.pageToViewport({ x: bounds.minX, y: bounds.minY })
    const bottomLeft = editor.pageToViewport({ x: bounds.minX, y: bounds.maxY })
    const zoom = editor.getZoomLevel()
    return {
      shape,
      asset: editor.getAsset(shape.props.assetId),
      fromSelection,
      x: topLeft.x,
      y: topLeft.y,
      width: bounds.w * zoom,
      height: bounds.h * zoom,
      bottomY: bottomLeft.y,
      strokes: session ? existingSessionStrokeIds(editor, session) : [],
      viewportWidth: editor.getViewportScreenBounds().w,
      viewportHeight: editor.getViewportScreenBounds().h,
    }
  }, [editor, phase])

  useEffect(() => {
    if (phase === 'idle' || sessionRef.current === null) return
    if (editor.getShape(sessionRef.current.imageId) !== undefined) return
    abortRef.current?.abort()
    endSession({ mode: 'cancel', restore: true })
    setPhase('idle')
  }, [editor, endSession, phase, view])

  useEffect(() => registerEraseClearHandler(editor, () => {
    abortRef.current?.abort()
    endSession({ mode: 'cancel', restore: true })
    setErrorMessage('')
    setErrorTitle('')
    setPhase('idle')
  }), [editor, endSession])

  useEffect(() => () => {
    abortRef.current?.abort()
    endSession({ mode: 'cancel', restore: true })
  }, [editor, endSession])

  useEffect(() => {
    if (phase !== 'painting') return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      setInstruction('')
      endSession({ mode: 'cancel', restore: true })
      setPhase('idle')
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [endSession, phase])

  useEffect(() => {
    if (phase === 'painting' && sessionRef.current?.kind === 'redraw') {
      redrawInputRef.current?.focus()
    }
  }, [phase])

  useEffect(() => {
    setSessionActive(phase !== 'idle')
  }, [phase, setSessionActive])

  useEffect(() => () => setSessionActive(false), [setSessionActive])

  if (view === null) return null

  const eraseEligible = view.fromSelection
    && view.shape.isLocked !== true
    && view.shape.rotation === 0
    && view.shape.props.crop === null
    && view.shape.props.flipX !== true
    && view.shape.props.flipY !== true
    && view.asset?.type === 'image'
    && view.asset.props.isAnimated !== true
    && view.asset.props.mimeType !== 'image/gif'
  const targetUsable = editTarget !== undefined && editTarget.profile.supportsEditing

  const beginPainting = (kind: MaskEditKind): void => {
    if (phase !== 'idle' || !eraseEligible) return
    const imageId = view.shape.id
    const markId = editor.markHistoryStoppingPoint(`dsh-image-gen ${kind} session`)
    const previousTool = editor.getCurrentToolId()
    const previousStyles = { ...editor.getInstanceState().stylesForNextShape }
    const previousOpacity = editor.getInstanceState().opacityForNextShape
    const session: EraseSession = {
      imageId,
      kind,
      markId,
      strokeIds: [],
      brushLevel: brushLevelRef.current,
      previousTool,
      previousStyles,
      previousOpacity,
      committing: false,
      disposeTagger: () => {},
    }
    const disposeCreateTagger = editor.sideEffects.registerAfterCreateHandler('shape', (record, source) => {
      const active = sessionRef.current
      if (active === null || source !== 'user' || record.type !== 'draw') return
      if ((record.meta as { dshEraseFor?: unknown }).dshEraseFor !== undefined) return
      active.strokeIds.push(record.id)
      const image = editor.getShape(active.imageId)
      const scale = image?.type === 'image'
        ? brushScaleForStroke(editor, image, record, BRUSH_FRACTIONS[active.brushLevel])
        : undefined
      editor.updateShape({
        id: record.id,
        type: 'draw',
        props: scale === undefined ? record.props : { ...record.props, scale },
        meta: { ...record.meta, dshEraseFor: active.imageId },
      })
    })
    const disposeDeleteGuard = editor.sideEffects.registerBeforeDeleteHandler('shape', (record, source) => {
      if (source === 'user' && !isReplayingHistory(editor) && record.id === session.imageId) return false
    })
    const disposeChangeGuard = editor.sideEffects.registerBeforeChangeHandler('shape', (prev, next, source) => {
      if (next.id !== session.imageId || prev.type !== 'image' || next.type !== 'image') return next
      if (source !== 'user' || session.committing || isReplayingHistory(editor)) return next
      if (
        prev.x !== next.x
        || prev.y !== next.y
        || prev.rotation !== next.rotation
        || prev.parentId !== next.parentId
        || prev.isLocked !== next.isLocked
        || prev.props.w !== next.props.w
        || prev.props.h !== next.props.h
        || prev.props.crop !== next.props.crop
        || prev.props.flipX !== next.props.flipX
        || prev.props.flipY !== next.props.flipY
      ) return prev
      return next
    })
    session.disposeTagger = () => {
      disposeCreateTagger()
      disposeDeleteGuard()
      disposeChangeGuard()
    }
    sessionRef.current = session
    editor.setStyleForNextShapes(DefaultColorStyle, 'red', { history: 'ignore' })
    editor.setStyleForNextShapes(DefaultFillStyle, 'none', { history: 'ignore' })
    editor.setStyleForNextShapes(DefaultDashStyle, 'solid', { history: 'ignore' })
    editor.setOpacityForNextShapes(0.65, { history: 'ignore' })
    editor.setCurrentTool('draw')
    setInstruction('')
    setErrorMessage('')
    setErrorTitle('')
    setPhase('painting')
  }

  const cancelSession = (): void => {
    setInstruction('')
    endSession({ mode: 'cancel', restore: true })
    setErrorMessage('')
    setErrorTitle('')
    setPhase('idle')
  }

  const undoLastStroke = (): void => {
    const session = sessionRef.current
    if (session === null) return
    while (session.strokeIds.length > 0) {
      const id = session.strokeIds.pop()!
      const shape = editor.getShape(id)
      if (shape?.type === 'draw' && (shape.meta as { dshEraseFor?: unknown }).dshEraseFor === session.imageId) {
        editor.deleteShapes([id])
        return
      }
    }
    const existing = existingSessionStrokeIds(editor, session)
    if (existing.length > 0) editor.deleteShapes([existing[existing.length - 1]!])
  }

  const executeMaskEdit = (): void => {
    const session = sessionRef.current
    if (session === null || phase !== 'painting') return
    const strokes = existingSessionStrokeIds(editor, session)
    const trimmedInstruction = instruction.trim()
    if (strokes.length === 0 || (session.kind === 'redraw' && trimmedInstruction.length === 0)) return
    const prompt = session.kind === 'redraw' ? redrawPrompt(trimmedInstruction) : ERASE_PROMPT
    const controller = new AbortController()
    abortRef.current = controller
    setRunStartedAt(Date.now())
    setPhase('running')

    void (async () => {
      try {
        const signal = controller.signal
        const shape = editor.getShape(session.imageId)
        if (shape?.type !== 'image' || shape.props.assetId === null) throw new Error(copy.originalUnavailable)
        const asset = editor.getAsset(shape.props.assetId)
        if (asset?.type !== 'image') throw new Error(copy.originalUnavailable)
        const sourceUrl = await editor.resolveAssetUrl(asset.id, { shouldResolveToOriginal: true })
        signal.throwIfAborted()
        if (typeof sourceUrl !== 'string' || sourceUrl.length === 0) throw new Error(copy.originalUnavailable)
        const sourceResponse = await fetch(sourceUrl, { signal })
        if (!sourceResponse.ok) throw new Error(copy.originalUnavailable)
        const sourceBlob = await sourceResponse.blob()
        signal.throwIfAborted()
        const sourceBitmap = await createImageBitmap(sourceBlob)
        const width = sourceBitmap.width
        const height = sourceBitmap.height
        sourceBitmap.close()
        const original = await imageDataFromBlob(sourceBlob, width, height)
        signal.throwIfAborted()

        const pageBounds = editor.getShapePageBounds(shape.id)
        if (pageBounds === undefined) throw new Error(copy.exportFailed)
        const exported = await editor.toImage(strokes, {
          format: 'png',
          bounds: pageBounds,
          scale: width / shape.props.w,
          pixelRatio: 1,
          background: false,
          padding: 0,
        })
        signal.throwIfAborted()
        const maskPixels = await imageDataFromBlob(exported.blob, width, height)
        const mask = fillMaskHoles(maskFromAlpha(maskPixels))
        if (!mask.data.some(value => value !== 0)) throw new Error(copy.emptyMask)

        const marked = await rgbaToPngBlob({ width, height, data: markImage(original, mask) })
        const markedBase64 = (await blobToDataUrl(marked)).replace(/^[^,]*,/, '')
        const target = editTargetRef.current
        if (target === undefined) throw new Error(copy.editUnsupported)
        const built = buildMaskEditRequest(target.profile, target.form, { width, height }, markedBase64, prompt)
        if (!built.ok) {
          throw new Error(built.reason === 'ratio-unsupported' ? copy.ratioUnsupported : copy.editUnsupported)
        }
        signal.throwIfAborted()

        const response = await fetch(STUDIO_ROUTE, {
          method: 'POST',
          credentials: 'same-origin',
          signal,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(built.request),
        })
        const raw = await response.text()
        signal.throwIfAborted()
        let payload: StudioGenerateResponse | { error?: string } | null = null
        try {
          payload = JSON.parse(raw.trim()) as StudioGenerateResponse | { error?: string }
        } catch {
          payload = null
        }
        if (!response.ok || payload === null || !('attachment' in payload)) {
          throw new Error(payload !== null && 'error' in payload && typeof payload.error === 'string' ? payload.error : copy.requestFailed)
        }

        const resultBlob = await fetchAttachmentBlob(payload.attachment)
        signal.throwIfAborted()
        const resultBitmap = await createImageBitmap(resultBlob)
        const resultWidth = resultBitmap.width
        const resultHeight = resultBitmap.height
        resultBitmap.close()
        const aspect = checkAspect({ width, height }, { width: resultWidth, height: resultHeight })
        if (!aspect.ok) throw new Error(copy.aspectMismatch(width, height, resultWidth, resultHeight))
        const result = await imageDataFromBlob(resultBlob, width, height)
        signal.throwIfAborted()

        const distance = maskDistance(mask)
        const radii = defaultBlendRadii(width, height)
        const corrected = matchBoundaryColor(original, result, distance, radii)
        const composited = await rgbaToPngBlob({ width, height, data: compositeMasked(original, corrected, blendAlpha(distance, radii)) })
        const uploaded = await fetch(CANVAS_ASSET_ROUTE, {
          method: 'POST',
          credentials: 'same-origin',
          signal,
          headers: { 'content-type': 'image/png' },
          body: composited,
        })
        if (!uploaded.ok) {
          throw new Error(uploaded.status === 413 ? copy.resultTooLarge : `${copy.requestFailed} (${uploaded.status})`)
        }
        const uploadPayload = await uploaded.json() as { attachment?: ImageAttachmentRef }
        const attachment = uploadPayload.attachment
        if (attachment === undefined) throw new Error(copy.requestFailed)
        signal.throwIfAborted()

        const galleryId = `${session.kind}-${Date.now()}-${randomSuffix()}`
        const shapeMeta = shape.meta as { attachmentId?: unknown; prompt?: unknown }
        const sourceAttachmentId = shapeMeta.attachmentId
        const galleryPrompt = typeof shapeMeta.prompt === 'string' && shapeMeta.prompt.trim().length > 0
          ? shapeMeta.prompt
          : session.kind === 'redraw'
            ? copy.redrawGalleryPrompt(trimmedInstruction)
            : copy.galleryPrompt

        const assetId = `asset:${session.kind}-${Date.now()}-${randomSuffix()}` as TLAssetId
        const src = await blobToDataUrl(composited)
        signal.throwIfAborted()
        const newAsset: TLImageAsset = {
          id: assetId,
          typeName: 'asset',
          type: 'image',
          props: {
            name: attachment.name ?? galleryId,
            src,
            w: width,
            h: height,
            mimeType: 'image/png',
            isAnimated: false,
            fileSize: composited.size,
          },
          meta: {},
        }
        session.committing = true
        try {
          editor.run(() => {
            editor.createAssets([newAsset])
            editor.updateShape({
              id: shape.id,
              type: 'image',
              props: { ...shape.props, assetId },
              meta: {
                ...shape.meta,
                galleryId,
                attachmentId: String(attachment.attachmentId),
                name: attachment.name ?? galleryId,
              },
            })
            const committedStrokeIds = existingSessionStrokeIds(editor, session)
            if (committedStrokeIds.length > 0) editor.deleteShapes(committedStrokeIds)
          })
        } finally {
          session.committing = false
        }
        endSession({ mode: 'commit', restore: true })
        setInstruction('')
        setErrorMessage('')
        setErrorTitle('')
        setPhase('idle')
        await saveGalleryItem({
          id: galleryId,
          attachment,
          prompt: galleryPrompt,
          provider: built.request.provider,
          ...(built.request.channel === undefined ? {} : { channel: built.request.channel }),
          model: built.request.model,
          createdAt: Date.now(),
          ...(typeof sourceAttachmentId === 'string' && sourceAttachmentId.length > 0 ? { sourceAttachmentIds: [sourceAttachmentId] } : {}),
        }).catch(error => {
          console.warn('[dsh-image-gen] erase gallery save failed:', error)
          return false
        })
      } catch (error) {
        if (controller.signal.aborted || isAbortError(error)) {
          setPhase('painting')
        } else {
          const message = messageOf(error, copy.requestFailed)
          setErrorTitle(message)
          setErrorMessage(isSafetyRejection(message) ? copy.safetyRejected : message)
          setPhase('error')
        }
      } finally {
        if (abortRef.current === controller) abortRef.current = null
      }
    })()
  }

  const activeKind = sessionRef.current?.kind ?? 'erase'
  const activeBrushLevel = sessionRef.current?.brushLevel ?? brushLevelRef.current
  const chooseBrushLevel = (level: BrushLevel): void => {
    brushLevelRef.current = level
    const session = sessionRef.current
    if (session !== null) session.brushLevel = level
    setBrushLevelVersion(version => version + 1)
  }
  const trimmedInstruction = instruction.trim()
  const canRun = view.strokes.length > 0 && (activeKind === 'erase' || trimmedInstruction.length > 0)
  const redrawPainting = activeKind === 'redraw' && phase === 'painting'
  const panelHeight = phase === 'error' ? 48 : redrawPainting ? 61 : 40
  const idleHeight = 28
  const idleHalfWidth = 70
  const rawIdleCenter = view.x + view.width / 2
  const minIdleCenter = 64 + idleHalfWidth
  const maxIdleCenter = view.viewportWidth - 16 - idleHalfWidth
  const idleLeft = maxIdleCenter < minIdleCenter
    ? view.viewportWidth / 2
    : Math.min(maxIdleCenter, Math.max(minIdleCenter, rawIdleCenter))
  let idleTop = view.bottomY + 8
  if (idleTop > view.viewportHeight - 140) {
    const aboveTop = view.y - idleHeight - 8
    idleTop = aboveTop >= 56 ? aboveTop : view.viewportHeight - 140
  }
  const dockedPanelLeft = view.viewportWidth <= 80 ? view.viewportWidth / 2 : (64 + view.viewportWidth - 16) / 2
  const dockedPanelTop = Math.max(8, view.viewportHeight - 96 - panelHeight)

  const stopKeyboardPropagation = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    event.stopPropagation()
  }
  const onRedrawInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    event.stopPropagation()
    if (event.key === 'Enter') {
      if (canRun && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
        event.preventDefault()
        executeMaskEdit()
      }
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      cancelSession()
    }
  }
  const stopPanelPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    event.stopPropagation()
  }

  const paintControls = (
    <>
      {activeKind === 'redraw' && (
        <input
          ref={redrawInputRef}
          className="dsh-ig-canvas-erase-input"
          value={instruction}
          maxLength={REDRAW_MAX_CHARS}
          placeholder={copy.redrawPlaceholder}
          autoFocus
          onChange={event => setInstruction(event.target.value)}
          onKeyDown={onRedrawInputKeyDown}
          onKeyUp={stopKeyboardPropagation}
          onKeyPress={stopKeyboardPropagation}
        />
      )}
      <span className="dsh-ig-canvas-erase-label">{copy.thickness}</span>
      {BRUSH_LEVELS.map(level => (
        <button
          key={level}
          type="button"
          className={activeBrushLevel === level ? 'is-active' : ''}
          onClick={() => chooseBrushLevel(level)}
        >
          {copy.brushLevels[level]}
        </button>
      ))}
      <span className="dsh-ig-canvas-erase-divider" />
      <button type="button" disabled={view.strokes.length === 0} onClick={undoLastStroke}>{copy.undo}</button>
      <button type="button" disabled={view.strokes.length === 0} onClick={() => editor.deleteShapes(view.strokes)}>{copy.clear}</button>
      <button type="button" className="is-primary" disabled={!canRun} onClick={executeMaskEdit}>{activeKind === 'redraw' ? copy.redrawRun : copy.run}</button>
      <button type="button" onClick={cancelSession}>{copy.cancel}</button>
    </>
  )

  return (
    <>
      {phase === 'idle' && eraseEligible && (
        <div className="dsh-ig-canvas-erase-actions" style={{ left: idleLeft, top: idleTop }}>
          <button
            type="button"
            className="dsh-ig-canvas-erase-button"
            disabled={!targetUsable}
            title={targetUsable ? copy.erase : copy.unsupported}
            onClick={() => beginPainting('erase')}
          >
            {copy.erase}
          </button>
          <button
            type="button"
            className="dsh-ig-canvas-erase-button"
            disabled={!targetUsable}
            title={targetUsable ? copy.redraw : copy.unsupported}
            onClick={() => beginPainting('redraw')}
          >
            {copy.redraw}
          </button>
        </div>
      )}
      {(phase === 'painting' || phase === 'error') && (
        <div
          className={`dsh-ig-canvas-erase-panel${redrawPainting ? ' is-redraw' : ''}${phase === 'error' ? ' is-error' : ''}`}
          style={{ left: dockedPanelLeft, top: dockedPanelTop }}
          onPointerDown={stopPanelPointerDown}
        >
          {phase === 'error' ? (
            <>
              <span className="dsh-ig-canvas-erase-error" title={errorTitle}>{errorMessage}</span>
              <button type="button" onClick={() => { setErrorMessage(''); setErrorTitle(''); setPhase('painting') }}>{copy.close}</button>
            </>
          ) : redrawPainting ? (
            <>
              <div className="dsh-ig-canvas-erase-row">{paintControls}</div>
              <div className="dsh-ig-canvas-erase-caption">{copy.redrawCaption}</div>
            </>
          ) : paintControls}
        </div>
      )}
      {phase === 'running' && (
        <RunningOverlay
          x={view.x}
          y={view.y}
          width={view.width}
          height={view.height}
          startedAt={runStartedAt}
          label={activeKind === 'redraw' ? copy.redrawing : copy.erasing}
          copy={copy}
          onCancel={() => abortRef.current?.abort()}
        />
      )}
    </>
  )
}
