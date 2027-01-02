import { StartBoard, BoardMotion, ZoomReadout } from '../gallery-layout.js'
import { AnimatePresence } from 'motion/react'
import { useCanvasDraft } from '../creation-home.js'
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
  type ChangeEvent as ReactChangeEvent,
  type DragEvent as ReactDragEvent,
  type FC,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  Background,
  BackgroundVariant,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type OnNodesChange,
  type Viewport,
} from '@xyflow/react'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import {
  ArrowUpRight,
  Clapperboard,
  Eraser,
  Film,
  FolderKanban,
  Hand,
  ImagePlus,
  LoaderCircle,
  LocateFixed,
  Maximize2,
  ZoomIn,
  ZoomOut,
  MousePointer2,
  Pencil,
  Redo2,
  Sparkles,
  Plus,
  Square as StopSquare,
  Undo2,
  Upload,
  X,
} from 'lucide-react'
import {
  CANVAS_MAX_PROMPT_CHARS,
  IMPORT_ROUTE,
  STUDIO_MAX_REFERENCES,
  studioTargetKey,
  thumbUrlFor,
  VIDEO_PROVIDERS,
  videoUrl,
  VIDEO_STUDIO_ROUTE,
  type StudioConfigResponse,
  type StudioReference,
  type VideoAsset,
  type VideoStudioInput,
  type VideoStudioState,
} from '../../shared.js'
import { blobToDataUrl, copyImageBlob, downloadBlobUrl } from '../browser-image-utils.js'
import { frameTime, grabVideoFrame } from '../frame-grab.js'
import { canvasImageResult, imageJobId, imageJobNotice, storeImageReceipt, unverifiedLocalBatch, type UnknownResult } from './canvas-image-job.js'
import { clearAttachmentCache, fetchAttachmentBlob } from '../image-cache.js'
import { pickLocaleText, type UiLanguage } from '../locale-language.js'
import { studioProfileLabel } from '../studio-helpers.js'
import { GALLERY_IMAGE_MIME, readGalleryImageDrop } from '../tl/gallery-image-transfer.js'
import {
  clearTlLandings,
  getTlLandingGeneration,
  registerTlInspirationLandingConsumer,
  registerTlLandingConsumer,
  registerTlVideoLandingConsumer,
  type TlLandingItem,
} from '../tl/tl-canvas-bridge.js'
import { planRequest, running as isVideoTaskRunning } from '../video-studio-state.js'
import { videoCapability } from '../../video-capabilities.js'
import { CanvasBatchConfirmModal, type BatchConfirmItem } from './canvas-batch-modal.js'
import {
  planDraftImageWaves,
  planDraftVideoQueue,
  planTargetedRework,
  runWavesWithConcurrency,
  type BatchRunProgress,
} from './canvas-batch-runner.js'
import { CanvasTasks } from './canvas-tasks.js'
import { clipInput, draftFromInput, frameConflict, imageOutput, reusableShots, videoIssue } from './canvas-output.js'
import { runComparisonJobs } from '../multi-model-compare.js'
import { CanvasCapsule } from './canvas-capsule.js'
import { createCanvasPinchMarker } from './canvas-pinch.js'
import { activeVideoChannel, videoParameters, type ImageDraft, type ImageGenerationOptions, type VideoDraft } from './canvas-composer.js'
import { CanvasEraseOverlay } from './canvas-erase-overlay.js'
import { exportSelectionPreview } from './canvas-export.js'
import { CanvasFilmComposerModal, type FilmComposeSelection } from './canvas-film-modal.js'
import { CanvasImagePicker } from './canvas-image-picker.js'
import { autoLayoutCanvas, findFreePosition } from './canvas-layout.js'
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
import {
  CANVAS_NODE_TYPES,
  CanvasNodeActionsContext,
  type CanvasNodeActions,
  type CanvasSectionStats,
} from './canvas-nodes.js'
import { canvasArea, fitCanvas, MIN_CANVAS_ZOOM, revealCard } from './canvas-placement.js'
import { CanvasQuickAddMenu, type QuickAddAction } from './canvas-quick-add.js'
import { applyCanvasMutationBatch, type DefaultVideoChannelHint } from './canvas-mutation-applier.js'
import {
  adoptNewNodesIntoSections,
  createSectionFromSelection,
  dissolveSection,
  fitSectionBounds,
  getNodeSectionId,
  orderSectionsFirst,
  pruneOrphanSectionRefs,
  reconcileSectionMembershipOnDrop,
  sectionMemberIdSet,
  suggestSectionTitle,
  translateSectionMembers,
} from './canvas-sections.js'
import {
  canvasBucketKey,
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
import {
  ARROW_MIN_LENGTH,
  arrowHeadGeometry,
  normalizeArrowPoints,
  pointHitsArrowNode,
  type ArrowEndpoints,
} from './canvas-arrow.js'
import { startCanvasSync, type CanvasSyncHandle, type CanvasSyncStatus } from './canvas-sync.js'
import type {
  CanvasArrowNode,
  CanvasDocumentV1,
  CanvasDrawNode,
  CanvasEdgeRole,
  CanvasEraseTarget,
  CanvasImageNode,
  CanvasImageNodeData,
  CanvasImageVersion,
  CanvasNode,
  CanvasNoteNode,
  CanvasPromptNode,
  CanvasSectionColor,
  CanvasStroke,
  CanvasTextNode,
  CanvasTool,
  CanvasVideoNode,
  CanvasVideoNodeData,
  CanvasVideoVersion,
} from './canvas-types.js'
import {
  buildInitialFramesDraft,
  composeEffectivePrompt,
  edgeRoleLabel,
  getEdgeRole,
  inferVideoRatio,
  isValidWorkflowConnection,
  markDownstreamVideosStale,
  resolveUpstreamInputs,
  sortByReadingOrder,
  videoNodeDisplaySize,
} from './canvas-video-workflow.js'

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
  bucketKey(): string
  clear(): void
  deselect(): void
  autoLayout(): void
}

const mountedControllers = new Set<CanvasControllerHandle>()

/** Clear mounted React Flow canvases and persisted document for `workspaceId` (or all when omitted). */
export function clearStudioCanvases(workspaceId?: string): boolean {
  const targetBucket = workspaceId === undefined ? undefined : canvasBucketKey(workspaceId)
  const targets = targetBucket === undefined
    ? [...mountedControllers]
    : [...mountedControllers].filter(controller => controller.bucketKey() === targetBucket)
  if (targets.length === 0) return false
  cancelAllCanvasMaskJobs()
  clearTlLandings()
  for (const controller of targets) controller.clear()
  clearAttachmentCache()
  void clearCanvasDocument(workspaceId)
  return true
}

/** Cancel in-editor selection on every mounted canvas. */
export function deselectStudioCanvases(): boolean {
  if (mountedControllers.size === 0) return false
  for (const controller of mountedControllers) controller.deselect()
  return true
}

/** Run topological auto-layout on every mounted canvas. */
export function autoLayoutStudioCanvases(): boolean {
  if (mountedControllers.size === 0) return false
  for (const controller of mountedControllers) controller.autoLayout()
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
    const position = findFreePosition(
      { x: cursorX, y: cursorY },
      size,
      [...existingNodes, ...created],
    )
    const node: CanvasImageNode = {
      id,
      type: 'image',
      position,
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
  // A selection in the chat transcript or a focused suggestion belongs to DSH too.
  if (target instanceof Element && target.closest('.ig-assistant, .ig-assistant-toggle')) return true
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName.toLowerCase()
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable
}

async function uploadImageFile(file: File): Promise<ImageAttachmentRef> {
  const form = new FormData()
  form.append('images', file, file.name || 'canvas-image.png')
  const response = await fetch(IMPORT_ROUTE, { method: 'POST', credentials: 'same-origin', body: form })
  if (!response.ok) throw new Error(`upload-failed (${response.status})`)
  const payload = await response.json() as { images?: Array<{ attachment?: ImageAttachmentRef }> }
  const attachment = payload.images?.[0]?.attachment
  if (attachment === undefined) throw new Error('upload-empty')
  return attachment
}

function blobToBase64Raw(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('base64-failed'))
    reader.onload = () => {
      const value = typeof reader.result === 'string' ? reader.result : ''
      const comma = value.indexOf(',')
      resolve(comma >= 0 ? value.slice(comma + 1) : value)
    }
    reader.readAsDataURL(blob)
  })
}

function cameraDuration(ms: number): number {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms
}

function draftImageBox(ratio: string): { w: number; h: number } {
  switch (ratio) {
    case '16:9': return { w: 320, h: 180 }
    case '9:16': return { w: 196, h: 348 }
    case '4:3': return { w: 288, h: 216 }
    case '3:4': return { w: 216, h: 288 }
    default: return { w: 256, h: 256 }
  }
}

interface StudioCanvasProps {
  lang: UiLanguage
  editTarget?: CanvasEraseTarget | undefined
  studioConfig?: StudioConfigResponse | null | undefined
  workspaceId?: string | undefined
  /** False while host workspace list is still loading so legacy migration hits the real bucket. */
  workspaceReady?: boolean | undefined
  workspacePath?: string | undefined
  onSendToVideo?: ((attachment: ImageAttachmentRef) => void) | undefined
  onSendFramesToVideo?: ((attachments: ImageAttachmentRef[]) => void) | undefined
  onOpenVideoInStudio?: ((asset: VideoAsset) => void) | undefined
  onSendToStudioEdit?: ((file: File) => void) | undefined
  onOpenInspiration?: (() => void) | undefined
  onSaveFavoritePrompt?: ((text: string) => void) | undefined
  externalPrompt?: { id: number; text: string; workspaceId?: string | undefined } | undefined
  onExternalPromptApplied?: ((id: number) => void) | undefined
  incomingFiles?: { id: number; files: readonly File[]; prompt?: string | undefined; workspaceId?: string | undefined } | undefined
  onIncomingFilesApplied?: ((id: number) => void) | undefined
  onOpenSettings?: (() => void) | undefined
  onToast?: ((message: string) => void) | undefined
}

const StudioCanvasInner: FC<StudioCanvasProps> = memo(({
  lang,
  editTarget,
  studioConfig = null,
  workspaceId,
  workspaceReady = true,
  workspacePath,
  onSendToVideo,
  onSendFramesToVideo,
  onOpenVideoInStudio,
  onSendToStudioEdit,
  onOpenInspiration,
  onSaveFavoritePrompt,
  externalPrompt,
  onExternalPromptApplied,
  incomingFiles,
  onIncomingFilesApplied,
  onOpenSettings,
  onToast,
}) => {
  const reactFlow = useReactFlow<CanvasNode, Edge>()
  const [nodes, setNodes] = useNodesState<CanvasNode>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
  const [tool, setTool] = useState<CanvasTool>('select')
  const [spacePanning, setSpacePanning] = useState(false)
  const [strokeColor, setStrokeColor] = useState<string>('#ef4444')
  const [strokeSize, setStrokeSize] = useState<number>(6)
  const [syncStatus, setSyncStatus] = useState<CanvasSyncStatus>({ phase: 'idle', count: 0 })
  const [landingError, setLandingError] = useState(false)
  const [canvasLoaded, setCanvasLoaded] = useState(false)
  const [eraseSession, setEraseSession] = useState<{ nodeId: string; kind: MaskEditKind } | null>(null)
  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)

  // Video channels + workflow capsule state.
  const [videoChannels, setVideoChannels] = useState<VideoStudioState['channels'] | undefined>(undefined)
  const [defaultVideoSource, setDefaultVideoSource] = useState<string | undefined>(undefined)
  const [selectedImageTarget, setSelectedImageTarget] = useState<string>('')
  const editTargetKey = editTarget?.profile
    ? studioTargetKey(editTarget.profile.provider, editTarget.profile.channel)
    : ''
  useEffect(() => {
    if (editTargetKey.length > 0) setSelectedImageTarget(editTargetKey)
  }, [editTargetKey])
  const [capsuleFocusTrigger, setCapsuleFocusTrigger] = useState(0)
  const [mergingVideos, setMergingVideos] = useState(false)
  const [filmModal, setFilmModal] = useState<{
    sectionId?: string | undefined
    sectionTitle?: string | undefined
    clipNodeIds: string[]
    defaultTitle: string
  } | null>(null)
  const [filmMergeError, setFilmMergeError] = useState<string | undefined>(undefined)
  const [bakingSketch, setBakingSketch] = useState(false)
  const [batchModal, setBatchModal] = useState<
    | { mode: 'images'; scope: 'all' | 'selected' | { sectionId: string } }
    | { mode: 'videos'; scope: 'selected' | { sectionId: string } }
    | { mode: 'rework'; nodeIds: string[] }
    | null
  >(null)
  const [batchRun, setBatchRun] = useState<{ mode: 'images' | 'videos' | 'rework'; progress: BatchRunProgress } | null>(null)
  const [dismissedImageHintKey, setDismissedImageHintKey] = useState('')
  const [dismissedReworkKey, setDismissedReworkKey] = useState('')
  const batchAbortRef = useRef<AbortController | null>(null)
  const [tasksOpen, setTasksOpen] = useState(false)
  const [storyEditorNode, setStoryEditorNode] = useState<string>()
  const [promptImagePickerNodeId, setPromptImagePickerNodeId] = useState<string | null>(null)
  const [quickAdd, setQuickAdd] = useState<{
    sourceNodeId?: string
    screenPos: { x: number; y: number }
    flowPos: { x: number; y: number }
  } | null>(null)
  const connectStartRef = useRef<{ nodeId: string; handleType: 'source' | 'target' } | null>(null)
  const didConnectRef = useRef(false)
  const [isConnecting, setIsConnecting] = useState(false)
  const pollTimersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      batchAbortRef.current?.abort()
      for (const timer of pollTimersRef.current.values()) clearTimeout(timer)
      pollTimersRef.current.clear()
    }
  }, [])

  // Load available video channels once on mount (read-only).
  useEffect(() => {
    let active = true
    void fetch(`${VIDEO_STUDIO_ROUTE}?channels=1`, { credentials: 'same-origin' })
      .then(res => res.ok ? res.json() : null)
      .then((data: { channels?: VideoStudioState['channels']; defaultSource?: string } | null) => {
        if (!active) return
        setVideoChannels(data?.channels ?? [])
        setDefaultVideoSource(data?.defaultSource)
      })
      .catch(() => {
        if (active) setVideoChannels([])
      })
    return () => { active = false }
  }, [])

  // Live preview state during freehand drawing or arrow annotation.
  const [draftPoints, setDraftPoints] = useState<[number, number, number][] | null>(null)
  const [draftArrow, setDraftArrow] = useState<ArrowEndpoints | null>(null)

  const instanceIdRef = useRef(`rf-${Math.random().toString(36).slice(2, 10)}`)
  const nodesRef = useRef<CanvasNode[]>(nodes)
  nodesRef.current = nodes
  const edgesRef = useRef<Edge[]>(edges)
  edgesRef.current = edges

  const loadedRef = useRef(false)
  const suppressBroadcastRef = useRef(false)
  const broadcastRef = useRef<BroadcastChannel | null>(null)
  const syncListenersRef = useRef(new Set<(acknowledgeDelivery?: boolean) => void>())
  const retrySyncRef = useRef<() => void>(() => {})

  const historyRef = useRef<{ past: Array<{ nodes: CanvasNode[]; edges: Edge[] }>; future: Array<{ nodes: CanvasNode[]; edges: Edge[] }> }>({ past: [], future: [] })
  const lastStrokeMetaRef = useRef<{ nodeId: string; at: number } | null>(null)
  const drawStartRef = useRef<{ x: number; y: number } | null>(null)
  const erasingRef = useRef(false)
  const wrapperRef = useRef<HTMLDivElement | null>(null)
  const pinch = useMemo(() => createCanvasPinchMarker(wrapperRef), [])
  useEffect(() => pinch.clear, [pinch])
  const fittingAll = useRef(false)
  const fitContent = useCallback(({ nodes: targets, duration, maxZoom = 1.25 }: {
    nodes?: { id: string }[]; duration: number; maxZoom?: number
  }) => {
    const canvas = wrapperRef.current
    if (!canvas || !canvas.clientWidth || !canvas.clientHeight) return
    const ids = targets && new Set(targets.map(item => item.id))
    const visible = reactFlow.getNodes().filter(n => !n.hidden && (!ids || ids.has(n.id)))
    if (!visible.length) return
    const area = canvasArea(canvas, visible.some(n => n.selected && (n.type === 'image' || n.type === 'video')))
    if (area.bottom <= area.top || area.right <= area.left) return
    const bounds = reactFlow.getNodesBounds(visible)
    fittingAll.current = !targets
    void reactFlow.setViewport(fitCanvas(bounds, area, maxZoom), { duration })
  }, [reactFlow])

  // Keep a saved camera when it still shows a complete card. A much smaller
  // sidebar can otherwise reopen on an empty patch of the same workspace.
  useEffect(() => {
    const canvas = wrapperRef.current
    if (!canvasLoaded || !canvas || !workspaceReady) return
    let handle = 0
    const check = () => {
      cancelAnimationFrame(handle)
      handle = requestAnimationFrame(() => {
        const area = canvasArea(canvas)
        if (area.bottom <= area.top || area.right <= area.left) return
        const view = reactFlow.getViewport()
        const visible = !fittingAll.current && reactFlow.getNodes().some(n => {
          if (n.hidden || n.type === 'section') return false
          const width = n.measured?.width ?? n.width
          const height = n.measured?.height ?? n.height
          if (!width || !height) return false
          const x = n.position.x * view.zoom + view.x
          const y = n.position.y * view.zoom + view.y
          return x >= area.left - 1 && y >= area.top - 1
            && x + width * view.zoom <= area.right + 1 && y + height * view.zoom <= area.bottom + 1
        })
        if (!visible) fitContent({ duration: 0 })
      })
    }
    const observer = new ResizeObserver(check)
    observer.observe(canvas)
    return () => { observer.disconnect(); cancelAnimationFrame(handle) }
  }, [canvasLoaded, workspaceReady, reactFlow, fitContent])
  const localImageInputRef = useRef<HTMLInputElement | null>(null)

  const notifySync = useCallback((acknowledgeDelivery = false) => {
    for (const listener of syncListenersRef.current) listener(acknowledgeDelivery)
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

  /**
   * 分区感知的节点变更处理。
   * 为什么不用 React Flow 的 parentId：子节点会切换到相对坐标，连线、派生定位、选区导出都要做坐标换算。
   * 这里改为拖动分区时把同一 (dx, dy) 平移到所有 sectionId 成员，全部保持世界坐标。
   */
  const handleNodesChange: OnNodesChange<CanvasNode> = useCallback(changes => {
    setNodes(prev => {
      const prevById = new Map<string, CanvasNode>()
      for (const n of prev) prevById.set(n.id, n)

      let next = changes.applyTo(prev)
      const deltasBySectionId = new Map<string, { dx: number; dy: number }>()
      const alreadyMovedIds = new Set<string>()
      let hasSelectChange = false

      for (const node of next) {
        const old = prevById.get(node.id)
        if (old === undefined) continue
        if (Boolean(old.selected) !== Boolean(node.selected)) hasSelectChange = true
        const dx = node.position.x - old.position.x
        const dy = node.position.y - old.position.y
        if (dx !== 0 || dy !== 0) {
          alreadyMovedIds.add(node.id)
          if (node.type === 'section') deltasBySectionId.set(node.id, { dx, dy })
        }
      }

      if (deltasBySectionId.size > 0) next = translateSectionMembers(next, deltasBySectionId, alreadyMovedIds)
      // Deleting a section frame (Backspace) only removes the wrapper; members stay.
      if (next.length < prev.length) next = pruneOrphanSectionRefs(next)
      // Marquee inside a section selects inner nodes only, not the enclosing frame.
      if (hasSelectChange) {
        const counts = new Map<string, { total: number; selected: number }>()
        for (const node of next) {
          const secId = getNodeSectionId(node)
          if (secId === undefined) continue
          const entry = counts.get(secId) ?? { total: 0, selected: 0 }
          entry.total += 1
          if (node.selected === true) entry.selected += 1
          counts.set(secId, entry)
        }
        next = next.map(node => {
          if (node.type !== 'section' || node.selected !== true) return node
          const c = counts.get(node.id)
          return c !== undefined && c.selected > 0 && c.selected < c.total ? { ...node, selected: false } : node
        })
      }
      return next
    })
  }, [setNodes])

  const handleNodeDragStart = useCallback(() => {
    pushHistorySnapshot(nodesRef.current, edgesRef.current)
  }, [pushHistorySnapshot])

  const handleNodeDragStop = useCallback((_event: unknown, _node: CanvasNode, draggedNodes: CanvasNode[]) => {
    const movedIds = new Set<string>()
    for (const item of draggedNodes) {
      if (item.type !== 'section') movedIds.add(item.id)
    }
    if (movedIds.size === 0) return
    setNodes(prev => reconcileSectionMembershipOnDrop(prev, movedIds))
  }, [setNodes])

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

  const bucketKey = canvasBucketKey(workspaceId)
  const workspaceIdRef = useRef<string | undefined>(workspaceId)
  workspaceIdRef.current = workspaceId
  const activeBucketRef = useRef<string>(bucketKey)
  const appliedMutationIdsRef = useRef<string[]>([])
  const appliedMutationSetRef = useRef<Set<string>>(new Set())
  const langRef = useRef<UiLanguage>(lang)
  langRef.current = lang
  const onToastRef = useRef(onToast)
  onToastRef.current = onToast
  const videoChannelsRef = useRef(videoChannels)
  videoChannelsRef.current = videoChannels
  const defaultVideoSourceRef = useRef(defaultVideoSource)
  defaultVideoSourceRef.current = defaultVideoSource

  // Notify host sync & debounce persist to IndexedDB on node/edge changes.
  const pendingSaveRef = useRef<{ timer: ReturnType<typeof setTimeout>; save: () => void } | null>(null)
  const loadedBucketRef = useRef<string | null>(null)
  const prevWorkspaceIdRef = useRef<string | undefined>(workspaceId)
  const flushSaveForBucket = useCallback((targetWorkspaceId: string | undefined, targetBucket: string) => {
    if (pendingSaveRef.current !== null) {
      clearTimeout(pendingSaveRef.current.timer)
      pendingSaveRef.current = null
    }
    if (!loadedRef.current || loadedBucketRef.current !== targetBucket) return
    const doc: CanvasDocumentV1 = {
      version: 1,
      nodes: nodesRef.current,
      edges: edgesRef.current,
      viewport: reactFlow.getViewport(),
      updatedAt: Date.now(),
    }
    void saveCanvasDocument(doc, targetWorkspaceId)
  }, [reactFlow])

  useEffect(() => {
    notifySync()
    if (!loadedRef.current || loadedBucketRef.current !== activeBucketRef.current) return
    const currentWorkspaceId = prevWorkspaceIdRef.current
    const currentBucket = activeBucketRef.current
    if (pendingSaveRef.current) clearTimeout(pendingSaveRef.current.timer)
    const save = () => {
      pendingSaveRef.current = null
      if (!loadedRef.current || loadedBucketRef.current !== currentBucket) return
      const doc: CanvasDocumentV1 = {
        version: 1,
        nodes: nodesRef.current,
        edges: edgesRef.current,
        viewport: reactFlow.getViewport(),
        updatedAt: Date.now(),
      }
      void saveCanvasDocument(doc, currentWorkspaceId)
      if (!suppressBroadcastRef.current) {
        const msg: CanvasBroadcastMessage = {
          type: 'updated',
          sender: instanceIdRef.current,
          bucketKey: currentBucket,
          document: doc,
        }
        try { broadcastRef.current?.postMessage(msg) } catch { /* ignore */ }
      }
      suppressBroadcastRef.current = false
    }
    pendingSaveRef.current = { timer: setTimeout(save, 350), save }
  }, [edges, nodes, notifySync, reactFlow])

  // Listen to BroadcastChannel updates scoped strictly to the active workspace bucket.
  useEffect(() => {
    const channel = openCanvasBroadcast()
    broadcastRef.current = channel
    if (channel !== null) {
      channel.onmessage = (event: MessageEvent<CanvasBroadcastMessage>) => {
        const msg = event.data
        if (msg.sender === instanceIdRef.current) return
        if (msg.bucketKey !== activeBucketRef.current) return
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
      // Leaving the canvas tab unmounts this editor without switching workspaces.
      // Finish only the pending write, using the bucket captured when it was scheduled.
      const pending = pendingSaveRef.current
      if (pending) {
        clearTimeout(pending.timer)
        pending.save()
      }
      channel?.close()
      broadcastRef.current = null
    }
  }, [setEdges, setNodes])

  // Load persisted document per workspace bucket once `workspaceReady` is true.
  // Flush the previous bucket before switching so rapid workspace changes never lose edits.
  useEffect(() => {
    if (!workspaceReady) return
    const previousBucket = activeBucketRef.current
    const previousWorkspaceId = prevWorkspaceIdRef.current
    if (loadedBucketRef.current !== null && loadedBucketRef.current !== bucketKey) {
      flushSaveForBucket(previousWorkspaceId, previousBucket)
      batchAbortRef.current?.abort()
      batchAbortRef.current = null
      setBatchRun(null)
      setTasksOpen(false)
      setBatchModal(null)
      for (const timer of pollTimersRef.current.values()) clearTimeout(timer)
      pollTimersRef.current.clear()
      historyRef.current = { past: [], future: [] }
      setCanUndo(false)
      setCanRedo(false)
      setEraseSession(null)
      setQuickAdd(null)
      appliedMutationIdsRef.current = []
      appliedMutationSetRef.current.clear()
      loadedRef.current = false
      setCanvasLoaded(false)
      suppressBroadcastRef.current = true
      setNodes([])
      setEdges([])
    }
    activeBucketRef.current = bucketKey
    prevWorkspaceIdRef.current = workspaceId
    notifySync()

    let active = true
    void loadCanvasDocument(workspaceId).then(doc => {
      if (!active) return
      if (doc !== null) {
        // Drop stale running placeholders left behind by a hard browser reload.
        const rawLive = doc.nodes.filter(node =>
          !(node.type === 'image' && node.data.pending?.status === 'running' && !isMaskJobRunning(node.data.pending.jobId)),
        )
        // Self-heal persisted VideoNode dimensions if orientation drifted from data.size,
        // and strip any transient ImageNode generating state left by a hard reload or older save.
        const liveNodes = rawLive.map(node => {
          if (node.type === 'image' && node.data.generating && node.data.generating.job?.nodeId !== node.id) {
            const { generating: _discardedGenerating, ...restData } = node.data
            return { ...node, data: restData }
          }
          if (node.type !== 'video') return node
          const targetDim = videoNodeDisplaySize(node.data.size)
          const curW = node.width ?? targetDim.w
          const curH = node.height ?? targetDim.h
          const targetRatio = targetDim.w / targetDim.h
          const curRatio = curW / Math.max(1, curH)
          if (Math.abs(Math.log(curRatio / targetRatio)) > 0.15) {
            return { ...node, width: targetDim.w, height: targetDim.h, style: { width: targetDim.w, height: targetDim.h } }
          }
          return node
        })
        const liveIds = new Set(liveNodes.map(node => node.id))
        const liveEdges = doc.edges.filter(edge => liveIds.has(edge.source) && liveIds.has(edge.target))
        suppressBroadcastRef.current = true
        setNodes(orderSectionsFirst(pruneOrphanSectionRefs(liveNodes)))
        setEdges(liveEdges)
        fittingAll.current = false
        void reactFlow.setViewport(doc.viewport, { duration: 0 })
        // Crash-safe recovery: only resume read-only polling on persisted planIds, never resubmit generate.
        for (const node of liveNodes) {
          if (
            node.type === 'video'
            && node.data.planId !== undefined
            && (node.data.status === 'submitting' || node.data.status === 'processing' || node.data.status === 'downloading')
          ) {
            startPlanPollRef.current(node.id, node.data.planId)
          }
        }
      }
      loadedBucketRef.current = bucketKey
      loadedRef.current = true
      setCanvasLoaded(true)
    })

    return () => {
      active = false
    }
  }, [bucketKey, flushSaveForBucket, notifySync, reactFlow, setEdges, setNodes, workspaceId, workspaceReady])

  // Register controller handles for external clear/deselect/layout actions.
  const handleAutoLayoutRef = useRef<() => void>(() => {})
  useEffect(() => {
    const controller: CanvasControllerHandle = {
      bucketKey: () => activeBucketRef.current,
      clear: () => {
        if (pendingSaveRef.current) clearTimeout(pendingSaveRef.current.timer)
        pendingSaveRef.current = null
        setLandingError(false)
        setEraseSession(null)
        historyRef.current = { past: [], future: [] }
        setCanUndo(false)
        setCanRedo(false)
        setNodes([])
        setEdges([])
        void reactFlow.setViewport({ x: 0, y: 0, zoom: 1 }, { duration: cameraDuration(150) })
        const msg: CanvasBroadcastMessage = {
          type: 'cleared',
          sender: instanceIdRef.current,
          bucketKey: activeBucketRef.current,
        }
        try { broadcastRef.current?.postMessage(msg) } catch { /* ignore */ }
      },
      deselect: () => {
        setNodes(prev => prev.some(n => n.selected) ? prev.map(n => n.selected ? { ...n, selected: false } : n) : prev)
      },
      autoLayout: () => {
        handleAutoLayoutRef.current()
      },
    }
    mountedControllers.add(controller)
    return () => { mountedControllers.delete(controller) }
  }, [reactFlow, setEdges, setNodes])

  // Register host mirror sync + mutation long-poll channel.
  useEffect(() => {
    const handle: CanvasSyncHandle = startCanvasSync({
      id: instanceIdRef.current,
      getNodes: () => nodesRef.current,
      getSelectedNodes: () => nodesRef.current.filter(node => node.selected && !(node.type === 'image' && node.data.pending !== undefined)),
      getEdges: () => edgesRef.current,
      getWorkspaceId: () => workspaceIdRef.current,
      subscribe: listener => {
        syncListenersRef.current.add(listener)
        return () => { syncListenersRef.current.delete(listener) }
      },
    }, setSyncStatus, {
      onMutationBatch: batch => {
        if (appliedMutationSetRef.current.has(batch.mutationId)) {
          return {
            clientInstance: handle.clientInstance,
            mutationId: batch.mutationId,
            ok: true,
            appliedNodeIds: [],
            appliedEdgeIds: [],
          }
        }
        const channels = videoChannelsRef.current
        const preferredId = defaultVideoSourceRef.current
        const defaultChan = (preferredId ? channels?.find(c => c.id === preferredId) : undefined)
          ?? channels?.find(c => c.configured)
        const defaultVideoChannel: DefaultVideoChannelHint | undefined = defaultChan === undefined
          ? undefined
          : {
              provider: defaultChan.provider,
              ...(defaultChan.provider === 'openai-compat' && defaultChan.channel ? { channel: defaultChan.channel } : {}),
              model: defaultChan.model,
            }
        const result = applyCanvasMutationBatch(
          { nodes: nodesRef.current, edges: edgesRef.current },
          batch,
          { lang: langRef.current, defaultVideoChannel },
        )
        appliedMutationSetRef.current.add(batch.mutationId)
        appliedMutationIdsRef.current.push(batch.mutationId)
        if (appliedMutationIdsRef.current.length > 200) {
          const evicted = appliedMutationIdsRef.current.shift()
          if (evicted !== undefined) appliedMutationSetRef.current.delete(evicted)
        }

        if (result.changed) {
          pushHistorySnapshot(nodesRef.current, edgesRef.current)
          nodesRef.current = result.nodes
          edgesRef.current = result.edges
          setNodes(result.nodes)
          setEdges(result.edges)
          const addedCount = result.appliedNodeIds.length
          const edgeCount = result.appliedEdgeIds.length
          const revisedCount = result.revisedNodeIds.length
          const currentLang = langRef.current
          if (revisedCount > 0) {
            setDismissedReworkKey('')
            onToastRef.current?.(pickLocaleText(currentLang, {
              zh: `AI 审片已改写 ${revisedCount} 个节点（未自动扣费，可点顶部确认条仅重跑已修改节点）`,
              en: `AI review revised ${revisedCount} node(s) (no auto-billing; use the top bar to rerun only modified nodes)`,
            }))
          } else if (addedCount > 0 || edgeCount > 0) {
            onToastRef.current?.(pickLocaleText(currentLang, {
              zh: `AI 已编排画布（${addedCount} 节点 / ${edgeCount} 连线，草稿态，Ctrl+Z 可撤销）`,
              en: `AI updated canvas (${addedCount} nodes / ${edgeCount} edges, draft only, Ctrl+Z to undo)`,
            }))
          }
          const focusTargets = result.focusNodeIds.length > 0
            ? result.focusNodeIds.map(id => ({ id }))
            : revisedCount > 0
              ? result.revisedNodeIds.map(id => ({ id }))
              : undefined
          requestAnimationFrame(() => {
            fitContent({
              ...(focusTargets === undefined ? {} : { nodes: focusTargets }),
              maxZoom: 1.25,
              duration: cameraDuration(240),
            })
          })
          // Asynchronously populate preview data URLs for any attachment-backed nodes.
          if (result.rehydrateNodeIds.length > 0) {
            const addedById = new Map(result.nodes.map(n => [n.id, n]))
            for (const id of result.rehydrateNodeIds) {
              const target = addedById.get(id)
              const attachment = target?.type === 'prompt' || target?.type === 'image' ? target.data.attachment : undefined
              if (attachment === undefined) continue
              void fetchAttachmentBlob(attachment)
                .then(blobToDataUrl)
                .then(dataUrl => {
                  if (!mountedRef.current) return
                  setNodes(prev => prev.map(n => {
                    if (n.id !== id) return n
                    if (n.type === 'prompt' && !n.data.imageSrc) {
                      return { ...n, data: { ...n.data, imageSrc: dataUrl } }
                    }
                    if (n.type === 'image' && n.data.src.length === 0) {
                      return { ...n, data: { ...n.data, src: dataUrl } }
                    }
                    return n
                  }))
                })
                .catch(() => { /* fallback keeps attachment ref intact */ })
            }
          }
        }

        return {
          clientInstance: handle.clientInstance,
          mutationId: batch.mutationId,
          ok: true,
          appliedNodeIds: result.appliedNodeIds,
          appliedEdgeIds: result.appliedEdgeIds,
          ...(result.removedNodeIds.length > 0 ? { removedNodeIds: result.removedNodeIds } : {}),
          ...(result.skippedOps.length > 0 ? { skippedOps: result.skippedOps } : {}),
        }
      },
    })
    retrySyncRef.current = () => handle.retry()
    return () => {
      handle()
      retrySyncRef.current = () => {}
    }
  }, [pushHistorySnapshot, reactFlow, setEdges, setNodes])

  // Register one-shot landing consumer.
  const getViewportCenter = useCallback((): { x: number; y: number } => {
    const rect = wrapperRef.current?.getBoundingClientRect()
    if (rect === undefined || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 }
    return reactFlow.screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 })
  }, [reactFlow])

  useEffect(() => {
    if (!canvasLoaded) return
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
          if (!added.length && items.some(item => item.requiresStateAck)) notifySync(true)
          requestAnimationFrame(() => {
            fitContent({
              nodes: focusIds.map(id => ({ id })),
              maxZoom: 1.5,
              duration: cameraDuration(240),
            })
          })
        }
      }
      return true
    })
  }, [canvasLoaded, getViewportCenter, notifySync, reactFlow, setEdges, setNodes])

  // Register one-shot video landing consumer from Gallery history.
  useEffect(() => {
    if (!canvasLoaded) return
    let active = true
    return registerTlVideoLandingConsumer(async items => {
      const generation = getTlLandingGeneration()
      if (!active || generation !== getTlLandingGeneration()) return false
      const currentNodes = nodesRef.current
      const existingByAssetId = new Map<string, CanvasVideoNode>()
      for (const node of currentNodes) {
        if (node.type === 'video' && node.data.asset?.id) {
          existingByAssetId.set(node.data.asset.id, node)
        }
      }
      const focusIds: string[] = []
      const freshVideos: { video: VideoAsset; focus?: boolean | undefined }[] = []
      const seen = new Set<string>()
      for (const item of items) {
        const existing = existingByAssetId.get(item.video.id)
        if (existing !== undefined) {
          if (item.focus) focusIds.push(existing.id)
          continue
        }
        if (seen.has(item.video.id)) continue
        seen.add(item.video.id)
        freshVideos.push(item)
      }
      if (freshVideos.length === 0 && focusIds.length === 0) return true
      const center = getViewportCenter()
      const baseShotNumber = currentNodes.filter(n => n.type === 'video').length
      const created: CanvasVideoNode[] = []
      const gap = 48
      let cursorX = center.x - ((freshVideos.length - 1) * (340 + gap)) / 2
      for (let i = 0; i < freshVideos.length; i++) {
        const entry = freshVideos[i]!
        const asset = entry.video
        const ratio = asset.size && asset.size.includes(':')
          ? asset.size
          : inferVideoRatio(asset.width, asset.height)
        const dim = videoNodeDisplaySize(ratio)
        const trimmedPrompt = asset.prompt.trim()
        const title = trimmedPrompt.length > 0
          ? (trimmedPrompt.length > 24 ? `${trimmedPrompt.slice(0, 24)}…` : trimmedPrompt)
          : pickLocaleText(lang, {
              zh: `镜头 ${baseShotNumber + i + 1}`,
              en: `Shot ${baseShotNumber + i + 1}`,
            })
        const provider = VIDEO_PROVIDERS.find(p => p === asset.provider)
        const id = createId('vid')
        const position = findFreePosition(
          { x: cursorX - dim.w / 2, y: center.y - dim.h / 2 },
          dim,
          [...currentNodes, ...created],
        )
        const node: CanvasVideoNode = {
          id,
          type: 'video',
          position,
          width: dim.w,
          height: dim.h,
          style: { width: dim.w, height: dim.h },
          data: {
            kind: 'video',
            title,
            prompt: asset.prompt,
            size: ratio,
            seconds: String(Math.max(1, Math.round(asset.seconds || 5))),
            status: 'completed',
            asset,
            versions: [{ asset, prompt: asset.prompt, createdAt: asset.createdAt }],
            activeVersion: 0,
            ...(provider !== undefined ? { provider } : {}),
            ...(asset.model ? { model: asset.model } : {}),
          },
        }
        created.push(node)
        if (entry.focus) focusIds.push(id)
        cursorX += dim.w + gap
      }
      setNodes(prev => {
        const existingAssetIds = new Set<string>()
        for (const n of prev) {
          if (n.type === 'video' && n.data.asset?.id) existingAssetIds.add(n.data.asset.id)
        }
        const uniqueCreated = created.filter(n => !n.data.asset?.id || !existingAssetIds.has(n.data.asset.id))
        const merged = [...prev, ...uniqueCreated]
        if (focusIds.length === 0) return merged
        const focusSet = new Set(focusIds)
        return merged.map(n => ({ ...n, selected: focusSet.has(n.id) }))
      })
      if (focusIds.length > 0) {
        requestAnimationFrame(() => {
          fitContent({
            nodes: focusIds.map(id => ({ id })),
            maxZoom: 1.5,
            duration: cameraDuration(240),
          })
        })
      }
      return true
    })
  }, [canvasLoaded, getViewportCenter, lang, reactFlow, setNodes])

  // Register one-shot inspiration landing consumer from Inspiration tab.
  useEffect(() => {
    if (!canvasLoaded) return
    let active = true
    return registerTlInspirationLandingConsumer(async items => {
      const generation = getTlLandingGeneration()
      if (!active || generation !== getTlLandingGeneration()) return false
      if (items.length === 0) return true
      const center = getViewportCenter()
      const simulatedNodes: CanvasNode[] = [...nodesRef.current]
      const simulatedEdges: Edge[] = [...edgesRef.current]
      const addedNodes: CanvasNode[] = []
      const addedEdges: Edge[] = []
      const focusIds: string[] = []
      let selectId: string | undefined

      for (const item of items) {
        const useStyleCard = item.asStyleCard === true || item.imageDataUrl !== undefined
        if (useStyleCard) {
          const styleSize = { w: 248, h: 210 }
          const stylePos = findFreePosition(
            { x: center.x - 280, y: center.y - 105 },
            styleSize,
            simulatedNodes,
          )
          const styleId = createId('style')
          const styleNode: CanvasPromptNode = {
            id: styleId,
            type: 'prompt',
            position: stylePos,
            width: styleSize.w,
            height: styleSize.h,
            style: { width: styleSize.w, height: styleSize.h },
            data: {
              kind: 'prompt',
              title: item.title || pickLocaleText(lang, { zh: '灵感风格卡', en: 'Inspiration Style' }),
              prompt: item.prompt,
              ...(item.imageDataUrl !== undefined ? { imageSrc: item.imageDataUrl } : {}),
            },
          }
          simulatedNodes.push(styleNode)
          addedNodes.push(styleNode)

          const imgSize = { w: 320, h: 180 }
          const imgPos = nextDerivedPosition(styleNode, imgSize, simulatedEdges, simulatedNodes)
          const imgId = createId('img')
          const imgNode: CanvasImageNode = {
            id: imgId,
            type: 'image',
            position: imgPos,
            width: imgSize.w,
            height: imgSize.h,
            style: { width: imgSize.w, height: imgSize.h },
            data: {
              kind: 'image',
              src: '',
              title: item.title || pickLocaleText(lang, { zh: '灵感画面', en: 'Inspiration Image' }),
              ratio: '16:9',
              naturalWidth: 0,
              naturalHeight: 0,
              prompt: '',
            },
          }
          const styleEdge = createDerivationEdge(styleId, imgId, edgeRoleLabel('style', lang), { role: 'style' })
          simulatedNodes.push(imgNode)
          simulatedEdges.push(styleEdge)
          addedNodes.push(imgNode)
          addedEdges.push(styleEdge)
          focusIds.push(styleId, imgId)
          selectId = imgId
        } else {
          const imgSize = { w: 320, h: 180 }
          const imgPos = findFreePosition(
            { x: center.x - 160, y: center.y - 90 },
            imgSize,
            simulatedNodes,
          )
          const imgId = createId('img')
          const imgNode: CanvasImageNode = {
            id: imgId,
            type: 'image',
            position: imgPos,
            width: imgSize.w,
            height: imgSize.h,
            style: { width: imgSize.w, height: imgSize.h },
            data: {
              kind: 'image',
              src: '',
              title: item.title || pickLocaleText(lang, { zh: '灵感画面', en: 'Inspiration Image' }),
              ratio: '16:9',
              naturalWidth: 0,
              naturalHeight: 0,
              prompt: item.prompt,
            },
          }
          simulatedNodes.push(imgNode)
          addedNodes.push(imgNode)
          focusIds.push(imgId)
          selectId = imgId
        }
      }

      if (addedNodes.length > 0) {
        pushHistorySnapshot(nodesRef.current, edgesRef.current)
        setNodes(prev => [
          ...prev.map(n => selectId !== undefined ? { ...n, selected: false } : n),
          ...addedNodes.map(n => n.id === selectId ? { ...n, selected: true } : n),
        ])
        if (addedEdges.length > 0) {
          setEdges(prev => [...prev, ...addedEdges])
        }
        if (selectId !== undefined) setCapsuleFocusTrigger(c => c + 1)
        if (focusIds.length > 0) {
          requestAnimationFrame(() => {
            fitContent({
              nodes: focusIds.map(id => ({ id })),
              maxZoom: 1.25,
              duration: cameraDuration(240),
            })
          })
        }
      }
      return true
    })
  }, [canvasLoaded, getViewportCenter, lang, pushHistorySnapshot, reactFlow, setEdges, setNodes])

  const handleAutoLayout = useCallback(() => {
    if (nodesRef.current.length < 2) return
    applyNodesWithHistory(prev => autoLayoutCanvas(prev, edgesRef.current))
    onToast?.(pickLocaleText(lang, { zh: '已自动整理画布排版', en: 'Canvas layout organized' }))
    requestAnimationFrame(() => {
      fitContent({ duration: cameraDuration(240) })
    })
  }, [applyNodesWithHistory, lang, onToast, reactFlow])
  handleAutoLayoutRef.current = handleAutoLayout

  // Auto-adopt freshly created nodes (derivations, toolbar drops) into the enclosing section.
  const knownNodeIdsRef = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!canvasLoaded) {
      knownNodeIdsRef.current = null
      return
    }
    const known = knownNodeIdsRef.current
    const currentIds = new Set(nodes.map(n => n.id))
    knownNodeIdsRef.current = currentIds
    if (known === null) return
    const fresh = new Set<string>()
    for (const id of currentIds) if (!known.has(id)) fresh.add(id)
    if (fresh.size === 0 || !nodes.some(n => n.type === 'section')) return
    const adopted = adoptNewNodesIntoSections(nodes, edgesRef.current, fresh)
    const changed = adopted.some((n, idx) => n !== nodes[idx]) || adopted.length !== nodes.length
    if (changed) setNodes(adopted)
  }, [canvasLoaded, nodes, setNodes])

  /** 把当前框选的非分区节点打包成一个分区（Ctrl+G / 顶部胶囊按钮）。 */
  const handleGroupSelectionIntoSection = useCallback(() => {
    const current = nodesRef.current
    const selectedIds = new Set(current.filter(n => n.selected === true && n.type !== 'section').map(n => n.id))
    if (selectedIds.size < 2) return
    const members = current.filter(n => selectedIds.has(n.id))
    const sectionCount = current.filter(n => n.type === 'section').length
    const title = suggestSectionTitle(members, sectionCount, pickLocaleText(lang, { zh: '工作区', en: 'Workspace' }))
    const result = createSectionFromSelection(current, selectedIds, { id: createId('section'), title })
    if (result === null) return
    pushHistorySnapshot(current, edgesRef.current)
    setNodes(result.nodes)
    onToast?.(pickLocaleText(lang, {
      zh: `已打包为分区「${result.section.data.title}」，拖动标题栏可整体移动`,
      en: `Grouped into section "${result.section.data.title}"`,
    }))
  }, [lang, onToast, pushHistorySnapshot, setNodes])
  const handleGroupSelectionRef = useRef(handleGroupSelectionIntoSection)
  handleGroupSelectionRef.current = handleGroupSelectionIntoSection

  // Only new cards request a minimal pan. Selecting a card or undoing keeps the camera.
  const revealNewNode = useRef<string | null>(null)
  useEffect(() => {
    const canvas = wrapperRef.current
    if (!canvas || !revealNewNode.current) return
    const node = nodes.find(n => n.id === revealNewNode.current)
    if (!node) return
    revealNewNode.current = null
    fittingAll.current = false
    const view = reactFlow.getViewport()
    const area = canvasArea(canvas, node.type === 'image' || node.type === 'video')
    const next = revealCard(view, node, area)
    if (next.x !== view.x || next.y !== view.y || next.zoom !== view.zoom) {
      void reactFlow.setViewport(next, { duration: cameraDuration(165) })
    }
  }, [nodes, reactFlow])

  const addNoteAt = useCallback((center: { x: number; y: number }): void => {
    const position = findFreePosition({ x: center.x - 110, y: center.y - 70 }, { w: 220, h: 140 }, nodesRef.current)
    const note: CanvasNoteNode = {
      id: createId('note'),
      type: 'note',
      position,
      width: 220,
      height: 140,
      style: { width: 220, height: 140 },
      data: { kind: 'note', text: '', bgColor: '#fef3c7' },
    }
    revealNewNode.current = note.id
    applyNodesWithHistory(prev => [...prev.map(n => ({ ...n, selected: false })), { ...note, selected: true }])
    setTool('select')
  }, [applyNodesWithHistory])

  const addTextAt = useCallback((center: { x: number; y: number }): void => {
    const position = findFreePosition({ x: center.x - 110, y: center.y - 26 }, { w: 220, h: 52 }, nodesRef.current)
    const textNode: CanvasTextNode = {
      id: createId('text'),
      type: 'text',
      position,
      width: 220,
      height: 52,
      style: { width: 220, height: 52 },
      data: { kind: 'text', text: '', fontSize: 18 },
    }
    revealNewNode.current = textNode.id
    applyNodesWithHistory(prev => {
      const next = [...prev.map(n => ({ ...n, selected: false })), { ...textNode, selected: true }]
      return adoptNewNodesIntoSections(next, edgesRef.current, new Set([textNode.id]))
    })
    setTool('select')
  }, [applyNodesWithHistory])

  // Keyboard shortcuts (guarded against editable inputs / note textarea).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (document.querySelector('dialog.ig-create-dialog[open]')) return
      if (event.defaultPrevented || event.isComposing || quickAdd !== null || eraseSession !== null || isEditableElement(event.target)) return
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
      if ((event.ctrlKey || event.metaKey) && key === 'g') {
        event.preventDefault()
        if (event.shiftKey) {
          const selectedSection = nodesRef.current.find(n => n.selected === true && n.type === 'section')
          if (selectedSection !== undefined) handleDissolveSectionRef.current(selectedSection.id)
        } else {
          handleGroupSelectionRef.current()
        }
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
      else if (key === 'a') setTool('arrow')
      else if (key === 'n') addNoteAt(getViewportCenter())
      else if (key === 't') addTextAt(getViewportCenter())
      else if (key === 'l') {
        event.preventDefault()
        handleAutoLayout()
      } else if (key === 'f') {
        fitContent({ duration: cameraDuration(200) })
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
  }, [addNoteAt, addTextAt, eraseSession, getViewportCenter, handleAutoLayout, quickAdd, reactFlow, redo, undo])

  // Clipboard image paste (Ctrl+V).
  useEffect(() => {
    const onPaste = (event: ClipboardEvent): void => {
      if (document.querySelector('dialog.ig-create-dialog[open]') || event.defaultPrevented || isEditableElement(event.target) || eraseSession !== null) return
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
      // If a single Character/Style card is selected, paste directly into its reference image slot.
      const selectedNodes = nodesRef.current.filter(n => n.selected === true)
      if (selectedNodes.length === 1 && selectedNodes[0]?.type === 'prompt') {
        handleSetPromptImageRef.current(selectedNodes[0].id, files[0]!)
        return
      }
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
    // DSH routes file pastes at document level to the last focused composer.
    // Handle images inside the canvas first. The window fallback still serves
    // an unfocused standalone canvas and skips already consumed events.
    const stage = wrapperRef.current?.closest<HTMLElement>('.ig-canvas-stage')
    stage?.addEventListener('paste', onPaste)
    window.addEventListener('paste', onPaste)
    return () => {
      stage?.removeEventListener('paste', onPaste)
      window.removeEventListener('paste', onPaste)
    }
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
    } else if (tool === 'arrow') {
      drawStartRef.current = world
      setDraftArrow({ x1: world.x, y1: world.y, x2: world.x, y2: world.y })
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
      } else if (node.type === 'arrow' && pointHitsArrowNode(wx, wy, node, 12)) {
        hitIds.add(node.id)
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
    } else if (tool === 'arrow' && drawStartRef.current !== null) {
      const start = drawStartRef.current
      setDraftArrow({ x1: start.x, y1: start.y, x2: world.x, y2: world.y })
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
    } else if (tool === 'arrow' && draftArrow !== null) {
      const arrow = draftArrow
      drawStartRef.current = null
      setDraftArrow(null)
      if (Math.hypot(arrow.x2 - arrow.x1, arrow.y2 - arrow.y1) < ARROW_MIN_LENGTH) return
      const width = Math.max(2, strokeSize / 2)
      const box = normalizeArrowPoints(arrow.x1, arrow.y1, arrow.x2, arrow.y2, width)
      const arrowNode: CanvasArrowNode = {
        id: createId('arrow'),
        type: 'arrow',
        position: { x: box.x, y: box.y },
        width: box.width,
        height: box.height,
        style: { width: box.width, height: box.height },
        selected: true,
        data: {
          kind: 'arrow',
          startX: box.startX,
          startY: box.startY,
          endX: box.endX,
          endY: box.endY,
          color: strokeColor,
          strokeWidth: width,
        },
      }
      applyNodesWithHistory(prev => {
        const next = [...prev.map(n => ({ ...n, selected: false })), arrowNode]
        return adoptNewNodesIntoSections(next, edgesRef.current, new Set([arrowNode.id]))
      })
      setTool('select')
    } else if (tool === 'eraser') {
      erasingRef.current = false
    }
  }

  // Drag & drop (internal gallery images + external OS files).
  const handleDragOverCapture = (event: ReactDragEvent<HTMLDivElement>): void => {
    if ((event.target as Element).closest('[data-reference-input], .ig-create-dialog')) return
    const types = event.dataTransfer.types
    if (!types.includes(GALLERY_IMAGE_MIME) && !types.includes('Files')) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = 'copy'
  }

  const handleDropCapture = (event: ReactDragEvent<HTMLDivElement>): void => {
    if ((event.target as Element).closest('[data-reference-input], .ig-create-dialog')) return
    if (event.dataTransfer.types.includes('Files')) {
      window.dispatchEvent(new DragEvent('dragend'))
    }
    const dropPos = reactFlow.screenToFlowPosition({ x: event.clientX, y: event.clientY })
    const hitEl = (event.target as HTMLElement | null)?.closest?.('.react-flow__node[data-id]') as HTMLElement | null
    const hitNode = hitEl?.dataset.id !== undefined ? nodesRef.current.find(n => n.id === hitEl.dataset.id) : undefined
    const item = readGalleryImageDrop(event.dataTransfer)
    if (hitNode?.type === 'prompt') {
      if (item !== undefined) {
        event.preventDefault()
        event.stopPropagation()
        void handleSetPromptAttachmentRef.current(hitNode.id, item.attachment)
        return
      }
      const droppedFiles = [...event.dataTransfer.files].filter(file => file.type.startsWith('image/'))
      if (droppedFiles.length > 0) {
        event.preventDefault()
        event.stopPropagation()
        handleSetPromptImageRef.current(hitNode.id, droppedFiles[0]!)
        return
      }
    }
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

  const stopPlanPoll = useCallback((nodeId: string) => {
    const existing = pollTimersRef.current.get(nodeId)
    if (existing !== undefined) {
      clearTimeout(existing)
      pollTimersRef.current.delete(nodeId)
    }
  }, [])

  const applyPlanUpdate = useCallback((nodeId: string, planId: string, plan: Awaited<ReturnType<typeof planRequest>>) => {
    const task = plan.task
    if (task === undefined) return
    setNodes(prev => prev.map(node => {
      if (node.id !== nodeId || node.type !== 'video') return node
      if (task.status === 'completed' && task.asset !== undefined) {
        const asset = task.asset
        const prevVersions = node.data.versions ?? []
        const existsIdx = prevVersions.findIndex(v => v.asset.id === asset.id)
        const nextVersions: CanvasVideoVersion[] = existsIdx >= 0
          ? prevVersions
          : [...prevVersions, { asset, planId, prompt: node.data.prompt, createdAt: Date.now() }]
        const nextActive = existsIdx >= 0 ? existsIdx : nextVersions.length - 1
        return {
          ...node,
          data: {
            ...node.data,
            planId,
            status: 'completed',
            progress: 100,
            error: undefined,
            resumable: undefined,
            stale: false,
            agentRevision: undefined,
            asset,
            versions: nextVersions,
            activeVersion: nextActive,
          },
        }
      }
      return {
        ...node,
        data: {
          ...node.data,
          planId,
          status: task.status,
          progress: task.progress,
          error: task.error,
          resumable: task.resumable,
        },
      }
    }))
  }, [setNodes])

  const startPlanPoll = useCallback((nodeId: string, planId: string) => {
    stopPlanPoll(nodeId)
    const tick = async (): Promise<void> => {
      if (!mountedRef.current) return
      try {
        const plan = await planRequest(planId, { action: 'read' })
        if (!mountedRef.current) return
        applyPlanUpdate(nodeId, planId, plan)
        const task = plan.task
        if (task !== undefined && isVideoTaskRunning(task)) {
          const timer = setTimeout(() => { void tick() }, 2200)
          pollTimersRef.current.set(nodeId, timer)
        } else {
          pollTimersRef.current.delete(nodeId)
          if (task?.status === 'completed') {
            onToast?.(pickLocaleText(lang, { zh: '视频生成已完成', en: 'Video generation completed' }))
          }
        }
      } catch (err) {
        if (!mountedRef.current) return
        const message = err instanceof Error ? err.message : 'Poll failed'
        setNodes(prev => prev.map(n =>
          n.id === nodeId && n.type === 'video'
            ? { ...n, data: { ...n.data, status: 'failed', error: message } }
            : n,
        ))
        pollTimersRef.current.delete(nodeId)
      }
    }
    const timer = setTimeout(() => { void tick() }, 1200)
    pollTimersRef.current.set(nodeId, timer)
  }, [applyPlanUpdate, lang, onToast, setNodes, stopPlanPoll])

  const startPlanPollRef = useRef(startPlanPoll)
  startPlanPollRef.current = startPlanPoll

  const updateImageNode = useCallback((nodeId: string, patch: Partial<CanvasImageNodeData>) => {
    setNodes(prev => prev.map(n => n.id === nodeId && n.type === 'image' ? { ...n, data: { ...n.data, ...patch } } : n))
  }, [setNodes])

  const updateVideoNode = useCallback((nodeId: string, patch: Partial<CanvasVideoNodeData>) => {
    setNodes(prev => prev.map(n => {
      if (n.id !== nodeId || n.type !== 'video') return n
      const nextData = { ...n.data, ...patch }
      if (patch.size !== undefined && patch.size !== n.data.size) {
        const dim = videoNodeDisplaySize(patch.size)
        return {
          ...n,
          width: dim.w,
          height: dim.h,
          style: { width: dim.w, height: dim.h },
          data: nextData,
        }
      }
      return { ...n, data: nextData }
    }))
  }, [setNodes])

  const updatePromptNode = useCallback((nodeId: string, patch: { title?: string | undefined; prompt?: string | undefined }) => {
    setNodes(prev => {
      const updated = prev.map(n =>
        n.id === nodeId && n.type === 'prompt'
          ? { ...n, data: { ...n.data, ...(patch.title !== undefined ? { title: patch.title } : {}), ...(patch.prompt !== undefined ? { prompt: patch.prompt } : {}) } }
          : n,
      )
      return patch.prompt !== undefined ? markDownstreamVideosStale(nodeId, updated, edgesRef.current) : updated
    })
  }, [setNodes])

  const handleSetPromptImage = useCallback((nodeId: string, file: File) => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      onToast?.(pickLocaleText(lang, { zh: '请选择 PNG、JPEG 或 WebP 图片', en: 'Choose a PNG, JPEG, or WebP image' }))
      return
    }
    void readFileAsImageData(file).then(async info => {
      let attachment: ImageAttachmentRef | undefined
      try {
        attachment = await uploadImageFile(file)
      } catch {
        // Keep local data URL so the card still works offline.
      }
      setNodes(prev => {
        const updated = prev.map(n =>
          n.id === nodeId && n.type === 'prompt'
            ? {
                ...n,
                data: {
                  ...n.data,
                  imageSrc: info.src,
                  naturalWidth: attachment?.width ?? info.width,
                  naturalHeight: attachment?.height ?? info.height,
                  ...(attachment !== undefined ? { attachment, attachmentId: String(attachment.attachmentId) } : { attachment: undefined, attachmentId: undefined }),
                },
              }
            : n,
        )
        return markDownstreamVideosStale(nodeId, updated, edgesRef.current)
      })
      onToast?.(pickLocaleText(lang, { zh: '已添加角色 / 风格参考图', en: 'Reference image added' }))
    }).catch(() => {
      onToast?.(pickLocaleText(lang, { zh: '读取图片失败，请重试', en: 'Failed to read image' }))
    })
  }, [lang, onToast, setNodes])

  const handleClearPromptImage = useCallback((nodeId: string) => {
    setNodes(prev => {
      const updated = prev.map(n =>
        n.id === nodeId && n.type === 'prompt'
          ? {
              ...n,
              data: {
                ...n.data,
                imageSrc: undefined,
                attachment: undefined,
                attachmentId: undefined,
                naturalWidth: undefined,
                naturalHeight: undefined,
              },
            }
          : n,
      )
      return markDownstreamVideosStale(nodeId, updated, edgesRef.current)
    })
  }, [setNodes])

  const handleSetPromptAttachment = useCallback(async (nodeId: string, attachment: ImageAttachmentRef, knownSrc?: string) => {
    if (attachment.mediaType === 'image/gif') {
      onToast?.(pickLocaleText(lang, { zh: '角色卡暂不支持 GIF，请改用 PNG / JPG / WebP', en: 'GIF is not supported on character cards' }))
      return
    }
    let imageSrc = knownSrc && knownSrc.length > 0 ? knownSrc : ''
    if (imageSrc.length === 0) {
      try {
        const blob = await fetchAttachmentBlob(attachment)
        imageSrc = await blobToDataUrl(blob)
      } catch {
        imageSrc = thumbUrlFor(attachment, 256)
      }
    }
    setNodes(prev => {
      const updated = prev.map(n =>
        n.id === nodeId && n.type === 'prompt'
          ? {
              ...n,
              data: {
                ...n.data,
                imageSrc,
                attachment,
                attachmentId: String(attachment.attachmentId),
                naturalWidth: attachment.width,
                naturalHeight: attachment.height,
              },
            }
          : n,
      )
      return markDownstreamVideosStale(nodeId, updated, edgesRef.current)
    })
    onToast?.(pickLocaleText(lang, { zh: '已绑定参考图', en: 'Reference image attached' }))
  }, [lang, onToast, setNodes])

  const handleSetPromptFromCanvasImage = useCallback((promptNodeId: string, imgNode: CanvasImageNode) => {
    if (imgNode.data.attachment !== undefined) {
      void handleSetPromptAttachment(promptNodeId, imgNode.data.attachment, imgNode.data.src || undefined)
      return
    }
    if (imgNode.data.src.length === 0) return
    setNodes(prev => {
      const updated = prev.map(n =>
        n.id === promptNodeId && n.type === 'prompt'
          ? {
              ...n,
              data: {
                ...n.data,
                imageSrc: imgNode.data.src,
                attachment: undefined,
                attachmentId: undefined,
                naturalWidth: imgNode.data.naturalWidth,
                naturalHeight: imgNode.data.naturalHeight,
              },
            }
          : n,
      )
      return markDownstreamVideosStale(promptNodeId, updated, edgesRef.current)
    })
    onToast?.(pickLocaleText(lang, { zh: '已绑定画布图片', en: 'Canvas image attached' }))
  }, [handleSetPromptAttachment, lang, onToast, setNodes])

  const handleCreatePromptFromImage = useCallback((imageNodeId: string) => {
    const imgNode = nodesRef.current.find((n): n is CanvasImageNode => n.id === imageNodeId && n.type === 'image')
    if (imgNode === undefined) return
    const pos = nextDerivedPosition(imgNode, { w: 248, h: 210 }, edgesRef.current, nodesRef.current)
    const count = nodesRef.current.filter(n => n.type === 'prompt').length + 1
    const rawTitle = (imgNode.data.title || imgNode.data.name || '').replace(/\.(png|jpe?g|webp|gif)$/i, '').trim()
    const title = rawTitle.length > 0 ? rawTitle : pickLocaleText(lang, { zh: `角色/风格卡 ${count}`, en: `Character/Style ${count}` })
    const promptNode: CanvasPromptNode = {
      id: createId('style'),
      type: 'prompt',
      position: pos,
      width: 248,
      height: 210,
      style: { width: 248, height: 210 },
      selected: true,
      data: {
        kind: 'prompt',
        title,
        prompt: imgNode.data.prompt ?? '',
        ...(imgNode.data.src.length > 0 ? { imageSrc: imgNode.data.src } : {}),
        ...(imgNode.data.attachment !== undefined ? { attachment: imgNode.data.attachment, attachmentId: String(imgNode.data.attachment.attachmentId) } : {}),
        naturalWidth: imgNode.data.naturalWidth,
        naturalHeight: imgNode.data.naturalHeight,
      },
    }
    pushHistorySnapshot(nodesRef.current, edgesRef.current)
    setNodes(prev => [...prev.map(n => ({ ...n, selected: false })), promptNode])
    setCapsuleFocusTrigger(c => c + 1)
    onToast?.(pickLocaleText(lang, { zh: '已创建角色 / 风格卡，可继续补充设定词', en: 'Created character / style card' }))
    requestAnimationFrame(() => {
      fitContent({ nodes: [{ id: imgNode.id }, { id: promptNode.id }], maxZoom: 1.25, duration: cameraDuration(220) })
    })
  }, [lang, onToast, pushHistorySnapshot, reactFlow, setNodes])

  const handleSetPromptImageRef = useRef(handleSetPromptImage)
  handleSetPromptImageRef.current = handleSetPromptImage
  const handleSetPromptAttachmentRef = useRef(handleSetPromptAttachment)
  handleSetPromptAttachmentRef.current = handleSetPromptAttachment

  const handleDetachEdge = useCallback((edgeId: string) => {
    const removed = edgesRef.current.find(e => e.id === edgeId)
    pushHistorySnapshot(nodesRef.current, edgesRef.current)
    setEdges(prev => prev.filter(e => e.id !== edgeId))
    if (removed !== undefined) {
      setNodes(prev => prev.map(n =>
        n.id === removed.target && n.type === 'video' && n.data.status === 'completed'
          ? { ...n, data: { ...n.data, stale: true } }
          : n,
      ))
    }
  }, [pushHistorySnapshot, setEdges, setNodes])

  const handleSwapVideoFrames = useCallback((nodeId: string) => {
    pushHistorySnapshot(nodesRef.current, edgesRef.current)
    setEdges(prev => prev.map(edge => {
      if (edge.target !== nodeId) return edge
      const role = getEdgeRole(edge)
      if (role === 'first') {
        return createDerivationEdge(edge.source, edge.target, edgeRoleLabel('last', lang), { role: 'last' })
      }
      if (role === 'last') {
        return createDerivationEdge(edge.source, edge.target, edgeRoleLabel('first', lang), { role: 'first' })
      }
      return edge
    }))
    setNodes(prev => prev.map(n =>
      n.id === nodeId && n.type === 'video' && n.data.status === 'completed'
        ? { ...n, data: { ...n.data, stale: true } }
        : n,
    ))
  }, [lang, pushHistorySnapshot, setEdges, setNodes])

  const ensureImageAttachment = useCallback(async (imgNode: CanvasImageNode): Promise<ImageAttachmentRef> => {
    if (imgNode.data.attachment !== undefined) return imgNode.data.attachment
    const blob = await resolveNodeBlob(imgNode)
    const mime = blob.type || 'image/png'
    const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png'
    const file = new File([blob], imgNode.data.name || `${imgNode.id}.${ext}`, { type: mime })
    const attachment = await uploadImageFile(file)
    setNodes(prev => prev.map(n =>
      n.id === imgNode.id && n.type === 'image'
        ? { ...n, data: { ...n.data, attachment, attachmentId: String(attachment.attachmentId) } }
        : n,
    ))
    return attachment
  }, [resolveNodeBlob, setNodes])

  const observedImageJobs = useRef(new Set<string>())
  const handleGenerateImage = useCallback(async (
    nodeId: string,
    options: ImageGenerationOptions,
    queued = false,
    resumeId?: string,
  ): Promise<boolean> => {
    const currentNodes = nodesRef.current
    const currentEdges = edgesRef.current
    const target = currentNodes.find((n): n is CanvasImageNode => n.id === nodeId && n.type === 'image')
    if (!target || activeBucketRef.current !== bucketKey || !mountedRef.current) return false
    const running = target.data.generating
    if (resumeId ? running?.job?.id !== resumeId : running && !running.error && (!queued || running.job)) return false
    const upstream = resolveUpstreamInputs(nodeId, currentNodes, currentEdges)
    const effectivePrompt = running?.job?.prompt ?? composeEffectivePrompt(upstream.combinedStylePrefix, target.data.prompt ?? '')
    if (effectivePrompt.length === 0) return false

    const profile = studioConfig?.providers.find(p => p.provider === options.provider && p.channel === options.channel)
    const quality = options.quality || profile?.defaultQuality || profile?.qualityOptions?.[0]?.value || '1K'
    const count: 1 | 2 | 4 = options.count === 2 || options.count === 4 ? options.count : 1
    const inputImages = options.inputImages ?? target.data.inputImages ?? []
    const settings = options.imageSettings ?? target.data.imageSettings
    const output = imageOutput(profile, options.model, options.ratio, settings,
      inputImages.length + upstream.referenceImages.length + upstream.styleReferenceImages.length, lang === 'zh')

    const job = running?.job ?? {
      id: imageJobId(), nodeId, prompt: effectivePrompt,
      options: { ...options, quality, inputImages, imageSettings: settings },
    }
    if (observedImageJobs.current.has(job.id)) return false
    observedImageJobs.current.add(job.id)
    const isCurrent = () => mountedRef.current && activeBucketRef.current === bucketKey
      && nodesRef.current.some(n => n.type === 'image' && n.id === nodeId && n.data.generating?.job?.id === job.id)
    if (!resumeId || running?.unknown) {
      const generating = { startedAt: running?.job ? running.startedAt : Date.now(), job }
      nodesRef.current = currentNodes.map(n => n.id === nodeId && n.type === 'image'
        ? { ...n, data: { ...n.data, generating } } : n)
      setNodes(nodesRef.current)
      flushSaveForBucket(workspaceId, bucketKey)
    }

    let uncertain: UnknownResult | undefined
    try {
      let request: string | undefined
      if (!resumeId) {
        if (output.issue) throw new Error(output.issue)
        const references: StudioReference[] = inputImages.map(attachment => ({ attachment }))
        // Place connected style references before connected image nodes.
        for (const styleRef of upstream.styleReferenceImages) {
          if (styleRef.node.data.attachment !== undefined) {
            references.push({ attachment: styleRef.node.data.attachment })
          } else if (styleRef.node.data.imageSrc && styleRef.node.data.imageSrc.length > 0) {
            const blob = await (await fetch(styleRef.node.data.imageSrc)).blob()
            const mediaType = (blob.type === 'image/jpeg' || blob.type === 'image/webp' || blob.type === 'image/gif' ? blob.type : 'image/png')
            references.push({
              mediaType,
              data: await blobToBase64Raw(blob),
              ...(styleRef.node.data.title ? { name: styleRef.node.data.title } : {}),
            })
          }
        }
        for (const ref of upstream.referenceImages) {
          if (ref.node.data.attachment !== undefined) {
            references.push({ attachment: ref.node.data.attachment })
          } else if (ref.node.data.src.length > 0) {
            const blob = await resolveNodeBlob(ref.node)
            const mediaType = (blob.type === 'image/jpeg' || blob.type === 'image/webp' || blob.type === 'image/gif' ? blob.type : 'image/png')
            references.push({
              mediaType,
              data: await blobToBase64Raw(blob),
              ...(ref.node.data.name ? { name: ref.node.data.name } : {}),
            })
          }
        }
        const mode = references.length > 0 ? 'edit' : 'generate'
        const body = {
          mode,
          provider: options.provider,
          ...(options.channel === undefined ? {} : { channel: options.channel }),
          model: options.model,
          prompt: effectivePrompt,
          ratio: options.ratio,
          quality,
          ...output.request,
          count: output.single ? 1 : count,
          ...(references.length > 0 ? { references } : {}),
          ...(workspacePath ? { workspaceRoot: workspacePath } : {}),
        }
        request = JSON.stringify(body)
      }
      if (!isCurrent()) return false
      uncertain = 'unreachable'
      const result = await canvasImageResult(job.id, isCurrent, request, workspaceId)
      if (!result) return false
      uncertain = undefined
      if ('unknown' in result) {
        uncertain = result.unknown
        throw new Error(imageJobNotice(uncertain, lang === 'zh'))
      }
      if ('error' in result) throw new Error(result.error)
      const payload = result.payload
      uncertain = 'attachment'
      const { baseTs, validItems, entries } = await storeImageReceipt(job.id, result, {
        workspaceId, prompt: effectivePrompt, provider: options.provider, channel: options.channel,
        model: options.model, aspectRatio: options.ratio, imageSize: quality,
        resolution: output.request.resolution, generationQuality: output.request.generationQuality,
        watermark: output.request.watermark,
      })
      if (!isCurrent()) return false
      if (!entries.length) throw new Error('no-image-returned')
      const partial = unverifiedLocalBatch(job.id, result.localIds, count)
      // A sparse fallback may lack the primary image. Don't put a sibling in its version stack.
      if (partial && result.localIds?.[0] !== `canvas-${job.id}-0`) {
        uncertain = 'partial'
        throw new Error(imageJobNotice(uncertain, lang === 'zh'))
      }
      const resolvedItems = await Promise.all(entries.map(async entry => ({
        ...entry, dataUrl: await blobToDataUrl(await fetchAttachmentBlob(entry.attachment)),
      })))

      // A late response must not add batch siblings to a deleted node or another canvas.
      if (!isCurrent()) return false
      const primary = resolvedItems[0]!
      const primarySize = imageDisplaySize(primary.attachment.width, primary.attachment.height)
      const incomingWorkflowEdges = edgesRef.current.filter(e =>
        e.target === nodeId && (e.data?.role === 'style' || e.data?.role === 'reference'),
      )

      const siblingNodes: CanvasImageNode[] = []
      const siblingEdges: Edge[] = []
      if (resolvedItems.length > 1) {
        const simulatedNodes: CanvasNode[] = nodesRef.current.map(n =>
          n.id === nodeId
            ? { ...n, width: primarySize.w, height: primarySize.h, style: { width: primarySize.w, height: primarySize.h } }
            : n,
        )
        const baseTitle = (target.data.title ?? target.data.name ?? pickLocaleText(lang, { zh: '画面', en: 'Image' })).trim()
        for (let i = 1; i < resolvedItems.length; i++) {
          const entry = resolvedItems[i]!
          if (simulatedNodes.some(n => n.type === 'image' && n.data.galleryId === entry.galleryId)) continue
          const sSize = imageDisplaySize(entry.attachment.width, entry.attachment.height)
          const sPos = findFreePosition(
            { x: target.position.x + primarySize.w + 48, y: target.position.y },
            sSize,
            simulatedNodes,
          )
          const sId = createId('img')
          const sibling: CanvasImageNode = {
            id: sId,
            type: 'image',
            position: sPos,
            width: sSize.w,
            height: sSize.h,
            style: { width: sSize.w, height: sSize.h },
            data: {
              kind: 'image',
              inputImages,
              imageSettings: settings,
              resultSeed: entry.seed,
              galleryId: entry.galleryId,
              attachmentId: String(entry.attachment.attachmentId),
              attachment: entry.attachment,
              src: entry.dataUrl,
              title: `${baseTitle} #${i + 1}`,
              naturalWidth: entry.attachment.width,
              naturalHeight: entry.attachment.height,
              prompt: target.data.prompt ?? effectivePrompt,
              provider: options.provider,
              model: options.model,
              generationTarget: studioTargetKey(options.provider, options.channel),
              generationModel: options.model,
              ratio: options.ratio,
              quality,
              batchCount: count,
              versions: [{
                src: entry.dataUrl,
                attachment: entry.attachment,
                attachmentId: String(entry.attachment.attachmentId),
                galleryId: entry.galleryId,
                prompt: target.data.prompt ?? effectivePrompt,
                provider: options.provider,
                model: options.model,
                naturalWidth: entry.attachment.width,
                naturalHeight: entry.attachment.height,
                createdAt: entry.createdAt,
              }],
              activeVersion: 0,
            },
          }
          siblingNodes.push(sibling)
          simulatedNodes.push(sibling)
          for (const edge of incomingWorkflowEdges) {
            const role = edge.data?.role as CanvasEdgeRole
            siblingEdges.push(createDerivationEdge(edge.source, sId, edgeRoleLabel(role, lang), { role }))
          }
        }
      }

      const applyImageResult = (prev: CanvasNode[]): CanvasNode[] => {
        const updated = prev.map(n => {
          if (n.id !== nodeId || n.type !== 'image') return n
          const prevVersions: CanvasImageVersion[] = n.data.versions !== undefined
            ? [...n.data.versions]
            : (n.data.src.length > 0 || n.data.attachment !== undefined)
              ? [{
                  src: n.data.src,
                  attachment: n.data.attachment,
                  attachmentId: n.data.attachmentId,
                  galleryId: n.data.galleryId,
                  prompt: n.data.prompt,
                  provider: n.data.provider,
                  model: n.data.model,
                  naturalWidth: n.data.naturalWidth,
                  naturalHeight: n.data.naturalHeight,
                  createdAt: baseTs - 1,
                }]
              : []
          const nextEntry: CanvasImageVersion = {
            src: primary.dataUrl,
            attachment: primary.attachment,
            attachmentId: String(primary.attachment.attachmentId),
            galleryId: primary.galleryId,
            prompt: target.data.prompt ?? effectivePrompt,
            provider: options.provider,
            model: options.model,
            naturalWidth: primary.attachment.width,
            naturalHeight: primary.attachment.height,
            createdAt: primary.createdAt,
          }
          const versions = [...prevVersions.filter(v => v.galleryId !== primary.galleryId), nextEntry]
          return {
            ...n,
            width: primarySize.w,
            height: primarySize.h,
            style: { width: primarySize.w, height: primarySize.h },
            data: {
              ...n.data,
              inputImages,
              imageSettings: settings,
              resultSeed: primary.seed,
              galleryId: primary.galleryId,
              attachmentId: String(primary.attachment.attachmentId),
              attachment: primary.attachment,
              src: primary.dataUrl,
              naturalWidth: primary.attachment.width,
              naturalHeight: primary.attachment.height,
              provider: options.provider,
              model: options.model,
              generationTarget: studioTargetKey(options.provider, options.channel),
              generationModel: options.model,
              ratio: options.ratio,
              quality,
              batchCount: count,
              versions,
              activeVersion: versions.length - 1,
              generating: partial ? { startedAt: running?.startedAt ?? baseTs, job, unknown: 'partial' as const } : undefined,
              agentRevision: undefined,
            },
          }
        })
        return markDownstreamVideosStale(nodeId, [...updated, ...siblingNodes], [...edgesRef.current, ...siblingEdges])
      }
      // Update ref synchronously so subsequent DAG batch waves immediately see the generated reference image.
      const nextNodes = applyImageResult(nodesRef.current)
      if (!target.data.src && !target.data.attachment && nextNodes.some(n => n.id === nodeId && n.selected)) {
        revealNewNode.current = nodeId
      }
      nodesRef.current = nextNodes
      setNodes(nextNodes)
      if (siblingEdges.length > 0) {
        const nextEdges = [...edgesRef.current, ...siblingEdges]
        edgesRef.current = nextEdges
        setEdges(nextEdges)
      }
      flushSaveForBucket(workspaceId, bucketKey)
      if (partial) {
        onToast?.(imageJobNotice('partial', lang === 'zh'))
        return false
      }
      if (output.request.output && (payload.gifReturnedStill || validItems.some(item => item.gifReturnedStill))) {
        onToast?.(lang === 'zh' ? '渠道只返回了静态图片，已保留结果' : 'The provider returned a still image. Result saved.')
        return true
      }
      const failedSuffix = (payload.failedCount ?? 0) > 0
        ? pickLocaleText(lang, { zh: `（${payload.failedCount} 张失败）`, en: ` (${payload.failedCount} failed)` })
        : ''
      onToast?.(
        resolvedItems.length > 1
          ? pickLocaleText(lang, { zh: `已生成 ${resolvedItems.length} 张图片${failedSuffix}`, en: `Generated ${resolvedItems.length} images${failedSuffix}` })
          : pickLocaleText(lang, { zh: `图片已生成${failedSuffix}`, en: `Image generated${failedSuffix}` }),
      )
      return true
    } catch (err) {
      const message = uncertain ? imageJobNotice(uncertain, lang === 'zh') : err instanceof Error ? err.message : 'Generation failed'
      if (!isCurrent()) return false
      // A sibling in a comparison may resolve before React commits this failure.
      const failed = nodesRef.current.map(n => n.id === nodeId && n.type === 'image'
        ? { ...n, data: { ...n.data, generating: uncertain ? { ...n.data.generating!, unknown: uncertain } : { startedAt: Date.now(), error: message } } }
        : n)
      nodesRef.current = failed
      setNodes(failed)
      flushSaveForBucket(workspaceId, bucketKey)
      onToast?.(message)
      return false
    } finally {
      observedImageJobs.current.delete(job.id)
    }
  }, [bucketKey, flushSaveForBucket, lang, onToast, resolveNodeBlob, setEdges, setNodes, studioConfig, workspaceId, workspacePath])

  // Reconnect to persisted jobs on remount, refresh or a broadcast from another tab.
  useEffect(() => {
    if (!canvasLoaded || loadedBucketRef.current !== bucketKey) return
    for (const node of nodes) {
      if (node.type !== 'image') continue
      const job = node.data.generating?.job
      if (job?.nodeId === node.id && !node.data.generating?.unknown && !observedImageJobs.current.has(job.id)) {
        void handleGenerateImage(node.id, job.options, false, job.id)
      }
    }
  }, [bucketKey, canvasLoaded, handleGenerateImage, nodes])

  const submitVideoPlan = useCallback(async (nodeId: string): Promise<string | undefined> => {
    const currentNodes = nodesRef.current
    const currentEdges = edgesRef.current
    const target = currentNodes.find((n): n is CanvasVideoNode => n.id === nodeId && n.type === 'video')
    if (!target || activeBucketRef.current !== bucketKey || ['submitting', 'processing', 'downloading'].includes(target.data.status)) return undefined
    const upstream = resolveUpstreamInputs(nodeId, currentNodes, currentEdges)
    const effectivePrompt = composeEffectivePrompt(upstream.combinedStylePrefix, target.data.prompt)
    if (effectivePrompt.length === 0) return undefined

    const activeChannel = activeVideoChannel(videoChannels, defaultVideoSource, target.data)
    if (activeChannel === undefined || !activeChannel.configured) {
      onToast?.(pickLocaleText(lang, { zh: '请先在插件设置中配置视频渠道', en: 'Configure a video channel first' }))
      return undefined
    }

    const { size, seconds } = videoParameters(activeChannel, target.data)
    const reuse = target.data.reuseDraft
    const planId = reuse?.id ?? crypto.randomUUID()
    const draft = clipInput(target.data, activeChannel, effectivePrompt, size, seconds)
    const plannedSeconds = draft.shotSeconds ? String(draft.shotSeconds.reduce((sum, n) => sum + n, 0)) : seconds
    const zh = lang === 'zh'
    setNodes(prev => prev.map(n =>
      n.id === nodeId && n.type === 'video'
        ? {
            ...n,
            data: {
              ...n.data,
              planId,
              provider: activeChannel.provider,
              channel: activeChannel.channel,
              model: activeChannel.model,
              size,
              seconds: plannedSeconds,
              status: 'submitting',
              progress: 0,
              startedAt: Date.now(),
              error: undefined,
              resumable: undefined,
              stale: false,
            },
          }
        : n,
    ))

    try {
      if (frameConflict(draft, { firstFrame: !!upstream.firstFrame, lastFrame: !!upstream.lastFrame })) {
        throw new Error(zh ? '手动添加的图片与画布连线冲突' : 'Manual frames conflict with connected frames')
      }
      const firstFrame = upstream.firstFrame ? await ensureImageAttachment(upstream.firstFrame.node) : draft.firstFrame
      const lastFrame = upstream.lastFrame ? await ensureImageAttachment(upstream.lastFrame.node) : draft.lastFrame
      let reference = draft.reference
      if (!reference && !draft.shotFrames?.some(Boolean) && !firstFrame && !lastFrame && upstream.styleReferenceImages.length > 0) {
        const refCapable = activeChannel.capabilities
          ? activeChannel.capabilities.reference
          : videoCapability(activeChannel.provider, activeChannel.model)?.reference === true
        if (refCapable) {
          const styleNode = upstream.styleReferenceImages[0]!.node
          if (styleNode.data.attachment !== undefined) {
            reference = styleNode.data.attachment
          } else if (styleNode.data.imageSrc && styleNode.data.imageSrc.length > 0) {
            const blob = await (await fetch(styleNode.data.imageSrc)).blob()
            const mime = blob.type || 'image/png'
            const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png'
            const file = new File([blob], `${styleNode.id}.${ext}`, { type: mime })
            const uploaded = await uploadImageFile(file)
            reference = uploaded
            setNodes(prev => prev.map(n =>
              n.id === styleNode.id && n.type === 'prompt'
                ? { ...n, data: { ...n.data, attachment: uploaded, attachmentId: String(uploaded.attachmentId) } }
                : n,
            ))
          }
        }
      }
      const input: VideoStudioInput = {
        ...draft,
        ...(workspaceId ? { workspaceId } : {}),
        ...(firstFrame !== undefined ? { firstFrame } : {}),
        ...(lastFrame !== undefined ? { lastFrame } : {}),
        ...(reference !== undefined ? { reference } : {}),
      }
      const issue = videoIssue(input, activeChannel, zh)
      if (issue) throw new Error(issue)
      const expected = reusableShots(reuse, draft, activeChannel.model)
      const saved = await planRequest(planId, {
        action: 'save', input, model: activeChannel.model, revision: reuse?.revision ?? 0,
      })
      if (reuse) {
        const indices = saved.reuse ?? []
        updateVideoNode(nodeId, { reuseDraft: { ...reuse, input, revision: saved.revision, model: saved.model, indices } })
        if (expected.some(index => !indices.includes(index))) {
          throw new Error(zh ? '可复用的片段已变化，请确认生成数量后再提交' : 'Reusable clips changed. Review the request count before submitting.')
        }
      }
      // If a response was lost, read the accepted task. Never replay a paid request.
      const created = await planRequest(saved.id, { action: 'generate', revision: saved.revision }).catch(async cause => {
        const recovered = await planRequest(saved.id, { action: 'read' }).catch(() => undefined)
        if (!recovered?.task) throw cause
        return recovered
      })
      if (!created.task) throw new Error(zh ? '未收到视频任务，请检查任务中心' : 'No task returned. Check Tasks before retrying.')
      updateVideoNode(nodeId, { reuseDraft: undefined })
      applyPlanUpdate(nodeId, saved.id, created)
      return saved.id
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Video generation failed'
      setNodes(prev => prev.map(n =>
        n.id === nodeId && n.type === 'video'
          ? { ...n, data: { ...n.data, status: 'failed', error: message } }
          : n,
      ))
      onToast?.(message)
      return undefined
    }
  }, [applyPlanUpdate, bucketKey, defaultVideoSource, ensureImageAttachment, lang, onToast, setNodes, updateVideoNode, videoChannels, workspaceId])

  const handleGenerateVideo = useCallback(async (nodeId: string) => {
    const planId = await submitVideoPlan(nodeId)
    if (planId !== undefined) startPlanPoll(nodeId, planId)
  }, [startPlanPoll, submitVideoPlan])

  /** Submit one video node and wait for completion without losing paid work if batch is cancelled. */
  const handleGenerateVideoAndWait = useCallback(async (nodeId: string, signal: AbortSignal): Promise<boolean> => {
    stopPlanPoll(nodeId)
    const planId = await submitVideoPlan(nodeId)
    if (planId === undefined) return false
    while (mountedRef.current) {
      if (signal.aborted) {
        // Never abandon an already-submitted paid task: hand it over to normal background polling.
        startPlanPoll(nodeId, planId)
        return false
      }
      await new Promise<void>(resolve => {
        const timer = setTimeout(() => {
          signal.removeEventListener('abort', onAbort)
          resolve()
        }, 2200)
        const onAbort = (): void => {
          clearTimeout(timer)
          resolve()
        }
        signal.addEventListener('abort', onAbort, { once: true })
      })
      if (!mountedRef.current) return false
      if (signal.aborted) {
        startPlanPoll(nodeId, planId)
        return false
      }
      try {
        const plan = await planRequest(planId, { action: 'read' })
        if (!mountedRef.current) return false
        applyPlanUpdate(nodeId, planId, plan)
        const task = plan.task
        if (task !== undefined && !isVideoTaskRunning(task)) {
          return task.status === 'completed'
        }
      } catch (err) {
        if (!mountedRef.current) return false
        const message = err instanceof Error ? err.message : 'Poll failed'
        setNodes(prev => prev.map(n =>
          n.id === nodeId && n.type === 'video'
            ? { ...n, data: { ...n.data, status: 'failed', error: message } }
            : n,
        ))
        return false
      }
    }
    return false
  }, [applyPlanUpdate, setNodes, startPlanPoll, stopPlanPoll])

  const handleResumeVideo = useCallback(async (nodeId: string) => {
    const target = nodesRef.current.find((n): n is CanvasVideoNode => n.id === nodeId && n.type === 'video')
    const planId = target?.data.planId
    if (planId === undefined) return
    try {
      const resumed = await planRequest(planId, { action: 'resume' })
      applyPlanUpdate(nodeId, planId, resumed)
      startPlanPoll(nodeId, planId)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Resume failed'
      onToast?.(message)
    }
  }, [applyPlanUpdate, onToast, startPlanPoll])

  const handleQuickCreateVideoFromImage = useCallback((imageNodeId: string) => {
    const imgNode = nodesRef.current.find((n): n is CanvasImageNode => n.id === imageNodeId && n.type === 'image')
    if (imgNode === undefined) return
    const ratio = inferVideoRatio(imgNode.data.naturalWidth, imgNode.data.naturalHeight)
    const size = videoNodeDisplaySize(ratio)
    const pos = nextDerivedPosition(imgNode, size, edgesRef.current, nodesRef.current)
    const videoId = createId('vid')
    const defaultChan = (defaultVideoSource ? videoChannels?.find(c => c.id === defaultVideoSource) : undefined)
      ?? videoChannels?.find(c => c.configured)
    const videoCount = nodesRef.current.filter(n => n.type === 'video').length + 1
    const videoNode: CanvasVideoNode = {
      id: videoId,
      type: 'video',
      position: pos,
      width: size.w,
      height: size.h,
      style: { width: size.w, height: size.h },
      selected: true,
      data: {
        kind: 'video',
        title: pickLocaleText(lang, { zh: `镜头 ${videoCount}`, en: `Shot ${videoCount}` }),
        prompt: '',
        size: ratio,
        seconds: '5',
        status: 'idle',
        ...(defaultChan !== undefined ? {
          provider: defaultChan.provider,
          ...(defaultChan.provider === 'openai-compat' && defaultChan.channel ? { channel: defaultChan.channel } : {}),
          model: defaultChan.model,
        } : {}),
      },
    }
    const edge = createDerivationEdge(imgNode.id, videoId, edgeRoleLabel('first', lang), { role: 'first' })
    pushHistorySnapshot(nodesRef.current, edgesRef.current)
    setNodes(prev => [...prev.map(n => ({ ...n, selected: false })), videoNode])
    setEdges(prev => [...prev, edge])
    setCapsuleFocusTrigger(c => c + 1)
    requestAnimationFrame(() => {
      fitContent({ nodes: [{ id: imgNode.id }, { id: videoId }], maxZoom: 1.25, duration: cameraDuration(220) })
    })
  }, [defaultVideoSource, lang, pushHistorySnapshot, reactFlow, setEdges, setNodes, videoChannels])

  const handleExtractVideoFrame = useCallback(async (nodeId: string, mode: 'tail' | 'current', chainNextVideo: boolean) => {
    const videoNode = nodesRef.current.find((n): n is CanvasVideoNode => n.id === nodeId && n.type === 'video')
    const asset = videoNode?.data.asset
    if (videoNode === undefined || asset === undefined) return
    try {
      const player = mode === 'current'
        ? wrapperRef.current?.querySelector<HTMLVideoElement>(`video[data-video-node-id="${nodeId}"]`) : undefined
      const { blob } = await grabVideoFrame(videoUrl(asset.id), frameTime(mode, player?.currentTime))
      const frameFile = new File([blob], `${mode}-${asset.id}.jpg`, { type: blob.type || 'image/jpeg' })
      const attachment = await uploadImageFile(frameFile)
      const src = await blobToDataUrl(blob)
      const imgSize = imageDisplaySize(attachment.width, attachment.height)
      const imgPos = nextDerivedPosition(videoNode, imgSize, edgesRef.current, nodesRef.current)
      const imgId = createId('frame')
      const imgNode: CanvasImageNode = {
        id: imgId,
        type: 'image',
        position: imgPos,
        width: imgSize.w,
        height: imgSize.h,
        style: { width: imgSize.w, height: imgSize.h },
        selected: !chainNextVideo,
        data: {
          kind: 'image',
          attachmentId: String(attachment.attachmentId),
          attachment,
          src,
          name: mode === 'tail' ? 'tail-frame.jpg' : 'frame.jpg',
          title: mode === 'tail'
            ? pickLocaleText(lang, { zh: '尾帧', en: 'Tail frame' })
            : pickLocaleText(lang, { zh: '抽取帧', en: 'Grabbed frame' }),
          ratio: inferVideoRatio(attachment.width, attachment.height),
          naturalWidth: attachment.width,
          naturalHeight: attachment.height,
        },
      }
      const tailEdge = createDerivationEdge(videoNode.id, imgId, edgeRoleLabel('tail', lang), { role: 'tail' })
      const addedNodes: CanvasNode[] = [imgNode]
      const addedEdges: Edge[] = [tailEdge]
      let focusId = imgId

      if (chainNextVideo) {
        const ratio = videoNode.data.size || inferVideoRatio(attachment.width, attachment.height)
        const vidSize = videoNodeDisplaySize(ratio)
        const vidPos = nextDerivedPosition(imgNode, vidSize, [...edgesRef.current, tailEdge], [...nodesRef.current, imgNode])
        const nextVideoId = createId('vid')
        const videoCount = nodesRef.current.filter(n => n.type === 'video').length + 1
        const nextVideo: CanvasVideoNode = {
          id: nextVideoId,
          type: 'video',
          position: vidPos,
          width: vidSize.w,
          height: vidSize.h,
          style: { width: vidSize.w, height: vidSize.h },
          selected: true,
          data: {
            kind: 'video',
            title: pickLocaleText(lang, { zh: `镜头 ${videoCount}`, en: `Shot ${videoCount}` }),
            prompt: '',
            size: ratio,
            seconds: videoNode.data.seconds ?? '5',
            status: 'idle',
            ...(videoNode.data.provider ? { provider: videoNode.data.provider } : {}),
            ...(videoNode.data.channel ? { channel: videoNode.data.channel } : {}),
            ...(videoNode.data.model ? { model: videoNode.data.model } : {}),
          },
        }
        addedNodes.push(nextVideo)
        addedEdges.push(createDerivationEdge(imgId, nextVideoId, edgeRoleLabel('first', lang), { role: 'first' }))
        focusId = nextVideoId
      }

      pushHistorySnapshot(nodesRef.current, edgesRef.current)
      setNodes(prev => [...prev.map(n => ({ ...n, selected: false })), ...addedNodes])
      setEdges(prev => [...prev, ...addedEdges])
      setCapsuleFocusTrigger(c => c + 1)
      onToast?.(chainNextVideo
        ? pickLocaleText(lang, { zh: '已抽尾帧并创建下一镜', en: 'Extracted tail frame & chained next shot' })
        : pickLocaleText(lang, { zh: '已抽取视频帧到画布', en: 'Extracted video frame' }))
      requestAnimationFrame(() => {
        fitContent({ nodes: addedNodes.map(n => ({ id: n.id })), maxZoom: 1.25, duration: cameraDuration(220) })
      })
      void focusId
    } catch (err) {
      const message = err instanceof Error ? err.message : pickLocaleText(lang, { zh: '抽帧失败', en: 'Frame grab failed' })
      onToast?.(message)
    }
  }, [lang, onToast, pushHistorySnapshot, reactFlow, setEdges, setNodes])

  const handleSwitchImageVersion = useCallback((nodeId: string, index: number) => {
    setNodes(prev => {
      const updated = prev.map(n => {
        if (n.id !== nodeId || n.type !== 'image') return n
        const version = n.data.versions?.[index]
        if (version === undefined) return n
        return {
          ...n,
          data: {
            ...n.data,
            src: version.src,
            attachment: version.attachment,
            attachmentId: version.attachmentId,
            galleryId: version.galleryId,
            prompt: version.prompt,
            provider: version.provider,
            model: version.model,
            naturalWidth: version.naturalWidth ?? n.data.naturalWidth,
            naturalHeight: version.naturalHeight ?? n.data.naturalHeight,
            activeVersion: index,
          },
        }
      })
      return markDownstreamVideosStale(nodeId, updated, edgesRef.current)
    })
  }, [setNodes])

  const handleSwitchVideoVersion = useCallback((nodeId: string, index: number) => {
    setNodes(prev => prev.map(n => {
      if (n.id !== nodeId || n.type !== 'video') return n
      const version = n.data.versions?.[index]
      if (version === undefined) return n
      return {
        ...n,
        data: {
          ...n.data,
          asset: version.asset,
          planId: version.planId ?? n.data.planId,
          status: 'completed',
          activeVersion: index,
        },
      }
    }))
  }, [setNodes])

  const resolveVideoPreviewFrames = useCallback((nodeId: string): { firstSrc?: string | undefined; lastSrc?: string | undefined } => {
    const upstream = resolveUpstreamInputs(nodeId, nodesRef.current, edgesRef.current)
    const preview = (node?: CanvasImageNode) => node?.data.src || (node?.data.attachment && thumbUrlFor(node.data.attachment, 320))
    const firstSrc = preview(upstream.firstFrame?.node)
    const lastSrc = preview(upstream.lastFrame?.node)
    return {
      ...(firstSrc !== undefined ? { firstSrc } : {}),
      ...(lastSrc !== undefined ? { lastSrc } : {}),
    }
  }, [])

  // Receive completion/failure/cancel events from background mask jobs.
  useEffect(() => {
    return subscribeCanvasMaskJobs(event => {
      if (canvasBucketKey(event.workspaceId) !== activeBucketRef.current) return false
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

  /** 每个分区的成员数 / 可批量首帧数 / 就绪视频数 / 已完成镜头数，驱动分区标题栏按钮。 */
  const sectionStatsById = useMemo(() => {
    const map = new Map<string, CanvasSectionStats>()
    for (const node of nodes) {
      if (node.type !== 'section') continue
      const memberIds = sectionMemberIdSet(nodes, node.id)
      if (memberIds.size === 0) {
        map.set(node.id, { memberCount: 0, draftImageCount: 0, readyVideoCount: 0, completedVideoCount: 0 })
        continue
      }
      let completedVideoCount = 0
      for (const candidate of nodes) {
        if (
          candidate.type === 'video'
          && memberIds.has(candidate.id)
          && candidate.data.status === 'completed'
          && candidate.data.asset !== undefined
          && candidate.data.isFilm !== true
        ) {
          completedVideoCount += 1
        }
      }
      map.set(node.id, {
        memberCount: memberIds.size,
        draftImageCount: planDraftImageWaves(nodes, edges, memberIds).ordered.length,
        readyVideoCount: planDraftVideoQueue(nodes, edges, memberIds).ready.length,
        completedVideoCount,
      })
    }
    return map
  }, [edges, nodes])

  const handleOpenSectionFilmModal = useCallback((sectionId: string) => {
    const section = nodesRef.current.find(n => n.id === sectionId && n.type === 'section')
    const memberIds = sectionMemberIdSet(nodesRef.current, sectionId)
    const completedClips = sortByReadingOrder(
      nodesRef.current.filter((n): n is CanvasVideoNode =>
        n.type === 'video'
        && memberIds.has(n.id)
        && n.data.status === 'completed'
        && n.data.asset !== undefined
        && n.data.isFilm !== true,
      ),
    )
    if (completedClips.length < 2) return
    const sectionTitle = section?.type === 'section' && section.data.title.trim().length > 0
      ? section.data.title.trim()
      : pickLocaleText(lang, { zh: '工作区', en: 'Section' })
    setFilmMergeError(undefined)
    setFilmModal({
      sectionId,
      sectionTitle,
      clipNodeIds: completedClips.map(c => c.id),
      defaultTitle: pickLocaleText(lang, {
        zh: `${sectionTitle} · 成片`,
        en: `${sectionTitle} · Film`,
      }),
    })
  }, [lang])

  const handleAutoLayoutSection = useCallback((sectionId: string) => {
    applyNodesWithHistory(prev => autoLayoutCanvas(prev, edgesRef.current, { onlySectionId: sectionId }))
    requestAnimationFrame(() => {
      fitContent({ nodes: [{ id: sectionId }], maxZoom: 1.1, duration: cameraDuration(240) })
    })
  }, [applyNodesWithHistory, reactFlow])

  const handleDissolveSection = useCallback((sectionId: string) => {
    applyNodesWithHistory(prev => dissolveSection(prev, sectionId))
    onToast?.(pickLocaleText(lang, { zh: '已解散分区，内部节点全部保留', en: 'Section ungrouped; all nodes kept' }))
  }, [applyNodesWithHistory, lang, onToast])
  const handleDissolveSectionRef = useRef(handleDissolveSection)
  handleDissolveSectionRef.current = handleDissolveSection

  const handleUpdateSectionNode = useCallback((sectionId: string, patch: { title?: string | undefined; color?: CanvasSectionColor | undefined }) => {
    applyNodesWithHistory(prev => prev.map(n =>
      n.id === sectionId && n.type === 'section'
        ? {
            ...n,
            data: {
              ...n.data,
              ...(patch.title === undefined ? {} : { title: patch.title }),
              ...(patch.color === undefined ? {} : { color: patch.color }),
            },
          }
        : n,
    ))
  }, [applyNodesWithHistory])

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
      if (target?.type === 'section') {
        handleDissolveSection(nodeId)
        return
      }
      if (target?.type === 'image' && target.data.pending?.status === 'running') {
        cancelCanvasMaskJob(target.data.pending.jobId)
        return
      }
      stopPlanPoll(nodeId)
      pushHistorySnapshot(nodesRef.current, edgesRef.current)
      setNodes(prev => prev.filter(n => n.id !== nodeId))
      setEdges(prev => prev.filter(e => e.source !== nodeId && e.target !== nodeId))
    },
    onUpdateNoteText: (nodeId, text) => {
      setNodes(prev => prev.map(n => n.id === nodeId && n.type === 'note' ? { ...n, data: { ...n.data, text } } : n))
    },
    onUpdateTextNode: (nodeId, text) => {
      setNodes(prev => prev.map(n => n.id === nodeId && n.type === 'text' ? { ...n, data: { ...n.data, text } } : n))
    },
    onBeginArrowEndpointDrag: () => {
      pushHistorySnapshot(nodesRef.current, edgesRef.current)
    },
    onUpdateArrowEndpoints: (nodeId, endpoints) => {
      setNodes(prev => prev.map(n => {
        if (n.id !== nodeId || n.type !== 'arrow') return n
        const box = normalizeArrowPoints(endpoints.x1, endpoints.y1, endpoints.x2, endpoints.y2, n.data.strokeWidth)
        return {
          ...n,
          position: { x: box.x, y: box.y },
          width: box.width,
          height: box.height,
          style: { width: box.width, height: box.height },
          data: { ...n.data, startX: box.startX, startY: box.startY, endX: box.endX, endY: box.endY },
        }
      }))
    },
    onEndArrowEndpointDrag: nodeId => {
      setNodes(prev => reconcileSectionMembershipOnDrop(prev, new Set([nodeId])))
    },
    onSwitchImageVersion: handleSwitchImageVersion,
    onSwitchVideoVersion: handleSwitchVideoVersion,
    onExtractVideoFrame: (nodeId, mode, chainNextVideo) => {
      void handleExtractVideoFrame(nodeId, mode, chainNextVideo)
    },
    onResumeVideo: nodeId => {
      void handleResumeVideo(nodeId)
    },
    onOpenVideoInStudio,
    onQuickCreateVideoFromImage: handleQuickCreateVideoFromImage,
    onUpdatePromptNode: updatePromptNode,
    onSetPromptImage: handleSetPromptImage,
    onClearPromptImage: handleClearPromptImage,
    onOpenPromptImagePicker: nodeId => setPromptImagePickerNodeId(nodeId),
    onCreatePromptFromImage: handleCreatePromptFromImage,
    resolveVideoPreviewFrames,
    getSectionStats: sectionId => sectionStatsById.get(sectionId) ?? { memberCount: 0, draftImageCount: 0, readyVideoCount: 0, completedVideoCount: 0 },
    onUpdateSectionNode: handleUpdateSectionNode,
    onAutoLayoutSection: handleAutoLayoutSection,
    onOpenSectionBatchModal: (sectionId, mode) => setBatchModal({ mode, scope: { sectionId } }),
    onOpenSectionFilmModal: handleOpenSectionFilmModal,
    onDissolveSection: handleDissolveSection,
  }), [
    editTarget,
    handleAutoLayoutSection,
    handleClearPromptImage,
    handleCreatePromptFromImage,
    handleDissolveSection,
    handleExtractVideoFrame,
    handleOpenSectionFilmModal,
    handleQuickCreateVideoFromImage,
    handleResumeVideo,
    handleSetPromptImage,
    handleSwitchImageVersion,
    handleSwitchVideoVersion,
    lang,
    onOpenVideoInStudio,
    onSendToStudioEdit,
    onSendToVideo,
    onToast,
    pushHistorySnapshot,
    resolveNodeBlob,
    resolveVideoPreviewFrames,
    sectionStatsById,
    handleUpdateSectionNode,
    setEdges,
    setNodes,
    singleSelectedId,
    stopPlanPoll,
    updatePromptNode,
  ])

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
      fitContent({
        nodes: [{ id: sourceNode.id }, { id: derivedId }],
        maxZoom: 1.4,
        duration: cameraDuration(240),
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

  const connectNodes = useCallback((sourceId: string, targetId: string): boolean => {
    const sourceNode = nodesRef.current.find(n => n.id === sourceId)
    const targetNode = nodesRef.current.find(n => n.id === targetId)
    const check = isValidWorkflowConnection(sourceNode, targetNode, edgesRef.current)
    if (!check.ok) {
      if (check.reason === 'video-frames-full') {
        onToast?.(pickLocaleText(lang, { zh: '该视频已绑定首尾帧，请先解除一条连线', en: 'Video already has first & last frames' }))
      } else if (check.reason === 'unsupported-pair') {
        onToast?.(pickLocaleText(lang, { zh: '不支持该连线方向（视频续接请抽尾帧）', en: 'Unsupported connection (use tail frame to chain videos)' }))
      }
      return false
    }
    const edge = createDerivationEdge(sourceId, targetId, edgeRoleLabel(check.role, lang), { role: check.role })
    pushHistorySnapshot(nodesRef.current, edgesRef.current)
    setEdges(prev => [...prev, edge])
    if (targetNode?.type === 'video' && targetNode.data.status === 'completed') {
      setNodes(prev => prev.map(n => n.id === targetNode.id && n.type === 'video' ? { ...n, data: { ...n.data, stale: true } } : n))
    }
    return true
  }, [lang, onToast, pushHistorySnapshot, setEdges, setNodes])

  const handleConnect = useCallback((connection: Connection) => {
    didConnectRef.current = true
    connectStartRef.current = null
    setIsConnecting(false)
    if (!connection.source || !connection.target) return
    connectNodes(connection.source, connection.target)
  }, [connectNodes])

  const handleConnectStart = useCallback((_event: MouseEvent | TouchEvent, params: { nodeId: string | null; handleType: 'source' | 'target' | null }) => {
    didConnectRef.current = false
    if (params.nodeId !== null && params.handleType === 'source') {
      connectStartRef.current = { nodeId: params.nodeId, handleType: 'source' }
      setIsConnecting(true)
    } else {
      connectStartRef.current = null
      setIsConnecting(false)
    }
  }, [])

  const handleConnectEnd = useCallback((event: MouseEvent | TouchEvent) => {
    const started = connectStartRef.current
    const alreadyConnected = didConnectRef.current
    connectStartRef.current = null
    didConnectRef.current = false
    setIsConnecting(false)
    if (alreadyConnected || started === null || started.handleType !== 'source') return
    const point = 'changedTouches' in event ? event.changedTouches[0] : event
    if (point === undefined) return

    // Magnetic drop: releasing anywhere over another node connects immediately
    // without forcing the user to pixel-hunt the tiny left target handle.
    const stack = document.elementsFromPoint(point.clientX, point.clientY)
    const hitNodeEl = stack.find((el): el is HTMLElement =>
      el instanceof HTMLElement && el.classList.contains('react-flow__node') && el.dataset.id !== undefined,
    )
    const hitNodeId = hitNodeEl?.dataset.id
    if (hitNodeId !== undefined) {
      if (hitNodeId !== started.nodeId) {
        connectNodes(started.nodeId, hitNodeId)
      }
      return
    }

    const rect = wrapperRef.current?.getBoundingClientRect()
    if (rect === undefined) return
    setQuickAdd({
      sourceNodeId: started.nodeId,
      screenPos: { x: point.clientX - rect.left, y: point.clientY - rect.top },
      flowPos: reactFlow.screenToFlowPosition({ x: point.clientX, y: point.clientY }),
    })
  }, [connectNodes, reactFlow])

  const handleEdgesDelete = useCallback((deleted: Edge[]) => {
    const affectedVideoIds = new Set<string>()
    for (const edge of deleted) affectedVideoIds.add(edge.target)
    if (affectedVideoIds.size === 0) return
    setNodes(prev => prev.map(n =>
      affectedVideoIds.has(n.id) && n.type === 'video' && n.data.status === 'completed'
        ? { ...n, data: { ...n.data, stale: true } }
        : n,
    ))
  }, [setNodes])

  const insertDraft = useCallback((node: CanvasImageNode | CanvasVideoNode, edge?: Edge) => {
    pushHistorySnapshot(nodesRef.current, edgesRef.current)
    // A direct submission reads the new node in this event, before React commits.
    // Keep paid work out of effects and state updaters (undo and restore can replay them).
    nodesRef.current = [...nodesRef.current.map(n => n.selected ? { ...n, selected: false } : n), node]
    setNodes(nodesRef.current)
    if (edge) setEdges(prev => [...prev, edge])
    setCapsuleFocusTrigger(c => c + 1)
    setTool('select')
  }, [pushHistorySnapshot, setEdges, setNodes])

  const createDraftImageNode = useCallback((
    position: { x: number; y: number },
    ratio: string,
    title: string,
    sourceEdge?: { sourceId: string; role: CanvasEdgeRole },
    initial?: ImageDraft,
  ): CanvasImageNode => {
    const box = draftImageBox(ratio)
    const id = createId('img')
    const node: CanvasImageNode = {
      id,
      type: 'image',
      position: { x: Math.round(position.x), y: Math.round(position.y) },
      width: box.w,
      height: box.h,
      style: { width: box.w, height: box.h },
      selected: true,
      data: {
        kind: 'image',
        src: '',
        title,
        ratio,
        naturalWidth: box.w,
        naturalHeight: box.h,
        prompt: '',
        ...initial,
      },
    }
    const edge = sourceEdge !== undefined
      ? createDerivationEdge(sourceEdge.sourceId, id, edgeRoleLabel(sourceEdge.role, lang), { role: sourceEdge.role })
      : undefined
    insertDraft(node, edge)
    return node
  }, [insertDraft, lang])

  const createDraftVideoNode = useCallback((
    position: { x: number; y: number },
    ratio: string,
    sourceEdge?: { sourceId: string; role: CanvasEdgeRole },
    initial?: VideoDraft,
  ): CanvasVideoNode => {
    const size = videoNodeDisplaySize(ratio)
    const id = createId('vid')
    const defaultChan = initial ?? activeVideoChannel(videoChannels, defaultVideoSource, {})
    const videoCount = nodesRef.current.filter(n => n.type === 'video').length + 1
    const node: CanvasVideoNode = {
      id,
      type: 'video',
      position: { x: Math.round(position.x), y: Math.round(position.y) },
      width: size.w,
      height: size.h,
      style: { width: size.w, height: size.h },
      selected: true,
      data: {
        kind: 'video',
        title: pickLocaleText(lang, { zh: `镜头 ${videoCount}`, en: `Shot ${videoCount}` }),
        prompt: '',
        size: ratio,
        seconds: '5',
        status: 'idle',
        ...(defaultChan !== undefined ? {
          provider: defaultChan.provider,
          ...(defaultChan.provider === 'openai-compat' && defaultChan.channel ? { channel: defaultChan.channel } : {}),
          model: defaultChan.model,
        } : {}),
        ...initial,
      },
    }
    const edge = sourceEdge !== undefined
      ? createDerivationEdge(sourceEdge.sourceId, id, edgeRoleLabel(sourceEdge.role, lang), { role: sourceEdge.role })
      : undefined
    insertDraft(node, edge)
    return node
  }, [defaultVideoSource, insertDraft, lang, videoChannels])

  const selectedCompletedVideos = useMemo(() => {
    const picked = nodes.filter((n): n is CanvasVideoNode =>
      n.selected === true && n.type === 'video' && n.data.status === 'completed' && n.data.asset !== undefined,
    )
    return sortByReadingOrder(picked)
  }, [nodes])

  const selectedDurableImages = useMemo(() => {
    const picked = nodes.filter((n): n is CanvasImageNode =>
      n.selected === true
      && n.type === 'image'
      && n.data.pending === undefined
      && n.data.attachment !== undefined
      && n.data.attachment.mediaType !== 'image/gif',
    )
    return sortByReadingOrder(picked)
  }, [nodes])

  const selectedSketchNodes = useMemo(() => {
    const selected = nodes.filter(n => n.selected === true && !(n.type === 'image' && n.data.pending !== undefined))
    if (selected.length === 0) return []
    const hasSketch = selected.some(n => n.type === 'draw' || n.type === 'geo' || n.type === 'arrow')
    return hasSketch ? selected : []
  }, [nodes])

  const canvasPickerImages = useMemo(
    () => nodes.filter((n): n is CanvasImageNode =>
      n.type === 'image'
      && n.data.pending === undefined
      && (n.data.src.length > 0 || n.data.attachment !== undefined)
      && n.data.attachment?.mediaType !== 'image/gif'
      && !n.data.src.startsWith('data:image/gif'),
    ),
    [nodes],
  )

  const handleBakeSketchToImage = useCallback(async () => {
    if (selectedSketchNodes.length === 0 || bakingSketch) return
    setBakingSketch(true)
    const controller = new AbortController()
    try {
      const dataUrl = await exportSelectionPreview(selectedSketchNodes, 4_000_000, controller.signal)
      const blob = await (await fetch(dataUrl)).blob()
      const file = new File([blob], `sketch-${Date.now()}.png`, { type: blob.type || 'image/png' })
      const info = await readFileAsImageData(file)
      let attachment: ImageAttachmentRef | undefined
      try {
        attachment = await uploadImageFile(file)
      } catch {
        // Keep data URL locally if host upload is unavailable.
      }
      const w = attachment?.width ?? info.width
      const h = attachment?.height ?? info.height
      const size = imageDisplaySize(w, h)
      let maxRight = -Infinity
      let minTop = Infinity
      for (const n of selectedSketchNodes) {
        maxRight = Math.max(maxRight, n.position.x + (n.measured?.width ?? n.width ?? 120))
        minTop = Math.min(minTop, n.position.y)
      }
      const bakedId = createId('sketch')
      const bakedNode: CanvasImageNode = {
        id: bakedId,
        type: 'image',
        position: { x: Math.round(maxRight + 100), y: Math.round(minTop) },
        width: size.w,
        height: size.h,
        style: { width: size.w, height: size.h },
        selected: true,
        data: {
          kind: 'image',
          src: info.src,
          name: 'sketch-reference.png',
          title: pickLocaleText(lang, { zh: '草图参考', en: 'Sketch ref' }),
          ratio: inferVideoRatio(w, h),
          naturalWidth: w,
          naturalHeight: h,
          prompt: '',
          ...(attachment !== undefined ? { attachment, attachmentId: String(attachment.attachmentId) } : {}),
        },
      }
      pushHistorySnapshot(nodesRef.current, edgesRef.current)
      setNodes(prev => [...prev.map(n => ({ ...n, selected: false })), bakedNode])
      setCapsuleFocusTrigger(c => c + 1)
      onToast?.(pickLocaleText(lang, { zh: '已将涂鸦转为参考图节点，可继续生图或做视频', en: 'Converted sketch to image node' }))
      requestAnimationFrame(() => {
        fitContent({ nodes: [{ id: bakedId }], maxZoom: 1.25, duration: cameraDuration(220) })
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : pickLocaleText(lang, { zh: '转换草图失败', en: 'Sketch export failed' })
      onToast?.(message)
    } finally {
      setBakingSketch(false)
    }
  }, [bakingSketch, lang, onToast, pushHistorySnapshot, reactFlow, selectedSketchNodes, setNodes])

  const handleOpenSelectedFilmModal = useCallback(() => {
    if (selectedCompletedVideos.length < 2) return
    const secIds = new Set(
      selectedCompletedVideos
        .map(v => getNodeSectionId(v))
        .filter((id): id is string => id !== undefined),
    )
    const sharedSectionId = secIds.size === 1 ? [...secIds][0] : undefined
    const sharedSection = sharedSectionId !== undefined
      ? nodesRef.current.find(n => n.id === sharedSectionId && n.type === 'section')
      : undefined
    const sectionTitle = sharedSection?.type === 'section' && sharedSection.data.title.trim().length > 0
      ? sharedSection.data.title.trim()
      : undefined
    setFilmMergeError(undefined)
    setFilmModal({
      ...(sharedSectionId === undefined ? {} : { sectionId: sharedSectionId }),
      ...(sectionTitle === undefined ? {} : { sectionTitle }),
      clipNodeIds: selectedCompletedVideos.map(v => v.id),
      defaultTitle: sectionTitle
        ? pickLocaleText(lang, { zh: `${sectionTitle} · 成片`, en: `${sectionTitle} · Film` })
        : pickLocaleText(lang, {
            zh: `画布成片 (${selectedCompletedVideos.length} 段)`,
            en: `Canvas film (${selectedCompletedVideos.length} clips)`,
          }),
    })
  }, [lang, selectedCompletedVideos])

  const handleConfirmFilmCompose = useCallback(async (selection: FilmComposeSelection) => {
    if (mergingVideos || filmModal === null) return
    const nodeById = new Map<string, CanvasVideoNode>()
    for (const n of nodesRef.current) {
      if (n.type === 'video' && n.data.status === 'completed' && n.data.asset !== undefined) {
        nodeById.set(n.id, n)
      }
    }
    const orderedClips = selection.clipNodeIds
      .map(id => nodeById.get(id))
      .filter((v): v is CanvasVideoNode => v !== undefined)
    if (orderedClips.length < 2) {
      setFilmMergeError(pickLocaleText(lang, { zh: '至少需要 2 段可用视频镜头。', en: 'At least 2 completed clips are required.' }))
      return
    }
    setMergingVideos(true)
    setFilmMergeError(undefined)
    try {
      const clipIds = orderedClips.map(v => v.data.asset!.id)
      const title = selection.title.trim() || filmModal.defaultTitle
      const response = await fetch(`${VIDEO_STUDIO_ROUTE}?merge=1`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          clipIds,
          title,
          ...(selection.mute ? { mute: true } : {}),
          ...(workspaceId ? { workspaceId } : {}),
        }),
      })
      const payload = await response.json() as { film?: VideoAsset; error?: string }
      if (!response.ok || payload.film === undefined) {
        throw new Error(payload.error || `Merge failed (${response.status})`)
      }
      const film = payload.film
      const targetSectionId = filmModal.sectionId
      const rightmost = orderedClips.reduce((best, node) =>
        (node.position.x + (node.width ?? 320)) > (best.position.x + (best.width ?? 320)) ? node : best,
      orderedClips[0]!)
      const size = videoNodeDisplaySize(film.size || '16:9')
      const filmId = createId('film')
      const filmPos = findFreePosition(
        {
          x: rightmost.position.x + (rightmost.width ?? 320) + 128,
          y: orderedClips[0]!.position.y,
        },
        size,
        nodesRef.current,
        targetSectionId === undefined ? undefined : { ignoreSectionId: targetSectionId },
      )
      const filmNode: CanvasVideoNode = {
        id: filmId,
        type: 'video',
        position: filmPos,
        width: size.w,
        height: size.h,
        style: { width: size.w, height: size.h },
        selected: true,
        data: {
          kind: 'video',
          ...(targetSectionId === undefined ? {} : { sectionId: targetSectionId }),
          title,
          prompt: title,
          size: film.size || '16:9',
          seconds: String(Math.max(1, Math.round(film.seconds))),
          status: 'completed',
          progress: 100,
          isFilm: true,
          asset: film,
          versions: [{ asset: film, prompt: title, createdAt: Date.now() }],
          activeVersion: 0,
        },
      }
      const mergeEdges = orderedClips.map(v =>
        createDerivationEdge(v.id, filmId, pickLocaleText(lang, { zh: '成片', en: 'Film' }), { role: 'derive' }),
      )
      pushHistorySnapshot(nodesRef.current, edgesRef.current)
      setNodes(prev => {
        const next: CanvasNode[] = [...prev.map(n => ({ ...n, selected: false })), filmNode]
        return targetSectionId === undefined
          ? next
          : orderSectionsFirst(fitSectionBounds(next, targetSectionId, { shrink: false }))
      })
      setEdges(prev => [...prev, ...mergeEdges])
      setFilmModal(null)
      onToast?.(pickLocaleText(lang, {
        zh: `已合成 ${orderedClips.length} 段视频为成片${selection.mute ? '（静音）' : ''}`,
        en: `Assembled ${orderedClips.length} clips into film${selection.mute ? ' (muted)' : ''}`,
      }))
      requestAnimationFrame(() => {
        fitContent({ nodes: [{ id: filmId }], maxZoom: 1.25, duration: cameraDuration(220) })
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : pickLocaleText(lang, { zh: '合成失败', en: 'Merge failed' })
      setFilmMergeError(message)
      onToast?.(message)
    } finally {
      setMergingVideos(false)
    }
  }, [filmModal, lang, mergingVideos, onToast, pushHistorySnapshot, reactFlow, setEdges, setNodes, workspaceId])

  const activeFilmModalClips = useMemo(() => {
    if (filmModal === null) return []
    const byId = new Map<string, CanvasVideoNode>()
    for (const node of nodes) {
      if (node.type === 'video' && node.data.status === 'completed' && node.data.asset !== undefined) {
        byId.set(node.id, node)
      }
    }
    return filmModal.clipNodeIds
      .map(id => byId.get(id))
      .filter((v): v is CanvasVideoNode => v !== undefined)
  }, [filmModal, nodes])

  const handleToggleStyleLink = useCallback((promptNodeId: string, targetNodeId: string) => {
    const existing = edgesRef.current.find(e => e.source === promptNodeId && e.target === targetNodeId)
    if (existing !== undefined) {
      handleDetachEdge(existing.id)
      return
    }
    connectNodes(promptNodeId, targetNodeId)
  }, [connectNodes, handleDetachEdge])

  const allPromptNodes = useMemo(
    () => nodes.filter((n): n is CanvasPromptNode => n.type === 'prompt'),
    [nodes],
  )

  const selectedIdSet = useMemo(() => {
    const set = new Set<string>()
    for (const node of nodes) {
      if (node.selected === true) set.add(node.id)
    }
    return set
  }, [nodes])

  const selectedNonSectionCount = useMemo(
    () => nodes.filter(n => n.selected === true && n.type !== 'section' && !(n.type === 'image' && n.data.pending !== undefined)).length,
    [nodes],
  )

  const allDraftImagePlan = useMemo(
    () => planDraftImageWaves(nodes, edges),
    [edges, nodes],
  )
  const selectedDraftImagePlan = useMemo(
    () => (selectedIdSet.size >= 2 ? planDraftImageWaves(nodes, edges, selectedIdSet) : { waves: [], ordered: [], skippedMissingPrompt: [] }),
    [edges, nodes, selectedIdSet],
  )
  const selectedDraftVideoPlan = useMemo(
    () => (selectedIdSet.size >= 2 ? planDraftVideoQueue(nodes, edges, selectedIdSet) : { ready: [], waitingOnDraftFrames: [], skippedMissingPrompt: [], totalSeconds: 0 }),
    [edges, nodes, selectedIdSet],
  )

  const imageDraftHintKey = useMemo(
    () => allDraftImagePlan.ordered.map(n => n.id).join(','),
    [allDraftImagePlan.ordered],
  )

  const revisedNodeIdList = useMemo(() => {
    const ids: string[] = []
    for (const node of nodes) {
      if ((node.type === 'image' || node.type === 'video') && node.data.agentRevision !== undefined) {
        ids.push(node.id)
      }
    }
    return ids
  }, [nodes])

  const reworkPlan = useMemo(
    () => (revisedNodeIdList.length > 0
      ? planTargetedRework(nodes, edges, new Set(revisedNodeIdList))
      : {
          images: { waves: [], ordered: [], skippedMissingPrompt: [] },
          videos: { ready: [], waitingOnDraftFrames: [], skippedMissingPrompt: [], totalSeconds: 0 },
          totalCount: 0,
        }),
    [edges, nodes, revisedNodeIdList],
  )

  const reworkHintKey = useMemo(() => {
    const entries: string[] = []
    for (const node of nodes) {
      if ((node.type === 'image' || node.type === 'video') && node.data.agentRevision !== undefined) {
        entries.push(`${node.id}:${node.data.agentRevision.updatedAt}`)
      }
    }
    return entries.join(',')
  }, [nodes])

  const handleDismissReworkBar = useCallback(() => {
    setDismissedReworkKey(reworkHintKey)
  }, [reworkHintKey])

  const handleFocusRevisedNodes = useCallback(() => {
    const ids = [
      ...reworkPlan.images.ordered.map(n => n.id),
      ...reworkPlan.videos.ready.map(n => n.id),
    ]
    if (ids.length === 0) return
    const focusSet = new Set(ids)
    setNodes(prev => prev.map(n => ({ ...n, selected: focusSet.has(n.id) })))
    requestAnimationFrame(() => {
      fitContent({ nodes: ids.map(id => ({ id })), maxZoom: 1.25, duration: cameraDuration(240) })
    })
  }, [reactFlow, reworkPlan.images.ordered, reworkPlan.videos.ready, setNodes])

  const activeBatchImageProfile = useMemo(() => {
    const providers = studioConfig?.providers ?? []
    if (selectedImageTarget.length > 0) {
      const picked = providers.find(p => studioTargetKey(p.provider, p.channel) === selectedImageTarget)
      if (picked !== undefined) return picked
    }
    return providers.find(p => p.configured) ?? providers[0]
  }, [selectedImageTarget, studioConfig?.providers])

  const activeBatchVideoChannel = useMemo(() => {
    const channels = videoChannels ?? []
    if (defaultVideoSource) {
      const preferred = channels.find(c => c.id === defaultVideoSource)
      if (preferred !== undefined) return preferred
    }
    return channels.find(c => c.configured) ?? channels[0]
  }, [defaultVideoSource, videoChannels])

  const activeBatchModalData = useMemo(() => {
    if (batchModal === null) return null
    if (batchModal.mode === 'rework') {
      const plan = planTargetedRework(nodes, edges, new Set(batchModal.nodeIds))
      const items: BatchConfirmItem[] = []
      plan.images.waves.forEach((wave, waveIndex) => {
        for (const node of wave) {
          const upstream = resolveUpstreamInputs(node.id, nodes, edges)
          const localPrompt = (node.data.prompt ?? '').trim()
          const preview = localPrompt.length > 0
            ? localPrompt
            : composeEffectivePrompt(upstream.combinedStylePrefix, '')
          items.push({
            id: node.id,
            title: node.data.title || node.data.name || node.id,
            subtitle: `${node.data.ratio || '16:9'} · ${preview.slice(0, 80)}`,
            waveIndex,
            kind: 'image',
            ...(node.data.agentRevision?.note ? { reviewNote: node.data.agentRevision.note } : {}),
          })
        }
      })
      for (const node of plan.videos.ready) {
        const upstream = resolveUpstreamInputs(node.id, nodes, edges)
        const localPrompt = node.data.prompt.trim()
        const preview = localPrompt.length > 0
          ? localPrompt
          : composeEffectivePrompt(upstream.combinedStylePrefix, '')
        items.push({
          id: node.id,
          title: node.data.title || node.id,
          subtitle: [node.data.size || '16:9', node.data.seconds === '' ? (lang === 'zh' ? '自动' : 'Auto') : (node.data.seconds || '5') + 's', node.data.story && (node.data.story.shots.length + (lang === 'zh' ? ' 镜' : ' shots')), preview.slice(0, 72)].filter(Boolean).join(' · '),
          kind: 'video',
          ...(node.data.agentRevision?.note ? { reviewNote: node.data.agentRevision.note } : {}),
        })
      }
      return {
        mode: 'rework' as const,
        plan,
        items,
        waveCount: Math.max(1, plan.images.waves.length),
        imageCount: plan.images.ordered.length,
        videoCount: plan.videos.ready.length,
        totalSeconds: plan.videos.totalSeconds,
        waitingCount: plan.videos.waitingOnDraftFrames.length,
        providerLabel: activeBatchImageProfile ? studioProfileLabel(activeBatchImageProfile, lang) : '',
        modelLabel: activeBatchImageProfile?.model ?? '',
        configured: activeBatchImageProfile?.configured === true,
        videoProviderLabel: activeBatchVideoChannel?.label ?? '',
        videoModelLabel: activeBatchVideoChannel?.model ?? '',
        videoConfigured: activeBatchVideoChannel?.configured === true,
        skippedMissingPromptCount: plan.images.skippedMissingPrompt.length + plan.videos.skippedMissingPrompt.length,
      }
    }
    if (batchModal.mode === 'images') {
      const plan = batchModal.scope === 'selected'
        ? selectedDraftImagePlan
        : batchModal.scope === 'all'
          ? allDraftImagePlan
          : planDraftImageWaves(nodes, edges, sectionMemberIdSet(nodes, batchModal.scope.sectionId))
      const items: BatchConfirmItem[] = []
      plan.waves.forEach((wave, waveIndex) => {
        for (const node of wave) {
          const upstream = resolveUpstreamInputs(node.id, nodes, edges)
          const localPrompt = (node.data.prompt ?? '').trim()
          const preview = localPrompt.length > 0
            ? localPrompt
            : composeEffectivePrompt(upstream.combinedStylePrefix, '')
          items.push({
            id: node.id,
            title: node.data.title || node.data.name || node.id,
            subtitle: `${node.data.ratio || '16:9'} · ${preview.slice(0, 80)}`,
            waveIndex,
          })
        }
      })
      return {
        mode: 'images' as const,
        plan,
        items,
        waveCount: plan.waves.length,
        providerLabel: activeBatchImageProfile ? studioProfileLabel(activeBatchImageProfile, lang) : '',
        modelLabel: activeBatchImageProfile?.model ?? '',
        configured: activeBatchImageProfile?.configured === true,
        skippedMissingPromptCount: plan.skippedMissingPrompt.length,
      }
    }
    const plan = batchModal.scope === 'selected'
      ? selectedDraftVideoPlan
      : planDraftVideoQueue(nodes, edges, sectionMemberIdSet(nodes, batchModal.scope.sectionId))
    const items: BatchConfirmItem[] = plan.ready.map(node => {
      const upstream = resolveUpstreamInputs(node.id, nodes, edges)
      const localPrompt = node.data.prompt.trim()
      const preview = localPrompt.length > 0
        ? localPrompt
        : composeEffectivePrompt(upstream.combinedStylePrefix, '')
      return {
        id: node.id,
        title: node.data.title || node.id,
        subtitle: [node.data.size || '16:9', node.data.seconds === '' ? (lang === 'zh' ? '自动' : 'Auto') : (node.data.seconds || '5') + 's', node.data.story && (node.data.story.shots.length + (lang === 'zh' ? ' 镜' : ' shots')), preview.slice(0, 72)].filter(Boolean).join(' · '),
      }
    })
    return {
      mode: 'videos' as const,
      plan,
      items,
      waveCount: 1,
      totalSeconds: plan.totalSeconds,
      waitingCount: plan.waitingOnDraftFrames.length,
      providerLabel: activeBatchVideoChannel?.label ?? '',
      modelLabel: activeBatchVideoChannel?.model ?? '',
      configured: activeBatchVideoChannel?.configured === true,
      skippedMissingPromptCount: plan.skippedMissingPrompt.length,
    }
  }, [
    activeBatchImageProfile,
    activeBatchVideoChannel,
    allDraftImagePlan,
    batchModal,
    edges,
    lang,
    nodes,
    selectedDraftImagePlan,
    selectedDraftVideoPlan,
  ])

  const handleConfirmBatchRun = useCallback(() => {
    if (activeBatchModalData === null || batchRun !== null) return
    const modalData = activeBatchModalData
    setBatchModal(null)
    const controller = new AbortController()
    batchAbortRef.current = controller

    if (modalData.mode === 'rework') {
      const plan = modalData.plan
      const needImages = plan.images.ordered.length > 0
      const needVideos = plan.videos.ready.length > 0
      const profile = activeBatchImageProfile
      const videoChan = activeBatchVideoChannel
      if (needImages && (profile === undefined || !profile.configured)) return
      if (needVideos && (videoChan === undefined || !videoChan.configured)) return
      const total = plan.totalCount
      if (total === 0) return

      setBatchRun({
        mode: 'rework',
        progress: { total, completed: 0, failed: 0, cancelled: 0, running: 0 },
      })

      void (async () => {
        let completed = 0
        let failed = 0
        let cancelled = 0

        if (needImages && profile !== undefined) {
          const imgSummary = await runWavesWithConcurrency(
            plan.images.waves,
            2,
            node => handleGenerateImage(node.id, {
              provider: profile.provider,
              ...(profile.channel === undefined ? {} : { channel: profile.channel }),
              model: profile.model,
              ratio: node.data.ratio || '16:9',
              quality: node.data.quality || profile.defaultQuality,
              count: 1,
            }),
            {
              signal: controller.signal,
              labelOf: node => node.data.title || node.data.name || node.id,
              onProgress: p => {
                if (mountedRef.current) {
                  setBatchRun({
                    mode: 'rework',
                    progress: {
                      total,
                      completed: p.completed,
                      failed: p.failed,
                      cancelled: p.cancelled,
                      running: p.running,
                      activeLabel: p.activeLabel,
                    },
                  })
                }
              },
            },
          )
          completed += imgSummary.completedIds.length
          failed += imgSummary.failedIds.length
          cancelled += imgSummary.cancelledIds.length
        }

        if (needVideos) {
          const baseCompleted = completed
          const baseFailed = failed
          const baseCancelled = cancelled
          const vidSummary = await runWavesWithConcurrency(
            plan.videos.ready.map(node => [node]),
            1,
            (node, signal) => handleGenerateVideoAndWait(node.id, signal),
            {
              signal: controller.signal,
              labelOf: node => node.data.title || node.id,
              onProgress: p => {
                if (mountedRef.current) {
                  setBatchRun({
                    mode: 'rework',
                    progress: {
                      total,
                      completed: baseCompleted + p.completed,
                      failed: baseFailed + p.failed,
                      cancelled: baseCancelled + p.cancelled,
                      running: p.running,
                      activeLabel: p.activeLabel,
                    },
                  })
                }
              },
            },
          )
          completed += vidSummary.completedIds.length
          failed += vidSummary.failedIds.length
          cancelled += vidSummary.cancelledIds.length
        }

        if (batchAbortRef.current === controller) batchAbortRef.current = null
        if (!mountedRef.current) return
        setBatchRun(null)
        onToast?.(pickLocaleText(lang, {
          zh: `定向返工完成：成功 ${completed}/${total}${failed > 0 ? `，失败 ${failed}` : ''}${cancelled > 0 ? `，已停止 ${cancelled}` : ''}`,
          en: `Targeted rework done: ${completed}/${total} ok${failed > 0 ? `, ${failed} failed` : ''}${cancelled > 0 ? `, ${cancelled} stopped` : ''}`,
        }))
      })()
      return
    }

    if (modalData.mode === 'images') {
      const profile = activeBatchImageProfile
      if (profile === undefined || !profile.configured) return
      const plan = modalData.plan
      setBatchRun({
        mode: 'images',
        progress: { total: plan.ordered.length, completed: 0, failed: 0, cancelled: 0, running: 0 },
      })
      void runWavesWithConcurrency(
        plan.waves,
        2,
        node => handleGenerateImage(node.id, {
          provider: profile.provider,
          ...(profile.channel === undefined ? {} : { channel: profile.channel }),
          model: profile.model,
          ratio: node.data.ratio || '16:9',
          quality: node.data.quality || profile.defaultQuality,
          count: 1,
        }),
        {
          signal: controller.signal,
          labelOf: node => node.data.title || node.data.name || node.id,
          onProgress: progress => {
            if (mountedRef.current) setBatchRun({ mode: 'images', progress })
          },
        },
      ).then(summary => {
        if (batchAbortRef.current === controller) batchAbortRef.current = null
        if (!mountedRef.current) return
        setBatchRun(null)
        onToast?.(pickLocaleText(lang, {
          zh: `批量首帧完成：成功 ${summary.completedIds.length}/${summary.total}${summary.failedIds.length > 0 ? `，失败 ${summary.failedIds.length}` : ''}${summary.cancelledIds.length > 0 ? `，已停止 ${summary.cancelledIds.length}` : ''}`,
          en: `Batch keyframes done: ${summary.completedIds.length}/${summary.total} ok${summary.failedIds.length > 0 ? `, ${summary.failedIds.length} failed` : ''}${summary.cancelledIds.length > 0 ? `, ${summary.cancelledIds.length} stopped` : ''}`,
        }))
      })
      return
    }

    const plan = modalData.plan
    if (activeBatchVideoChannel === undefined || !activeBatchVideoChannel.configured) return
    setBatchRun({
      mode: 'videos',
      progress: { total: plan.ready.length, completed: 0, failed: 0, cancelled: 0, running: 0 },
    })
    void runWavesWithConcurrency(
      plan.ready.map(node => [node]),
      1,
      async (node, signal) => {
        const current = nodesRef.current.find(n => n.id === node.id)
        if (current?.type !== 'video' || current.data.status !== 'idle') return false
        return handleGenerateVideoAndWait(node.id, signal)
      },
      {
        signal: controller.signal,
        labelOf: node => node.data.title || node.id,
        onProgress: progress => {
          if (mountedRef.current) setBatchRun({ mode: 'videos', progress })
        },
      },
    ).then(summary => {
      if (batchAbortRef.current === controller) batchAbortRef.current = null
      if (!mountedRef.current) return
      setBatchRun(null)
      if (summary.completedIds.length >= 2) {
        const completedSet = new Set(summary.completedIds)
        setNodes(prev => prev.map(n => ({ ...n, selected: completedSet.has(n.id) })))
        onToast?.(pickLocaleText(lang, {
          zh: `已完成 ${summary.completedIds.length} 段视频，可直接点击顶部「拼接为成片 MP4」`,
          en: `Completed ${summary.completedIds.length} videos — click "Merge into MP4" above`,
        }))
      } else {
        onToast?.(pickLocaleText(lang, {
          zh: `批量视频完成：成功 ${summary.completedIds.length}/${summary.total}${summary.failedIds.length > 0 ? `，失败 ${summary.failedIds.length}` : ''}${summary.cancelledIds.length > 0 ? `，已停止 ${summary.cancelledIds.length}` : ''}`,
          en: `Batch videos done: ${summary.completedIds.length}/${summary.total} ok${summary.failedIds.length > 0 ? `, ${summary.failedIds.length} failed` : ''}${summary.cancelledIds.length > 0 ? `, ${summary.cancelledIds.length} stopped` : ''}`,
        }))
      }
    })
  }, [
    activeBatchImageProfile,
    activeBatchModalData,
    activeBatchVideoChannel,
    batchRun,
    handleGenerateImage,
    handleGenerateVideoAndWait,
    lang,
    onToast,
    setNodes,
  ])

  const handleStopBatchRun = useCallback(() => {
    batchAbortRef.current?.abort()
    onToast?.(pickLocaleText(lang, {
      zh: '已停止后续排队任务（已提交的任务会继续完成）',
      en: 'Stopped remaining queued items (in-flight jobs will finish)',
    }))
  }, [lang, onToast])

  // Upgrade workflow edges to smooth Bezier curves without flowchart boxes/arrows,
  // and hide character/style broadcast edges unless either endpoint is selected (Focus-Reveal).
  const renderedEdges = useMemo<Edge[]>(() => {
    const selectedIds = new Set(nodes.filter(n => n.selected === true).map(n => n.id))
    return edges.map(edge => {
      const role = getEdgeRole(edge)
      if (role === undefined) return edge
      const touched = selectedIds.has(edge.source) || selectedIds.has(edge.target)
      const hiddenStyle = role === 'style' && !touched
      const className = [
        'dsh-ig-rf-lineage-edge',
        'is-workflow',
        `is-${role}`,
        edge.animated === true ? 'is-pending' : '',
        touched ? 'is-focus-active' : '',
        hiddenStyle ? 'is-hidden-style' : '',
      ].filter(Boolean).join(' ')
      const { label: _label, markerEnd: _markerEnd, ...rest } = edge
      return {
        ...rest,
        type: 'default',
        className,
        ...(hiddenStyle ? { selectable: false } : {}),
      }
    })
  }, [edges, nodes])

  const selectedCapsuleNode = useMemo(() => {
    if (eraseSession !== null || singleSelectedId === null) return undefined
    const node = nodes.find(n => n.id === singleSelectedId)
    if (node === undefined) return undefined
    if (node.type === 'image' || node.type === 'video' || node.type === 'prompt') return node
    return undefined
  }, [eraseSession, nodes, singleSelectedId])

  // Adding a frame or a validation hint makes the composer taller without
  // resizing the canvas. Keep the edited card above it without re-framing the scene.
  const editedId = selectedCapsuleNode?.id
  useEffect(() => {
    const canvas = wrapperRef.current
    const capsule = canvas?.querySelector('.dsh-ig-rf-capsule')
    if (!editedId || !canvas || !capsule) return
    let previousTop = capsule.getBoundingClientRect().top
    const observer = new ResizeObserver(() => {
      const top = capsule.getBoundingClientRect().top
      const grew = top < previousTop
      previousTop = top
      if (!grew) return
      const node = reactFlow.getNode(editedId)
      if (!node?.selected || node.dragging) return
      const area = canvasArea(canvas, node.type !== 'prompt')
      if (area.bottom <= area.top || area.right <= area.left) return
      const view = reactFlow.getViewport()
      const next = revealCard(view, node, area)
      if (next.x !== view.x || next.y !== view.y || next.zoom !== view.zoom) {
        void reactFlow.setViewport(next, { duration: cameraDuration(140) })
      }
    })
    observer.observe(capsule)
    return () => observer.disconnect()
  }, [editedId, reactFlow])

  const selectedUpstream = useMemo(
    () => selectedCapsuleNode !== undefined ? resolveUpstreamInputs(selectedCapsuleNode.id, nodes, edges) : undefined,
    [edges, nodes, selectedCapsuleNode],
  )

  const selectedDownstreamCount = useMemo(
    () => selectedCapsuleNode !== undefined ? edges.filter(e => e.source === selectedCapsuleNode.id).length : 0,
    [edges, selectedCapsuleNode],
  )

  const quickAddSourceNode = useMemo(
    () => quickAdd !== null ? nodes.find(n => n.id === quickAdd.sourceNodeId) : undefined,
    [nodes, quickAdd],
  )

  const effectiveTool: CanvasTool = spacePanning ? 'hand' : tool
  const showOverlay = effectiveTool === 'draw' || effectiveTool === 'arrow' || effectiveTool === 'eraser'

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

  const previewScreenArrow = useMemo(() => {
    if (draftArrow === null) return null
    const rect = wrapperRef.current?.getBoundingClientRect()
    const offsetLeft = rect?.left ?? 0
    const offsetTop = rect?.top ?? 0
    const p1 = reactFlow.flowToScreenPosition({ x: draftArrow.x1, y: draftArrow.y1 })
    const p2 = reactFlow.flowToScreenPosition({ x: draftArrow.x2, y: draftArrow.y2 })
    const x1 = p1.x - offsetLeft
    const y1 = p1.y - offsetTop
    const x2 = p2.x - offsetLeft
    const y2 = p2.y - offsetTop
    const width = Math.max(2, strokeSize / 2)
    return { x1, y1, x2, y2, width, head: arrowHeadGeometry(x1, y1, x2, y2, width) }
  }, [draftArrow, reactFlow, strokeSize])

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

  const handleLocalImageFilesChange = useCallback((event: ReactChangeEvent<HTMLInputElement>): void => {
    const files = [...(event.target.files ?? [])].filter(file => file.type.startsWith('image/'))
    event.target.value = ''
    if (files.length === 0) return
    const center = getViewportCenter()
    void Promise.all(files.map(file => readFileAsImageData(file).then(info => ({ file, info }))))
      .then(results => {
        const freshIds = new Set<string>()
        applyNodesWithHistory(prev => {
          const base = prev.map(n => ({ ...n, selected: false }))
          const added: CanvasImageNode[] = []
          for (const { file, info } of results) {
            const size = imageDisplaySize(info.width, info.height)
            const pos = findFreePosition(
              { x: Math.round(center.x - size.w / 2), y: Math.round(center.y - size.h / 2) },
              size,
              [...base, ...added],
            )
            const id = createId('img')
            freshIds.add(id)
            added.push({
              id,
              type: 'image',
              position: pos,
              width: size.w,
              height: size.h,
              style: { width: size.w, height: size.h },
              selected: true,
              data: {
                kind: 'image',
                src: info.src,
                name: file.name || 'imported-image.png',
                naturalWidth: info.width,
                naturalHeight: info.height,
              },
            })
          }
          return adoptNewNodesIntoSections([...base, ...added], edgesRef.current, freshIds)
        })
        setTool('select')
        onToast?.(pickLocaleText(lang, {
          zh: `已导入 ${results.length} 张图片到画布`,
          en: `Imported ${results.length} image${results.length === 1 ? '' : 's'} to canvas`,
        }))
        if (freshIds.size > 0) {
          requestAnimationFrame(() => {
            fitContent({
              nodes: [...freshIds].map(id => ({ id })),
              maxZoom: 1.25,
              duration: cameraDuration(220),
            })
          })
        }
      })
      .catch(() => setLandingError(true))
  }, [applyNodesWithHistory, getViewportCenter, lang, onToast, reactFlow])

  const addImageAt = (center: { x: number; y: number }, initial?: ImageDraft): string => {
    const count = nodesRef.current.filter(n => n.type === 'image').length + 1
    const ratio = initial?.ratio ?? '16:9'
    const box = draftImageBox(ratio)
    const position = findFreePosition({ x: center.x - box.w / 2, y: center.y - box.h / 2 }, box, nodesRef.current)
    const node = createDraftImageNode(
      position, ratio,
      pickLocaleText(lang, { zh: `画面 ${count}`, en: `Image ${count}` }),
      undefined, initial,
    )
    revealNewNode.current = node.id
    return node.id
  }

  const addVideoAt = (center: { x: number; y: number }, initial?: VideoDraft): string => {
    const ratio = initial?.size ?? '16:9'
    const dim = videoNodeDisplaySize(ratio)
    const position = findFreePosition({ x: center.x - dim.w / 2, y: center.y - dim.h / 2 }, dim, nodesRef.current)
    const node = createDraftVideoNode(position, ratio, undefined, initial)
    revealNewNode.current = node.id
    return node.id
  }

  const appliedIncomingFilesIdRef = useRef<number | null>(null)
  const incomingLangRef = useRef(lang)
  incomingLangRef.current = lang
  const incomingToastRef = useRef(onToast)
  incomingToastRef.current = onToast
  const incomingAppliedRef = useRef(onIncomingFilesApplied)
  incomingAppliedRef.current = onIncomingFilesApplied

  useEffect(() => {
    if (!canvasLoaded || !workspaceReady || incomingFiles === undefined) return
    if (incomingFiles.workspaceId !== undefined && incomingFiles.workspaceId !== workspaceId) return
    if (appliedIncomingFilesIdRef.current === incomingFiles.id) return
    let cancelled = false
    const handoffId = incomingFiles.id
    const startGeneration = getTlLandingGeneration()
    const startBucket = bucketKey
    void (async () => {
      try {
        const refs: ImageAttachmentRef[] = []
        for (const file of incomingFiles.files.slice(0, STUDIO_MAX_REFERENCES)) {
          if (cancelled || startGeneration !== getTlLandingGeneration() || activeBucketRef.current !== startBucket) return
          refs.push(await uploadImageFile(file))
        }
        if (cancelled || activeBucketRef.current !== startBucket) return
        if (startGeneration !== getTlLandingGeneration()) {
          // Canvas was explicitly cleared while uploading; discard this stale handoff.
          appliedIncomingFilesIdRef.current = handoffId
          incomingAppliedRef.current?.(handoffId)
          return
        }
        appliedIncomingFilesIdRef.current = handoffId
        addImageAt(getViewportCenter(), {
          prompt: incomingFiles.prompt ?? '',
          ...(refs.length > 0 ? { inputImages: refs } : {}),
        })
        incomingAppliedRef.current?.(handoffId)
      } catch (err) {
        if (!cancelled && startGeneration === getTlLandingGeneration() && activeBucketRef.current === startBucket) {
          appliedIncomingFilesIdRef.current = handoffId
          incomingAppliedRef.current?.(handoffId)
          incomingToastRef.current?.(err instanceof Error ? err.message : pickLocaleText(incomingLangRef.current, { zh: '参考图导入失败', en: 'Failed to import references' }))
        }
      }
    })()
    return () => { cancelled = true }
  }, [bucketKey, canvasLoaded, incomingFiles, workspaceId, workspaceReady])

  useCanvasDraft(canvasLoaded && workspaceReady, (job) => {
    if (job.image) {
      addImageAt(getViewportCenter(), { prompt: job.prompt, ratio: job.size, inputImages: job.refs })
      return
    }
    addVideoAt(getViewportCenter(), {
      prompt: job.prompt,
      size: job.size,
      seconds: job.seconds ? String(job.seconds) : '',
      frames: job.frames,
    })
  })
  const createImage = (prompt: string, options: ImageGenerationOptions): void => {
    const id = addImageAt(getViewportCenter(), {
      prompt,
      generationTarget: studioTargetKey(options.provider, options.channel),
      generationModel: options.model,
      ratio: options.ratio,
      quality: options.quality,
      batchCount: options.count,
      imageSettings: options.imageSettings,
      inputImages: options.inputImages,
    })
    void handleGenerateImage(id, options)
  }

  const compareImages = (sourceId: string | undefined, prompt: string, jobs: ImageGenerationOptions[]): void => {
    if (jobs.length < 2) return
    const center = getViewportCenter()
    const incoming = sourceId ? edgesRef.current.filter(e => e.target === sourceId && ['reference', 'style'].includes(String(e.data?.role))) : []
    const previous = nodesRef.current
    const placed: CanvasNode[] = previous.map(n => n.selected ? { ...n, selected: false } : n)
    const newEdges: Edge[] = []
    const queue = jobs.map((options, i) => {
      const id = createId('img')
      const box = draftImageBox(options.ratio)
      const position = findFreePosition({ x: center.x - box.w / 2, y: center.y - box.h / 2 }, box, placed)
      placed.push({
        id, position, type: 'image', selected: i === 0, width: box.w, height: box.h,
        style: { width: box.w, height: box.h },
        data: {
          kind: 'image', src: '', title: options.model, naturalWidth: box.w, naturalHeight: box.h,
          prompt, ratio: options.ratio, quality: options.quality, batchCount: 1,
          generationTarget: studioTargetKey(options.provider, options.channel), generationModel: options.model,
          inputImages: options.inputImages, imageSettings: options.imageSettings,
          generating: { startedAt: Date.now() },
        },
      })
      for (const edge of incoming) {
        const role = edge.data?.role as CanvasEdgeRole
        newEdges.push(createDerivationEdge(edge.source, id, edgeRoleLabel(role, lang), { role }))
      }
      return { id, profile: options }
    })
    pushHistorySnapshot(previous, edgesRef.current)
    nodesRef.current = placed
    edgesRef.current = [...edgesRef.current, ...newEdges]
    setNodes(placed)
    setEdges(edgesRef.current)
    revealNewNode.current = queue[0]!.id
    setTool('select')
    void runComparisonJobs(queue, job => handleGenerateImage(job.id, job.profile, true)).then(results => {
      const done = results.filter(r => r.status === 'fulfilled' && r.value).length
      if (activeBucketRef.current === bucketKey) onToast?.((lang === 'zh' ? '对比完成 ' : 'Comparison complete ') + done + '/' + jobs.length)
    })
  }

  const addPromptCardAt = (center: { x: number; y: number }): void => {
    const count = nodesRef.current.filter(n => n.type === 'prompt').length + 1
    const position = findFreePosition({ x: center.x - 124, y: center.y - 105 }, { w: 248, h: 210 }, nodesRef.current)
    const promptNode: CanvasPromptNode = {
      id: createId('style'),
      type: 'prompt',
      position,
      width: 248,
      height: 210,
      style: { width: 248, height: 210 },
      selected: true,
      data: {
        kind: 'prompt',
        title: pickLocaleText(lang, { zh: `角色/风格卡 ${count}`, en: `Character/Style ${count}` }),
        prompt: '',
      },
    }
    revealNewNode.current = promptNode.id
    applyNodesWithHistory(prev => [...prev.map(n => ({ ...n, selected: false })), promptNode])
    setCapsuleFocusTrigger(c => c + 1)
    setTool('select')
  }

  const handleQuickAddPick = (action: QuickAddAction): void => {
    const pending = quickAdd
    setQuickAdd(null)
    if (pending === null) return
    if (!pending.sourceNodeId) {
      if (action === 'image') addImageAt(pending.flowPos)
      else if (action === 'video') addVideoAt(pending.flowPos)
      else if (action === 'note') addNoteAt(pending.flowPos)
      else if (action === 'text') addTextAt(pending.flowPos)
      else if (action === 'prompt') addPromptCardAt(pending.flowPos)
      return
    }
    const sourceNode = nodesRef.current.find(n => n.id === pending.sourceNodeId)
    if (sourceNode === undefined) return
    if (action === 'video-from-image' && sourceNode.type === 'image') {
      const ratio = inferVideoRatio(sourceNode.data.naturalWidth, sourceNode.data.naturalHeight)
      createDraftVideoNode(pending.flowPos, ratio, { sourceId: sourceNode.id, role: 'first' })
    } else if (action === 'image-from-image' && sourceNode.type === 'image') {
      const ratio = inferVideoRatio(sourceNode.data.naturalWidth, sourceNode.data.naturalHeight)
      const count = nodesRef.current.filter(n => n.type === 'image').length + 1
      createDraftImageNode(pending.flowPos, ratio, pickLocaleText(lang, { zh: `画面 ${count}`, en: `Image ${count}` }), { sourceId: sourceNode.id, role: 'reference' })
    } else if (action === 'image-from-style' && sourceNode.type === 'prompt') {
      const count = nodesRef.current.filter(n => n.type === 'image').length + 1
      createDraftImageNode(pending.flowPos, '16:9', pickLocaleText(lang, { zh: `画面 ${count}`, en: `Image ${count}` }), { sourceId: sourceNode.id, role: 'style' })
    } else if (action === 'video-from-style' && sourceNode.type === 'prompt') {
      createDraftVideoNode(pending.flowPos, '16:9', { sourceId: sourceNode.id, role: 'style' })
    } else if (action === 'tail-to-video') {
      void handleExtractVideoFrame(sourceNode.id, 'tail', true)
    } else if (action === 'tail-to-image') {
      void handleExtractVideoFrame(sourceNode.id, 'tail', false)
    }
  }

  const openNodeMenu = (clientX: number, clientY: number, fromDock = false): void => {
    const rect = wrapperRef.current?.getBoundingClientRect()
    if (!rect || !canvasLoaded || eraseSession !== null || isConnecting) return
    setQuickAdd({
      screenPos: { x: clientX - rect.left, y: clientY - rect.top },
      flowPos: fromDock ? getViewportCenter() : reactFlow.screenToFlowPosition({ x: clientX, y: clientY }),
    })
  }
  const addLabel = pickLocaleText(lang, { zh: '添加节点', en: 'Add node', fr: 'Ajouter un nœud', ru: 'Добавить узел' })

  const isEditableContextTarget = (target: EventTarget | null): boolean =>
    target instanceof Element
    && target.closest('input, textarea, [contenteditable=""], [contenteditable="true"], [role="textbox"]') !== null

  return (
    <div
      ref={wrapperRef}
      className="dsh-ig-rf-canvas"
      data-tool={effectiveTool}
      onContextMenuCapture={event => {
        if (isEditableContextTarget(event.target)) return
        event.preventDefault()
      }}
      onDoubleClick={event => {
        if (event.button !== 0 || effectiveTool !== 'select' || !(event.target instanceof Element)
          || !event.target.classList.contains('react-flow__pane')) return
        event.preventDefault()
        openNodeMenu(event.clientX, event.clientY)
      }}
      data-connecting={isConnecting ? 'true' : undefined}
      onDragOverCapture={handleDragOverCapture}
      onDropCapture={handleDropCapture}
    >
      <BoardMotion tool={effectiveTool}/>
      <input
        ref={localImageInputRef}
        type="file"
        accept="image/*"
        multiple
        style={{ display: 'none' }}
        onChange={handleLocalImageFilesChange}
      />
      <CanvasNodeActionsContext.Provider value={nodeActions}>
        <ReactFlow<CanvasNode, Edge>
          nodes={nodes}
          edges={renderedEdges}
          nodeTypes={CANVAS_NODE_TYPES}
          onNodesChange={handleNodesChange}
          onNodeDragStart={handleNodeDragStart}
          onNodeDragStop={handleNodeDragStop}
          onEdgesChange={onEdgesChange}
          onEdgesDelete={handleEdgesDelete}
          onConnect={handleConnect}
          onConnectStart={handleConnectStart}
          onConnectEnd={handleConnectEnd}
          connectionRadius={44}
          zoomOnDoubleClick={effectiveTool !== 'select'}
          onPaneContextMenu={event => {
            if (showOverlay) return
            event.preventDefault()
            openNodeMenu(event.clientX, event.clientY)
          }}
          onMoveStart={event => {
            if (event) fittingAll.current = false
            pinch.move(event)
            setQuickAdd(null)
          }}
          onMove={pinch.move}
          panOnDrag={effectiveTool === 'hand' ? true : [1, 2]}
          selectionOnDrag={effectiveTool === 'select'}
          selectionMode={SelectionMode.Partial}
          multiSelectionKeyCode={['Shift', 'Meta', 'Control']}
          panOnScroll
          zoomOnScroll={false}
          zoomOnPinch
          minZoom={MIN_CANVAS_ZOOM}
          maxZoom={4}
          deleteKeyCode={eraseSession === null ? ['Backspace', 'Delete'] : null}
          defaultViewport={{ x: 0, y: 0, zoom: 1 } satisfies Viewport}
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} />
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
            {previewScreenArrow !== null && (
              <>
                <line
                  x1={previewScreenArrow.x1}
                  y1={previewScreenArrow.y1}
                  x2={previewScreenArrow.head?.shaftEndX ?? previewScreenArrow.x2}
                  y2={previewScreenArrow.head?.shaftEndY ?? previewScreenArrow.y2}
                  stroke={strokeColor}
                  strokeWidth={previewScreenArrow.width}
                  strokeLinecap="round"
                />
                {previewScreenArrow.head !== null && (
                  <polygon
                    points={`${previewScreenArrow.head.tipX},${previewScreenArrow.head.tipY} ${previewScreenArrow.head.leftX},${previewScreenArrow.head.leftY} ${previewScreenArrow.head.rightX},${previewScreenArrow.head.rightY}`}
                    fill={strokeColor}
                  />
                )}
              </>
            )}
          </svg>
        </div>
      )}

      <AnimatePresence>{canvasLoaded && workspaceReady && nodes.length===0 && !showOverlay && effectiveTool==='select' && !quickAdd && (
        <StartBoard key="start" zh={lang==='zh'} image={()=>addImageAt(getViewportCenter())} video={()=>addVideoAt(getViewportCenter())} upload={()=>localImageInputRef.current?.click()}/>
      )}</AnimatePresence>

      {/* Keep creation commands together so the dock fits short panes. */}
      <div className="dsh-ig-rf-toolbar" role="toolbar" aria-label={pickLocaleText(lang, { zh: '画布工具', en: 'Canvas tools' })}>
        <button type="button" aria-pressed={tool === 'select'} className={tool === 'select' ? 'is-active' : ''} title={pickLocaleText(lang, { zh: '选择 (V)', en: 'Select (V)' })} onClick={() => setTool('select')}>
          <MousePointer2 size={15} />
          <kbd className="dsh-ig-rf-kbd" aria-hidden="true">V</kbd>
        </button>
        <button type="button" aria-pressed={tool === 'hand'} className={tool === 'hand' ? 'is-active' : ''} title={pickLocaleText(lang, { zh: '抓手 (H / 空格)', en: 'Hand (H / Space)' })} onClick={() => setTool('hand')}>
          <Hand size={15} />
          <kbd className="dsh-ig-rf-kbd" aria-hidden="true">H</kbd>
        </button>
        <button type="button" aria-pressed={tool === 'draw'} className={tool === 'draw' ? 'is-active' : ''} title={pickLocaleText(lang, { zh: '画笔 (D)', en: 'Draw (D)' })} onClick={() => setTool('draw')}>
          <Pencil size={15} />
          <kbd className="dsh-ig-rf-kbd" aria-hidden="true">D</kbd>
        </button>
        <button type="button" aria-pressed={tool === 'eraser'} className={tool === 'eraser' ? 'is-active' : ''} title={pickLocaleText(lang, { zh: '橡皮擦 (E)', en: 'Eraser (E)' })} onClick={() => setTool('eraser')}>
          <Eraser size={15} />
          <kbd className="dsh-ig-rf-kbd" aria-hidden="true">E</kbd>
        </button>
        <button type="button" aria-pressed={tool === 'arrow'} className={tool === 'arrow' ? 'is-active' : ''} title={pickLocaleText(lang, { zh: '箭头标注 (A)', en: 'Arrow (A)' })} onClick={() => setTool('arrow')}>
          <ArrowUpRight size={15} />
          <kbd className="dsh-ig-rf-kbd" aria-hidden="true">A</kbd>
        </button>
        <span className="dsh-ig-rf-toolbar-sep" />
        <button type="button" title={addLabel} aria-label={addLabel}
          disabled={!canvasLoaded} aria-haspopup="menu" aria-expanded={quickAdd !== null && !quickAdd.sourceNodeId} className="dsh-ig-rf-add" onClick={event => {
            const rect = event.currentTarget.getBoundingClientRect()
            if (quickAdd && !quickAdd.sourceNodeId) setQuickAdd(null)
            else {
              const vertical=getComputedStyle(event.currentTarget.parentElement!).flexDirection==='column'
              openNodeMenu(vertical?rect.right+20:rect.left+rect.width/2,vertical?rect.top-90:rect.top,true)
            }
          }}>
          <Plus size={18} />
        </button>
        <button type="button" title={pickLocaleText(lang, { zh: '从本地插入图片', en: 'Insert image from disk' })} onClick={() => localImageInputRef.current?.click()}>
          <Upload size={15} />
        </button>
        <span className="dsh-ig-rf-toolbar-sep" />
        <button type="button" disabled={!canUndo} title={pickLocaleText(lang, { zh: '撤销 (Ctrl+Z)', en: 'Undo (Ctrl+Z)' })} onClick={undo}>
          <Undo2 size={15} />
          <kbd className="dsh-ig-rf-kbd" aria-hidden="true">{navigator.platform.includes("Mac")?"⌘Z":"Ctrl Z"}</kbd>
        </button>
        <button type="button" disabled={!canRedo} title={pickLocaleText(lang, { zh: '重做 (Ctrl+Y / Ctrl+Shift+Z)', en: 'Redo (Ctrl+Y / Ctrl+Shift+Z)' })} onClick={redo}>
          <Redo2 size={15} />
          <kbd className="dsh-ig-rf-kbd" aria-hidden="true">{navigator.platform.includes("Mac")?"⇧⌘Z":"Ctrl Y"}</kbd>
        </button>
      </div>
      <div className="sa-camera" role="group" aria-label={lang==='zh'?'视图缩放':'Zoom'}>
        <button type="button" title={pickLocaleText(lang, { zh: '缩小', en: 'Zoom out', fr: 'Réduire', ru: 'Уменьшить' })} onClick={() => { fittingAll.current = false; void reactFlow.zoomOut() }}>
          <ZoomOut size={16} />
        </button><ZoomReadout/>
        <button type="button" title={pickLocaleText(lang, { zh: '放大', en: 'Zoom in', fr: 'Agrandir', ru: 'Увеличить' })} onClick={() => { fittingAll.current = false; void reactFlow.zoomIn() }}>
          <ZoomIn size={16} />
        </button>
        <button type="button" title={pickLocaleText(lang, { zh: '适应视图 (F)', en: 'Fit view (F)' })} onClick={() => fitContent({ duration: cameraDuration(200) })}>
          <Maximize2 size={15} />
          <kbd className="dsh-ig-rf-kbd" aria-hidden="true">F</kbd>
        </button>
      </div>

      {/* Style bar shown when drawing or placing an arrow */}
      {(tool === 'draw' || tool === 'arrow') && (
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

      {/* Top-center floating action pill: batch progress, AI review rework bar, merge videos, sketch-to-image, batch drafts, or pack into section */}
      {(
        batchRun !== null
        || (reworkPlan.totalCount > 0 && dismissedReworkKey !== reworkHintKey)
        || selectedCompletedVideos.length >= 2
        || selectedSketchNodes.length > 0
        || selectedDraftImagePlan.ordered.length >= 2
        || selectedDraftVideoPlan.ready.length >= 2
        || (selectedDurableImages.length >= 2)
        || selectedNonSectionCount >= 2
        || (dismissedImageHintKey !== imageDraftHintKey && allDraftImagePlan.ordered.length >= 2)
      ) && (
        <div className="dsh-ig-rf-multi-pill nodrag nopan" onPointerDown={e => e.stopPropagation()}>
          {batchRun !== null ? (
            <>
              <LoaderCircle size={13} className="dsh-ig-spin" />
              <span>
                {batchRun.mode === 'rework'
                  ? pickLocaleText(lang, {
                      zh: `定向返工 ${batchRun.progress.completed + batchRun.progress.failed}/${batchRun.progress.total}${batchRun.progress.activeLabel ? ` · ${batchRun.progress.activeLabel}` : ''}`,
                      en: `Rework ${batchRun.progress.completed + batchRun.progress.failed}/${batchRun.progress.total}${batchRun.progress.activeLabel ? ` · ${batchRun.progress.activeLabel}` : ''}`,
                    })
                  : batchRun.mode === 'images'
                    ? pickLocaleText(lang, {
                        zh: `批量生成首帧 ${batchRun.progress.completed + batchRun.progress.failed}/${batchRun.progress.total}${batchRun.progress.activeLabel ? ` · ${batchRun.progress.activeLabel}` : ''}`,
                        en: `Keyframes ${batchRun.progress.completed + batchRun.progress.failed}/${batchRun.progress.total}${batchRun.progress.activeLabel ? ` · ${batchRun.progress.activeLabel}` : ''}`,
                      })
                    : pickLocaleText(lang, {
                        zh: `依次生成视频 ${batchRun.progress.completed + batchRun.progress.failed}/${batchRun.progress.total}${batchRun.progress.activeLabel ? ` · ${batchRun.progress.activeLabel}` : ''}`,
                        en: `Videos ${batchRun.progress.completed + batchRun.progress.failed}/${batchRun.progress.total}${batchRun.progress.activeLabel ? ` · ${batchRun.progress.activeLabel}` : ''}`,
                      })}
              </span>
              <button
                type="button"
                className="dsh-ig-rf-multi-pill-stop"
                onClick={handleStopBatchRun}
              >
                <StopSquare size={11} />
                <span>{pickLocaleText(lang, { zh: '停止剩余', en: 'Stop queue' })}</span>
              </button>
            </>
          ) : (reworkPlan.totalCount > 0 && dismissedReworkKey !== reworkHintKey) ? (
            <>
              <Sparkles size={13} />
              <span>
                {pickLocaleText(lang, {
                  zh: `AI 审片已改写 ${reworkPlan.totalCount} 个节点`,
                  en: `AI review revised ${reworkPlan.totalCount} node${reworkPlan.totalCount === 1 ? '' : 's'}`,
                })}
              </span>
              <button
                type="button"
                className="is-secondary"
                title={pickLocaleText(lang, { zh: '选中并聚焦到已修改节点', en: 'Focus modified nodes' })}
                onClick={handleFocusRevisedNodes}
              >
                <LocateFixed size={12} />
                <span>{pickLocaleText(lang, { zh: '定位', en: 'Focus' })}</span>
              </button>
              <button
                type="button"
                onClick={() => setBatchModal({
                  mode: 'rework',
                  nodeIds: [
                    ...reworkPlan.images.ordered.map(n => n.id),
                    ...reworkPlan.videos.ready.map(n => n.id),
                  ],
                })}
              >
                <Sparkles size={13} />
                <span>
                  {pickLocaleText(lang, {
                    zh: `仅重跑已修改的 ${reworkPlan.totalCount} 个节点`,
                    en: `Rerun ${reworkPlan.totalCount} modified node${reworkPlan.totalCount === 1 ? '' : 's'}`,
                  })}
                </span>
              </button>
              <button
                type="button"
                className="dsh-ig-rf-multi-pill-dismiss"
                aria-label={pickLocaleText(lang, { zh: '忽略提示', en: 'Dismiss' })}
                onClick={handleDismissReworkBar}
              >
                <X size={13} />
              </button>
            </>
          ) : selectedCompletedVideos.length >= 2 ? (
            <>
              <span>
                {pickLocaleText(lang, {
                  zh: `已选中 ${selectedCompletedVideos.length} 段视频`,
                  en: `${selectedCompletedVideos.length} videos selected`,
                })}
              </span>
              <button
                type="button"
                disabled={mergingVideos}
                onClick={handleOpenSelectedFilmModal}
              >
                {mergingVideos ? <LoaderCircle size={13} className="dsh-ig-spin" /> : <Film size={13} />}
                <span>
                  {mergingVideos
                    ? pickLocaleText(lang, { zh: '合成中…', en: 'Merging…' })
                    : pickLocaleText(lang, { zh: '编排成片 MP4', en: 'Assemble MP4' })}
                </span>
              </button>
              {selectedNonSectionCount >= 2 && (
                <button
                  type="button"
                  className="is-secondary"
                  title={pickLocaleText(lang, { zh: '把选中节点打包为可整体移动的工作区 (Ctrl+G)', en: 'Group selected nodes into a section (Ctrl+G)' })}
                  onClick={handleGroupSelectionIntoSection}
                >
                  <FolderKanban size={13} />
                  <span>{pickLocaleText(lang, { zh: '打包为分区', en: 'Group section' })}</span>
                </button>
              )}
            </>
          ) : selectedSketchNodes.length > 0 ? (
            <>
              <span>
                {pickLocaleText(lang, {
                  zh: `已选中草图 / 涂鸦 (${selectedSketchNodes.length})`,
                  en: `Sketch selected (${selectedSketchNodes.length})`,
                })}
              </span>
              <button
                type="button"
                disabled={bakingSketch}
                onClick={() => void handleBakeSketchToImage()}
              >
                {bakingSketch ? <LoaderCircle size={13} className="dsh-ig-spin" /> : <ImagePlus size={13} />}
                <span>
                  {bakingSketch
                    ? pickLocaleText(lang, { zh: '转换中…', en: 'Converting…' })
                    : pickLocaleText(lang, { zh: '转为参考图节点', en: 'To image node' })}
                </span>
              </button>
              {selectedNonSectionCount >= 2 && (
                <button
                  type="button"
                  className="is-secondary"
                  title={pickLocaleText(lang, { zh: '把选中节点打包为可整体移动的工作区 (Ctrl+G)', en: 'Group selected nodes into a section (Ctrl+G)' })}
                  onClick={handleGroupSelectionIntoSection}
                >
                  <FolderKanban size={13} />
                  <span>{pickLocaleText(lang, { zh: '打包为分区', en: 'Group section' })}</span>
                </button>
              )}
            </>
          ) : selectedDraftImagePlan.ordered.length >= 2 ? (
            <>
              <span>
                {pickLocaleText(lang, {
                  zh: `已选中 ${selectedDraftImagePlan.ordered.length} 张首帧草稿`,
                  en: `${selectedDraftImagePlan.ordered.length} draft keyframes selected`,
                })}
              </span>
              <button type="button" onClick={() => setBatchModal({ mode: 'images', scope: 'selected' })}>
                <Sparkles size={13} />
                <span>{pickLocaleText(lang, { zh: '批量生成首帧', en: 'Generate keyframes' })}</span>
              </button>
              {selectedNonSectionCount >= 2 && (
                <button
                  type="button"
                  className="is-secondary"
                  title={pickLocaleText(lang, { zh: '把选中节点打包为可整体移动的工作区 (Ctrl+G)', en: 'Group selected nodes into a section (Ctrl+G)' })}
                  onClick={handleGroupSelectionIntoSection}
                >
                  <FolderKanban size={13} />
                  <span>{pickLocaleText(lang, { zh: '打包为分区', en: 'Group section' })}</span>
                </button>
              )}
            </>
          ) : selectedDraftVideoPlan.ready.length >= 2 ? (
            <>
              <span>
                {pickLocaleText(lang, {
                  zh: `已选中 ${selectedDraftVideoPlan.ready.length} 段视频草稿（约 ${selectedDraftVideoPlan.totalSeconds}s）`,
                  en: `${selectedDraftVideoPlan.ready.length} video drafts (~${selectedDraftVideoPlan.totalSeconds}s)`,
                })}
              </span>
              <button type="button" onClick={() => setBatchModal({ mode: 'videos', scope: 'selected' })}>
                <Clapperboard size={13} />
                <span>{pickLocaleText(lang, { zh: '依次生成视频', en: 'Generate videos' })}</span>
              </button>
              {selectedNonSectionCount >= 2 && (
                <button
                  type="button"
                  className="is-secondary"
                  title={pickLocaleText(lang, { zh: '把选中节点打包为可整体移动的工作区 (Ctrl+G)', en: 'Group selected nodes into a section (Ctrl+G)' })}
                  onClick={handleGroupSelectionIntoSection}
                >
                  <FolderKanban size={13} />
                  <span>{pickLocaleText(lang, { zh: '打包为分区', en: 'Group section' })}</span>
                </button>
              )}
            </>
          ) : (selectedDurableImages.length >= 2) ? (
            <>
              <span>
                {pickLocaleText(lang, {
                  zh: `已选中 ${selectedDurableImages.length} 张图片`,
                  en: `${selectedDurableImages.length} images selected`,
                })}
              </span>
              <button
                type="button"
                onClick={() => {
                  const input = buildInitialFramesDraft(selectedDurableImages.map(n => n.data.attachment!), workspaceId)
                  setStoryEditorNode(addVideoAt(getViewportCenter(), draftFromInput(input)))
                }}
              >
                <Clapperboard size={13} />
                <span>{pickLocaleText(lang, { zh: '用选中图片做视频分镜', en: 'Send to Video Storyboard' })}</span>
              </button>
              {selectedNonSectionCount >= 2 && (
                <button
                  type="button"
                  className="is-secondary"
                  title={pickLocaleText(lang, { zh: '把选中节点打包为可整体移动的工作区 (Ctrl+G)', en: 'Group selected nodes into a section (Ctrl+G)' })}
                  onClick={handleGroupSelectionIntoSection}
                >
                  <FolderKanban size={13} />
                  <span>{pickLocaleText(lang, { zh: '打包为分区', en: 'Group section' })}</span>
                </button>
              )}
            </>
          ) : selectedNonSectionCount >= 2 ? (
            <>
              <span>
                {pickLocaleText(lang, {
                  zh: `已选中 ${selectedNonSectionCount} 个元素`,
                  en: `${selectedNonSectionCount} items selected`,
                })}
              </span>
              <button
                type="button"
                title={pickLocaleText(lang, { zh: '把选中节点打包为可整体移动的工作区 (Ctrl+G)', en: 'Group selected nodes into a section (Ctrl+G)' })}
                onClick={handleGroupSelectionIntoSection}
              >
                <FolderKanban size={13} />
                <span>{pickLocaleText(lang, { zh: '打包为分区', en: 'Group section' })}</span>
              </button>
            </>
          ) : (
            <>
              <span>
                {pickLocaleText(lang, {
                  zh: `画布上有 ${allDraftImagePlan.ordered.length} 张待生成首帧`,
                  en: `${allDraftImagePlan.ordered.length} draft keyframes ready`,
                })}
              </span>
              <button type="button" onClick={() => setBatchModal({ mode: 'images', scope: 'all' })}>
                <Sparkles size={13} />
                <span>{pickLocaleText(lang, { zh: '批量生成首帧', en: 'Generate all' })}</span>
              </button>
              <button
                type="button"
                className="dsh-ig-rf-multi-pill-dismiss"
                aria-label={pickLocaleText(lang, { zh: '隐藏提示', en: 'Dismiss' })}
                onClick={() => setDismissedImageHintKey(imageDraftHintKey)}
              >
                <X size={13} />
              </button>
            </>
          )}
        </div>
      )}

      {/* Drag-from-+ empty-space quick-add menu */}
      {quickAdd !== null && wrapperRef.current && (!quickAdd.sourceNodeId || quickAddSourceNode !== undefined) && (
        <CanvasQuickAddMenu
          lang={lang}
          sourceNode={quickAddSourceNode}
          screenPos={quickAdd.screenPos}
          container={wrapperRef.current}
          onPick={handleQuickAddPick}
          onClose={() => setQuickAdd(null)}
        />
      )}

      {/* Floating Bottom Capsule Control Bar */}
      {canvasLoaded && workspaceReady && (
        <CanvasCapsule
          key={bucketKey}
          hidden={eraseSession !== null}
          picker={{
            lang, canvasImages: canvasPickerImages,
            resolveImage: source => source instanceof File ? uploadImageFile(source) : ensureImageAttachment(source),
          }}
          storyEditorNode={storyEditorNode}
          onEditorOpened={() => setStoryEditorNode(undefined)}
          onOpenTasks={() => setTasksOpen(true)}
          runningCount={nodes.filter(n => n.type === 'image' ? !!n.data.generating && !n.data.generating.error && !n.data.generating.unknown
            : n.type === 'video' && ['submitting', 'processing', 'downloading'].includes(n.data.status)).length}
          onCompare={compareImages}
          lang={lang}
          node={selectedCapsuleNode}
          upstream={selectedUpstream}
          allPromptNodes={allPromptNodes}
          downstreamCount={selectedDownstreamCount}
          studioConfig={studioConfig}
          videoChannels={videoChannels}
          defaultVideoSource={defaultVideoSource}
          selectedImageTarget={selectedImageTarget}
          onClearSelection={() => {
            setNodes(prev => prev.map(n => n.selected ? { ...n, selected: false } : n))
            setEdges(prev => prev.map(e => e.selected ? { ...e, selected: false } : e))
            setCapsuleFocusTrigger(c => c + 1)
          }}
          onCreateImage={createImage}
          onCreateVideo={draft => { void handleGenerateVideo(addVideoAt(getViewportCenter(), draft)) }}
          focusTrigger={capsuleFocusTrigger}
          onUpdateImageNode={updateImageNode}
          onUpdateVideoNode={updateVideoNode}
          onUpdatePromptNode={updatePromptNode}
          onOpenPromptImagePicker={nodeId => setPromptImagePickerNodeId(nodeId)}
          onClearPromptImage={handleClearPromptImage}
          onToggleStyleLink={handleToggleStyleLink}
          onDetachEdge={handleDetachEdge}
          onSwapVideoFrames={handleSwapVideoFrames}
          onGenerateImage={(nodeId, opts) => { void handleGenerateImage(nodeId, opts) }}
          onGenerateVideo={nodeId => { void handleGenerateVideo(nodeId) }}
          onResumeVideo={nodeId => { void handleResumeVideo(nodeId) }}
          onQuickCreateVideoFromImage={handleQuickCreateVideoFromImage}
          onExtractVideoFrame={(nodeId, mode, chainNextVideo) => { void handleExtractVideoFrame(nodeId, mode, chainNextVideo) }}
          onOpenSettings={onOpenSettings}
          onOpenInspiration={onOpenInspiration}
          onSaveFavoritePrompt={onSaveFavoritePrompt}
          externalPrompt={externalPrompt !== undefined && (externalPrompt.workspaceId === undefined || externalPrompt.workspaceId === workspaceId) ? externalPrompt : undefined}
          onExternalPromptApplied={onExternalPromptApplied}
        />
      )}

      {tasksOpen && <CanvasTasks key={'tasks:' + bucketKey} lang={lang} workspaceId={workspaceId} nodes={nodes}
        locate={id => {
          setNodes(prev => prev.map(n => ({ ...n, selected: n.id === id })))
          revealNewNode.current = id
          setTool('select')
        }}
        checkImage={(nodeId, jobId, abandon) => {
          const node = nodesRef.current.find(n => n.id === nodeId)
          const state = node?.type === 'image' && node.data.generating
          if (!state || !state.unknown || state.job?.id !== jobId || activeBucketRef.current !== bucketKey) return
          if (!abandon) {
            void handleGenerateImage(nodeId, state.job.options, false, jobId)
            return
          }
          nodesRef.current = nodesRef.current.map(n => n === node ? { ...node, data: { ...node.data, generating: undefined } } : n)
          setNodes(nodesRef.current)
          flushSaveForBucket(workspaceId, bucketKey)
        }}
        resume={id => { void handleResumeVideo(id) }}
        image={draft => addImageAt(getViewportCenter(), draft)}
        video={draft => {
          const id = addVideoAt(getViewportCenter(), draft)
          if (draft.story) setStoryEditorNode(id)
        }}
        close={() => setTasksOpen(false)} />}

      {/* Explicit cost-confirmation modal for batch image/video generation & targeted AI rework */}
      {activeBatchModalData !== null && (
        <CanvasBatchConfirmModal
          lang={lang}
          mode={activeBatchModalData.mode}
          items={activeBatchModalData.items}
          waveCount={activeBatchModalData.waveCount}
          totalSeconds={activeBatchModalData.mode === 'videos' || activeBatchModalData.mode === 'rework' ? activeBatchModalData.totalSeconds : undefined}
          waitingCount={activeBatchModalData.mode === 'videos' || activeBatchModalData.mode === 'rework' ? activeBatchModalData.waitingCount : undefined}
          skippedMissingPromptCount={activeBatchModalData.skippedMissingPromptCount}
          providerLabel={activeBatchModalData.providerLabel}
          modelLabel={activeBatchModalData.modelLabel}
          configured={activeBatchModalData.configured}
          videoProviderLabel={activeBatchModalData.mode === 'rework' ? activeBatchModalData.videoProviderLabel : undefined}
          videoModelLabel={activeBatchModalData.mode === 'rework' ? activeBatchModalData.videoModelLabel : undefined}
          videoConfigured={activeBatchModalData.mode === 'rework' ? activeBatchModalData.videoConfigured : undefined}
          imageCount={activeBatchModalData.mode === 'rework' ? activeBatchModalData.imageCount : undefined}
          videoCount={activeBatchModalData.mode === 'rework' ? activeBatchModalData.videoCount : undefined}
          onOpenSettings={onOpenSettings}
          onConfirm={handleConfirmBatchRun}
          onCancel={() => setBatchModal(null)}
        />
      )}

      {/* Lightweight film composer modal for section or multi-selected completed video clips */}
      {filmModal !== null && activeFilmModalClips.length >= 2 && (
        <CanvasFilmComposerModal
          lang={lang}
          clips={activeFilmModalClips}
          defaultTitle={filmModal.defaultTitle}
          sectionTitle={filmModal.sectionTitle}
          resolveThumb={nodeId => resolveVideoPreviewFrames(nodeId).firstSrc}
          merging={mergingVideos}
          error={filmMergeError}
          onConfirm={selection => { void handleConfirmFilmCompose(selection) }}
          onCancel={() => {
            if (!mergingVideos) {
              setFilmModal(null)
              setFilmMergeError(undefined)
            }
          }}
        />
      )}

      {/* In-app Gallery / Canvas / Local Upload picker for Character/Style cards */}
      {promptImagePickerNodeId !== null && (
        <CanvasImagePicker
          lang={lang}
          canvasImages={canvasPickerImages}
          onPickAttachment={attachment => {
            const targetId = promptImagePickerNodeId
            setPromptImagePickerNodeId(null)
            void handleSetPromptAttachment(targetId, attachment)
          }}
          onPickCanvasImage={imgNode => {
            const targetId = promptImagePickerNodeId
            setPromptImagePickerNodeId(null)
            handleSetPromptFromCanvasImage(targetId, imgNode)
          }}
          onUploadFile={file => {
            const targetId = promptImagePickerNodeId
            setPromptImagePickerNodeId(null)
            handleSetPromptImage(targetId, file)
          }}
          onClose={() => setPromptImagePickerNodeId(null)}
        />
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
