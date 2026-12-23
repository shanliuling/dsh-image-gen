/**
 * In-canvas erase interaction for one selected image. Painting stays in
 * tldraw draw strokes while the request itself is composited locally so
 * pixels outside the painted region remain byte-identical to the original.
 */
import type { UiLanguage } from '../locale-language.js'
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import {
  DefaultColorStyle,
  DefaultDashStyle,
  DefaultFillStyle,
  createShapeId,
  useEditor,
  useValue,
  type Editor,
  type TLAssetId,
  type TLCreateShapePartial,
  type TLDrawShape,
  type TLImageAsset,
  type TLImageShape,
  type TLShapeId,
} from 'tldraw'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import {
  CANVAS_ASSET_ROUTE,
  STUDIO_ROUTE,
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
import { encodeRgbaPng } from '../png-encode.js'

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
  workspaceId?: string | undefined
  workspacePath?: string | undefined
}

export interface CanvasEraseContextValue {
  lang: UiLanguage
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

type ErasePhase = 'idle' | 'painting' | 'running' | 'error' | 'save-error'
type CanvasGallerySave = Parameters<typeof saveGalleryItem>[0]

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

/** Stop this caller waiting on cancellation while the shared attachment request continues for other consumers. */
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

export function canvasCommitBlocker(shape: TLImageShape | undefined, sourceAssetId: TLAssetId): 'changed' | 'locked' | null {
  if (shape === undefined || shape.props.assetId !== sourceAssetId) return 'changed'
  if (shape.isLocked) return 'locked'
  return null
}

/** Replacement follows gallery landings' deterministic shape id so the old gallery item can land independently. */
export function canvasEditedImageShape(options: {
  shape: TLImageShape
  galleryId: string
  assetId: TLAssetId
  attachmentId: string
  name: string
}): TLCreateShapePartial<TLImageShape> & { id: TLShapeId } {
  const { shape } = options
  return {
    id: createShapeId(`ig-${options.galleryId}`),
    type: 'image',
    x: shape.x,
    y: shape.y,
    rotation: shape.rotation,
    parentId: shape.parentId,
    index: shape.index,
    props: { ...shape.props, assetId: options.assetId },
    meta: {
      ...shape.meta,
      galleryId: options.galleryId,
      attachmentId: options.attachmentId,
      name: options.name,
    },
  }
}
const BRUSH_FRACTIONS: Record<BrushLevel, number> = {
  s: 0.015,
  m: 0.03,
  l: 0.06,
  xl: 0.10,
}

interface EraseSession {
  imageId: TLShapeId
  kind: MaskEditKind
  strokeIds: TLShapeId[]
  brushLevel: BrushLevel
  previousTool: string
  previousStyles: StylesForNextShape
  previousOpacity: OpacityForNextShape
  committing: boolean
  restoreHistory: () => void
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
  imageChanged: string
  imageLocked: string
  gallerySaveFailed: string
  retrySave: string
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
    imageChanged: '图片已在其他地方修改，请检查后重试。',
    imageLocked: '图片已锁定，解除锁定后重试。',
    gallerySaveFailed: '图片已更新，但保存到画廊失败。',
    retrySave: '重试保存',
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
    imageChanged: 'The image changed elsewhere. Review it and try again.',
    imageLocked: 'The image is locked. Unlock it and try again.',
    gallerySaveFailed: 'The image was updated, but saving it to the gallery failed.',
    retrySave: 'Retry save',
    exportFailed: 'Could not read the painted area. Try again.',
    seconds: (seconds: number) => `${seconds}s`,
    aspectMismatch: (width: number, height: number, resultWidth: number, resultHeight: number) => `The channel returned a different aspect ratio (original ${width}×${height}, returned ${resultWidth}×${resultHeight}). The original image was not modified.`,
  },
}

function existingSessionStrokeIds(editor: Editor, session: EraseSession): TLShapeId[] {
  return session.strokeIds.filter(id => {
    const shape = editor.getShape(id)
    return shape?.type === 'draw' && (shape.meta as { dshEraseFor?: unknown }).dshEraseFor === session.imageId
  })
}

function deleteSessionStrokes(editor: Editor, session: EraseSession): void {
  const strokes = existingSessionStrokeIds(editor, session)
  if (strokes.length === 0) return
  try {
    editor.run(() => editor.deleteShapes(strokes), { history: 'ignore' })
  } catch (error) {
    console.warn('[dsh-image-gen] erase stroke cleanup failed:', error)
  }
}

/** Reading the page shapes subscribes the panel to newly painted strokes; the owned-id filter keeps cleanup scoped to this session. */
function visibleSessionStrokeIds(editor: Editor, session: EraseSession): TLShapeId[] {
  const owned = new Set(session.strokeIds)
  return editor.getCurrentPageShapes()
    .filter(shape => owned.has(shape.id) && shape.type === 'draw' && (shape.meta as { dshEraseFor?: unknown }).dshEraseFor === session.imageId)
    .map(shape => shape.id)
}

type EraseHistoryState = 'recording' | 'recordingPreserveRedoStack' | 'paused'
interface EraseHistoryManager {
  state: EraseHistoryState
  flushPendingDiff: () => void
}

/** Painting strokes are interaction scaffolding, not document edits; pause document history until the session ends. */
function pauseEditorHistory(editor: Editor): () => void {
  const value: unknown = Reflect.get(editor, 'history')
  if (typeof value !== 'object' || value === null) return () => {}
  const history = value as EraseHistoryManager
  if (typeof history.flushPendingDiff !== 'function') return () => {}
  history.flushPendingDiff()
  const previous = history.state
  history.state = 'paused'
  let active = true
  return () => {
    if (!active) return
    active = false
    history.state = previous
  }
}

function isReplayingHistory(editor: Editor): boolean {
  const candidate = editor as Editor & { isReplayingHistory?: () => boolean }
  return candidate.isReplayingHistory?.() === true
}

async function saveCanvasGalleryRecord(record: CanvasGallerySave): Promise<boolean> {
  try {
    return await saveGalleryItem(record)
  } catch (error) {
    console.warn('[dsh-image-gen] erase gallery save failed:', error)
    return false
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
  return new Blob([await encodeRgbaPng(image)], { type: 'image/png' })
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
  const copy = lang === 'zh' ? COPY.zh : COPY.en
  const [phase, setPhase] = useState<ErasePhase>('idle')
  const [errorMessage, setErrorMessage] = useState('')
  const [errorTitle, setErrorTitle] = useState('')
  const [runStartedAt, setRunStartedAt] = useState(0)
  const [instruction, setInstruction] = useState('')
  const sessionRef = useRef<EraseSession | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const redrawInputRef = useRef<HTMLInputElement | null>(null)
  const brushLevelRef = useRef<BrushLevel>('m')
  const gallerySaveRetryRef = useRef<CanvasGallerySave | null>(null)
  const [gallerySaveRetrying, setGallerySaveRetrying] = useState(false)
  const [, setBrushLevelVersion] = useState(0)

  const endSession = useCallback((options: { mode: 'cancel' | 'commit'; restore: boolean }): void => {
    const session = sessionRef.current
    if (!session) return
    sessionRef.current = null
    if (options.mode === 'cancel') deleteSessionStrokes(editor, session)
    session.restoreHistory()
    session.disposeTagger()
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
      strokes: session ? visibleSessionStrokeIds(editor, session) : [],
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

  const undoLastStrokeRef = useRef<() => void>(() => {})

  useEffect(() => {
    if (phase !== 'painting') return
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        event.stopPropagation()
        undoLastStrokeRef.current()
        return
      }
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
    const restoreHistory = pauseEditorHistory(editor)
    const previousTool = editor.getCurrentToolId()
    const previousStyles = { ...editor.getInstanceState().stylesForNextShape }
    const previousOpacity = editor.getInstanceState().opacityForNextShape
    const session: EraseSession = {
      imageId,
      kind,
      strokeIds: [],
      brushLevel: brushLevelRef.current,
      previousTool,
      previousStyles,
      previousOpacity,
      committing: false,
      restoreHistory,
      disposeTagger: () => {},
    }
    const disposeCreateTagger = editor.sideEffects.registerAfterCreateHandler('shape', (record, source) => {
      const active = sessionRef.current
      if (active === null || source !== 'user' || record.type !== 'draw' || isReplayingHistory(editor)) return
      const eraseFor = (record.meta as { dshEraseFor?: unknown }).dshEraseFor
      if (eraseFor !== undefined && eraseFor !== active.imageId) return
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
      if (source === 'user' && !session.committing && !isReplayingHistory(editor) && record.id === session.imageId) return false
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

  const retryGallerySave = (): void => {
    const record = gallerySaveRetryRef.current
    if (record === null || gallerySaveRetrying) return
    setGallerySaveRetrying(true)
    void saveCanvasGalleryRecord(record).then(saved => {
      setGallerySaveRetrying(false)
      if (!saved) return
      gallerySaveRetryRef.current = null
      setPhase('idle')
    })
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
  undoLastStrokeRef.current = undoLastStroke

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
        const sourceAssetId = shape.props.assetId
        const asset = editor.getAsset(sourceAssetId)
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
        let parsedPayload: unknown = null
        try {
          parsedPayload = JSON.parse(raw.trim())
        } catch {
          parsedPayload = null
        }
        const payload = parseStudioGeneratePayload(parsedPayload)
        if (!response.ok || payload === null || !('attachment' in payload)) {
          throw new Error(payload !== null && 'error' in payload ? payload.error : copy.requestFailed)
        }

        const resultBlob = await waitWithAbort(fetchAttachmentBlob(payload.attachment), signal)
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
        const composited = await rgbaToPngBlob({ width, height, data: compositeMasked(original, corrected, blendAlpha(mask, radii)) })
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
        const uploadPayload = parseCanvasUploadPayload(await uploaded.json())
        if (uploadPayload === null) throw new Error(copy.requestFailed)
        const attachment = uploadPayload.attachment
        signal.throwIfAborted()

        const galleryId = `${session.kind}-${Date.now()}-${randomSuffix()}`
        const shapeMeta = shape.meta as { attachmentId?: unknown; prompt?: unknown }
        const sourceAttachmentId = shapeMeta.attachmentId
        const galleryPrompt = typeof shapeMeta.prompt === 'string' && shapeMeta.prompt.trim().length > 0
          ? shapeMeta.prompt
          : session.kind === 'redraw'
            ? copy.redrawGalleryPrompt(trimmedInstruction)
            : copy.galleryPrompt

        const assetId = `asset:ig-${galleryId.replace(/[^A-Za-z0-9_-]/g, '_')}` as TLAssetId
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
        session.restoreHistory()
        let commitError: string | null = null
        let replacementId: TLShapeId | undefined
        session.committing = true
        try {
          editor.run(() => {
            const liveRecord = editor.getShape(session.imageId)
            const liveShape = liveRecord?.type === 'image' ? liveRecord : undefined
            const blocker = canvasCommitBlocker(liveShape, sourceAssetId)
            if (blocker !== null || liveShape === undefined) {
              commitError = blocker === 'locked' ? copy.imageLocked : copy.imageChanged
              return
            }
            const replacement = canvasEditedImageShape({
              shape: liveShape,
              galleryId,
              assetId,
              attachmentId: String(attachment.attachmentId),
              name: attachment.name ?? galleryId,
            })
            replacementId = replacement.id
            editor.createAssets([newAsset])
            editor.deleteShape(liveShape.id)
            editor.createShape(replacement)
            editor.select(replacement.id)
          })
        } catch (error) {
          session.restoreHistory = pauseEditorHistory(editor)
          throw error
        } finally {
          session.committing = false
        }
        if (commitError === null) {
          const committedShape = replacementId === undefined ? undefined : editor.getShape(replacementId)
          if (editor.getShape(session.imageId) !== undefined || committedShape?.type !== 'image' || committedShape.props.assetId !== assetId) {
            commitError = copy.imageChanged
          }
        }
        if (commitError !== null) {
          session.restoreHistory = pauseEditorHistory(editor)
          throw new Error(commitError)
        }
        const committedStrokeIds = existingSessionStrokeIds(editor, session)
        if (committedStrokeIds.length > 0) {
          editor.run(() => editor.deleteShapes(committedStrokeIds), { history: 'ignore' })
        }
        endSession({ mode: 'commit', restore: true })
        setInstruction('')
        setErrorMessage('')
        setErrorTitle('')
        setPhase('idle')
        const galleryRecord: CanvasGallerySave = {
          id: galleryId,
          attachment,
          prompt: galleryPrompt,
          provider: built.request.provider,
          ...(built.request.channel === undefined ? {} : { channel: built.request.channel }),
          model: built.request.model,
          createdAt: Date.now(),
          ...(typeof sourceAttachmentId === 'string' && sourceAttachmentId.length > 0 ? { sourceAttachmentIds: [sourceAttachmentId] } : {}),
          ...(target.workspaceId === undefined ? {} : { workspaceId: target.workspaceId }),
          ...(target.workspacePath === undefined ? {} : { workspacePath: target.workspacePath }),
        }
        if (!(await saveCanvasGalleryRecord(galleryRecord))) {
          gallerySaveRetryRef.current = galleryRecord
          setPhase('save-error')
        }
      } catch (error) {
        if (controller.signal.aborted || isAbortError(error)) {
          if (sessionRef.current === session && abortRef.current === controller) setPhase('painting')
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
  const panelHeight = phase === 'error' || phase === 'save-error' ? 48 : redrawPainting ? 61 : 40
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
      {(phase === 'painting' || phase === 'error' || phase === 'save-error') && (
        <div
          className={`dsh-ig-canvas-erase-panel${redrawPainting ? ' is-redraw' : ''}${phase === 'error' || phase === 'save-error' ? ' is-error' : ''}`}
          style={{ left: dockedPanelLeft, top: dockedPanelTop }}
          onPointerDown={stopPanelPointerDown}
        >
          {phase === 'save-error' ? (
            <>
              <span className="dsh-ig-canvas-erase-error" title={copy.gallerySaveFailed}>{copy.gallerySaveFailed}</span>
              <button type="button" disabled={gallerySaveRetrying} onClick={retryGallerySave}>{copy.retrySave}</button>
              <button type="button" onClick={() => { gallerySaveRetryRef.current = null; setPhase('idle') }}>{copy.close}</button>
            </>
          ) : phase === 'error' ? (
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
