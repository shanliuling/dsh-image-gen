/**
 * Infinite canvas workbench surface backed by React Flow (@xyflow/react) and
 * perfect-freehand. Replaces tldraw while preserving:
 * - gallery drag/drop & one-shot landing queue with galleryId deduping
 * - host canvas-state mirror sync (selection screenshots + originals)
 * - freehand sketching & multi-stroke grouping (stick figures, circles)
 * - in-place erase / local redraw overlay reusing existing mask algorithms
 * - cross-tab IndexedDB persistence & undo/redo history
 */
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type FC,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  Background,
  BackgroundVariant,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Viewport,
} from '@xyflow/react'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import {
  Eraser,
  Hand,
  Maximize2,
  MousePointer2,
  Pencil,
  Redo2,
  Square,
  StickyNote,
  Undo2,
} from 'lucide-react'
import { CANVAS_MAX_PROMPT_CHARS } from '../../shared.js'
import { blobToDataUrl, copyImageBlob, downloadBlobUrl } from '../browser-image-utils.js'
import { clearAttachmentCache, fetchAttachmentBlob } from '../image-cache.js'
import { pickLocaleText, type UiLanguage } from '../locale-language.js'
import { GALLERY_IMAGE_MIME, readGalleryImageDrop } from '../tl/gallery-image-transfer.js'
import {
  clearTlLandings,
  getTlLandingGeneration,
  registerTlLandingConsumer,
  type TlLandingItem,
} from '../tl/tl-canvas-bridge.js'
import { CanvasEraseOverlay } from './canvas-erase-overlay.js'
import {
  buildLineageEdgesForLandedNodes,
  createDerivationEdge,
  nextDerivedPosition,
} from './canvas-lineage.js'
import {
  cancelAllCanvasMaskJobs,
  cancelCanvasMaskJob,
  isMaskJobRunning,
  startCanvasMaskJob,
  subscribeCanvasMaskJobs,
  type MaskEditKind,
} from './canvas-mask-jobs.js'
import { CANVAS_NODE_TYPES, CanvasNodeActionsContext, type CanvasNodeActions } from './canvas-nodes.js'
import {
  clearCanvasDocument,
  loadCanvasDocument,
  openCanvasBroadcast,
  saveCanvasDocument,
  type CanvasBroadcastMessage,
} from './canvas-storage.js'
import {
  boundsGap,
  mergeStrokeIntoDrawNode,
  normalizePointsToDrawNode,
  pointHitsDrawNode,
  renderStrokeSvgPath,
  strokeWorldBounds,
} from './canvas-stroke.js'
import { startCanvasSync, type CanvasSyncHandle, type CanvasSyncStatus } from './canvas-sync.js'
import type {
  CanvasDocumentV1,
  CanvasDrawNode,
  CanvasEraseTarget,
  CanvasGeoNode,
  CanvasImageNode,
  CanvasNode,
  CanvasNoteNode,
  CanvasStroke,
  CanvasTool,
} from './canvas-types.js'

const MAX_DISPLAY_SIDE = 380
const GRID_GAP = 40
const GRID_COLS = 3
const MAX_HISTORY = 50
const STROKE_MERGE_WINDOW_MS = 1500
const STROKE_MERGE_GAP_PX = 120
const SWATCH_COLORS = ['#ef4444', '#18181b', '#3b82f6', '#10b981', '#f59e0b', '#ffffff'] as const
const STROKE_SIZES: readonly { key: string; px: number }[] = [
  { key: 'S', px: 3 },
  { key: 'M', px: 6 },
  { key: 'L', px: 12 },
]

interface CanvasControllerHandle {
  clear(): void
  deselect(): void
}

const mountedControllers = new Set<CanvasControllerHandle>()

/** Clear every mounted React Flow canvas and its persisted document. */
export function clearStudioCanvases(): boolean {
  if (mountedControllers.size === 0) return false
  cancelAllCanvasMaskJobs()
  clearTlLandings()
  for (const controller of mountedControllers) controller.clear()
  clearAttachmentCache()
  void clearCanvasDocument()
  return true
}

/** Cancel in-editor selection on every mounted canvas. */
export function deselectStudioCanvases(): boolean {
  if (mountedControllers.size === 0) return false
  for (const controller of mountedControllers) controller.deselect()
  return true
}

function imageDisplaySize(width: number, height: number): { w: number; h: number } {
  const safeW = width > 0 ? width : 512
  const safeH = height > 0 ? height : 512
  const scale = MAX_DISPLAY_SIDE / Math.max(safeW, safeH)
  return { w: Math.round(safeW * scale), h: Math.round(safeH * scale) }
}

function metaPromptOf(prompt: string | undefined): string | undefined {
  if (typeof prompt !== 'string') return undefined
  const collapsed = prompt.replace(/\s+/g, ' ').trim()
  return collapsed.length === 0 ? undefined : collapsed.slice(0, CANVAS_MAX_PROMPT_CHARS)
}

function nextImageNodeId(galleryId: string): string {
  return `img-${galleryId.replace(/[^A-Za-z0-9_-]/g, '_')}`
}

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

/** Build new CanvasImageNodes for landing items, deduplicating against existing nodes. */
export async function landCanvasItems(
  existingNodes: readonly CanvasNode[],
  items: readonly TlLandingItem[],
  center: { x: number; y: number },
  stillValid: () => boolean,
  onError?: () => void,
): Promise<{ nodes: CanvasImageNode[]; focusIds: string[] }> {
  const landedIds = new Set<string>()
  const existingByGallery = new Map<string, CanvasImageNode>()
  for (const node of existingNodes) {
    if (node.type === 'image' && node.data.galleryId) {
      landedIds.add(node.data.galleryId)
      existingByGallery.set(node.data.galleryId, node)
    }
  }

  const created: CanvasImageNode[] = []
  const focusIds: string[] = []
  const freshItems: TlLandingItem[] = []
  const seenInBatch = new Set<string>()

  for (const item of items) {
    if (landedIds.has(item.galleryId)) {
      const existing = existingByGallery.get(item.galleryId)
      if (item.focus && existing !== undefined) focusIds.push(existing.id)
      continue
    }
    if (seenInBatch.has(item.galleryId)) continue
    seenInBatch.add(item.galleryId)
    freshItems.push(item)
  }

  if (freshItems.length === 0) return { nodes: [], focusIds }

  const resolved = await Promise.all(freshItems.map(async item => {
    try {
      const blob = await fetchAttachmentBlob(item.attachment)
      if (!stillValid()) return null
      const src = await blobToDataUrl(blob)
      if (!stillValid()) return null
      return { item, src }
    } catch {
      onError?.()
      return null
    }
  }))

  let maxRowHeight = 0
  let cursorX = center.x - ((Math.min(GRID_COLS, resolved.filter(Boolean).length) * 320) / 2)
  let cursorY = center.y - 160
  let col = 0
  const startX = cursorX

  for (const entry of resolved) {
    if (entry === null) continue
    const { item, src } = entry
    const size = imageDisplaySize(item.attachment.width, item.attachment.height)
    const id = nextImageNodeId(item.galleryId)
    const prompt = metaPromptOf(item.prompt)
    const node: CanvasImageNode = {
      id,
      type: 'image',
      position: { x: Math.round(cursorX), y: Math.round(cursorY) },
      width: size.w,
      height: size.h,
      style: { width: size.w, height: size.h },
      data: {
        kind: 'image',
        galleryId: item.galleryId,
        attachmentId: String(item.attachment.attachmentId),
        attachment: item.attachment,
        src,
        name: item.attachment.name ?? item.galleryId,
        naturalWidth: item.attachment.width,
        naturalHeight: item.attachment.height,
        ...(prompt === undefined ? {} : { prompt }),
        ...(item.provider === undefined ? {} : { provider: item.provider }),
        ...(item.model === undefined ? {} : { model: item.model }),
      },
    }
    created.push(node)
    if (item.focus) focusIds.push(id)

    maxRowHeight = Math.max(maxRowHeight, size.h)
    col += 1
    if (col >= GRID_COLS) {
      col = 0
      cursorX = startX
      cursorY += maxRowHeight + GRID_GAP
      maxRowHeight = 0
    } else {
      cursorX += size.w + GRID_GAP
    }
  }

  return { nodes: created, focusIds }
}

function readFileAsImageData(file: File): Promise<{ src: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('file-read-failed'))
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : ''
      const img = new Image()
      img.onload = () => resolve({ src, width: img.naturalWidth || 512, height: img.naturalHeight || 512 })
      img.onerror = () => reject(new Error('image-decode-failed'))
      img.src = src
    }
    reader.readAsDataURL(file)
  })
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName.toLowerCase()
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable
}

interface StudioCanvasProps {
  lang: UiLanguage
  editTarget?: CanvasEraseTarget | undefined
  onSendToVideo?: ((attachment: ImageAttachmentRef) => void) | undefined
  onSendToStudioEdit?: ((file: File) => void) | undefined
  onToast?: ((message: string) => void) | undefined
}

const StudioCanvasInner: FC<StudioCanvasProps> = memo(({ lang, editTarget, onSendToVideo, onSendToStudioEdit, onToast }) => {
  const reactFlow = useReactFlow<CanvasNode, Edge>()
  const [nodes, setNodes, onNodesChange] = useNodesState<CanvasNode>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
  const [tool, setTool] = useState<CanvasTool>('select')
  const [spacePanning, setSpacePanning] = useState(false)
  const [strokeColor, setStrokeColor] = useState<string>('#ef4444')
  const [strokeSize, setStrokeSize] = useState<number>(6)
  const [syncStatus, setSyncStatus] = useState<CanvasSyncStatus>({ phase: 'idle', count: 0 })
  const [landingError, setLandingError] = useState(false)
  const [eraseSession, setEraseSession] = useState<{ nodeId: string; kind: MaskEditKind } | null>(null)
  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)

  // Live preview state during freehand drawing or rectangle framing.
  const [draftPoints, setDraftPoints] = useState<[number, number, number][] | null>(null)
  const [draftRect, setDraftRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null)

  const instanceIdRef = useRef(`rf-${Math.random().toString(36).slice(2, 10)}`)
  const nodesRef = useRef<CanvasNode[]>(nodes)
  nodesRef.current = nodes
  const edgesRef = useRef<Edge[]>(edges)
  edgesRef.current = edges

  const loadedRef = useRef(false)
  const suppressBroadcastRef = useRef(false)
  const broadcastRef = useRef<BroadcastChannel | null>(null)
  const syncListenersRef = useRef(new Set<() => void>())
  const retrySyncRef = useRef<() => void>(() => {})

  const historyRef = useRef<{ past: Array<{ nodes: CanvasNode[]; edges: Edge[] }>; future: Array<{ nodes: CanvasNode[]; edges: Edge[] }> }>({ past: [], future: [] })
  const lastStrokeMetaRef = useRef<{ nodeId: string; at: number } | null>(null)
  const drawStartRef = useRef<{ x: number; y: number } | null>(null)
  const erasingRef = useRef(false)
  const wrapperRef = useRef<HTMLDivElement | null>(null)

  const notifySync = useCallback(() => {
    for (const listener of syncListenersRef.current) listener()
  }, [])

  const pushHistorySnapshot = useCallback((snapshotNodes: CanvasNode[], snapshotEdges: Edge[] = edgesRef.current) => {
    const past = historyRef.current.past
    past.push({
      nodes: snapshotNodes.map(node => ({ ...node, selected: false })),
      edges: snapshotEdges.map(edge => ({ ...edge, selected: false })),
    })
    if (past.length > MAX_HISTORY) past.shift()
    historyRef.current.future = []
    setCanUndo(past.length > 0)
    setCanRedo(false)
  }, [])

  const applyNodesWithHistory = useCallback((updater: (prev: CanvasNode[]) => CanvasNode[]) => {
    pushHistorySnapshot(nodesRef.current, edgesRef.current)
    setNodes(prev => updater(prev))
  }, [pushHistorySnapshot, setNodes])

  const undo = useCallback(() => {
    const { past, future } = historyRef.current
    const previous = past.pop()
    if (previous === undefined) return
    future.push({
      nodes: nodesRef.current.map(node => ({ ...node, selected: false })),
      edges: edgesRef.current.map(edge => ({ ...edge, selected: false })),
    })
    setNodes(previous.nodes)
    setEdges(previous.edges)
    setCanUndo(past.length > 0)
    setCanRedo(future.length > 0)
  }, [setEdges, setNodes])

  const redo = useCallback(() => {
    const { past, future } = historyRef.current
    const next = future.pop()
    if (next === undefined) return
    past.push({
      nodes: nodesRef.current.map(node => ({ ...node, selected: false })),
      edges: edgesRef.current.map(edge => ({ ...edge, selected: false })),
    })
    setNodes(next.nodes)
    setEdges(next.edges)
    setCanUndo(past.length > 0)
    setCanRedo(future.length > 0)
  }, [setEdges, setNodes])

  // Notify host sync & debounce persist to IndexedDB on node/edge changes.
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    notifySync()
    if (!loadedRef.current) return
    if (saveTimerRef.current !== null) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null
      const doc: CanvasDocumentV1 = {
        version: 1,
        nodes: nodesRef.current,
        edges: edgesRef.current,
        viewport: reactFlow.getViewport(),
        updatedAt: Date.now(),
      }
      void saveCanvasDocument(doc)
      if (!suppressBroadcastRef.current) {
        const msg: CanvasBroadcastMessage = { type: 'updated', sender: instanceIdRef.current, document: doc }
        try { broadcastRef.current?.postMessage(msg) } catch { /* ignore */ }
      }
      suppressBroadcastRef.current = false
    }, 350)
  }, [edges, nodes, notifySync, reactFlow])

  // Load persisted document + listen to BroadcastChannel updates from sibling tabs.
  useEffect(() => {
    let active = true
    void loadCanvasDocument().then(doc => {
      if (!active) return
      if (doc !== null) {
        // Drop stale running placeholders left behind by a hard browser reload.
        const liveNodes = doc.nodes.filter(node =>
          !(node.type === 'image' && node.data.pending?.status === 'running' && !isMaskJobRunning(node.data.pending.jobId)),
        )
        const liveIds = new Set(liveNodes.map(node => node.id))
        const liveEdges = doc.edges.filter(edge => liveIds.has(edge.source) && liveIds.has(edge.target))
        suppressBroadcastRef.current = true
        setNodes(liveNodes)
        setEdges(liveEdges)
        void reactFlow.setViewport(doc.viewport, { duration: 0 })
      }
      loadedRef.current = true
    })

    const channel = openCanvasBroadcast()
    broadcastRef.current = channel
    if (channel !== null) {
      channel.onmessage = (event: MessageEvent<CanvasBroadcastMessage>) => {
        const msg = event.data
        if (msg.sender === instanceIdRef.current) return
        if (msg.type === 'cleared') {
          suppressBroadcastRef.current = true
          setNodes([])
          setEdges([])
          historyRef.current = { past: [], future: [] }
          setCanUndo(false)
          setCanRedo(false)
        } else if (msg.type === 'updated') {
          suppressBroadcastRef.current = true
          setNodes(msg.document.nodes)
          setEdges(msg.document.edges)
        }
      }
    }

    return () => {
      active = false
      if (saveTimerRef.current !== null) clearTimeout(saveTimerRef.current)
      channel?.close()
      broadcastRef.current = null
    }
  }, [reactFlow, setEdges, setNodes])

  // Register controller handles for external clear/deselect actions.
  useEffect(() => {
    const controller: CanvasControllerHandle = {
      clear: () => {
        setLandingError(false)
        setEraseSession(null)
        historyRef.current = { past: [], future: [] }
        setCanUndo(false)
        setCanRedo(false)
        setNodes([])
        setEdges([])
        void reactFlow.setViewport({ x: 0, y: 0, zoom: 1 }, { duration: 150 })
        const msg: CanvasBroadcastMessage = { type: 'cleared', sender: instanceIdRef.current }
        try { broadcastRef.current?.postMessage(msg) } catch { /* ignore */ }
      },
      deselect: () => {
        setNodes(prev => prev.some(n => n.selected) ? prev.map(n => n.selected ? { ...n, selected: false } : n) : prev)
      },
    }
    mountedControllers.add(controller)
    return () => { mountedControllers.delete(controller) }
  }, [reactFlow, setEdges, setNodes])

  // Register host mirror sync (same HTTP protocol as before).
  useEffect(() => {
    const handle: CanvasSyncHandle = startCanvasSync({
      id: instanceIdRef.current,
      getNodes: () => nodesRef.current,
      getSelectedNodes: () => nodesRef.current.filter(node => node.selected && !(node.type === 'image' && node.data.pending !== undefined)),
      subscribe: listener => {
        syncListenersRef.current.add(listener)
        return () => { syncListenersRef.current.delete(listener) }
      },
    }, setSyncStatus)
    retrySyncRef.current = () => handle.retry()
    return () => {
      handle()
      retrySyncRef.current = () => {}
    }
  }, [])

  // Register one-shot landing consumer.
  const getViewportCenter = useCallback((): { x: number; y: number } => {
    const rect = wrapperRef.current?.getBoundingClientRect()
    if (rect === undefined || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 }
    return reactFlow.screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 })
  }, [reactFlow])

  useEffect(() => {
    let active = true
    return registerTlLandingConsumer(async items => {
      const generation = getTlLandingGeneration()
      const { nodes: added, focusIds } = await landCanvasItems(
        nodesRef.current,
        items,
        getViewportCenter(),
        () => active && generation === getTlLandingGeneration(),
        () => { if (active) setLandingError(true) },
      )
      if (!active || generation !== getTlLandingGeneration()) return false
      if (added.length > 0 || focusIds.length > 0) {
        setLandingError(false)
        const itemsByGalleryId = new Map(items.map(item => [item.galleryId, item]))
        const currentNodes = nodesRef.current
        const currentEdges = edgesRef.current
        const byAttachmentId = new Map<string, CanvasImageNode>()
        for (const n of currentNodes) {
          if (n.type !== 'image') continue
          const attId = n.data.attachmentId ?? n.data.attachment?.attachmentId
          if (attId && !byAttachmentId.has(attId)) byAttachmentId.set(attId, n)
        }
        const positionedAdded: CanvasImageNode[] = []
        const simulatedNodes: CanvasNode[] = [...currentNodes]
        const simulatedEdges: Edge[] = [...currentEdges]
        for (const node of added) {
          const item = node.data.galleryId ? itemsByGalleryId.get(node.data.galleryId) : undefined
          const firstParent = item?.sourceAttachmentIds?.map(sid => byAttachmentId.get(sid)).find((p): p is CanvasImageNode => p !== undefined)
          const placed: CanvasImageNode = firstParent
            ? {
                ...node,
                position: nextDerivedPosition(firstParent, { w: node.width ?? 320, h: node.height ?? 320 }, simulatedEdges, simulatedNodes),
              }
            : node
          positionedAdded.push(placed)
          simulatedNodes.push(placed)
          const attId = placed.data.attachmentId ?? placed.data.attachment?.attachmentId
          if (attId && !byAttachmentId.has(attId)) byAttachmentId.set(attId, placed)
          if (firstParent) {
            simulatedEdges.push(createDerivationEdge(firstParent.id, placed.id, item?.prompt))
          }
        }
        const newLineageEdges = buildLineageEdgesForLandedNodes(currentNodes, positionedAdded, itemsByGalleryId, currentEdges)
        setNodes(prev => {
          const existingIds = new Set(prev.map(n => n.id))
          const uniqueAdded = positionedAdded.filter(n => !existingIds.has(n.id))
          const merged = [...prev, ...uniqueAdded]
          if (focusIds.length === 0) return merged
          const focusSet = new Set(focusIds)
          return merged.map(n => ({ ...n, selected: focusSet.has(n.id) }))
        })
        if (newLineageEdges.length > 0) {
          setEdges(prev => {
            const existingEdgeIds = new Set(prev.map(e => e.id))
            return [...prev, ...newLineageEdges.filter(e => !existingEdgeIds.has(e.id))]
          })
        }
        if (focusIds.length > 0) {
          requestAnimationFrame(() => {
            void reactFlow.fitView({
              nodes: focusIds.map(id => ({ id })),
              padding: 0.35,
              maxZoom: 1.5,
              duration: 240,
            })
          })
        }
      }
      return true
    })
  }, [getViewportCenter, reactFlow, setEdges, setNodes])

  // Keyboard shortcuts (guarded against editable inputs / note textarea).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (eraseSession !== null || isEditableElement(event.target)) return
      const key = event.key.toLowerCase()
      if ((event.ctrlKey || event.metaKey) && key === 'z') {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
        return
      }
      if ((event.ctrlKey || event.metaKey) && key === 'y') {
        event.preventDefault()
        redo()
        return
      }
      if (event.code === 'Space' && !event.repeat) {
        setSpacePanning(true)
        return
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (key === 'v') setTool('select')
      else if (key === 'h') setTool('hand')
      else if (key === 'd') setTool('draw')
      else if (key === 'e') setTool('eraser')
      else if (key === 'r') setTool('rect')
      else if (key === 'n') {
        const center = getViewportCenter()
        const note: CanvasNoteNode = {
          id: createId('note'),
          type: 'note',
          position: { x: Math.round(center.x - 110), y: Math.round(center.y - 70) },
          width: 220,
          height: 140,
          style: { width: 220, height: 140 },
          data: { kind: 'note', text: '', bgColor: '#fef3c7' },
        }
        applyNodesWithHistory(prev => [...prev.map(n => ({ ...n, selected: false })), { ...note, selected: true }])
        setTool('select')
      } else if (key === 'f') {
        void reactFlow.fitView({ padding: 0.2, duration: 200 })
      }
    }
    const onKeyUp = (event: KeyboardEvent): void => {
      if (event.code === 'Space') setSpacePanning(false)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [applyNodesWithHistory, eraseSession, getViewportCenter, reactFlow, redo, undo])

  // Clipboard image paste (Ctrl+V).
  useEffect(() => {
    const onPaste = (event: ClipboardEvent): void => {
      if (isEditableElement(event.target) || eraseSession !== null) return
      const items = event.clipboardData?.items
      if (items === undefined) return
      const files: File[] = []
      for (const item of items) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const file = item.getAsFile()
          if (file !== null) files.push(file)
        }
      }
      if (files.length === 0) return
      event.preventDefault()
      const center = getViewportCenter()
      void Promise.all(files.map(file => readFileAsImageData(file).then(info => ({ file, info }))))
        .then(results => {
          applyNodesWithHistory(prev => {
            const added: CanvasImageNode[] = results.map(({ file, info }, idx) => {
              const size = imageDisplaySize(info.width, info.height)
              return {
                id: createId('img'),
                type: 'image',
                position: { x: Math.round(center.x - size.w / 2 + idx * 24), y: Math.round(center.y - size.h / 2 + idx * 24) },
                width: size.w,
                height: size.h,
                style: { width: size.w, height: size.h },
                data: {
                  kind: 'image',
                  src: info.src,
                  name: file.name || 'pasted-image.png',
                  naturalWidth: info.width,
                  naturalHeight: info.height,
                },
              }
            })
            return [...prev, ...added]
          })
        })
        .catch(() => setLandingError(true))
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [applyNodesWithHistory, eraseSession, getViewportCenter])

  // Drawing / framing / erasing overlay handlers.
  const handleOverlayPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0 || spacePanning) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    const world = reactFlow.screenToFlowPosition({ x: event.clientX, y: event.clientY })
    const pressure = event.pressure > 0 ? event.pressure : 0.5

    if (tool === 'draw') {
      setDraftPoints([[world.x, world.y, pressure]])
    } else if (tool === 'rect') {
      drawStartRef.current = world
      setDraftRect({ x: world.x, y: world.y, w: 0, h: 0 })
    } else if (tool === 'eraser') {
      erasingRef.current = true
      eraseAtPoint(world.x, world.y)
    }
  }

  const eraseAtPoint = useCallback((wx: number, wy: number) => {
    const hitIds = new Set<string>()
    for (const node of nodesRef.current) {
      if (node.type === 'draw' && pointHitsDrawNode(wx, wy, node, 12)) {
        hitIds.add(node.id)
      } else if (node.type === 'geo') {
        const w = node.width ?? 0
        const h = node.height ?? 0
        if (wx >= node.position.x - 8 && wx <= node.position.x + w + 8 && wy >= node.position.y - 8 && wy <= node.position.y + h + 8) {
          hitIds.add(node.id)
        }
      }
    }
    if (hitIds.size > 0) {
      applyNodesWithHistory(prev => prev.filter(n => !hitIds.has(n.id)))
    }
  }, [applyNodesWithHistory])

  const handleOverlayPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const world = reactFlow.screenToFlowPosition({ x: event.clientX, y: event.clientY })
    if (tool === 'draw' && draftPoints !== null) {
      const pressure = event.pressure > 0 ? event.pressure : 0.5
      setDraftPoints(prev => prev === null ? null : [...prev, [world.x, world.y, pressure]])
    } else if (tool === 'rect' && drawStartRef.current !== null) {
      const start = drawStartRef.current
      setDraftRect({
        x: Math.min(start.x, world.x),
        y: Math.min(start.y, world.y),
        w: Math.abs(world.x - start.x),
        h: Math.abs(world.y - start.y),
      })
    } else if (tool === 'eraser' && erasingRef.current) {
      eraseAtPoint(world.x, world.y)
    }
  }

  const handleOverlayPointerUp = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    if (tool === 'draw' && draftPoints !== null) {
      const finalPoints = draftPoints
      setDraftPoints(null)
      if (finalPoints.length === 0) return

      const now = Date.now()
      const last = lastStrokeMetaRef.current
      const strokeId = createId('stroke')
      const newBounds = strokeWorldBounds(finalPoints, strokeSize)
      const zoom = reactFlow.getZoom() || 1
      const worldStrokeSize = Math.max(1.5, strokeSize / zoom)

      let mergedId: string | null = null
      if (last !== null && now - last.at <= STROKE_MERGE_WINDOW_MS) {
        const target = nodesRef.current.find((n): n is CanvasDrawNode => n.id === last.nodeId && n.type === 'draw')
        if (target !== undefined) {
          const targetBounds = {
            minX: target.position.x,
            minY: target.position.y,
            maxX: target.position.x + (target.width ?? 12),
            maxY: target.position.y + (target.height ?? 12),
          }
          if (boundsGap(targetBounds, newBounds) <= STROKE_MERGE_GAP_PX / zoom) {
            mergedId = target.id
            applyNodesWithHistory(prev => prev.map(n =>
              n.id === target.id && n.type === 'draw'
                ? mergeStrokeIntoDrawNode(n, finalPoints, strokeColor, worldStrokeSize, strokeId)
                : n,
            ))
            lastStrokeMetaRef.current = { nodeId: target.id, at: now }
          }
        }
      }

      if (mergedId === null) {
        const box = normalizePointsToDrawNode(finalPoints, strokeColor, worldStrokeSize, strokeId)
        const nodeId = createId('draw')
        const drawNode: CanvasDrawNode = {
          id: nodeId,
          type: 'draw',
          position: { x: box.x, y: box.y },
          width: box.width,
          height: box.height,
          style: { width: box.width, height: box.height },
          data: { kind: 'draw', strokes: [box.stroke] },
        }
        applyNodesWithHistory(prev => [...prev, drawNode])
        lastStrokeMetaRef.current = { nodeId, at: now }
      }
    } else if (tool === 'rect' && draftRect !== null) {
      const rect = draftRect
      drawStartRef.current = null
      setDraftRect(null)
      if (rect.w < 8 || rect.h < 8) return
      const geoNode: CanvasGeoNode = {
        id: createId('geo'),
        type: 'geo',
        position: { x: rect.x, y: rect.y },
        width: rect.w,
        height: rect.h,
        style: { width: rect.w, height: rect.h },
        data: { kind: 'geo', shape: 'rect', color: strokeColor, strokeWidth: Math.max(2, strokeSize / 2) },
      }
      applyNodesWithHistory(prev => [...prev, geoNode])
      setTool('select')
    } else if (tool === 'eraser') {
      erasingRef.current = false
    }
  }

  // Drag & drop (internal gallery images + external OS files).
  const handleDragOverCapture = (event: ReactDragEvent<HTMLDivElement>): void => {
    const types = event.dataTransfer.types
    if (!types.includes(GALLERY_IMAGE_MIME) && !types.includes('Files')) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = 'copy'
  }

  const handleDropCapture = (event: ReactDragEvent<HTMLDivElement>): void => {
    if (event.dataTransfer.types.includes('Files')) {
      window.dispatchEvent(new DragEvent('dragend'))
    }
    const dropPos = reactFlow.screenToFlowPosition({ x: event.clientX, y: event.clientY })
    const item = readGalleryImageDrop(event.dataTransfer)
    if (item !== undefined) {
      event.preventDefault()
      event.stopPropagation()
      setLandingError(false)
      const generation = getTlLandingGeneration()
      void landCanvasItems(
        nodesRef.current,
        [item],
        dropPos,
        () => generation === getTlLandingGeneration(),
        () => setLandingError(true),
      ).then(({ nodes: added }) => {
        if (added.length > 0) {
          const newLineageEdges = buildLineageEdgesForLandedNodes(
            nodesRef.current,
            added,
            new Map([[item.galleryId, item]]),
            edgesRef.current,
          )
          pushHistorySnapshot(nodesRef.current, edgesRef.current)
          setNodes(prev => {
            const existingIds = new Set(prev.map(n => n.id))
            return [...prev, ...added.filter(n => !existingIds.has(n.id))]
          })
          if (newLineageEdges.length > 0) {
            setEdges(prev => {
              const existingEdgeIds = new Set(prev.map(e => e.id))
              return [...prev, ...newLineageEdges.filter(e => !existingEdgeIds.has(e.id))]
            })
          }
        }
      }).catch(() => setLandingError(true))
      return
    }

    const files = [...event.dataTransfer.files].filter(file => file.type.startsWith('image/'))
    if (files.length === 0) return
    event.preventDefault()
    event.stopPropagation()
    void Promise.all(files.map(file => readFileAsImageData(file).then(info => ({ file, info }))))
      .then(results => {
        applyNodesWithHistory(prev => {
          const added: CanvasImageNode[] = results.map(({ file, info }, idx) => {
            const size = imageDisplaySize(info.width, info.height)
            return {
              id: createId('img'),
              type: 'image',
              position: { x: Math.round(dropPos.x - size.w / 2 + idx * 24), y: Math.round(dropPos.y - size.h / 2 + idx * 24) },
              width: size.w,
              height: size.h,
              style: { width: size.w, height: size.h },
              data: {
                kind: 'image',
                src: info.src,
                name: file.name || 'dropped-image.png',
                naturalWidth: info.width,
                naturalHeight: info.height,
              },
            }
          })
          return [...prev, ...added]
        })
      })
      .catch(() => setLandingError(true))
  }

  const singleSelectedId = useMemo(() => {
    const selected = nodes.filter(node => node.selected)
    return selected.length === 1 ? selected[0]?.id ?? null : null
  }, [nodes])

  const resolveNodeBlob = useCallback(async (node: CanvasImageNode): Promise<Blob> => {
    if (node.data.attachment !== undefined) {
      return await fetchAttachmentBlob(node.data.attachment)
    }
    const response = await fetch(node.data.src)
    if (!response.ok) throw new Error('original-unavailable')
    return await response.blob()
  }, [])

  // Receive completion/failure/cancel events from background mask jobs.
  useEffect(() => {
    return subscribeCanvasMaskJobs(event => {
      if (event.type === 'succeeded') {
        setNodes(prev => prev.map(node => {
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
        }))
        setEdges(prev => prev.map(edge =>
          edge.target === event.derivedNodeId
            ? { ...edge, animated: false, className: 'dsh-ig-rf-lineage-edge' }
            : edge,
        ))
        onToast?.(pickLocaleText(lang, { zh: '改图已完成', en: 'Mask edit finished' }))
      } else if (event.type === 'failed') {
        setNodes(prev => prev.map(node => {
          if (node.id !== event.derivedNodeId || node.type !== 'image' || node.data.pending === undefined) return node
          return {
            ...node,
            data: {
              ...node.data,
              pending: { ...node.data.pending, status: 'error', error: event.error },
            },
          }
        }))
        setEdges(prev => prev.map(edge =>
          edge.target === event.derivedNodeId
            ? { ...edge, animated: false, className: 'dsh-ig-rf-lineage-edge' }
            : edge,
        ))
      } else {
        setNodes(prev => prev.filter(node => node.id !== event.derivedNodeId))
        setEdges(prev => prev.filter(edge => edge.source !== event.derivedNodeId && edge.target !== event.derivedNodeId))
      }
      return true
    })
  }, [lang, onToast, setEdges, setNodes])

  const nodeActions = useMemo<CanvasNodeActions>(() => ({
    lang,
    editTarget,
    singleSelectedId,
    onStartMaskEdit: (nodeId, kind) => setEraseSession({ nodeId, kind }),
    onCancelMaskJob: (_nodeId, jobId) => cancelCanvasMaskJob(jobId),
    onSendToVideo: onSendToVideo === undefined ? undefined : nodeId => {
      const node = nodesRef.current.find((n): n is CanvasImageNode => n.id === nodeId && n.type === 'image')
      if (node?.data.attachment === undefined) return
      onSendToVideo(node.data.attachment)
    },
    onSendToStudioEdit: onSendToStudioEdit === undefined ? undefined : nodeId => {
      const node = nodesRef.current.find((n): n is CanvasImageNode => n.id === nodeId && n.type === 'image')
      if (node === undefined) return
      void resolveNodeBlob(node).then(blob => {
        const mime = blob.type || node.data.attachment?.mediaType || 'image/png'
        const name = node.data.name || 'canvas-image.png'
        onSendToStudioEdit(new File([blob], name, { type: mime }))
      }).catch(() => setLandingError(true))
    },
    onCopyImage: nodeId => {
      const node = nodesRef.current.find((n): n is CanvasImageNode => n.id === nodeId && n.type === 'image')
      if (node === undefined) return
      void resolveNodeBlob(node).then(async blob => {
        await copyImageBlob(blob)
        onToast?.(pickLocaleText(lang, { zh: '已复制图片', en: 'Image copied' }))
      }).catch(() => {
        onToast?.(pickLocaleText(lang, { zh: '复制失败', en: 'Copy failed' }))
      })
    },
    onDownloadImage: nodeId => {
      const node = nodesRef.current.find((n): n is CanvasImageNode => n.id === nodeId && n.type === 'image')
      if (node === undefined) return
      void resolveNodeBlob(node).then(blob => {
        const url = URL.createObjectURL(blob)
        const name = node.data.name || `canvas-${node.id}.png`
        downloadBlobUrl(url, name)
        setTimeout(() => URL.revokeObjectURL(url), 10_000)
      }).catch(() => setLandingError(true))
    },
    onDeleteNode: nodeId => {
      const target = nodesRef.current.find(n => n.id === nodeId)
      if (target?.type === 'image' && target.data.pending?.status === 'running') {
        cancelCanvasMaskJob(target.data.pending.jobId)
        return
      }
      pushHistorySnapshot(nodesRef.current, edgesRef.current)
      setNodes(prev => prev.filter(n => n.id !== nodeId))
      setEdges(prev => prev.filter(e => e.source !== nodeId && e.target !== nodeId))
    },
    onUpdateNoteText: (nodeId, text) => {
      setNodes(prev => prev.map(n => n.id === nodeId && n.type === 'note' ? { ...n, data: { ...n.data, text } } : n))
    },
  }), [editTarget, lang, onSendToStudioEdit, onSendToVideo, onToast, pushHistorySnapshot, resolveNodeBlob, setEdges, setNodes, singleSelectedId])

  const activeEraseNode = useMemo(() => {
    if (eraseSession === null) return undefined
    return nodes.find((n): n is CanvasImageNode => n.id === eraseSession.nodeId && n.type === 'image')
  }, [eraseSession, nodes])

  const handleSubmitMaskJob = useCallback((payload: {
    kind: MaskEditKind
    strokes: CanvasStroke[]
    instruction: string
    label: string
  }) => {
    if (eraseSession === null || editTarget === undefined) return
    const currentNodes = nodesRef.current
    const currentEdges = edgesRef.current
    const sourceNode = currentNodes.find((n): n is CanvasImageNode => n.id === eraseSession.nodeId && n.type === 'image')
    if (sourceNode === undefined) return
    const jobId = `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const galleryId = `${payload.kind}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const derivedId = nextImageNodeId(galleryId)
    const size = imageDisplaySize(sourceNode.data.naturalWidth, sourceNode.data.naturalHeight)
    const position = nextDerivedPosition(sourceNode, size, currentEdges, currentNodes)
    const placeholderNode: CanvasImageNode = {
      id: derivedId,
      type: 'image',
      position,
      width: size.w,
      height: size.h,
      style: { width: size.w, height: size.h },
      selected: false,
      data: {
        kind: 'image',
        galleryId,
        src: '',
        name: payload.label,
        naturalWidth: sourceNode.data.naturalWidth,
        naturalHeight: sourceNode.data.naturalHeight,
        prompt: payload.label,
        pending: {
          jobId,
          kind: payload.kind,
          startedAt: Date.now(),
          status: 'running',
        },
      },
    }
    const edge = createDerivationEdge(sourceNode.id, derivedId, payload.label, { pending: true })
    setNodes(prev => [...prev, placeholderNode])
    setEdges(prev => [...prev, edge])
    requestAnimationFrame(() => {
      void reactFlow.fitView({
        nodes: [{ id: sourceNode.id }, { id: derivedId }],
        padding: 0.28,
        maxZoom: 1.4,
        duration: 240,
      })
    })
    startCanvasMaskJob({
      jobId,
      sourceNodeId: sourceNode.id,
      derivedNodeId: derivedId,
      sourceNode,
      kind: payload.kind,
      strokes: payload.strokes,
      instruction: payload.instruction,
      label: payload.label,
      lang,
      editTarget,
    })
    onToast?.(pickLocaleText(lang, {
      zh: '已在后台开始处理，可继续操作画布',
      en: 'Processing in the background — keep working',
    }))
  }, [editTarget, eraseSession, lang, onToast, reactFlow, setEdges, setNodes])

  const handleConnect = useCallback((connection: Connection) => {
    if (!connection.source || !connection.target || connection.source === connection.target) return
    const edge = createDerivationEdge(connection.source, connection.target)
    if (edgesRef.current.some(e => e.id === edge.id)) return
    pushHistorySnapshot(nodesRef.current, edgesRef.current)
    setEdges(prev => [...prev, edge])
  }, [pushHistorySnapshot, setEdges])

  const effectiveTool: CanvasTool = spacePanning ? 'hand' : tool
  const showOverlay = effectiveTool === 'draw' || effectiveTool === 'rect' || effectiveTool === 'eraser'

  // Convert live world-space preview path into screen coordinates inside the overlay SVG.
  const previewSvgPath = useMemo(() => {
    if (draftPoints === null || draftPoints.length === 0) return ''
    const screenPoints: [number, number, number][] = draftPoints.map(([wx, wy, p]) => {
      const sp = reactFlow.flowToScreenPosition({ x: wx, y: wy })
      const rect = wrapperRef.current?.getBoundingClientRect()
      return [sp.x - (rect?.left ?? 0), sp.y - (rect?.top ?? 0), p]
    })
    return renderStrokeSvgPath({ id: 'draft', points: screenPoints, color: strokeColor, size: strokeSize })
  }, [draftPoints, reactFlow, strokeColor, strokeSize])

  const previewScreenRect = useMemo(() => {
    if (draftRect === null) return null
    const rect = wrapperRef.current?.getBoundingClientRect()
    const tl = reactFlow.flowToScreenPosition({ x: draftRect.x, y: draftRect.y })
    const br = reactFlow.flowToScreenPosition({ x: draftRect.x + draftRect.w, y: draftRect.y + draftRect.h })
    return {
      x: tl.x - (rect?.left ?? 0),
      y: tl.y - (rect?.top ?? 0),
      w: Math.max(0, br.x - tl.x),
      h: Math.max(0, br.y - tl.y),
    }
  }, [draftRect, reactFlow])

  const statusText = syncStatus.phase === 'ready'
    ? pickLocaleText(lang, {
        zh: `选区已就绪 · ${syncStatus.count} 个元素`,
        en: `Selection ready · ${syncStatus.count} shapes`,
        fr: `Sélection prête · ${syncStatus.count} éléments`,
        ru: `Выделение готово · ${syncStatus.count} объектов`,
      })
    : syncStatus.phase === 'preparing'
      ? pickLocaleText(lang, {
          zh: `正在准备选区 · ${syncStatus.count} 个元素…`,
          en: `Preparing selection · ${syncStatus.count} shapes…`,
          fr: `Préparation de la sélection · ${syncStatus.count} éléments…`,
          ru: `Подготовка выделения · ${syncStatus.count} объектов…`,
        })
      : pickLocaleText(lang, {
          zh: '选区同步失败',
          en: 'Selection sync failed',
          fr: 'Échec de synchronisation de la sélection',
          ru: 'Ошибка синхронизации выделения',
        })

  const addNoteAtCenter = (): void => {
    const center = getViewportCenter()
    const note: CanvasNoteNode = {
      id: createId('note'),
      type: 'note',
      position: { x: Math.round(center.x - 110), y: Math.round(center.y - 70) },
      width: 220,
      height: 140,
      style: { width: 220, height: 140 },
      data: { kind: 'note', text: '', bgColor: '#fef3c7' },
    }
    applyNodesWithHistory(prev => [...prev.map(n => ({ ...n, selected: false })), { ...note, selected: true }])
    setTool('select')
  }

  return (
    <div
      ref={wrapperRef}
      className="dsh-ig-rf-canvas"
      data-tool={effectiveTool}
      onDragOverCapture={handleDragOverCapture}
      onDropCapture={handleDropCapture}
    >
      <CanvasNodeActionsContext.Provider value={nodeActions}>
        <ReactFlow<CanvasNode, Edge>
          nodes={nodes}
          edges={edges}
          nodeTypes={CANVAS_NODE_TYPES}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={handleConnect}
          panOnDrag={effectiveTool === 'hand' ? true : [1, 2]}
          selectionOnDrag={effectiveTool === 'select'}
          selectionMode={SelectionMode.Partial}
          panOnScroll
          zoomOnScroll={false}
          zoomOnPinch
          minZoom={0.1}
          maxZoom={4}
          deleteKeyCode={eraseSession === null ? ['Backspace', 'Delete'] : null}
          defaultViewport={{ x: 0, y: 0, zoom: 1 } satisfies Viewport}
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} />
          <Controls showInteractive={false} position="bottom-left" />
        </ReactFlow>
      </CanvasNodeActionsContext.Provider>

      {showOverlay && (
        <div
          className="dsh-ig-rf-draw-overlay"
          onPointerDown={handleOverlayPointerDown}
          onPointerMove={handleOverlayPointerMove}
          onPointerUp={handleOverlayPointerUp}
          onPointerCancel={handleOverlayPointerUp}
        >
          <svg className="dsh-ig-rf-draw-preview">
            {previewSvgPath.length > 0 && <path d={previewSvgPath} fill={strokeColor} />}
            {previewScreenRect !== null && (
              <rect
                x={previewScreenRect.x}
                y={previewScreenRect.y}
                width={previewScreenRect.w}
                height={previewScreenRect.h}
                fill="none"
                stroke={strokeColor}
                strokeWidth={Math.max(2, strokeSize / 2)}
                strokeDasharray="6 4"
              />
            )}
          </svg>
        </div>
      )}

      {/* Left vertical floating toolbar */}
      <div className="dsh-ig-rf-toolbar" role="toolbar" aria-label={pickLocaleText(lang, { zh: '画布工具', en: 'Canvas tools' })}>
        <button type="button" className={tool === 'select' ? 'is-active' : ''} title={pickLocaleText(lang, { zh: '选择 (V)', en: 'Select (V)' })} onClick={() => setTool('select')}>
          <MousePointer2 size={15} />
          <kbd className="dsh-ig-rf-kbd" aria-hidden="true">V</kbd>
        </button>
        <button type="button" className={tool === 'hand' ? 'is-active' : ''} title={pickLocaleText(lang, { zh: '抓手 (H / 空格)', en: 'Hand (H / Space)' })} onClick={() => setTool('hand')}>
          <Hand size={15} />
          <kbd className="dsh-ig-rf-kbd" aria-hidden="true">H</kbd>
        </button>
        <button type="button" className={tool === 'draw' ? 'is-active' : ''} title={pickLocaleText(lang, { zh: '画笔 (D)', en: 'Draw (D)' })} onClick={() => setTool('draw')}>
          <Pencil size={15} />
          <kbd className="dsh-ig-rf-kbd" aria-hidden="true">D</kbd>
        </button>
        <button type="button" className={tool === 'eraser' ? 'is-active' : ''} title={pickLocaleText(lang, { zh: '橡皮擦 (E)', en: 'Eraser (E)' })} onClick={() => setTool('eraser')}>
          <Eraser size={15} />
          <kbd className="dsh-ig-rf-kbd" aria-hidden="true">E</kbd>
        </button>
        <button type="button" className={tool === 'rect' ? 'is-active' : ''} title={pickLocaleText(lang, { zh: '矩形框 (R)', en: 'Rectangle (R)' })} onClick={() => setTool('rect')}>
          <Square size={15} />
          <kbd className="dsh-ig-rf-kbd" aria-hidden="true">R</kbd>
        </button>
        <button type="button" title={pickLocaleText(lang, { zh: '便签 (N)', en: 'Note (N)' })} onClick={addNoteAtCenter}>
          <StickyNote size={15} />
          <kbd className="dsh-ig-rf-kbd" aria-hidden="true">N</kbd>
        </button>
        <span className="dsh-ig-rf-toolbar-sep" />
        <button type="button" disabled={!canUndo} title={pickLocaleText(lang, { zh: '撤销 (Ctrl+Z)', en: 'Undo (Ctrl+Z)' })} onClick={undo}>
          <Undo2 size={15} />
          <kbd className="dsh-ig-rf-kbd" aria-hidden="true">^Z</kbd>
        </button>
        <button type="button" disabled={!canRedo} title={pickLocaleText(lang, { zh: '重做 (Ctrl+Y / Ctrl+Shift+Z)', en: 'Redo (Ctrl+Y / Ctrl+Shift+Z)' })} onClick={redo}>
          <Redo2 size={15} />
          <kbd className="dsh-ig-rf-kbd" aria-hidden="true">^Y</kbd>
        </button>
        <button type="button" title={pickLocaleText(lang, { zh: '适应视图 (F)', en: 'Fit view (F)' })} onClick={() => void reactFlow.fitView({ padding: 0.2, duration: 200 })}>
          <Maximize2 size={15} />
          <kbd className="dsh-ig-rf-kbd" aria-hidden="true">F</kbd>
        </button>
      </div>

      {/* Style bar shown when drawing or framing */}
      {(tool === 'draw' || tool === 'rect') && (
        <div className="dsh-ig-rf-stylebar">
          {SWATCH_COLORS.map(color => (
            <button
              key={color}
              type="button"
              className={`dsh-ig-rf-swatch${strokeColor === color ? ' is-active' : ''}`}
              style={{ background: color }}
              aria-label={color}
              onClick={() => setStrokeColor(color)}
            />
          ))}
          <span className="dsh-ig-canvas-erase-divider" />
          {STROKE_SIZES.map(item => (
            <button
              key={item.key}
              type="button"
              className={`dsh-ig-rf-size-btn${strokeSize === item.px ? ' is-active' : ''}`}
              onClick={() => setStrokeSize(item.px)}
            >
              {item.key}
            </button>
          ))}
        </div>
      )}

      {/* In-place Erase / Local Redraw mask painting modal */}
      {eraseSession !== null && activeEraseNode !== undefined && (
        <CanvasEraseOverlay
          node={activeEraseNode}
          kind={eraseSession.kind}
          lang={lang}
          editTarget={editTarget}
          onSubmitJob={handleSubmitMaskJob}
          onClose={() => setEraseSession(null)}
        />
      )}

      {(landingError || syncStatus.phase !== 'idle') && (
        <div className="dsh-ig-canvas-sync-status" data-phase={landingError ? 'error' : syncStatus.phase} role="status" aria-live="polite">
          <span>{landingError
            ? pickLocaleText(lang, {
                zh: '无法读取原图，请重新加载图片后重试。',
                en: 'Could not read the original image. Reload it and try again.',
                fr: "Impossible de lire l'image d'origine. Rechargez-la et réessayez.",
                ru: 'Не удалось прочитать исходное изображение. Перезагрузите его и повторите.',
              })
            : <>{statusText}{syncStatus.phase === 'error' ? `：${canvasSyncError(syncStatus.error, lang)}` : ''}</>}</span>
          {!landingError && syncStatus.phase === 'error' && (
            <button type="button" onClick={() => retrySyncRef.current()}>
              {pickLocaleText(lang, { zh: '重试', en: 'Retry', fr: 'Réessayer', ru: 'Повторить' })}
            </button>
          )}
        </div>
      )}
    </div>
  )
})

export const StudioCanvas: FC<StudioCanvasProps> = memo(props => (
  <ReactFlowProvider>
    <StudioCanvasInner {...props} />
  </ReactFlowProvider>
))

function canvasSyncError(error: string | undefined, lang: UiLanguage): string {
  if (error?.includes('too-many-selected')) return pickLocaleText(lang, { zh: '使用原图编辑时，请一次选择不超过 16 个元素。', en: 'Select at most 16 shapes to edit with originals.' })
  if (error?.includes('too-large')) return pickLocaleText(lang, { zh: '图片超出大小限制，请缩小后重试。', en: 'An image exceeds the size limit. Reduce its size and retry.' })
  if (error?.includes('unsupported')) return pickLocaleText(lang, { zh: '请使用 PNG、JPEG、WebP 或 GIF 图片。', en: 'Use PNG, JPEG, WebP or GIF images.' })
  if (error?.includes('host-unavailable')) return pickLocaleText(lang, { zh: '请重启 DSH 加载新版插件后重试。', en: 'Restart DSH to load the updated plugin, then retry.' })
  return pickLocaleText(lang, { zh: '请检查连接；若原图已失效，请重新导入后重试。', en: 'Check the connection or re-import an unavailable image, then retry.' })
}
