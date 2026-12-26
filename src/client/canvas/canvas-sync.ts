/**
 * Live canvas-state sync from one React Flow surface to the host mirror.
 * Preserves the exact `CanvasStatePush` HTTP contract consumed by
 * `canvas-state-route.ts`, `canvas-state.ts`, and `canvas-tools.ts`.
 */
import {
  CANVAS_MAX_NODES,
  CANVAS_MAX_PROMPT_CHARS,
  CANVAS_MAX_SELECTION_ITEMS,
  CANVAS_MAX_SELECTION_KINDS,
  CANVAS_STATE_ROUTE,
  type CanvasNodeKind,
  type CanvasNodeSummary,
  type CanvasStatePush,
} from '../../shared.js'
import {
  exportSelectionPreview,
  readCanvasImageLimit,
  syncCanvasOriginal,
  type CanvasOriginalCacheEntry,
} from './canvas-export.js'
import type { CanvasNode } from './canvas-types.js'

const STATE_DEBOUNCE_MS = 600
const SELECTION_EXPORT_DELAY_MS = 1200
export const CANVAS_SYNC_HEARTBEAT_MS = 15_000
const MAX_TEXT_CHARS = 96

export interface CanvasSyncStatus {
  phase: 'idle' | 'preparing' | 'ready' | 'error'
  count: number
  error?: string
}

export interface CanvasSyncSource {
  readonly id: string
  getNodes(): readonly CanvasNode[]
  getSelectedNodes(): readonly CanvasNode[]
  subscribe(listener: () => void): () => void
}

export type CanvasSyncHandle = (() => void) & { retry(): void }

function kindOf(node: CanvasNode): CanvasNodeKind {
  switch (node.type) {
    case 'image': return 'image'
    case 'draw': return 'draw'
    case 'note':
    case 'prompt':
      return 'note'
    case 'geo': return 'geo'
    default: return 'other'
  }
}

function previewOf(text: string | undefined): string | undefined {
  if (text === undefined) return undefined
  const collapsed = text.replace(/\s+/g, ' ').trim()
  return collapsed.length === 0 ? undefined : collapsed.slice(0, MAX_TEXT_CHARS)
}

function describeNode(node: CanvasNode): CanvasNodeSummary {
  const summary: CanvasNodeSummary = { kind: kindOf(node) }
  if (node.type === 'image') {
    if (node.data.galleryId) summary.galleryId = node.data.galleryId
    const attachmentId = node.data.attachmentId ?? node.data.attachment?.attachmentId
    if (attachmentId) summary.attachmentId = attachmentId
    if (node.data.prompt) {
      summary.prompt = node.data.prompt.replace(/\s+/g, ' ').trim().slice(0, CANVAS_MAX_PROMPT_CHARS)
    }
    if (node.data.provider) summary.provider = node.data.provider
    if (node.data.model) summary.model = node.data.model
    if (node.data.name) summary.name = node.data.name.slice(0, 128)
    summary.width = Math.round(node.data.naturalWidth > 0 ? node.data.naturalWidth : node.width ?? 0)
    summary.height = Math.round(node.data.naturalHeight > 0 ? node.data.naturalHeight : node.height ?? 0)
  } else if (node.type === 'note') {
    const preview = previewOf(node.data.text)
    if (preview !== undefined) summary.text = preview
  } else if (node.type === 'prompt') {
    if (node.data.title) summary.name = node.data.title.slice(0, 128)
    const preview = previewOf(node.data.prompt)
    if (preview !== undefined) summary.text = preview
  } else if (node.type === 'video') {
    if (node.data.title) summary.name = node.data.title.slice(0, 128)
    if (node.data.prompt) {
      summary.prompt = node.data.prompt.replace(/\s+/g, ' ').trim().slice(0, CANVAS_MAX_PROMPT_CHARS)
    }
    if (node.data.model) summary.model = node.data.model
    const w = node.data.asset?.width ?? node.width ?? 0
    const h = node.data.asset?.height ?? node.height ?? 0
    if (w > 0) summary.width = Math.round(w)
    if (h > 0) summary.height = Math.round(h)
  } else if (node.type === 'geo') {
    summary.name = node.data.shape
    const preview = previewOf(node.data.label)
    if (preview !== undefined) summary.text = preview
    if (typeof node.width === 'number') summary.width = Math.round(node.width)
    if (typeof node.height === 'number') summary.height = Math.round(node.height)
  }
  return summary
}

function selectionKeyOf(selected: readonly CanvasNode[]): string {
  if (selected.length === 0) return 'none'
  return selected.map(node => node.id).sort().join('|')
}

/**
 * 生成选中节点的几何与视觉内容指纹，用于驱动选区预览截图缓存失效。
 * 原因：`describeNode` 只包含给模型看的文本摘要，不含坐标/尺寸/笔画变化；
 * 拖动排版或继续涂鸦后必须重新导出 `selectionImage`。
 */
function selectionGeometryKeyOf(selected: readonly CanvasNode[]): string {
  if (selected.length === 0) return ''
  const sorted = [...selected].sort((a, b) => a.id.localeCompare(b.id))
  return JSON.stringify(sorted.map(node => {
    const w = Math.round(node.measured?.width ?? node.width ?? 0)
    const h = Math.round(node.measured?.height ?? node.height ?? 0)
    const base = [node.id, node.type, Math.round(node.position.x), Math.round(node.position.y), w, h]
    if (node.type === 'image') {
      const srcKey = node.data.attachment?.attachmentId ?? node.data.attachmentId ?? node.data.src.slice(0, 64)
      return [...base, srcKey, node.data.src.length]
    }
    if (node.type === 'draw') {
      return [...base, node.data.strokes.map(s => [s.id, s.color, s.size, s.points.length])]
    }
    if (node.type === 'note') {
      return [...base, node.data.text, node.data.bgColor ?? '']
    }
    if (node.type === 'prompt') {
      const imgKey = node.data.attachmentId ?? node.data.attachment?.attachmentId ?? node.data.imageSrc?.slice(0, 32) ?? ''
      return [...base, node.data.title, node.data.prompt, imgKey]
    }
    if (node.type === 'video') {
      return [...base, node.data.status, node.data.asset?.id ?? '', node.data.prompt, node.data.stale === true]
    }
    return [...base, node.data.shape, node.data.color, node.data.strokeWidth, node.data.label ?? '']
  }))
}

interface CanvasSummary {
  nodeCount: number
  nodes: CanvasNodeSummary[]
  selectionCount: number
  selectionKinds: CanvasNodeKind[]
  selectionItems: CanvasNodeSummary[]
  stateKey: string
  selectionKey: string
}

function summarize(source: CanvasSyncSource): CanvasSummary {
  const allNodes = source.getNodes()
  const nodes = allNodes.slice(0, CANVAS_MAX_NODES).map(describeNode)
  const selected = source.getSelectedNodes()
  const selectionKinds = [...new Set(selected.map(kindOf))].slice(0, CANVAS_MAX_SELECTION_KINDS)
  const selectionItems = selected.slice(0, CANVAS_MAX_SELECTION_ITEMS).map(describeNode)
  const selectionKey = selectionKeyOf(selected)
  const selectionGeometryKey = selectionGeometryKeyOf(selected)
  return {
    nodeCount: allNodes.length,
    nodes,
    selectionCount: selected.length,
    selectionKinds,
    selectionItems,
    stateKey: JSON.stringify([allNodes.length, nodes, selectionKinds, selected.length, selectionItems, selectionKey, selectionGeometryKey]),
    selectionKey,
  }
}

export function startCanvasSync(
  source: CanvasSyncSource,
  onStatus: (status: CanvasSyncStatus) => void = () => {},
): CanvasSyncHandle {
  const clientInstance = `${source.id.slice(0, 36)}-${Math.random().toString(36).slice(2, 10)}`
  let disposed = false
  let stateTimer: ReturnType<typeof setTimeout> | undefined
  let exportTimer: ReturnType<typeof setTimeout> | undefined
  let lastPushKey = ''
  let lastDocKey = ''
  let revision = 0
  let sequence = 0
  let imageLimit: number | undefined
  let inFlight = new AbortController()
  let exporting = false
  let exportAgain = false
  let activePushes = 0
  let heartbeatInFlight = false
  let prepared: Pick<CanvasStatePush, 'selectionImage' | 'selectionError' | 'selectionStatus'> = {}
  let preparedItems: CanvasNodeSummary[] | undefined
  const originalCache = new Map<string, CanvasOriginalCacheEntry>()

  const docKeyOf = (): string => summarize(source).stateKey
  lastDocKey = docKeyOf()

  const stopListening = source.subscribe(() => {
    if (disposed) return
    const nextKey = docKeyOf()
    if (nextKey !== lastDocKey) {
      lastDocKey = nextKey
      invalidate()
    }
    if (stateTimer === undefined) {
      stateTimer = setTimeout(() => {
        stateTimer = undefined
        void pushState()
      }, STATE_DEBOUNCE_MS)
    }
  })

  function invalidate(): void {
    revision += 1
    inFlight.abort()
    inFlight = new AbortController()
    prepared = {}
    preparedItems = undefined
    const count = source.getSelectedNodes().length
    onStatus({ phase: count > 0 ? 'preparing' : 'idle', count })
    if (exportTimer !== undefined) clearTimeout(exportTimer)
    if (count > 0) {
      exportTimer = setTimeout(() => {
        exportTimer = undefined
        void prepare()
      }, SELECTION_EXPORT_DELAY_MS)
    }
  }

  async function pushStateInner(force = false): Promise<void> {
    if (disposed) return
    const currentRevision = revision
    const summary = summarize(source)
    const key = `${revision}:${summary.stateKey}`
    if (!force && key === lastPushKey) return
    const payload: CanvasStatePush = {
      clientInstance,
      connected: true,
      nodeCount: summary.nodeCount,
      nodes: summary.nodes,
      selection: {
        count: summary.selectionCount,
        kinds: summary.selectionKinds,
        items: preparedItems ?? summary.selectionItems,
      },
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
      onStatus({
        phase: payload.selectionStatus ?? 'idle',
        count: summary.selectionCount,
        ...(payload.selectionError ? { error: payload.selectionError } : {}),
      })
    } catch (error) {
      if (disposed || revision !== currentRevision || sequence !== requestSequence) return
      lastPushKey = ''
      if (summary.selectionCount > 0 && error instanceof Error && error.name !== 'AbortError') {
        onStatus({ phase: 'error', count: summary.selectionCount, error: error.message })
      }
    }
  }

  async function pushState(force = false): Promise<void> {
    activePushes += 1
    try {
      await pushStateInner(force)
    } finally {
      activePushes -= 1
    }
  }

  async function checkHeartbeat(): Promise<void> {
    if (disposed || heartbeatInFlight || activePushes > 0 || stateTimer !== undefined) return
    heartbeatInFlight = true
    try {
      const query = new URLSearchParams({ clientInstance }).toString()
      const response = await fetch(`${CANVAS_STATE_ROUTE}?${query}`, {
        credentials: 'same-origin',
        cache: 'no-store',
        signal: AbortSignal.timeout(5_000),
      })
      if (!response.ok || disposed) return
      const body = await response.json() as { known?: unknown }
      if (body.known === false && !disposed) {
        lastPushKey = ''
        await pushState(true)
      }
    } catch {
      /* Next heartbeat retries. */
    } finally {
      heartbeatInFlight = false
    }
  }

  async function prepare(): Promise<void> {
    if (disposed) return
    if (exporting) {
      exportAgain = true
      return
    }
    exporting = true
    try {
      const currentRevision = revision
      const signal = AbortSignal.any([inFlight.signal, AbortSignal.timeout(30_000)])
      const selected = source.getSelectedNodes()
      if (selected.length === 0) return
      if (selected.length > CANVAS_MAX_SELECTION_ITEMS) throw new Error('too-many-selected')
      const maxBytes = imageLimit ?? await readCanvasImageLimit(signal)
      imageLimit = maxBytes
      const items: CanvasNodeSummary[] = []
      for (const node of selected) {
        signal.throwIfAborted()
        const summary = describeNode(node)
        if (node.type === 'image') {
          summary.attachment = await syncCanvasOriginal(node, maxBytes, signal, originalCache)
          summary.attachmentId = summary.attachment.attachmentId
        }
        items.push(summary)
      }
      const selectionImage = await exportSelectionPreview(selected, maxBytes, signal)
      if (disposed || revision !== currentRevision) return
      preparedItems = items
      prepared = {
        selectionStatus: 'ready',
        selectionImage,
      }
      lastPushKey = ''
      await pushState(true)
    } catch (error) {
      if (disposed || (error instanceof Error && error.name === 'AbortError')) return
      const message = error instanceof Error ? error.message : 'selection-sync-failed'
      preparedItems = undefined
      prepared = { selectionStatus: 'error', selectionError: message }
      lastPushKey = ''
      await pushState(true)
    } finally {
      exporting = false
      if (exportAgain && !disposed) {
        exportAgain = false
        void prepare()
      }
    }
  }

  // Initial sync & periodic heartbeat.
  const initialSelected = source.getSelectedNodes().length
  if (initialSelected > 0) {
    onStatus({ phase: 'preparing', count: initialSelected })
    exportTimer = setTimeout(() => {
      exportTimer = undefined
      void prepare()
    }, SELECTION_EXPORT_DELAY_MS)
  }
  void pushState(true)

  const heartbeatTimer = setInterval(() => {
    void checkHeartbeat()
  }, CANVAS_SYNC_HEARTBEAT_MS)

  const onVisibilityChange = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      void checkHeartbeat()
    }
  }
  const onFocus = (): void => { void checkHeartbeat() }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibilityChange)
  if (typeof window !== 'undefined') window.addEventListener('focus', onFocus)

  const stop = (() => {
    if (disposed) return
    disposed = true
    stopListening()
    if (stateTimer !== undefined) clearTimeout(stateTimer)
    if (exportTimer !== undefined) clearTimeout(exportTimer)
    clearInterval(heartbeatTimer)
    inFlight.abort()
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibilityChange)
    if (typeof window !== 'undefined') window.removeEventListener('focus', onFocus)
    const disconnect: CanvasStatePush = {
      clientInstance,
      connected: false,
      nodeCount: 0,
      sequence: ++sequence,
      updatedAt: Date.now(),
    }
    void fetch(CANVAS_STATE_ROUTE, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(disconnect),
      keepalive: true,
    }).catch(() => {})
  }) as CanvasSyncHandle

  stop.retry = () => {
    if (disposed) return
    invalidate()
    if (exportTimer !== undefined) {
      clearTimeout(exportTimer)
      exportTimer = undefined
    }
    void prepare()
  }

  return stop
}
