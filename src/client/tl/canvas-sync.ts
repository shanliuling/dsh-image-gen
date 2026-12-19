/**
 * Live canvas-state sync from one tldraw surface to the host mirror.
 *
 * The conversation agent runs in the host process and cannot see the browser
 * canvas, so this module is the canvas's voice: it watches the editor store,
 * summarizes the page (shape inventory + selection) and pushes a compact
 * snapshot to the canvas-state route. When the selection settles, it also
 * exports a fallback PNG screenshot (persistent images may come from a
 * different conversation), which the host
 * turns into a durable attachment (view_canvas / edit_image
 * source=canvas_selection read exactly that).
 *
 * Pushes are fire-and-forget: failures warn in the console and the next
 * change retries. Duplicate snapshots (e.g. camera pans that change nothing
 * in the summary) never hit the network.
 */
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type { Editor, TLShape } from 'tldraw'
import { CANVAS_MAX_NODES, CANVAS_MAX_PROMPT_CHARS, CANVAS_MAX_SELECTION_ITEMS, CANVAS_MAX_SELECTION_KINDS, CANVAS_STATE_ROUTE, type CanvasNodeKind, type CanvasNodeSummary, type CanvasStatePush } from '../../shared.js'
import { exportSelectionPreview, readCanvasImageLimit, syncCanvasOriginal, type CanvasOriginalCacheEntry } from './canvas-selection.js'

/** Debounce for ordinary document/session changes. */
const STATE_DEBOUNCE_MS = 600
/** Extra settle time before an expensive selection screenshot export. */
const SELECTION_EXPORT_DELAY_MS = 1200
/** How often the browser asks the host whether this instance is still mirrored. */
export const CANVAS_SYNC_HEARTBEAT_MS = 15_000
const MAX_TEXT_CHARS = 96

/** Map a tldraw shape type onto the coarse model-facing node kind. */
function kindOf(shapeType: string): CanvasNodeKind {
  switch (shapeType) {
    case 'image': return 'image'
    case 'video': return 'video'
    case 'draw':
    case 'highlight': return 'draw'
    case 'text': return 'text'
    case 'note': return 'note'
    case 'geo': return 'geo'
    case 'arrow':
    case 'line': return 'arrow'
    case 'frame': return 'frame'
    default: return 'other'
  }
}

/** Flatten a ProseMirror-style rich text node into a plain text preview. */
function richTextPreview(value: unknown): string | undefined {
  if (typeof value === 'string') return value
  if (value === null || typeof value !== 'object') return undefined
  const parts: string[] = []
  const visit = (node: unknown): void => {
    if (node === null || typeof node !== 'object') return
    const record = node as Record<string, unknown>
    if (typeof record.text === 'string') parts.push(record.text)
    if (Array.isArray(record.content)) for (const child of record.content) visit(child)
  }
  visit(value)
  return parts.length === 0 ? undefined : parts.join(' ')
}

function previewOf(text: string | undefined): string | undefined {
  if (text === undefined) return undefined
  const collapsed = text.replace(/\s+/g, ' ').trim()
  return collapsed.length === 0 ? undefined : collapsed.slice(0, MAX_TEXT_CHARS)
}

/**
 * Summarize one shape for the model. Used both for the page inventory and for
 * the selection identity list, so a selected node reads exactly like its
 * canvas node twin (same name, attachment id, dimensions).
 */
function describeShape(editor: Editor, shape: TLShape): CanvasNodeSummary {
  const node: CanvasNodeSummary = { kind: kindOf(shape.type) }
  if (shape.type === 'image' || shape.type === 'video') {
    const meta = shape.meta
    if (shape.type === 'video') {
      if (typeof meta?.videoId === 'string' && meta.videoId) node.videoId = meta.videoId
      if (typeof meta?.filmId === 'string' && meta.filmId) node.filmId = meta.filmId
      if (typeof meta?.seconds === 'number' && Number.isFinite(meta.seconds)) node.seconds = meta.seconds
      if (typeof meta?.shotIndex === 'number' && Number.isInteger(meta.shotIndex)) node.shotIndex = meta.shotIndex
      if (typeof meta?.shotCount === 'number' && Number.isInteger(meta.shotCount)) node.shotCount = meta.shotCount
    } else {
      if (typeof meta?.galleryId === 'string' && meta.galleryId) node.galleryId = meta.galleryId
      if (typeof meta?.attachmentId === 'string' && meta.attachmentId) node.attachmentId = meta.attachmentId
    }
    // Generation provenance written at landing time: lets the model reproduce
    // or precisely vary this image instead of guessing from pixels. Prompt is
    // truncated at landing; slice again defensively so a stale untruncated
    // shape (hot reload during dev) cannot bloat the digest.
    if (typeof meta?.prompt === 'string' && meta.prompt.trim().length > 0) {
      node.prompt = meta.prompt.replace(/\s+/g, ' ').trim().slice(0, CANVAS_MAX_PROMPT_CHARS)
    }
    if (typeof meta?.provider === 'string' && meta.provider.length > 0) node.provider = meta.provider
    if (typeof meta?.model === 'string' && meta.model.length > 0) node.model = meta.model
    const asset = shape.props.assetId === null ? undefined : editor.getAsset(shape.props.assetId)
    const assetName = typeof meta?.name === 'string' && meta.name.length > 0
      ? meta.name : asset !== undefined && asset.type === shape.type ? asset.props.name : undefined
    if (typeof assetName === 'string' && assetName.length > 0) node.name = assetName.slice(0, 128)
    if (asset !== undefined && asset.type === shape.type) {
      node.width = Math.round(asset.props.w)
      node.height = Math.round(asset.props.h)
    } else {
      node.width = Math.round(shape.props.w)
      node.height = Math.round(shape.props.h)
    }
  } else if (shape.type === 'text' || shape.type === 'note') {
    const preview = previewOf(richTextPreview(shape.props.richText))
    if (preview !== undefined) node.text = preview
    // TLTextShapeProps has no `h`: tldraw auto-sizes text height from content.
    if (shape.type === 'text') node.width = Math.round(shape.props.w)
  } else if (shape.type === 'geo') {
    node.name = String(shape.props.geo)
    const preview = previewOf(richTextPreview(shape.props.richText))
    if (preview !== undefined) node.text = preview
    node.width = Math.round(shape.props.w)
    node.height = Math.round(shape.props.h)
  }
  return node
}

interface CanvasSummary {
  nodeCount: number
  nodes: CanvasNodeSummary[]
  selectionCount: number
  selectionKinds: CanvasNodeKind[]
  /** Identity list of the selected shapes, capped at the selection-items limit. */
  selectionItems: CanvasNodeSummary[]
  /** Stable key over the summarized state; unchanged key = no HTTP push. */
  stateKey: string
  /** Stable key over just the selection; a change re-arms the screenshot export. */
  selectionKey: string
}

function summarize(editor: Editor): CanvasSummary {
  const shapes = editor.getCurrentPageShapes()
  const nodes: CanvasNodeSummary[] = []
  for (const shape of shapes.slice(0, CANVAS_MAX_NODES)) {
    nodes.push(describeShape(editor, shape))
  }

  const selected = editor.getSelectedShapes()
  const selectionKinds = [...new Set(selected.map(shape => kindOf(shape.type)))].slice(0, CANVAS_MAX_SELECTION_KINDS)
  const selectionItems = selected.slice(0, CANVAS_MAX_SELECTION_ITEMS).map(shape => describeShape(editor, shape))
  const selectionKey = selectionKeyOf(editor)
  return {
    nodeCount: shapes.length,
    nodes,
    selectionCount: selected.length,
    selectionKinds,
    selectionItems,
    // selectionItems must join the key: a selected shape beyond the
    // CANVAS_MAX_NODES truncation leaves no trace in `nodes`, so editing its
    // content would otherwise change nothing here and the push never fires.
    stateKey: JSON.stringify([shapes.length, nodes, selectionKinds, selected.length, selectionItems, selectionKey]),
    selectionKey,
  }
}

/**
 * Selection identity key: sorted shape ids joined with '|', 'none' when the
 * selection is empty. Both the hot listener path and `summarize()` call this
 * one function, so the two can never disagree on "did the selection change".
 */
function selectionKeyOf(editor: Editor): string {
  const ids = editor.getSelectedShapeIds().map(String).sort().join('|')
  return ids.length === 0 ? 'none' : ids
}

/**
 * Start mirroring one editor into the host canvas-state route.
 * Returns a disposer that stops listening and marks the instance offline.
 */
export interface CanvasSyncStatus {
  phase: 'idle' | 'preparing' | 'ready' | 'error'
  count: number
  error?: string
}

export type CanvasSyncHandle = (() => void) & {
  retry(): void
  resolveImage(shape: TLShape, signal: AbortSignal): Promise<ImageAttachmentRef>
}

export function startCanvasSync(editor: Editor, onStatus: (status: CanvasSyncStatus) => void = () => {}): CanvasSyncHandle {
  // A fresh sync instance (including after clear) must not reuse sequence ids.
  const clientInstance = `${String(editor.id).slice(0, 36)}-${Math.random().toString(36).slice(2, 10)}`
  let disposed = false
  let stateTimer: ReturnType<typeof setTimeout> | undefined
  let exportTimer: ReturnType<typeof setTimeout> | undefined
  let lastPushKey = ''
  let lastSelectionKey = selectionKeyOf(editor)
  let revision = 0
  let sequence = 0
  let imageLimit: number | undefined
  let inFlight = new AbortController()
  let exporting = false
  let exportAgain = false
  let activePushes = 0
  let heartbeatInFlight = false
  let prepared: Pick<CanvasStatePush, 'selectionImage' | 'selectionError' | 'selectionStatus'> = {}
  const originalCache = new Map<string, CanvasOriginalCacheEntry>()
  let preparedItems: CanvasNodeSummary[] | undefined

  const stopListening = editor.store.listen(event => {
    if (disposed) return
    const key = selectionKeyOf(editor)
    // Camera/hover changes need no export; edits to shapes/assets do, even
    // when the selected ids stay the same (drawing, cropping, moving, undo).
    const changes = event.changes
    const documentChanged = [...Object.values(changes.added), ...Object.values(changes.removed), ...Object.values(changes.updated).map(pair => pair[1])]
      .some(record => record.typeName === 'shape' || record.typeName === 'asset' || record.typeName === 'page')
    if (key !== lastSelectionKey || documentChanged) {
      lastSelectionKey = key
      invalidate()
    }
    if (stateTimer === undefined) {
      stateTimer = setTimeout(() => {
        stateTimer = undefined
        void pushState()
      }, STATE_DEBOUNCE_MS)
    }
  }, { source: 'all', scope: 'all' })

  function invalidate(): void {
    revision++
    inFlight.abort()
    inFlight = new AbortController()
    prepared = {}
    preparedItems = undefined
    const count = editor.getSelectedShapeIds().length
    onStatus({ phase: count > 0 ? 'preparing' : 'idle', count })
    if (exportTimer !== undefined) clearTimeout(exportTimer)
    if (count > 0) exportTimer = setTimeout(() => { exportTimer = undefined; void prepare() }, SELECTION_EXPORT_DELAY_MS)
  }

  async function pushStateInner(force = false): Promise<void> {
    if (disposed) return
    const currentRevision = revision
    const summary = summarize(editor)
    const key = `${revision}:${summary.stateKey}`
    if (!force && key === lastPushKey) return
    const payload: CanvasStatePush = {
      clientInstance,
      connected: true,
      nodeCount: summary.nodeCount,
      nodes: summary.nodes,
      selection: { count: summary.selectionCount, kinds: summary.selectionKinds, items: preparedItems ?? summary.selectionItems },
      selectionRevision: String(revision),
      ...(summary.selectionCount > 0 ? { selectionStatus: 'preparing' as const } : {}),
      ...prepared,
      sequence: ++sequence,
      updatedAt: Date.now(),
    }
    const requestSequence = sequence
    try {
      const response = await fetch(CANVAS_STATE_ROUTE, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.any([inFlight.signal, AbortSignal.timeout(30_000)]),
      })
      if (!response.ok) throw new Error(`state-sync-failed (${response.status})`)
      if (disposed || revision !== currentRevision || sequence !== requestSequence) return
      lastPushKey = key
      onStatus({ phase: payload.selectionStatus ?? 'idle', count: summary.selectionCount, ...(payload.selectionError ? { error: payload.selectionError } : {}) })
    } catch (error) {
      if (disposed || revision !== currentRevision || sequence !== requestSequence) return
      lastPushKey = ''
      onStatus({ phase: 'error', count: summary.selectionCount, error: error instanceof Error ? error.message : 'state-sync-failed' })
    }
  }

  async function pushState(force = false): Promise<void> {
    activePushes++
    try {
      await pushStateInner(force)
    } finally {
      activePushes--
    }
  }

  function resync(): void {
    invalidate()
    void pushState(true)
  }

  async function heartbeat(): Promise<void> {
    if (disposed || heartbeatInFlight || activePushes > 0 || exporting) return
    heartbeatInFlight = true
    try {
      const response = await fetch(`${CANVAS_STATE_ROUTE}?clientInstance=${encodeURIComponent(clientInstance)}`, {
        credentials: 'same-origin',
        signal: AbortSignal.timeout(10_000),
      })
      if (disposed || !response.ok) return
      const body: unknown = await response.json().catch(() => undefined)
      if (!disposed && typeof body === 'object' && body !== null && 'known' in body && body.known === false) resync()
    } catch {
      // Heartbeats are best-effort; the next timer or focus event retries.
    } finally {
      heartbeatInFlight = false
    }
  }

  async function prepare(): Promise<void> {
    if (disposed) return
    if (exporting) { exportAgain = true; return }
    exporting = true
    const currentRevision = revision
    const signal = AbortSignal.any([inFlight.signal, AbortSignal.timeout(30_000)])
    const shapes = editor.getSelectedShapes()
    const items = shapes.slice(0, CANVAS_MAX_SELECTION_ITEMS).map(shape => describeShape(editor, shape))
    let selectionImage: string | undefined
    let failure: string | undefined
    try {
      imageLimit ??= await readCanvasImageLimit(signal)
      try {
        selectionImage = await exportSelectionPreview(editor, shapes, imageLimit, signal)
      } catch (error) {
        signal.throwIfAborted()
        failure = error instanceof Error ? error.message : 'preview-export-failed'
      }
      if (shapes.length > CANVAS_MAX_SELECTION_ITEMS && shapes.some(shape => shape.type === 'image')) throw new Error('too-many-selected-shapes')
      // Sequential uploads bound peak memory; each cached asset is reused on
      // re-selection. No dependency on the currently open conversation.
      for (const [index, shape] of shapes.entries()) {
        signal.throwIfAborted()
        if (shape.type !== 'image') continue
        const item = items[index]
        if (item === undefined) continue
        const attachment = await syncCanvasOriginal(editor, shape, imageLimit, signal, originalCache)
        item.attachment = attachment
        item.attachmentId = attachment.attachmentId
      }
    } catch (error) {
      failure = error instanceof Error ? error.message : 'selection-sync-failed'
    } finally {
      exporting = false
    }
    if (!disposed && revision === currentRevision) {
      preparedItems = items
      prepared = {
        selectionStatus: failure === undefined ? 'ready' : 'error',
        ...(failure === undefined ? {} : { selectionError: failure.slice(0, 300) }),
        ...(selectionImage === undefined ? {} : { selectionImage }),
      }
      await pushState(true)
    }
    if (exportAgain && !disposed) { exportAgain = false; void prepare() }
  }

  invalidate()
  stateTimer = setTimeout(() => { stateTimer = undefined; void pushState() }, STATE_DEBOUNCE_MS)
  const heartbeatTimer = setInterval(() => { void heartbeat() }, CANVAS_SYNC_HEARTBEAT_MS)
  const visibilityTarget = typeof document === 'undefined' ? undefined : document
  const focusTarget = typeof window === 'undefined' ? undefined : window
  const onVisibilityChange = (): void => {
    if (visibilityTarget?.visibilityState === 'visible') void heartbeat()
  }
  const onFocus = (): void => { void heartbeat() }
  visibilityTarget?.addEventListener('visibilitychange', onVisibilityChange)
  focusTarget?.addEventListener('focus', onFocus)

  const stop = (): void => {
    if (disposed) return
    disposed = true
    if (stateTimer !== undefined) clearTimeout(stateTimer)
    if (exportTimer !== undefined) clearTimeout(exportTimer)
    clearInterval(heartbeatTimer)
    visibilityTarget?.removeEventListener('visibilitychange', onVisibilityChange)
    focusTarget?.removeEventListener('focus', onFocus)
    stopListening()
    inFlight.abort()
    originalCache.clear()
    // Best-effort offline marker; keepalive lets it survive the unload path.
    void fetch(CANVAS_STATE_ROUTE, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({ clientInstance, connected: false, nodeCount: 0, sequence: ++sequence, updatedAt: Date.now() }),
    }).catch(() => {})
  }
  return Object.assign(stop, {
    retry: resync,
    async resolveImage(shape: TLShape, signal: AbortSignal) {
      imageLimit ??= await readCanvasImageLimit(signal)
      return syncCanvasOriginal(editor, shape, imageLimit, signal, originalCache)
    },
  })
}
