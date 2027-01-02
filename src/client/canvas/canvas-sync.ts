/**
 * Live canvas-state sync from one React Flow surface to the host mirror.
 * Preserves the exact `CanvasStatePush` HTTP contract consumed by
 * `canvas-state-route.ts`, `canvas-state.ts`, and `canvas-tools.ts`.
 */
import type { Edge } from '@xyflow/react'
import {
  CANVAS_EDGE_ROLES,
  CANVAS_MAX_EDGES,
  CANVAS_MAX_NODE_ID_CHARS,
  CANVAS_MAX_NODES,
  CANVAS_MAX_PROMPT_CHARS,
  CANVAS_MAX_SELECTION_ITEMS,
  CANVAS_MAX_SELECTION_KINDS,
  CANVAS_MUTATIONS_ROUTE,
  CANVAS_STATE_ROUTE,
  type CanvasEdgeRole,
  type CanvasEdgeSummary,
  type CanvasMutationAck,
  type CanvasMutationBatch,
  type CanvasNodeKind,
  type CanvasNodeSummary,
  type CanvasStatePush,
} from '../../shared.js'
import {
  exportSelectionPreview,
  imageNodeHasMedia,
  readCanvasImageLimit,
  syncCanvasOriginal,
  type CanvasOriginalCacheEntry,
} from './canvas-export.js'
import { getNodeSectionId } from './canvas-sections.js'
import type { CanvasNode } from './canvas-types.js'
import { sortByReadingOrder } from './canvas-video-workflow.js'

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
  getEdges?(): readonly Edge[]
  getWorkspaceId?(): string | undefined
  subscribe(listener: (acknowledgeDelivery?: boolean) => void): () => void
}

export interface CanvasSyncOptions {
  /**
   * Optional handler enabling host-to-browser mutation long-polling on the
   * same `clientInstance` identity registered in `CanvasMirror`.
   */
  onMutationBatch?: (batch: CanvasMutationBatch) => Promise<CanvasMutationAck> | CanvasMutationAck
}

export type CanvasSyncHandle = (() => void) & {
  retry(): void
  readonly clientInstance: string
}

function kindOf(node: CanvasNode): CanvasNodeKind {
  switch (node.type) {
    case 'image': return 'image'
    case 'video': return 'video'
    case 'prompt': return 'prompt'
    case 'section': return 'section'
    case 'draw': return 'draw'
    case 'note': return 'note'
    case 'text': return 'text'
    case 'geo': return 'geo'
    case 'arrow': return 'arrow'
    default: return 'other'
  }
}

function previewOf(text: string | undefined): string | undefined {
  if (text === undefined) return undefined
  const collapsed = text.replace(/\s+/g, ' ').trim()
  return collapsed.length === 0 ? undefined : collapsed.slice(0, MAX_TEXT_CHARS)
}

function describeNode(node: CanvasNode): CanvasNodeSummary {
  const summary: CanvasNodeSummary = { id: node.id.slice(0, CANVAS_MAX_NODE_ID_CHARS), kind: kindOf(node) }
  if (node.type !== 'section' && typeof node.data.sectionId === 'string' && node.data.sectionId.length > 0) {
    summary.sectionId = node.data.sectionId.slice(0, CANVAS_MAX_NODE_ID_CHARS)
  }
  if (node.type === 'section') {
    if (node.data.title) summary.name = node.data.title.slice(0, 128)
    if (typeof node.width === 'number' && Number.isFinite(node.width)) summary.width = Math.max(0, Math.round(node.width))
    if (typeof node.height === 'number' && Number.isFinite(node.height)) summary.height = Math.max(0, Math.round(node.height))
  } else if (node.type === 'image') {
    if (node.data.galleryId) summary.galleryId = node.data.galleryId.slice(0, 256)
    const attachmentId = node.data.attachmentId ?? node.data.attachment?.attachmentId
    if (attachmentId) summary.attachmentId = String(attachmentId).slice(0, 256)
    if (node.data.prompt) {
      summary.prompt = node.data.prompt.replace(/\s+/g, ' ').trim().slice(0, CANVAS_MAX_PROMPT_CHARS)
    }
    if (node.data.provider) summary.provider = node.data.provider.slice(0, 32)
    if (node.data.model) summary.model = node.data.model.slice(0, 128)
    const label = node.data.title || node.data.name
    if (label) summary.name = label.slice(0, 128)
    if (node.data.ratio) summary.ratio = node.data.ratio.slice(0, 16)
    const hasImage = imageNodeHasMedia(node)
    summary.hasImage = hasImage
    summary.status = node.data.generating?.error !== undefined || node.data.pending?.status === 'error'
      ? 'error'
      : node.data.generating !== undefined || node.data.pending?.status === 'running'
        ? 'generating'
        : hasImage ? 'ready' : 'draft'
    summary.width = Math.max(0, Math.round(node.data.naturalWidth > 0 ? node.data.naturalWidth : node.width ?? 0))
    summary.height = Math.max(0, Math.round(node.data.naturalHeight > 0 ? node.data.naturalHeight : node.height ?? 0))
  } else if (node.type === 'note' || node.type === 'text') {
    const preview = previewOf(node.data.text)
    if (preview !== undefined) summary.text = preview
  } else if (node.type === 'prompt') {
    if (node.data.title) summary.name = node.data.title.slice(0, 128)
    const preview = previewOf(node.data.prompt)
    if (preview !== undefined) summary.text = preview
    summary.hasImage = Boolean((node.data.imageSrc && node.data.imageSrc.length > 0) || node.data.attachment !== undefined)
  } else if (node.type === 'video') {
    if (node.data.title) summary.name = node.data.title.slice(0, 128)
    if (node.data.prompt) {
      summary.prompt = node.data.prompt.replace(/\s+/g, ' ').trim().slice(0, CANVAS_MAX_PROMPT_CHARS)
    }
    if (node.data.model) summary.model = node.data.model.slice(0, 128)
    summary.status = node.data.status.slice(0, 32)
    if (node.data.stale === true) summary.stale = true
    if (node.data.size) summary.ratio = node.data.size.slice(0, 16)
    if (node.data.seconds) summary.seconds = node.data.seconds.slice(0, 16)
    const w = node.data.asset?.width ?? node.width ?? 0
    const h = node.data.asset?.height ?? node.height ?? 0
    if (w > 0) summary.width = Math.round(w)
    if (h > 0) summary.height = Math.round(h)
  } else if (node.type === 'geo') {
    summary.name = node.data.shape
    const preview = previewOf(node.data.label)
    if (preview !== undefined) summary.text = preview
    if (typeof node.width === 'number' && Number.isFinite(node.width)) summary.width = Math.max(0, Math.round(node.width))
    if (typeof node.height === 'number' && Number.isFinite(node.height)) summary.height = Math.max(0, Math.round(node.height))
  }
  return summary
}

function summarizeEdge(edge: Edge): CanvasEdgeSummary {
  const rawRole = (edge.data as { role?: unknown } | undefined)?.role
  const role = typeof rawRole === 'string' && (CANVAS_EDGE_ROLES as readonly string[]).includes(rawRole)
    ? rawRole as CanvasEdgeRole
    : undefined
  return {
    id: edge.id.slice(0, 128),
    source: edge.source.slice(0, 128),
    target: edge.target.slice(0, 128),
    ...(role === undefined ? {} : { role }),
  }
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
    if (node.type === 'text') {
      return [...base, node.data.text, node.data.color ?? '', node.data.fontSize ?? 18]
    }
    if (node.type === 'prompt') {
      const imgKey = node.data.attachmentId ?? node.data.attachment?.attachmentId ?? node.data.imageSrc?.slice(0, 32) ?? ''
      return [...base, node.data.title, node.data.prompt, imgKey]
    }
    if (node.type === 'video') {
      return [...base, node.data.status, node.data.asset?.id ?? '', node.data.prompt, node.data.stale === true]
    }
    if (node.type === 'section') {
      return [...base, node.data.title, node.data.color ?? '']
    }
    if (node.type === 'arrow') {
      return [...base, Math.round(node.data.startX), Math.round(node.data.startY), Math.round(node.data.endX), Math.round(node.data.endY), node.data.color, node.data.strokeWidth]
    }
    return [...base, node.data.shape, node.data.color, node.data.strokeWidth, node.data.label ?? '']
  }))
}

const LEGACY_NODE_KINDS: ReadonlySet<CanvasNodeKind> = new Set([
  'image', 'draw', 'text', 'note', 'geo', 'arrow', 'frame', 'other',
])

function toLegacyNodeKind(kind: CanvasNodeKind): CanvasNodeKind {
  if (kind === 'section') return 'frame'
  return LEGACY_NODE_KINDS.has(kind) ? kind : 'other'
}

function toLegacyNodeSummary(node: CanvasNodeSummary): CanvasNodeSummary {
  return {
    kind: toLegacyNodeKind(node.kind),
    ...(node.galleryId === undefined ? {} : { galleryId: node.galleryId }),
    ...(node.attachmentId === undefined ? {} : { attachmentId: node.attachmentId }),
    ...(node.attachment === undefined ? {} : { attachment: node.attachment }),
    ...(node.name === undefined ? {} : { name: node.name }),
    ...(node.width === undefined ? {} : { width: node.width }),
    ...(node.height === undefined ? {} : { height: node.height }),
    ...(node.text === undefined ? {} : { text: node.text }),
    ...(node.prompt === undefined ? {} : { prompt: node.prompt }),
    ...(node.provider === undefined ? {} : { provider: node.provider }),
    ...(node.model === undefined ? {} : { model: node.model }),
  }
}

/**
 * 构建向后兼容的 `CanvasStatePush` 载荷。
 * 原因：当用户在本地重新构建前端静态资源后尚未重启 DSH Node 宿主时，旧宿主内存中的
 * `parseCanvasStatePush` 会因新增节点类型（如 `section` / `video` / `prompt`）或 `edges` 字段返回 400。
 * 自动降级重试可保证选区同步平滑可用，不向用户弹出误导性的“原图已失效”报错。
 */
function toLegacyCompatiblePush(payload: CanvasStatePush): CanvasStatePush {
  const { workspaceId: _ws, edgeCount: _ec, edges: _edges, ...rest } = payload
  return {
    ...rest,
    ...(payload.nodes === undefined ? {} : { nodes: payload.nodes.map(toLegacyNodeSummary) }),
    ...(payload.selection === undefined ? {} : {
      selection: {
        count: payload.selection.count,
        kinds: [...new Set(payload.selection.kinds.map(toLegacyNodeKind))],
        ...(payload.selection.items === undefined ? {} : { items: payload.selection.items.map(toLegacyNodeSummary) }),
      },
    }),
  }
}

function isAbortError(error: unknown): boolean {
  return (error instanceof Error && error.name === 'AbortError')
    || (typeof DOMException !== 'undefined' && error instanceof DOMException && error.name === 'AbortError')
}

interface CanvasSummary {
  workspaceId?: string
  nodeCount: number
  nodes: CanvasNodeSummary[]
  edgeCount: number
  edges: CanvasEdgeSummary[]
  selectionCount: number
  selectionKinds: CanvasNodeKind[]
  selectionItems: CanvasNodeSummary[]
  stateKey: string
  selectionKey: string
}

/**
 * 展开选区以支持“点选分区直接审片”。
 * 原因：用户点击 Section 外框时 React Flow 仅选中外框节点本身；若不展开成员，
 * 同步给 Agent 的 selection.items 和截图里只有空虚线框，Agent 看不到分区内的首帧与视频。
 */
export function expandSelectionForSync(
  allNodes: readonly CanvasNode[],
  selectedNodes: readonly CanvasNode[],
): CanvasNode[] {
  if (selectedNodes.length === 0) return []
  const selectedSectionIds = new Set<string>()
  for (const node of selectedNodes) {
    if (node.type === 'section') selectedSectionIds.add(node.id)
  }
  if (selectedSectionIds.size === 0) return [...selectedNodes]

  const seen = new Set<string>()
  const members: CanvasNode[] = []
  const sections: CanvasNode[] = []
  for (const node of selectedNodes) {
    if (seen.has(node.id)) continue
    seen.add(node.id)
    if (node.type === 'section') sections.push(node)
    else members.push(node)
  }
  for (const node of allNodes) {
    if (node.type === 'section' || seen.has(node.id)) continue
    const secId = getNodeSectionId(node)
    if (secId !== undefined && selectedSectionIds.has(secId)) {
      seen.add(node.id)
      members.push(node)
    }
  }
  // Put member content nodes before section frames so CANVAS_MAX_SELECTION_ITEMS
  // prioritizes keyframes, videos, and prompt cards over container metadata.
  const orderedMembers = sortByReadingOrder(members)
  return [...orderedMembers, ...sections]
}

function summarize(source: CanvasSyncSource): CanvasSummary {
  const workspaceId = source.getWorkspaceId?.()
  const allNodes = source.getNodes()
  const nodes = allNodes.slice(0, CANVAS_MAX_NODES).map(describeNode)
  const allEdges = source.getEdges?.() ?? []
  const edges = allEdges.slice(0, CANVAS_MAX_EDGES).map(summarizeEdge)
  const selected = expandSelectionForSync(allNodes, source.getSelectedNodes())
  const selectionKinds = [...new Set(selected.map(kindOf))].slice(0, CANVAS_MAX_SELECTION_KINDS)
  const selectionItems = selected.slice(0, CANVAS_MAX_SELECTION_ITEMS).map(describeNode)
  const selectionKey = selectionKeyOf(selected)
  const selectionGeometryKey = selectionGeometryKeyOf(selected)
  return {
    ...(workspaceId !== undefined && workspaceId.length > 0 ? { workspaceId } : {}),
    nodeCount: allNodes.length,
    nodes,
    edgeCount: allEdges.length,
    edges,
    selectionCount: selected.length,
    selectionKinds,
    selectionItems,
    stateKey: JSON.stringify([workspaceId ?? '', allNodes.length, nodes, allEdges.length, edges, selectionKinds, selected.length, selectionItems, selectionKey, selectionGeometryKey]),
    selectionKey,
  }
}

export function startCanvasSync(
  source: CanvasSyncSource,
  onStatus: (status: CanvasSyncStatus) => void = () => {},
  options: CanvasSyncOptions = {},
): CanvasSyncHandle {
  const clientInstance = `${source.id.slice(0, 36)}-${Math.random().toString(36).slice(2, 10)}`
  let disposed = false
  let stateTimer: ReturnType<typeof setTimeout> | undefined
  let deliveryPending = false
  let exportTimer: ReturnType<typeof setTimeout> | undefined
  let lastPushKey = ''
  let lastDocKey = ''
  let lastSelectionKey = ''
  let revision = 0
  let sequence = 0
  let imageLimit: number | undefined
  let inFlight = new AbortController()
  const pollAbort = new AbortController()
  let exporting = false
  let exportAgain = false
  let activePushes = 0
  let heartbeatInFlight = false
  let prepared: Pick<CanvasStatePush, 'selectionImage' | 'selectionError' | 'selectionStatus'> = {}
  let preparedItems: CanvasNodeSummary[] | undefined
  const originalCache = new Map<string, CanvasOriginalCacheEntry>()

  const initialSummary = summarize(source)
  lastDocKey = initialSummary.stateKey
  lastSelectionKey = JSON.stringify([
    initialSummary.selectionKey,
    selectionGeometryKeyOf(expandSelectionForSync(source.getNodes(), source.getSelectedNodes())),
  ])

  const stopListening = source.subscribe(acknowledgeDelivery => {
    if (disposed) return
    // Refocusing the selected asset leaves the graph unchanged, but the
    // delivery still needs a fresh state POST. Keep the prepared preview.
    if (acknowledgeDelivery === true) deliveryPending = true
    const nextSummary = summarize(source)
    const expandedSelected = expandSelectionForSync(source.getNodes(), source.getSelectedNodes())
    const nextSelKey = JSON.stringify([nextSummary.selectionKey, selectionGeometryKeyOf(expandedSelected)])
    if (nextSelKey !== lastSelectionKey) {
      lastSelectionKey = nextSelKey
      lastDocKey = nextSummary.stateKey
      invalidate()
    } else if (nextSummary.stateKey !== lastDocKey) {
      lastDocKey = nextSummary.stateKey
    }
    if (stateTimer === undefined) {
      stateTimer = setTimeout(() => {
        stateTimer = undefined
        const force = deliveryPending
        deliveryPending = false
        void pushState(force)
      }, STATE_DEBOUNCE_MS)
    }
  })

  function invalidate(): void {
    revision += 1
    inFlight.abort()
    inFlight = new AbortController()
    prepared = {}
    preparedItems = undefined
    const count = expandSelectionForSync(source.getNodes(), source.getSelectedNodes()).length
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
      ...(summary.workspaceId === undefined ? {} : { workspaceId: summary.workspaceId }),
      connected: true,
      nodeCount: summary.nodeCount,
      nodes: summary.nodes,
      edgeCount: summary.edgeCount,
      edges: summary.edges,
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
      const postSignal = AbortSignal.any([inFlight.signal, AbortSignal.timeout(30_000)])
      let response = await fetch(CANVAS_STATE_ROUTE, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal: postSignal,
      })
      if (response.status === 400) {
        response = await fetch(CANVAS_STATE_ROUTE, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(toLegacyCompatiblePush(payload)),
          signal: postSignal,
        })
      }
      if (!response.ok) {
        throw new Error(response.status === 400 || response.status === 404
          ? `host-unavailable (${response.status})`
          : `state-sync-failed (${response.status})`)
      }
      if (disposed || revision !== currentRevision || sequence !== requestSequence) return
      lastPushKey = key
      onStatus({
        phase: payload.selectionStatus ?? 'idle',
        count: summary.selectionCount,
        ...(payload.selectionError ? { error: payload.selectionError } : {}),
      })
    } catch (error) {
      if (disposed || revision !== currentRevision || sequence !== requestSequence || isAbortError(error)) return
      lastPushKey = ''
      if (summary.selectionCount > 0 && error instanceof Error) {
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
    const currentRevision = revision
    try {
      const signal = AbortSignal.any([inFlight.signal, AbortSignal.timeout(30_000)])
      const selected = expandSelectionForSync(source.getNodes(), source.getSelectedNodes())
      if (selected.length === 0) return
      const maxBytes = imageLimit ?? await readCanvasImageLimit(signal)
      imageLimit = maxBytes
      // Cap itemized originals to CANVAS_MAX_SELECTION_ITEMS (matching summarize())
      // while still compositing the full visual selection into selectionImage so
      // large multi-node box selections never fail with too-many-selected.
      const items: CanvasNodeSummary[] = []
      for (const node of selected.slice(0, CANVAS_MAX_SELECTION_ITEMS)) {
        signal.throwIfAborted()
        const summary = describeNode(node)
        if (node.type === 'image' && imageNodeHasMedia(node)) {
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
      if (disposed || revision !== currentRevision || isAbortError(error)) return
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
  const initialSelected = expandSelectionForSync(source.getNodes(), source.getSelectedNodes()).length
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

  // Optional host-to-browser mutation long-poll loop. Only runs when caller
  // supplies `onMutationBatch`, keeping read-only sync callers isolated.
  let wakeVisibility: (() => void) | undefined
  const waitUntilVisible = (): Promise<void> => {
    if (disposed || typeof document === 'undefined' || document.visibilityState !== 'hidden') {
      return Promise.resolve()
    }
    return new Promise(resolve => {
      const done = (): void => {
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis)
        wakeVisibility = undefined
        resolve()
      }
      const onVis = (): void => {
        if (document.visibilityState !== 'hidden') done()
      }
      wakeVisibility = done
      document.addEventListener('visibilitychange', onVis)
    })
  }

  const sleepPoll = (ms: number): Promise<void> => new Promise(resolve => {
    if (disposed) {
      resolve()
      return
    }
    const timer = setTimeout(() => {
      pollAbort.signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = (): void => {
      clearTimeout(timer)
      resolve()
    }
    pollAbort.signal.addEventListener('abort', onAbort, { once: true })
  })

  if (options.onMutationBatch !== undefined) {
    const applyBatch = options.onMutationBatch
    const runMutationPoll = async (): Promise<void> => {
      let afterSeq = 0
      let backoffMs = 1_000
      while (!disposed) {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
          await waitUntilVisible()
          if (disposed) break
        }
        try {
          const query = new URLSearchParams({
            clientInstance,
            afterSeq: String(afterSeq),
            waitMs: '20000',
          }).toString()
          const response = await fetch(`${CANVAS_MUTATIONS_ROUTE}?${query}`, {
            credentials: 'same-origin',
            cache: 'no-store',
            signal: AbortSignal.any([pollAbort.signal, AbortSignal.timeout(30_000)]),
          })
          if (!response.ok) throw new Error(`mutation-poll-${response.status}`)
          const body = await response.json() as { known?: unknown; mutations?: unknown }
          backoffMs = 1_000
          if (disposed) break
          if (body.known === false) {
            lastPushKey = ''
            await pushState(true)
            await sleepPoll(1_000)
            continue
          }
          const batches = Array.isArray(body.mutations) ? body.mutations as CanvasMutationBatch[] : []
          for (const batch of batches) {
            if (disposed) break
            afterSeq = Math.max(afterSeq, batch.seq)
            let ack: CanvasMutationAck
            try {
              ack = await applyBatch(batch)
            } catch (err) {
              ack = {
                clientInstance,
                mutationId: batch.mutationId,
                ok: false,
                appliedNodeIds: [],
                appliedEdgeIds: [],
                error: err instanceof Error ? err.message : 'mutation-apply-failed',
              }
            }
            if (disposed) break
            await fetch(CANVAS_MUTATIONS_ROUTE, {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ ...ack, clientInstance }),
              signal: AbortSignal.any([pollAbort.signal, AbortSignal.timeout(10_000)]),
            }).catch(() => {})
          }
        } catch (error) {
          if (disposed || (error instanceof Error && error.name === 'AbortError')) break
          await sleepPoll(backoffMs)
          backoffMs = Math.min(5_000, backoffMs * 2)
        }
      }
    }
    void runMutationPoll()
  }

  const onVisibilityChange = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      wakeVisibility?.()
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
    pollAbort.abort()
    wakeVisibility?.()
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

  Object.defineProperty(stop, 'clientInstance', { value: clientInstance, enumerable: true })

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
