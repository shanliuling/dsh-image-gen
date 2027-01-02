import {emptyHome} from './creation-draft.js'
import { useStudioDialog } from './studio-dialog.js'
import { StudioViewer } from './studio-viewer.js'
import { StudioNav, StudioToast, useStudioToast } from './studio-nav.js'
import { usePrintRows, Shelf, Tile, FirstPicks, CanvasArt } from './gallery-layout.js'
import { Pill } from './studio-motion.js'
import { StudioDraft, CanvasDraftContext, type HomeBridge, type SessionHandoff, type CanvasHandoff } from './creation-home.js'
/**
 * Native Workspace Gallery & Studio View Component for DSH `conversation.view` slot.
 * Fully i18n-reactive (Chinese & English) with modular tabs, multi-dimensional filters,
 * responsive image grid, and placeholder routes.
 */
import { useSyncExternalStore, memo, useCallback, useDeferredValue, useEffect, useId, useLayoutEffect, useState, useMemo, useRef, type FC, type MouseEvent } from 'react'
import { AssistantToggle, StudioAssistant, assistantSession, type RenderConversation } from './studio-assistant.js'
import type { CanvasSessionSelection } from './tl/conversation-landings.js'
import { VideoStudio } from './video-studio.js'
import { running, useStudioVideos } from './video-studio-state.js'
import type { ImageAttachmentRef, ImageMediaType } from '@deepseek-ai/dsh-attachment'
import { DELETE_ROUTE, IMPORT_ROUTE, STORAGE_STATS_ROUTE, ZIP_CANCEL_ROUTE, ZIP_PROGRESS_ROUTE, ZIP_ROUTE, videoUrl, imageUrlFor, previewUrlFor, thumbUrlFor, vaultUrlFor, type ImageProvider } from '../shared.js'
import {
  Library,
  Image as ImageIcon,
  Video,
  Clapperboard,
  Heart,
  Search,
  Copy,
  Download,
  Trash2,
  X,
  ChevronLeft,
  ChevronRight,
  CheckSquare,
  Check,
  AlertTriangle,
  Sparkles,
  Upload,
  HardDrive,
  Frame,
} from 'lucide-react'
import {
  getGalleryItems,
  subscribeGallery,
  saveGalleryItem,
  getGalleryTombstoneIds,
  applyGalleryTombstones,
  deleteGalleryItem,
  bulkDeleteGalleryItems,
  getGalleryItemsStrict,
  bulkSetFavoriteGalleryItems,
  isItemInWorkspace,
  videoInWorkspace,
  pruneGalleryThumbs,
  pruneTombstones,
  getGalleryThumbStats,
  isVideo,
  type GalleryMedia,
  type GalleryVideo,
  type MediaFilter,
  type GalleryItem,
} from './gallery-store.js'
import { StudioView } from './studio-view.js'
import { deselectStudioCanvases } from './canvas/studio-canvas.js'
import { galleryLanding } from './tl/gallery-image-transfer.js'
import { pushTlLandings, sendTlInspirationLanding } from './tl/tl-canvas-bridge.js'
import { InspirationView } from './inspiration-view.js'
import { fetchCharacterReferenceImage } from './character-reference-cache.js'
import { buildCharacterReferencePrompt, CHARACTER_REFERENCE_SOURCE_VERSION, type CharacterRecipeSelection } from '../character-reference-contract.js'
import { evictAttachmentCache, fetchAttachmentBlob } from './image-cache.js'
import { shouldShowBatchBar } from './gallery-batch-bar.js'
import { mergeGalleryItems } from './gallery-merge.js'
import { blobToDataUrl, copyImageBlob, createZipBlob, downloadBlobUrl, type ZipFileInput } from './browser-image-utils.js'
import { canRegenerateProvider, conversationRegenerateRequest, gifOutputRequest } from './conversation-regenerate.js'
import { readGifInfo } from '../gif-info.js'
import { imageVersionKey, originalFromMeta } from './image-result-node.js'
import { STUDIO_ROUTE, type StudioWorkspaceInfo, type StudioGenerateResponse } from '../shared.js'

import { galleryT, type DictKey } from './gallery-i18n.js'
import { canUseServerZip, deleteVaultOriginals, extensionFor, fetchGalleryItemBlob, formatStorageBytes, galleryDownloadName, imageMediaTypeOf, persistGalleryRecord, postZipDownload, syncVaultRefs, vaultKeysOf, vaultProfileId, type GalleryStorageStats } from './gallery-media.js'
import { galleryRows, videoGroupId, toggleGalleryRow, formatCardMeta, formatRelativeTime, getItemRatio } from './gallery-format.js'
import { pushGalleryMirror, readGalleryMirror } from './gallery-sync.js'
import { GalleryCard, GalleryClipGroup, GalleryVideoCard, type GalleryCardActions } from './gallery-card.js'
import { GalleryGifBar, GalleryGifDownload, GalleryGifStage, useGalleryGifPreview } from './gif-gallery.js'
import { pickLocaleText, uiLanguage, type UiLanguage } from './locale-language.js'

const GALLERY_RENDER_BATCH = 120
const ASSISTANT_OPEN_KEY = 'dsh-ig-assistant-open'
/** Below this width the embedded AI assistant covers the canvas, so never auto-open it. */
const ASSISTANT_MIN_AUTO_OPEN_WIDTH = 790

function readStoredAssistantOpen(): boolean {
  try {
    return localStorage.getItem(ASSISTANT_OPEN_KEY) === 'true'
  } catch {
    return false
  }
}

function writeStoredAssistantOpen(open: boolean): void {
  try {
    localStorage.setItem(ASSISTANT_OPEN_KEY, String(open))
  } catch { /* optional */ }
}
/** Host-provided locale service; `active` may be missing before the locale loads. */
export interface LocaleService {
  getSnapshot(): { active?: string }
  subscribe(fn: () => void): () => void
}

export type TabKey = 'gallery' | 'studio' | 'canvas' | 'inspiration' | 'favorites' | 'video-studio'
export type SortKey = 'newest' | 'oldest'

export function storedGalleryTab(key: string, fallback: TabKey): TabKey {
  try {
    const value = localStorage.getItem(key)
    // Legacy Image Workbench tab retired in favor of Infinite Canvas.
    if (value === 'studio') return 'canvas'
    if (value === 'gallery' || value === 'canvas' || value === 'inspiration' || value === 'favorites' || value === 'video-studio') return value
  } catch { /* optional */ }
  return fallback
}

export interface RegenerationTarget {
  id: string
  label: string
  channel?: string | undefined
  model: string
  selected: boolean
}

export interface GalleryViewTabProps {
  /** A host with a server-owned gallery can supply its own synchronization
   * and require a confirmed destination for the existing Studio request. */
  syncGallery?: () => Promise<void>
  workspaceDeletion?: {
    paths(items: GalleryItem[], selected: ReadonlySet<string>): string[]
    retainedHint: string
  }
  regeneration?: {
    targets(item: GalleryItem): Promise<{ placeholder: string; choices: RegenerationTarget[] }>
    save(item: GalleryItem, target: RegenerationTarget): Promise<{ item: GalleryItem; message: string }>
  }
  renderFactorySlot?: RenderConversation
  /** Only provided on the standalone main panel. */
  onOpenFullConversation?: () => void
  locale?: LocaleService | undefined
  sessionId?: string
  /** Standard session input actions supplied by DSH's conversation.view seat. */
  inputActions?: {
    setDraft(text: string): void
    addAttachments(ids: readonly string[]): boolean
    removeAttachment?(id: string): void
  } | undefined
  /** Switch the current conversation view back to the native chat view. */
  openView?: ((view: string, focus?: string) => void) | undefined
  selection?: CanvasSessionSelection
  useInput?: <T>(selector: (state: { draft: string; phase: string }) => T) => T
  useSession?: (selector: (state: any) => any) => any
  useSessions?: (selector: (state: any) => any) => any
  useWorkspaces?: (selector: (state: any) => any) => any
  /** Host credential-change notifier; forwarded to the studio workbench. */
  credentialEvents?: { listen(callback: () => void): () => void } | undefined
  /**
   * Right-sidebar variant (DSH official `sidebar.right.pane.tab` seat). The
   * native conversation stays in the main area, so the composer must NOT be
   * hidden and the page-level CSS must not scope to the conversation column.
   */
  inSidebar?: boolean
  /** Sub-tab opened first; the sidebar variant starts on the canvas tab. */
  defaultTab?: TabKey
  /** Optional one-time navigation to an entry in this workspace. */
  initialPreviewId?: string | undefined
  /**
   * Sidebar tab visibility reader injected by DSH's `sidebar.right.pane.tab`
   * seat (absent on hosts that mount this view elsewhere, e.g. the main-area
   * conversation tab, where the hook is optional).
   */
  useTabInfo?: (() => { tab?: { visible?: boolean } }) | undefined
  /** Stage a character recipe in the current Conversation composer. */
  onUseCharacterRecipeToSession?: ((sessionId: string, files: File[], prompt: string, inputActions?: GalleryViewTabProps['inputActions'], openView?: GalleryViewTabProps['openView']) => Promise<void>) | undefined
  /** Jump straight to this plugin's settings page in the Plugins manager. */
  onOpenSettings?: (() => void) | undefined
}

export const GalleryViewTab: FC<GalleryViewTabProps> = (props) => {
  const { locale, sessionId, inputActions, openView, useSessions, useWorkspaces, credentialEvents, inSidebar, defaultTab, useTabInfo, onUseCharacterRecipeToSession, onOpenSettings } = props
  const tabStorageKey = inSidebar ? 'dsh-ig-active-tab-sidebar-v2' : 'dsh-ig-active-tab-main'
  const [activeTab, setActiveTab] = useState<TabKey>(() => storedGalleryTab(tabStorageKey, defaultTab ?? 'gallery'))
  const [assistantOpen, setAssistantOpen] = useState(false)
  const assistantAutoRestoredRef = useRef(false)
  const panelId = useId()
  const toggleRef = useRef<HTMLButtonElement>(null)
  const assistant = activeTab === 'canvas' && !inSidebar && props.onOpenFullConversation && props.renderFactorySlot
    ? { renderFactorySlot: props.renderFactorySlot, onOpenFull: props.onOpenFullConversation }
    : undefined
  const toggleAssistant = () => {
    setAssistantOpen(open => {
      const next = !open
      writeStoredAssistantOpen(next)
      return next
    })
  }
  const closeAssistant = () => {
    setAssistantOpen(false)
    writeStoredAssistantOpen(false)
    toggleRef.current?.focus({ preventScroll: true })
  }
  const [mediaFilters, setMediaFilters] = useState<Partial<Record<TabKey, MediaFilter>>>({})
  const mediaFilter = mediaFilters[activeTab] ?? 'all'
  const [videoImage, setVideoImage] = useState<ImageAttachmentRef>()
  const [videoFrames, setVideoFrames] = useState<ImageAttachmentRef[]>()
  const [videoSource, setVideoSource] = useState<{ asset: GalleryVideo; parentId?: string }>()
  useEffect(() => {
    try { localStorage.setItem(tabStorageKey, activeTab) } catch { /* optional */ }
  }, [activeTab, tabStorageKey])
  // Consume once on mount, so changing workspaces cannot replay this handoff into another draft.
  useEffect(() => { if (activeTab === 'video-studio') { setVideoSource(undefined); setVideoImage(undefined); setVideoFrames(undefined) } }, [activeTab])
  const [studioDraft, setStudioDraft] = useState<string | undefined>(undefined)
  const [studioReference, setStudioReference] = useState<File | undefined>(undefined)
  const [studioReferences, setStudioReferences] = useState<File[] | undefined>(undefined)
  const [characterRecipe, setCharacterRecipe] = useState<CharacterRecipeSelection>({})
  const [items, setItems] = useState<GalleryItem[]>([])
  const [openGroup, setOpenGroup] = useState<{ id: string; film: boolean }>()
  const listScroll = useRef(0)
  const [renderLimit, setRenderLimit] = useState(GALLERY_RENDER_BATCH)
  const bodyRef = useRef<HTMLDivElement>(null)
  const gallerySentinelRef = useRef<HTMLDivElement | null>(null)
  const [search, setSearch] = useState('')
  // Keep typing responsive while the full list is re-filtered off the critical path.
  const deferredSearch = useDeferredValue(search)
  const [selectedProvider, setSelectedProvider] = useState<string>('all')
  const [selectedRatio, setSelectedRatio] = useState<string>('all')
  const [sortBy, setSortBy] = useState<SortKey>('newest')
  const [onlyCurrentWorkspace, setOnlyCurrentWorkspace] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem('dsh-ig-only-current-workspace')
      return stored === 'true'
    } catch {
      return false
    }
  })
  const [serverWorkspaces, setServerWorkspaces] = useState<StudioWorkspaceInfo[]>([])
  const [serverActiveRoot, setServerActiveRoot] = useState<string | null>(null)

  useEffect(() => {
    try {
      localStorage.setItem('dsh-ig-only-current-workspace', String(onlyCurrentWorkspace))
    } catch { /* best effort */ }
  }, [onlyCurrentWorkspace])

  // Canvas selection is interaction state tied to this surface: leaving the
  // studio page cancels it so a stale selection can neither resurface on
  // return nor linger in the host mirror. Only fires on hosts that inject the
  // sidebar tab hook; the main-area conversation tab passes none.
  const tabVisible = useTabInfo?.().tab?.visible
  useEffect(() => {
    if (tabVisible === false) deselectStudioCanvases()
  }, [tabVisible])

  useEffect(() => {
    let mounted = true
    fetch(STUDIO_ROUTE)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!mounted || !data) return
        if (Array.isArray(data.workspaces)) setServerWorkspaces(data.workspaces)
        if (typeof data.workspaceRoot === 'string') setServerActiveRoot(data.workspaceRoot)
      })
      .catch(() => {})
    return () => {
      mounted = false
    }
  }, [])

  const workspaceList = useWorkspaces ? useWorkspaces((s: any) => s) : null
  const liveWorkspaces = workspaceList?.items
  const liveSessions = useSessions ? useSessions((s: any) => s) : null
  const selectedSession = useSyncExternalStore(
    props.selection?.subscribe ?? (() => () => {}),
    () => props.selection?.getSnapshot()?.key,
    () => undefined,
  )
  const currentSessionId = sessionId || selectedSession || liveSessions?.current
  const [manualWorkspaceId, setManualWorkspaceId] = useState<string | null>(null)
  useEffect(() => {
    setManualWorkspaceId(null)
  }, [currentSessionId])

  const allWorkspaces = useMemo<Array<{
    workspaceId?: string
    path?: string
    title?: string
    sessionIds?: readonly string[]
  }>>(() => (
    Array.isArray(liveWorkspaces) && liveWorkspaces.length > 0
      ? liveWorkspaces
      : serverWorkspaces
  ), [liveWorkspaces, serverWorkspaces])

  const activeWorkspace = useMemo(() => {
    if (allWorkspaces.length > 0) {
      if (!inSidebar && manualWorkspaceId !== null) {
        const picked = allWorkspaces.find(ws => ws.workspaceId === manualWorkspaceId)
        if (picked) return picked
      }
      if (currentSessionId) {
        const matched = allWorkspaces.find(
          (ws) => Array.isArray(ws.sessionIds) && ws.sessionIds.includes(currentSessionId),
        )
        if (matched) return matched
      }
      if (serverActiveRoot) {
        const normActive = serverActiveRoot.replace(/\\/g, '/').toLowerCase()
        const matched = allWorkspaces.find(
          (ws) => ws.path && ws.path.replace(/\\/g, '/').toLowerCase() === normActive,
        )
        if (matched) return matched
      }
      return allWorkspaces[0]
    }
    if (serverActiveRoot) {
      return { workspaceId: 'default', path: serverActiveRoot, title: 'Workspace', sessionIds: [] }
    }
    return null
  }, [allWorkspaces, inSidebar, manualWorkspaceId, currentSessionId, serverActiveRoot])
  const chatSession = assistantSession(sessionId || selectedSession, activeWorkspace)

  // Restore the user's last AI Assistant open preference once a session is confirmed,
  // skipping narrow viewports where the drawer would cover the entire canvas.
  useEffect(() => {
    if (!assistant || chatSession === undefined || assistantAutoRestoredRef.current) return
    assistantAutoRestoredRef.current = true
    if (!readStoredAssistantOpen()) return
    const width = bodyRef.current?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 0)
    if (width > ASSISTANT_MIN_AUTO_OPEN_WIDTH) {
      setAssistantOpen(true)
    }
  }, [assistant, chatSession])

  // A guessed folder is not a safe video destination when no session is selected.
  const videoWorkspace = useMemo(() => {
    if (!currentSessionId) return undefined
    if (activeWorkspace?.sessionIds?.includes(currentSessionId)) return activeWorkspace
    return serverWorkspaces.find(ws => ws.sessionIds.includes(currentSessionId))
      ?? { workspaceId: undefined, sessionIds: [currentSessionId] }
  }, [activeWorkspace, currentSessionId, serverWorkspaces])

  const [preview, setPreview] = useState<GalleryMedia | null>(null)
  const previewItem = preview && !isVideo(preview) ? preview : null
  const previewIsGif = previewItem?.original?.mediaType === 'image/gif' || previewItem?.attachment.mediaType === 'image/gif'
  const canRegenerate = previewItem !== null && canRegenerateProvider(previewItem.provider, previewIsGif)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const previewUrlRef = useRef<string | null>(null)
  /** Identifies the current preview attempt; late fallback fetches are ignored. */
  const previewRequestRef = useRef(0)
  const previewPrefetchRef = useRef<HTMLImageElement[]>([])
  previewUrlRef.current = previewUrl
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null)
  // Stable dispatchers keep memoized cards from re-rendering on selection changes.
  const cardActionsRef = useRef<GalleryCardActions | null>(null)
  const cardActions = useMemo<GalleryCardActions>(() => ({
    click: (item, index, event) => cardActionsRef.current?.click(item, index, event),
    toggleSelect: (item, index, event) => cardActionsRef.current?.toggleSelect(item, index, event),
    requestDelete: item => cardActionsRef.current?.requestDelete(item),
    preview: (item, blob) => cardActionsRef.current?.preview(item, blob),
    toast: message => cardActionsRef.current?.toast(message),
  }), [])
  const [toast, showToast] = useStudioToast()

  // In-Gallery Regenerate State
  const [showRegenerateModal, setShowRegenerateModal] = useState(false)
  const [regeneratePrompt, setRegeneratePrompt] = useState('')
  const [destinations, setDestinations] = useState<{ placeholder: string; choices: RegenerationTarget[] }>()
  const [destination, setDestination] = useState('')
  const target = destinations?.choices.find(choice => choice.id === destination)
  useEffect(() => {
    if (!showRegenerateModal || !previewItem || !props.regeneration) return
    let active = true
    void props.regeneration.targets(previewItem).then(result => {
      if (!active) return
      setDestinations(result)
      setDestination(result.choices.find(choice => choice.selected)?.id ?? '')
    }).catch(error => {
      if (active) setDestinations({ placeholder: String(error), choices: [] })
    })
    return () => { active = false }
  }, [showRegenerateModal, previewItem, props.regeneration])
  const [isRegenerating, setIsRegenerating] = useState(false)
  const regenerateControllerRef = useRef<AbortController | null>(null)

  // Batch Management & Shift-Selection State
  const [isManageMode, setIsManageMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const lastSelectedIndexRef = useRef<number | null>(null)
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [deleteWorkspaceFiles, setDeleteWorkspaceFiles] = useState(true)
  const [isDeleting, setIsDeleting] = useState(false)
  const cancelDelete = () => {
    if (isDeleting) return
    setShowDeleteModal(false)
    if (!isManageMode) setSelectedIds(new Set())
  }
  const deleteDialog = useStudioDialog(cancelDelete, showDeleteModal, '.dsh-ig-modal-btn-cancel')
  const deleteTitleId = useId()
  const [showStorageModal, setShowStorageModal] = useState(false)
  const [isStorageScanning, setIsStorageScanning] = useState(false)
  const [storageStats, setStorageStats] = useState<GalleryStorageStats | null>(null)

  // Clear batch selection and shift anchor when switching tabs, searching, or changing filters
  useEffect(() => {
    setSelectedIds(new Set())
    lastSelectedIndexRef.current = null
  }, [activeTab, mediaFilter, search, selectedProvider, selectedRatio, sortBy, onlyCurrentWorkspace, activeWorkspace?.workspaceId, currentSessionId])

  const [lang, setLang] = useState<UiLanguage>(() => {
    return uiLanguage(locale?.getSnapshot?.()?.active)
  })

  useEffect(() => {
    if (!locale?.subscribe) return
    return locale.subscribe(() => {
      setLang(uiLanguage(locale.getSnapshot?.()?.active))
    })
  }, [locale])

  const [density, setDensity]=useState<Record<string,boolean>>({})
  const gridVisible = activeTab === 'gallery' || activeTab === 'favorites'
  const videos = useStudioVideos(lang === 'zh', gridVisible)
  const pendingVideos = videos.tasks.filter(task => running(task) && (!onlyCurrentWorkspace || videoInWorkspace(task, videoWorkspace))).length
  const library = useMemo<GalleryMedia[]>(() => [...items, ...videos.items], [items, videos.items])
  const scopedItems = useMemo(() => activeTab === 'favorites' ? library.filter(i => i.isFavorite) : library, [library, activeTab])
  const gifPreview = useGalleryGifPreview(previewItem, lang)
  // Stable identity: memoized cards only re-render when their own state changes.
  const t = useMemo(() => galleryT(lang), [lang])

  const [importing, setImporting] = useState(false)
  const importInputRef = useRef<HTMLInputElement | null>(null)

  const importImages = async (files: FileList | null): Promise<void> => {
    if (files === null || files.length === 0 || importing) return
    const all = Array.from(files)
    const picked = all
      .map(file => ({ file, mediaType: imageMediaTypeOf(file) }))
      .filter((entry): entry is { file: File; mediaType: string } => entry.mediaType !== undefined)
      .slice(0, 8)
    if (picked.length === 0) {
      showToast(t('importFailed'))
      return
    }
    setImporting(true)
    try {
      // Upload the picked files directly: the browser streams multipart from
      // disk, so neither the page nor the host has to hold the batch as base64.
      const form = new FormData()
      for (const entry of picked) {
        const name = entry.file.name.length > 0 ? entry.file.name : `image.${extensionFor(entry.mediaType)}`
        form.append('images', entry.file, name)
      }
      const profileId = vaultProfileId()
      const response = await fetch(IMPORT_ROUTE, {
        method: 'POST',
        credentials: 'same-origin',
        ...(profileId === undefined ? {} : { headers: { 'x-dsh-vault-profile': profileId } }),
        body: form,
      })
      if (!response.ok) throw new Error(`HTTP ${String(response.status)}`)
      const payload = await response.json() as {
        images?: { attachment: ImageAttachmentRef; original?: { key: string; bytes: number; mediaType: ImageMediaType } }[]
        failures?: unknown[]
      }
      if ((payload.failures ?? []).length > 0) console.warn('[dsh-image-gen] import failures', payload.failures)
      const imported = payload.images ?? []
      let added = 0
      let writeFailures = 0
      for (const entry of imported) {
        // The attachment id is content-addressed, so re-importing bytes that
        // already exist must not overwrite or alias the original gallery entry.
        const persisted = await saveGalleryItem({
          id: `import-${entry.attachment.attachmentId}-${crypto.randomUUID()}`,
          attachment: entry.attachment,
          prompt: '',
          provider: 'import',
          model: '',
          createdAt: Date.now(),
          ...(activeWorkspace?.workspaceId ? { workspaceId: activeWorkspace.workspaceId } : {}),
          ...(activeWorkspace?.path ? { workspacePath: activeWorkspace.path } : {}),
          ...(currentSessionId ? { sessionId: currentSessionId } : {}),
          ...(entry.original === undefined ? {} : { original: entry.original }),
        })
        if (persisted) added += 1
        else writeFailures += 1
      }
      if (added > 0) {
        // Import committed new originals; publish the complete profile set so
        // another browser cannot delete a key this profile just adopted.
        setMediaFilters(prev => ({ ...prev, gallery: 'images' }))
        await syncVaultRefs(vaultKeysOf(await getGalleryItemsStrict()))
      }
      const failCount = (payload.failures ?? []).length + (all.length - picked.length) + writeFailures
      if (added === 0) {
        const firstFailure = (payload.failures ?? [])[0] as { error?: unknown } | undefined
        const reason = typeof firstFailure?.error === 'string' ? firstFailure.error : undefined
        showToast(reason === undefined ? t('importFailed') : t('importFailed') + ' · ' + reason)
      } else if (failCount > 0) showToast(t('importPartial', { count: String(added), fail: String(failCount) }))
      else showToast(t('importAdded', { count: String(added) }))
    } catch (err) {
      console.warn('[dsh-image-gen] import failed', err)
      showToast(t('importFailed') + (err instanceof Error ? ' · ' + err.message : ''))
    } finally {
      setImporting(false)
    }
  }

  const useInspirationPrompt = useCallback((prompt: string) => {
    setStudioDraft(prompt)
    setActiveTab('canvas')
  }, [])

  const sendInspirationToCanvas = useCallback((item: { id: string; title: string; prompt: string; file?: File | undefined; asStyleCard?: boolean | undefined }) => {
    void (async () => {
      let imageDataUrl: string | undefined
      if (item.file !== undefined) {
        try {
          imageDataUrl = await blobToDataUrl(item.file)
        } catch {
          imageDataUrl = undefined
        }
      }
      sendTlInspirationLanding({
        id: item.id,
        title: item.title,
        prompt: item.prompt,
        ...(imageDataUrl !== undefined ? { imageDataUrl } : {}),
        ...(item.asStyleCard !== undefined ? { asStyleCard: item.asStyleCard } : {}),
        focus: true,
      })
      setActiveTab('canvas')
      showToast(pickLocaleText(lang, { zh: '已发送到无限画布', en: 'Sent to infinite canvas' }))
    })()
  }, [lang])

  const loadCharacterRecipeFiles = useCallback(async (selection: CharacterRecipeSelection): Promise<File[]> => {
    const ordered: Array<{ kind: 'portrait' | 'costume' | 'pose'; item: NonNullable<CharacterRecipeSelection['portrait']> | NonNullable<CharacterRecipeSelection['costume']> | NonNullable<CharacterRecipeSelection['pose']> }> = []
    if (selection.portrait !== undefined) ordered.push({ kind: 'portrait', item: selection.portrait })
    if (selection.costume !== undefined) ordered.push({ kind: 'costume', item: selection.costume })
    if (selection.pose !== undefined) ordered.push({ kind: 'pose', item: selection.pose })
    if (ordered.length === 0) return []
    const files: File[] = []
    for (const entry of ordered) {
      const variant = entry.kind === 'pose' && selection.poseVariant === 'depth' ? 'depth-original' as const : 'original' as const
      const blob = await fetchCharacterReferenceImage(entry.kind, entry.item.id, variant, CHARACTER_REFERENCE_SOURCE_VERSION)
      const extension = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/png' ? 'png' : 'webp'
      files.push(new File([blob], `character-${entry.kind}-${entry.item.id}.${extension}`, { type: blob.type }))
    }
    return files
  }, [])

  const useCharacterRecipe = useCallback(async (selection: CharacterRecipeSelection, prompt: string) => {
    const files = await loadCharacterRecipeFiles(selection)
    if (files.length === 0) return
    setCharacterRecipe(selection)
    setStudioDraft(prompt.trim() || buildCharacterReferencePrompt(selection))
    setStudioReference(undefined)
    setStudioReferences(files)
    setActiveTab('canvas')
  }, [loadCharacterRecipeFiles])

  const useCharacterRecipeInSession = useCallback(async (selection: CharacterRecipeSelection, prompt: string) => {
    if (onUseCharacterRecipeToSession === undefined) throw new Error('当前会话不可用')
    if (currentSessionId === undefined) throw new Error('请先打开一个会话')
    const files = await loadCharacterRecipeFiles(selection)
    if (files.length === 0) return
    await onUseCharacterRecipeToSession(currentSessionId, files, prompt.trim() || buildCharacterReferencePrompt(selection), inputActions, openView)
  }, [currentSessionId, inputActions, loadCharacterRecipeFiles, onUseCharacterRecipeToSession, openView])

  const clearStudioDraft = useCallback(() => setStudioDraft(undefined), [])
  const clearStudioReference = useCallback(() => setStudioReference(undefined), [])


  const [homeDraft, setHomeDraft] = useState(emptyHome)
  const [staged, setStaged] = useState<SessionHandoff | null>(null)
  const [canvasDraft, setCanvasDraft] = useState<CanvasHandoff | null>(null)
  const owner = activeWorkspace?.workspaceId
  const liveTarget = useRef('')
  const at = JSON.stringify([owner, chatSession])
  useLayoutEffect(() => {
    liveTarget.current = at
    return () => {
      liveTarget.current = 'unmounted'
    }
  }, [at])
  const current = () => liveTarget.current === at
  useEffect(() => {
    setStaged(null)
    setCanvasDraft(null)
  }, [at])
  useEffect(() => {
    setHomeDraft(emptyHome())
  }, [owner])
  const nativeDraft = props.useInput?.((state) => state.draft)
  const nativePhase = props.useInput?.((state) => state.phase)
  const home: HomeBridge = {
    items,
    draft: homeDraft,
    setDraft: (next) => {
      if (current()) setHomeDraft(next)
    },
    session: chatSession,
    title: chatSession ? liveSessions?.byId?.[chatSession]?.title || '新会话' : '',
    workspace: owner,
    disabled: workspaceList?.phase === 'pending' || liveSessions?.phase === 'pending',
    createDraft(job) {
      if (!current()) throw Error('工作区已切换，草稿已保留')
      setCanvasDraft({
        ...job,
        owner,
        complete: () => {
          setCanvasDraft(null)
          showToast(job.image ? '已在画布创建图片草稿' : '已在画布创建视频草稿')
        },
      })
      setActiveTab('canvas')
    },
    async toChat(files: File[], prompt: string) {
      if (!current() || !chatSession || !onUseCharacterRecipeToSession)
        throw Error('请选择当前工作区的会话，创作需求已保留。')
      if (!props.renderFactorySlot || !props.onOpenFullConversation || inSidebar) {
        if (inputActions && props.useInput && typeof nativeDraft === 'string') {
          if (nativePhase !== 'plain') throw Error('当前会话正在处理其他操作，请稍后再试。')
          if (nativeDraft) {
            if (nativeDraft === prompt && !files.length) {
              openView?.('chat')
              if (inSidebar) setActiveTab('canvas')
              return
            }
            if (!window.confirm('对话里已有草稿，是否追加本次创作需求？')) return
            prompt = nativeDraft + '\n\n' + prompt
          }
          await onUseCharacterRecipeToSession(chatSession, files, prompt, inputActions, openView)
          if (inSidebar) setActiveTab('canvas')
          return
        }
        throw Error('请从左侧「视觉创作」打开灵感，当前对话和创作草稿都已保留。')
      }
      setStaged({
        session: chatSession,
        current,
        deliver: onUseCharacterRecipeToSession,
        files,
        prompt,
        done: () => {
          setStaged(null)
          showToast('已保留当前会话草稿，没有发送消息')
        },
      })
      setAssistantOpen(true)
      setActiveTab('canvas')
    },
  }
  // Load items from IndexedDB
  useEffect(() => {
    let active = true
    let pruned = false
    let mirrored = false
    const load = async () => {
      // Maintenance (vault gc) only runs after a complete read: a failed read
      // must not look like an empty gallery and delete every original.
      try {
        const local = await getGalleryItemsStrict()
        if (!mirrored) {
          mirrored = true
          try {
            if (props.syncGallery) await props.syncGallery()
            else {
              await pushGalleryMirror(local, await getGalleryTombstoneIds())
              const remote = await readGalleryMirror()
              await applyGalleryTombstones(remote.deletedIds)
              await Promise.all(remote.records.map(item => saveGalleryItem(item, { mirror: false })))
            }
          } catch (err) {
            console.warn('[dsh-image-gen] Failed to sync gallery metadata:', err)
          }
        }
        const res = await getGalleryItemsStrict()
        if (!active) return
        setItems(prev => mergeGalleryItems(prev, res))
        if (!pruned) {
          // One sweep per mount drops thumbnails left behind by older deletions
          // and compact old deletion metadata without forgetting deleted IDs.
          pruned = true
          void pruneGalleryThumbs(res.map(item => String(item.attachment.attachmentId)))
          void pruneTombstones()
          void syncVaultRefs(vaultKeysOf(res)).catch((err: unknown) => {
            console.warn('[dsh-image-gen] Failed to sync original references:', err)
          })
        }
      } catch (err: unknown) {
        console.warn('[dsh-image-gen] Failed to read gallery items:', err)
      }
    }
    void load()
    // Batch favourite/delete operations notify once per record; coalesce the
    // full-table re-read so a bulk action does not re-render the grid N times.
    let timer: ReturnType<typeof setTimeout> | undefined
    const unsubscribe = subscribeGallery(() => {
      if (timer !== undefined) clearTimeout(timer)
      timer = setTimeout(() => { void load() }, 120)
    })
    return () => {
      active = false
      if (timer !== undefined) clearTimeout(timer)
      unsubscribe()
    }
  }, [])

  const [previewLoading, setPreviewLoading] = useState(false)

  // Multi-dimensional filtering and sorting (Provider, Ratio, Search, and Sort)
  const matchingItems = useMemo(() => {
    return scopedItems
      .filter((item) => {
        const provider = item.provider ?? 'openai-compat'
        // Provider filter
        if (selectedProvider !== 'all' && provider !== selectedProvider) {
          return false
        }
        // Ratio filter
        if (selectedRatio !== 'all') {
          const ratio = getItemRatio(item)
          if (ratio !== selectedRatio) {
            return false
          }
        }
        // Search filter (Prompt, model, tags, provider)
        if (deferredSearch.trim().length > 0) {
          const q = deferredSearch.trim().toLowerCase()
          const matchPrompt = item.prompt?.toLowerCase().includes(q)
          const matchModel = item.model?.toLowerCase().includes(q)
          const matchProvider = provider.toLowerCase().includes(q)
          const matchTags = !isVideo(item) && item.tags?.some((t) => t.toLowerCase().includes(q))
          if (!matchPrompt && !matchModel && !matchProvider && !matchTags) {
            return false
          }
        }
        // Workspace filter
        if (onlyCurrentWorkspace && !(isVideo(item)
          ? videoInWorkspace(item, videoWorkspace)
          : isItemInWorkspace(item, activeWorkspace))) return false
        return true
      })
      .sort((a, b) => {
        if (sortBy === 'oldest') {
          return a.createdAt - b.createdAt
        }
        return b.createdAt - a.createdAt
      })
  }, [scopedItems, selectedProvider, selectedRatio, deferredSearch, sortBy, onlyCurrentWorkspace, activeWorkspace, videoWorkspace])

  const { rows, groups, films } = useMemo(() => galleryRows(matchingItems, false), [matchingItems])
  const counts = useMemo(() => {
    const videos = rows.filter(row => isVideo(row.item)).length
    return { all: rows.length, images: rows.length - videos, videos }
  }, [rows])

  // Render the grid in batches so a very large library does not mount every
  // card on first paint; select-all still works on the full filtered list.
  const galleryFilterKey = [activeTab, mediaFilter, selectedProvider, selectedRatio, deferredSearch, sortBy, String(onlyCurrentWorkspace), activeWorkspace?.path ?? ''].join('|')
  const clips = openGroup && (openGroup.film ? films : groups).get(openGroup.id)
  const parentFilm = openGroup?.film ? rows.find(row => row.item.id === openGroup.id)?.item : undefined
  const visibleRows = useMemo(() => clips ? galleryRows(clips, true).rows : mediaFilter === 'all' ? rows
    : rows.filter(row => isVideo(row.item) === (mediaFilter === 'videos')), [clips, rows, mediaFilter])
  // Lightbox arrows follow the grid. Hidden originals are only selectable in their own view.
  const printRows=usePrintRows(visibleRows,activeTab==='favorites',!!density[activeTab]||!gridVisible,renderLimit)
  const filteredItems = useMemo(() => visibleRows.map(row => row.clips?.[0] ?? row.item), [visibleRows])
  const selectableItems = useMemo(() => visibleRows.flatMap(row => row.clips ?? [row.item]), [visibleRows])
  const openClips = (id: string, film: boolean) => {
    listScroll.current = bodyRef.current?.scrollTop ?? 0
    setOpenGroup({ id, film })
  }

  useLayoutEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = openGroup ? 0 : listScroll.current
  }, [openGroup])
  useEffect(() => {
    if (openGroup && !clips?.length) {
      handleExitManage()
      setOpenGroup(undefined)
    }
  }, [openGroup, clips])
  useEffect(() => {
    listScroll.current = 0
    setOpenGroup(undefined)
    setRenderLimit(GALLERY_RENDER_BATCH)
    if (bodyRef.current && activeTab !== 'inspiration') bodyRef.current.scrollTop = 0
  }, [galleryFilterKey])
  useEffect(() => {
    if (visibleRows.length <= renderLimit) return
    const node = gallerySentinelRef.current
    if (node === null) return
    if (typeof IntersectionObserver === 'undefined') {
      setRenderLimit(visibleRows.length)
      return
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some(entry => entry.isIntersecting)) {
        setRenderLimit(limit => Math.min(visibleRows.length, limit + GALLERY_RENDER_BATCH))
      }
    }, { rootMargin: '800px' })
    observer.observe(node)
    return () => observer.disconnect()
  }, [visibleRows.length, renderLimit])

  // Count of items belonging to the current workspace (before other search/filter criteria)
  const [workspaceItemsCount, libraryCount] = useMemo(() => {
    const workspaceItems = scopedItems.filter(item => isVideo(item)
      ? videoInWorkspace(item, videoWorkspace)
      : isItemInWorkspace(item, activeWorkspace))
    const total = galleryRows(scopedItems, false).rows.length
    return [workspaceItems.length === scopedItems.length ? total : galleryRows(workspaceItems, false).rows.length, total]
  }, [scopedItems, activeWorkspace, videoWorkspace])

  // Current item index in the active filtered sequence
  const currentPreviewIndex = useMemo(() => {
    if (!preview) return -1
    return filteredItems.findIndex((i) => i.id === preview.id)
  }, [preview, filteredItems])

  const hasPrev = currentPreviewIndex > 0
  const hasNext = currentPreviewIndex >= 0 && currentPreviewIndex < filteredItems.length - 1

  // Warm the neighbouring 1600 px variants so left/right navigation paints
  // immediately instead of waiting for a fresh request each time.
  const clearPreviewPrefetch = () => {
    for (const image of previewPrefetchRef.current) image.src = ''
    previewPrefetchRef.current = []
  }
  const prefetchPreviewNeighbors = (item: GalleryItem) => {
    clearPreviewPrefetch()
    if (typeof Image === 'undefined') return
    const index = filteredItems.findIndex(entry => entry.id === item.id)
    if (index < 0) return
    for (const neighbor of [filteredItems[index - 1], filteredItems[index + 1]]) {
      if (neighbor === undefined || isVideo(neighbor)) continue
      const image = new Image()
      image.src = previewUrlFor(neighbor.attachment)
      previewPrefetchRef.current.push(image)
    }
  }

  // Safely open or navigate preview item
  const openPreviewItem = (item: GalleryMedia, blob?: Blob) => {
    previewRequestRef.current += 1
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }
    setPreview(item)
    if (isVideo(item)) {
      clearPreviewPrefetch()
      setPreviewUrl(null)
      setPreviewBlob(null)
      setPreviewLoading(false)
      return
    }

    if (blob) {
      const url = URL.createObjectURL(blob)
      previewUrlRef.current = url
      setPreviewBlob(blob)
      setPreviewUrl(url)
      setPreviewLoading(false)
      prefetchPreviewNeighbors(item)
      return
    }

    setPreviewBlob(null)
    // Show a 1600 px variant here; the full-resolution attachment stays for
    // copy/download/drag. The lightbox falls back to the original GET and then
    // to the blob form when a host cannot derive the variant.
    setPreviewLoading(true)
    setPreviewUrl(previewUrlFor(item.attachment))
    prefetchPreviewNeighbors(item)
  }

  const initialPreview = useRef(props.initialPreviewId)
  useEffect(() => {
    if (!initialPreview.current || activeTab !== 'gallery') return
    if (preview) { initialPreview.current = undefined; return }
    const target = library.find(item => item.id === initialPreview.current && (isVideo(item)
      ? videoInWorkspace(item, videoWorkspace) : isItemInWorkspace(item, activeWorkspace)))
    if (!target) return
    initialPreview.current = undefined
    openPreviewItem(target)
  }, [library, activeTab, activeWorkspace, videoWorkspace, preview])

  // Close preview and revoke object URL
  const handleClosePreview = () => {
    previewRequestRef.current += 1
    clearPreviewPrefetch()
    if (regenerateControllerRef.current) {
      regenerateControllerRef.current.abort()
      regenerateControllerRef.current = null
      setIsRegenerating(false)
    }
    setShowRegenerateModal(false)
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }
    setPreview(null)
    setPreviewUrl(null)
    setPreviewBlob(null)
    setPreviewLoading(false)
  }

  const openImageInVideo = (reference: ImageAttachmentRef) => {
    handleClosePreview()
    setVideoImage(reference)
    setActiveTab('video-studio')
  }

  const goToPrev = () => {
    if (currentPreviewIndex > 0) {
      const prevItem = filteredItems[currentPreviewIndex - 1]
      if (prevItem) openPreviewItem(prevItem)
    }
  }

  const goToNext = () => {
    if (currentPreviewIndex >= 0 && currentPreviewIndex < filteredItems.length - 1) {
      const nextItem = filteredItems[currentPreviewIndex + 1]
      if (nextItem) openPreviewItem(nextItem)
    }
  }

  const handleEditInCanvas = () => {
    const item = previewItem
    if (item === null) return
    handleClosePreview()
    setActiveTab('canvas')
    pushTlLandings([{ ...galleryLanding(item), focus: true }])
  }

  const handleOpenRegenerate = () => {
    if (!canRegenerate || isRegenerating) return
    setRegeneratePrompt(previewItem.prompt)
    setDestination('')
    setDestinations(undefined)
    setShowRegenerateModal(true)
  }

  const handleCancelRegeneratePrompt = () => {
    setShowRegenerateModal(false)
  }
  const regenerateDialog = useStudioDialog(handleCancelRegeneratePrompt, showRegenerateModal && !!canRegenerate, 'textarea')

  const handleAbortRegenerating = () => {
    regenerateControllerRef.current?.abort()
    regenerateControllerRef.current = null
    setIsRegenerating(false)
    showToast(t('cancel'))
  }

  const handleConfirmRegenerate = async () => {
    if (!canRegenerate || isRegenerating || regeneratePrompt.trim().length === 0) return
    if (props.regeneration && !target) return
    setShowRegenerateModal(false)
    setIsRegenerating(true)

    const controller = new AbortController()
    regenerateControllerRef.current = controller

    try {
      const request = conversationRegenerateRequest(
        target ? { ...previewItem, channel: target.channel, model: target.model } : previewItem,
        regeneratePrompt,
        previewItem.aspectRatio
          ? { ratio: previewItem.aspectRatio, quality: previewItem.imageSize || 'standard', resolution: previewItem.resolution, generationQuality: previewItem.generationQuality, watermark: previewItem.watermark }
          : undefined,
      )
      if (activeWorkspace?.path) {
        request.workspaceRoot = activeWorkspace.path
      }
      // An animated item asks for an animation again, with the frame facts of the file it has.
      if (previewIsGif) {
        request.output = gifOutputRequest(readGifInfo(new Uint8Array(await (await fetchGalleryItemBlob(previewItem)).arrayBuffer())))
      }

      const response = await fetch(STUDIO_ROUTE, {
        method: 'POST',
        credentials: 'same-origin',
        signal: controller.signal,
        headers: { 'content-type': 'application/json', ...(target && { 'x-image-target': target.id }) },
        body: JSON.stringify(request),
      })

      const payload = (await response.json().catch(() => null)) as
        | StudioGenerateResponse
        | { error?: string }
        | null

      if (!response.ok || payload === null || !('attachment' in payload)) {
        throw new Error(
          payload && 'error' in payload && payload.error ? payload.error : t('regenerateFailed'),
        )
      }

      const original = originalFromMeta(payload.original)
      const newItem: GalleryItem = {
        id: imageVersionKey(String(payload.attachment.attachmentId), original),
        attachment: payload.attachment,
        prompt: payload.prompt,
        provider: payload.provider,
        ...(payload.channel === undefined ? {} : { channel: payload.channel }),
        model: payload.model,
        createdAt: payload.createdAt,
        aspectRatio: request.ratio,
        imageSize: request.quality,
        resolution: request.resolution,
        generationQuality: request.generationQuality,
        watermark: request.watermark,
        output: payload.output,
        ...(payload.savedTo ? { savedTo: payload.savedTo } : {}),
        ...(activeWorkspace?.path ? { workspacePath: activeWorkspace.path } : {}),
        ...(activeWorkspace?.workspaceId ? { workspaceId: activeWorkspace.workspaceId } : {}),
        ...(currentSessionId ? { sessionId: currentSessionId } : {}),
        ...(original === undefined ? {} : { original }),
      }

      const saved = target && props.regeneration
        ? await props.regeneration.save(newItem, target)
        : { item: newItem, message: await persistGalleryRecord(newItem) ? t('regenerateSuccess') : t('regenerateSaveFailed') }

      if (activeTab !== 'gallery') {
        setActiveTab('gallery')
      }
      if (search.trim().length > 0) {
        setSearch('')
      }

      // Smoothly update preview to the newly created item and load its image blob
      openPreviewItem(saved.item)
      showToast(saved.message)
    } catch (err) {
      if (controller.signal.aborted) return
      showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setIsRegenerating(false)
      regenerateControllerRef.current = null
    }
  }

  // Clean up only on component unmount
  useEffect(() => {
    return () => {
      if (regenerateControllerRef.current) regenerateControllerRef.current.abort()
      clearPreviewPrefetch()
      closeZipProgress()
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    }
  }, [])

  // Keyboard navigation: Esc (close modal or preview), ArrowLeft (prev), ArrowRight (next)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        return
      }
      if (showRegenerateModal || showDeleteModal) return
      if (preview) {
        if ((e.target as HTMLElement)?.tagName === 'VIDEO' && e.key !== 'Escape') return
        if (e.key === 'Escape') {
          handleClosePreview()
        } else if (e.key === 'ArrowLeft' || e.key === 'Left') {
          e.preventDefault()
          goToPrev()
        } else if (e.key === 'ArrowRight' || e.key === 'Right') {
          e.preventDefault()
          goToNext()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [showRegenerateModal, showDeleteModal, isDeleting, isManageMode, preview, currentPreviewIndex, filteredItems])

  const handleToggleSelect = (index: number, e: MouseEvent) => {
    e.stopPropagation()
    setIsManageMode(true)
    const anchor = e.shiftKey ? lastSelectedIndexRef.current : null
    setSelectedIds(prev => toggleGalleryRow(prev, visibleRows, index, anchor))
    if (anchor === null) lastSelectedIndexRef.current = index
  }

  const handleCardClick = (item: GalleryMedia, index: number, e: MouseEvent) => {
    if (e.shiftKey || isManageMode) handleToggleSelect(index, e)
    else openPreviewItem(item)
  }

  const handleSelectAll = () => {
    setSelectedIds(new Set(selectableItems.map((i) => i.id)))
  }

  const handleInvertSelect = () => {
    setSelectedIds((prev) => {
      const next = new Set<string>()
      for (const item of selectableItems) {
        if (!prev.has(item.id)) {
          next.add(item.id)
        }
      }
      return next
    })
  }

  const handleClearSelect = () => {
    setSelectedIds(new Set())
    lastSelectedIndexRef.current = null
  }

  const handleExitManage = () => {
    setIsManageMode(false)
    setSelectedIds(new Set())
    lastSelectedIndexRef.current = null
  }

  // The batch bar is fixed to the viewport, so leaving the grid tabs must exit
  // manage mode too; otherwise it floats over the workbench/inspiration page.
  useEffect(() => {
    if (activeTab === 'gallery' || activeTab === 'favorites') return
    if (!isManageMode && selectedIds.size === 0) return
    handleExitManage()
  }, [activeTab])

  // Selected items array
  const selectedItems = useMemo(() => {
    if (selectedIds.size === 0) return []
    return library.filter((item) => selectedIds.has(item.id))
  }, [library, selectedIds])
  const selectedRows = useMemo(() => selectedIds.size ? visibleRows.filter(row =>
    row.clips ? row.clips.some(clip => selectedIds.has(clip.id)) : selectedIds.has(row.item.id)).length : 0,
  [visibleRows, selectedIds])
  const selectedVideoIds = useMemo(() => selectedItems.filter(isVideo).map(item => item.id), [selectedItems])
  const selectedImageIds = useMemo(() => selectedItems.filter(item => !isVideo(item)).map(item => item.id), [selectedItems])

  // Whether all selected items are currently favorited
  const allSelectedAreFavorites = useMemo(() => {
    if (selectedItems.length === 0) return false
    return selectedItems.every((item) => Boolean(item.isFavorite))
  }, [selectedItems])

  // Batch favorite toggle handler (Optimistic UI + atomic IndexedDB transaction)
  const handleBatchToggleFavorite = async () => {
    if (selectedIds.size === 0) return
    const targetFavorite = !allSelectedAreFavorites
    const targetIds = Array.from(selectedIds)

    // 1. Optimistic UI update
    setItems((prev) =>
      prev.map((item) => (selectedIds.has(item.id) ? { ...item, isFavorite: targetFavorite } : item))
    )

    // 2. Persist in IndexedDB in one transaction
    try {
      await bulkSetFavoriteGalleryItems(selectedImageIds, targetFavorite, selectedVideoIds)
      if (!targetFavorite && activeTab === 'favorites') handleClearSelect()
      showToast(
        targetFavorite
          ? t('batchFavoritedToast', { count: String(targetIds.length) })
          : t('batchUnfavoritedToast', { count: String(targetIds.length) })
      )
    } catch (err) {
      console.error('[dsh-image-gen] Batch favorite failed:', err)
      void getGalleryItems().then((res) => setItems(prev => mergeGalleryItems(prev, res)))
      showToast(t('batchFavoriteFailed'))
    }
  }

  // Batch download state
  const [isDownloadingBatch, setIsDownloadingBatch] = useState(false)
  const [batchDownloadProgress, setBatchDownloadProgress] = useState<string | null>(null)
  const [batchDownloadStatus, setBatchDownloadStatus] = useState<string | null>(null)
  const [isZipDownload, setIsZipDownload] = useState(false)
  const zipEventSourceRef = useRef<EventSource | null>(null)
  const zipTokenRef = useRef<string | null>(null)
  const zipWatchdogRef = useRef<number | null>(null)

  const closeZipProgress = (): void => {
    if (zipWatchdogRef.current !== null) {
      window.clearTimeout(zipWatchdogRef.current)
      zipWatchdogRef.current = null
    }
    zipEventSourceRef.current?.close()
    zipEventSourceRef.current = null
    zipTokenRef.current = null
    setIsZipDownload(false)
    setBatchDownloadStatus(null)
  }

  /**
   * The iframe path has no error channel of its own: when the host never
   * reports the job (validation failure, blocked download) the button would
   * otherwise stay disabled forever, so reset it after a quiet window.
   */
  const armZipWatchdog = (): void => {
    if (zipWatchdogRef.current !== null) window.clearTimeout(zipWatchdogRef.current)
    zipWatchdogRef.current = window.setTimeout(() => {
      zipWatchdogRef.current = null
      showToast(t('batchDownloadFailed'))
      setIsDownloadingBatch(false)
      closeZipProgress()
    }, 30_000)
  }

  /**
   * Keep the fast iframe download and still report progress: the host writes
   * one SSE event per archived entry, then a final state event.
   */
  const startZipProgress = (token: string, total: number): void => {
    const source = new EventSource(ZIP_PROGRESS_ROUTE + '?token=' + encodeURIComponent(token))
    zipEventSourceRef.current = source
    armZipWatchdog()
    source.addEventListener('progress', event => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as { done?: number; total?: number; written?: number; skipped?: number; state?: string }
        armZipWatchdog()
        if (typeof data.done === 'number' && typeof data.total === 'number' && data.total > 0) {
          if (zipWatchdogRef.current !== null) {
            window.clearTimeout(zipWatchdogRef.current)
            zipWatchdogRef.current = null
          }
          setBatchDownloadStatus(String(data.done) + '/' + String(data.total))
        }
        if (data.state === 'done') {
          const count = data.total ?? total
          const skipped = typeof data.skipped === 'number' ? data.skipped : 0
          const written = typeof data.written === 'number' ? data.written : count
          showToast(skipped > 0
            ? pickLocaleText(lang, {
                zh: `已下载 ${written}/${count} 项，跳过 ${skipped} 项`,
                en: `Downloaded ${written}/${count}; skipped ${skipped}`,
                fr: `${written}/${count} téléchargés ; ${skipped} ignorés`,
                ru: `Скачано ${written}/${count}; пропущено ${skipped}`,
              })
            : t('batchDownloadComplete', { count: String(count) }))
          setIsDownloadingBatch(false)
          closeZipProgress()
        } else if (data.state === 'cancelled') {
          showToast(t('cancel'))
          setIsDownloadingBatch(false)
          closeZipProgress()
        } else if (data.state === 'error') {
          showToast(t('batchDownloadFailed'))
          setIsDownloadingBatch(false)
          closeZipProgress()
        }
      } catch {
        // Ignore a malformed event; the next one carries the full state.
      }
    })
    source.onerror = () => {
      if (source.readyState === EventSource.CLOSED) {
        showToast(t('batchDownloadFailed'))
        setIsDownloadingBatch(false)
        closeZipProgress()
      }
    }
  }

  /** Prefer the raw vault copy; the attachment remains the fallback. */
  const fetchOriginalBlob = fetchGalleryItemBlob

  const cancelZipDownload = async (): Promise<void> => {
    const token = zipTokenRef.current
    if (token === null) return
    try {
      await fetch(ZIP_CANCEL_ROUTE + '?token=' + encodeURIComponent(token), { method: 'POST' })
    } catch {
      // The UI still recovers below even if the cancel request failed.
    }
    showToast(t('cancel'))
    setIsDownloadingBatch(false)
    closeZipProgress()
  }

  // Batch download handler (single PNG or bundled zero-compression ZIP)
  const handleBatchDownload = async () => {
    if (selectedIds.size === 0 || isDownloadingBatch) return
    const itemsToDownload = selectedItems
    if (itemsToDownload.length === 0) return

    setIsDownloadingBatch(true)
    // The iframe path finishes asynchronously: keep the button busy until the
    // SSE stream reports done/cancelled instead of clearing it in finally.
    let awaitingServer = false

    try {
      // Single image: direct download
      if (itemsToDownload.length === 1) {
        const single = itemsToDownload[0]
        if (!single) return
        // Resolve the bytes first: a vault file may have been evicted by the
        // size cap, and a direct anchor would save the 404 JSON as an image.
        if (isVideo(single)) {
          downloadBlobUrl(videoUrl(single.id) + '&download=1', 'video-' + single.id + '.mp4')
          return
        }
        const blob = await fetchGalleryItemBlob(single)
        const objectUrl = URL.createObjectURL(blob)
        downloadBlobUrl(objectUrl, galleryDownloadName(single, blob), single.id)
        URL.revokeObjectURL(objectUrl)
        showToast(t('batchDownloadSingleToast'))
        return
      }

      // Reject oversized selections here: the host answers 413 inside the
      // hidden iframe, where the user would never see it. Archive size is no
      // longer a limit — the writer emits ZIP64 records past 4 GiB.
      if (itemsToDownload.length > 2000) {
        showToast(t('batchDownloadLimit'))
        return
      }

      // Multiple images: the host streams the archive, so the renderer never
      // builds or holds the ZIP. Older hosts without the route fall through to
      // the in-page packer below.
      if (await canUseServerZip()) {
        const token = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : String(Date.now()) + '-' + Math.random().toString(36).slice(2)
        zipTokenRef.current = token
        setIsZipDownload(true)
        startZipProgress(token, itemsToDownload.length)
        postZipDownload(itemsToDownload, token)
        showToast(t('batchDownloadZipToast', { count: String(itemsToDownload.length) }))
        awaitingServer = true
        return
      }

      // Multiple images: bundle into ZIP without multi-file browser download blocks
      const zipFiles: ZipFileInput[] = []
      const usedNames = new Set<string>()

      for (let i = 0; i < itemsToDownload.length; i++) {
        const it = itemsToDownload[i]
        if (!it) continue
        setBatchDownloadProgress(`${i + 1}/${itemsToDownload.length}`)

        if (isVideo(it)) {
          const response = await fetch(videoUrl(it.id))
          if (!response.ok) throw new Error('Video unavailable')
          zipFiles.push({ name: 'video-' + it.id + '.mp4', data: new Uint8Array(await response.arrayBuffer()) })
          continue
        }
        const blob = await fetchAttachmentBlob(it.attachment)
        const arrayBuffer = await blob.arrayBuffer()
        const ext = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png'
        let baseName = `dsh-${it.provider}-${it.id.slice(0, 8)}.${ext}`
        let count = 1
        while (usedNames.has(baseName)) {
          baseName = `dsh-${it.provider}-${it.id.slice(0, 8)}-${count}.${ext}`
          count++
        }
        usedNames.add(baseName)

        zipFiles.push({
          name: baseName,
          data: new Uint8Array(arrayBuffer),
        })
      }

      const zipBlob = createZipBlob(zipFiles)
      const zipUrl = URL.createObjectURL(zipBlob)
      const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '')
      downloadBlobUrl(zipUrl, `dsh-gallery-${dateStr}.zip`)
      URL.revokeObjectURL(zipUrl)

      showToast(t('batchDownloadZipToast', { count: String(itemsToDownload.length) }))
    } catch (err) {
      console.error('[dsh-image-gen] Batch download failed:', err)
      showToast(t('batchDownloadFailed'))
    } finally {
      if (!awaitingServer) {
        closeZipProgress()
        setIsDownloadingBatch(false)
        setBatchDownloadProgress(null)
      }
    }
  }

  const openStorageStats = async () => {
    setShowStorageModal(true)
    setIsStorageScanning(true)
    try {
      const attachmentIds = Array.from(new Set(items.map(item => String(item.attachment.attachmentId))))
      const [thumbs, response] = await Promise.all([
        getGalleryThumbStats(),
        fetch(STORAGE_STATS_ROUTE, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ attachmentIds }),
        }),
      ])
      if (!response.ok) throw new Error('storage stats failed (' + response.status + ')')
      const stats = await response.json() as Omit<GalleryStorageStats, 'thumbs'>
      setStorageStats({ ...stats, thumbs })
    } catch (err) {
      console.error('[dsh-image-gen] Storage stats failed:', err)
      showToast(t('storageScanFailed'))
      setShowStorageModal(false)
    } finally {
      setIsStorageScanning(false)
    }
  }

  const exportOrphanList = () => {
    if (storageStats === null) return
    const payload = JSON.stringify({
      scannedAt: new Date(storageStats.scannedAt).toISOString(),
      count: storageStats.orphans.count,
      bytes: storageStats.orphans.bytes,
      ids: storageStats.orphans.ids,
    }, null, 2)
    const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'dsh-image-gen-orphans.json'
    document.body.appendChild(anchor)
    anchor.click()
    document.body.removeChild(anchor)
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  const requestDelete = (targets: GalleryMedia[]) => {
    setSelectedIds(new Set(targets.map(item => item.id)))
    setShowDeleteModal(true)
  }

  const hasWorkspaceFilesToDelete = useMemo(
    () => items.some(i => selectedIds.has(i.id) && typeof i.savedTo === 'string' && i.savedTo.trim().length > 0),
    [items, selectedIds]
  )
  const eligiblePaths = useMemo(() => showDeleteModal && hasWorkspaceFilesToDelete
    ? props.workspaceDeletion?.paths(items, selectedIds) : undefined,
  [items, selectedIds, showDeleteModal, hasWorkspaceFilesToDelete, props.workspaceDeletion])

  // Execute batch deletion (IndexedDB single transaction + optional workspace disk unlink)
  const handleConfirmBatchDelete = async () => {
    if (selectedIds.size === 0 || isDeleting) return
    setIsDeleting(true)

    const idsToDelete = Array.from(selectedIds)
    const itemsToDelete = items.filter((i) => selectedIds.has(i.id))

    // 1. Collect exact workspace file paths
    const pathsToDelete = eligiblePaths ?? itemsToDelete
      .map((i) => i.savedTo)
      .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)

    let deletedFiles = 0

    if (deleteWorkspaceFiles && pathsToDelete.length > 0) {
      try {
        if (props.workspaceDeletion) {
          // Another window may have saved a new version since the dialog
          // opened. Never expand the list the user confirmed.
          const { records } = await readGalleryMirror()
          const current = new Set(props.workspaceDeletion.paths(records, selectedIds))
          if (pathsToDelete.some(path => !current.has(path))) {
            setIsDeleting(false)
            setDeleteWorkspaceFiles(false)
            showToast(props.workspaceDeletion.retainedHint)
            return
          }
        }
        const res = await fetch(DELETE_ROUTE, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            paths: pathsToDelete,
          }),
        })
        if (!res.ok) {
          setIsDeleting(false)
          showToast(`工作区文件删除失败 (${res.status})`)
          return
        }
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean
          deletedCount?: number
          failedFiles?: { path: string; error: string }[]
        } | null
        if (!data || data.ok === false || (Array.isArray(data.failedFiles) && data.failedFiles.length > 0)) {
          setIsDeleting(false)
          const reason = data?.failedFiles?.[0]?.error || '工作区文件未能删除'
          showToast(`删除失败：${reason}`)
          return
        }
        deletedFiles = data.deletedCount ?? 0
      } catch (err) {
        setIsDeleting(false)
        showToast(err instanceof Error ? err.message : '工作区文件删除网络异常')
        return
      }
    }

    // 2. Perform IndexedDB deletion with real error handling
    try {
      const deletedVaultKeys = vaultKeysOf(itemsToDelete)
      // `items` is a per-tab snapshot and misses cross-tab imports. Read the
      // remaining keys from IndexedDB so a shared original is not deleted.
      const remainingVaultKeys = vaultKeysOf((await getGalleryItemsStrict()).filter(item => !idsToDelete.includes(item.id)))
      await bulkDeleteGalleryItems(selectedImageIds, selectedVideoIds)
      for (const item of itemsToDelete) {
        evictAttachmentCache(item.attachment.attachmentId)
      }
      deleteVaultOriginals(deletedVaultKeys, remainingVaultKeys)
    } catch (err) {
      setIsDeleting(false)
      showToast(t('deleteFailedDatabase'))
      return
    }

    // Close lightbox if preview item was deleted
    if (preview && selectedIds.has(preview.id)) {
      handleClosePreview()
    }

    setIsDeleting(false)
    setShowDeleteModal(false)
    if (isManageMode) {
      handleExitManage()
    } else {
      setSelectedIds(new Set())
      lastSelectedIndexRef.current = null
    }

    if (deletedFiles > 0) {
      showToast(t('batchDeletedWithFilesToast', { count: String(idsToDelete.length), files: String(deletedFiles) }))
    } else {
      showToast(t('batchDeletedToast', { count: String(idsToDelete.length) }))
    }
  }

  // Assign after commit: a discarded or interrupted render must not expose
  // handlers that close over uncommitted selection state.
  useLayoutEffect(() => {
    cardActionsRef.current = {
      click: handleCardClick,
      toggleSelect: (_item, index, event) => handleToggleSelect(index, event),
      requestDelete: item => requestDelete([item]),
      preview: (item, blob) => openPreviewItem(item, blob),
      toast: showToast,
    }
  })

  return (
    <div className={`dsh-ig-gallery-page${activeTab === 'canvas' ? ' is-canvas' : ''}${inSidebar ? ' dsh-ig-page-in-sidebar' : ''}`} data-room={activeTab} data-surface={inSidebar?"rail":props.onOpenFullConversation?"main":"conversation"} data-scale={density[activeTab]?"small":"large"} data-conversation-composer-overlay={inSidebar ? undefined : ''}>
      <div className={assistant ? 'ig-assistant-bar' : 'ig-tabs-only'}>
        <StudioNav
          active={activeTab === 'studio' ? 'canvas' : activeTab}
          select={setActiveTab}
          lang={lang}
          label={lang === 'zh' ? '视觉创作' : 'Studio'}
          tabs={[
            ['gallery', t('tabGallery'), Library],
            ['canvas', t('tabCanvas'), Frame],
            [
              'video-studio',
              pickLocaleText(lang, { zh: '视频工作台', en: 'Video Studio', fr: 'Studio vidéo', ru: 'Видеостудия' }),
              Clapperboard,
            ],
            ['inspiration', t('tabInspiration'), Sparkles],
            ['favorites', t('tabFavorites'), Heart],
          ]}
        />
        {assistant && <AssistantToggle
          buttonRef={toggleRef}
          lang={lang}
          panelId={panelId}
          open={assistantOpen}
          onToggle={toggleAssistant}
        />}
      </div>

      {/* 2. Secondary Filter & Search Toolbar (Displayed on Gallery & Favorites) */}
      {gridVisible && <>
        <Shelf
          key={activeTab}
          zh={lang === 'zh'}
          fav={activeTab === 'favorites'}
          empty={activeTab === 'favorites' && !scopedItems.length}
          compact={!!density[activeTab]}
          toggle={(value) => setDensity((prev) => ({ ...prev, [activeTab]: value }))}
          library={() => setActiveTab('gallery')}
          filterCount={Number(selectedProvider !== 'all') + Number(selectedRatio !== 'all') + Number(onlyCurrentWorkspace)}
          reset={() => {
            setSelectedProvider('all')
            setSelectedRatio('all')
            setOnlyCurrentWorkspace(false)
          }}
          search={
            <div className="dsh-ig-studio-search-wrap">
              <Search className="dsh-ig-studio-search-icon" size={14} />
              <input
                type="text"
                className="dsh-ig-studio-search-input"
                placeholder={t('searchPlaceholder')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          }
          filters={
            <div className="dsh-ig-library-filters" role="group" aria-label={t('mediaType')}>
              {(['all', 'images', 'videos'] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={mediaFilter === kind}
                  onClick={() => setMediaFilters((prev) => ({ ...prev, [activeTab]: kind }))}
                >
                  {mediaFilter === kind && <Pill id="media" />}
                  {kind === 'images' && <ImageIcon size={14} />}
                  {kind === 'videos' && <Video size={14} />}
                  {t(kind)} <span>{counts[kind]}</span>
                </button>
              ))}
            </div>
          }
          advanced={
            <div className="dsh-ig-studio-toolbar-left">
              {/* Provider Filter */}
              <select
                className="dsh-ig-studio-select"
                value={selectedProvider}
                onChange={(e) => setSelectedProvider(e.target.value)}
              >
                <option value="all">{t('filterAllProviders')}</option>
                <option value="google">{t('filterGoogle')}</option>
                <option value="openai">{t('filterOpenAI')}</option>
                <option value="openai-compat">{t('filterOpenAICompat')}</option>
                <option value="seedream">{t('filterSeedream')}</option>
                <option value="dashscope">{t('filterDashScope')}</option>
                <option value="kling">Kling</option>
                <option value="xai">{t('filterXAI')}</option>
                <option value="zhipu">{t('filterZhipu')}</option>
                <option value="comfyui">{t('filterComfyUI')}</option>
                <option value="import">{t('filterImport')}</option>
              </select>

              {/* Ratio Filter */}
              <select
                className="dsh-ig-studio-select"
                value={selectedRatio}
                onChange={(e) => setSelectedRatio(e.target.value)}
              >
                <option value="all">{t('filterAllRatios')}</option>
                <option value="1:1">1:1</option>
                <option value="16:9">16:9</option>
                <option value="9:16">9:16</option>
                <option value="4:3">4:3</option>
                <option value="3:4">3:4</option>
                <option value="3:2">3:2</option>
                <option value="2:3">2:3</option>
              </select>

              {/* Filter: Current Workspace Only */}
              <label className="dsh-ig-workspace-filter-label" title={t('filterCurrentWorkspaceHint')}>
                <input
                  type="checkbox"
                  className="dsh-ig-workspace-checkbox"
                  checked={onlyCurrentWorkspace}
                  onChange={(e) => setOnlyCurrentWorkspace(e.target.checked)}
                />
                <span className="dsh-ig-workspace-filter-text">{t('filterCurrentWorkspace')}</span>
                <span className="dsh-ig-workspace-filter-badge">
                  {workspaceItemsCount}/{libraryCount}
                </span>
              </label>
            </div>
          }
          actions={
            <div className="dsh-ig-studio-toolbar-right">
              {activeTab === 'gallery' && (
                <>
                  <input
                    ref={importInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    multiple
                    style={{ display: 'none' }}
                    onChange={(event) => {
                      void importImages(event.target.files)
                      event.target.value = ''
                    }}
                  />
                  <button
                    type="button"
                    className="dsh-ig-studio-btn sa-import"
                    disabled={importing}
                    title={t('importPickHint')}
                    aria-label={t('importImages')}
                    onClick={() => importInputRef.current?.click()}
                  >
                    <Upload size={15} />
                    {lang === 'zh' ? '导入图片' : 'Import'}
                  </button>
                </>
              )}

              <button
                type="button"
                className="dsh-ig-studio-btn"
                title={t('storageTitle')}
                onClick={() => void openStorageStats()}
              >
                <HardDrive size={13} />
              </button>

              {/* Sort Dropdown */}
              <select
                className="dsh-ig-studio-select dsh-ig-studio-select-sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
              >
                <option value="newest">{t('sortNewest')}</option>
                <option value="oldest">{t('sortOldest')}</option>
              </select>

              {/* Batch Manage Mode Toggle */}
              <button
                type="button"
                className={`dsh-ig-studio-btn ${isManageMode ? 'is-active' : ''}`}
                title={isManageMode ? t('exitManage') : t('manage')}
                onClick={() => {
                  if (isManageMode) {
                    handleExitManage()
                  } else {
                    setIsManageMode(true)
                  }
                }}
              >
                <CheckSquare size={13} />
                <span>{isManageMode ? t('exitManage') : t('manage')}</span>
              </button>
            </div>
          }
        />
        {clips && <div className="dsh-ig-clip-heading">
          <button type="button" className="dsh-ig-clip-back" onClick={() => {
            handleExitManage()
            setOpenGroup(undefined)
          }}><ChevronLeft size={15} />{t('backToList')}</button>
          {parentFilm ? <>
            {t('originalCount', { n: String(clips.length) })}
            <button type="button" className="dsh-ig-clip-back" onClick={() => {
              handleExitManage()
              setOpenGroup(undefined)
              openPreviewItem(parentFilm)
            }}><Clapperboard size={14} />{t('playFilm')}</button>
          </> : <>{t('clipGroup')} · {t('clipCount', { n: String(clips.length) })}</>}
        </div>}
        {videos.error && <div className="dsh-ig-library-note" role="alert">{videos.error}</div>}
        {pendingVideos > 0 && activeTab === 'gallery' && mediaFilter !== 'images' &&
          <button type="button" className="dsh-ig-library-note" onClick={() => setActiveTab('video-studio')}>
            {pickLocaleText(lang, {
              zh: `${pendingVideos} 条视频正在生成，查看进度 →`,
              en: `${pendingVideos} videos in progress →`,
              fr: `${pendingVideos} vidéos en cours →`,
              ru: `В процессе видео: ${pendingVideos} →`,
            })}
          </button>}
      </>}

      {/* 3. Main View Body */}
      {shouldShowBatchBar(activeTab, isManageMode, selectedIds.size) && (
        <div className="dsh-ig-batch-bar">
          <div className="dsh-ig-batch-bar-left">
            <span className="dsh-ig-batch-counter">
              {t('selectedCount', { n: String(selectedRows) })}
              {selectedRows < selectedIds.size && t('selectedFiles', { n: String(selectedIds.size) })}
            </span>
            <button
              type="button"
              className="dsh-ig-batch-btn"
              onClick={handleSelectAll}
            >
              {t('selectAll')}
            </button>
            <button
              type="button"
              className="dsh-ig-batch-btn"
              onClick={handleInvertSelect}
            >
              {t('invertSelect')}
            </button>
            {selectedIds.size > 0 && (
              <button
                type="button"
                className="dsh-ig-batch-btn"
                onClick={handleClearSelect}
              >
                {t('clearSelect')}
              </button>
            )}
          </div>

          <div className="dsh-ig-batch-bar-right">
            <button
              type="button"
              className={`dsh-ig-batch-btn ${allSelectedAreFavorites ? 'is-favorited' : ''}`}
              disabled={selectedIds.size === 0}
              onClick={() => void handleBatchToggleFavorite()}
              title={allSelectedAreFavorites ? t('batchUnfavorite') : t('batchFavorite')}
            >
              <Heart
                size={13}
                fill={allSelectedAreFavorites ? '#ef4444' : 'none'}
                color={allSelectedAreFavorites ? '#ef4444' : 'currentColor'}
              />
              <span>{allSelectedAreFavorites ? t('batchUnfavorite') : t('batchFavorite')}</span>
            </button>

            <button
              type="button"
              className="dsh-ig-batch-btn dsh-ig-batch-btn-download"
              disabled={selectedIds.size === 0 || isDownloadingBatch}
              onClick={() => void handleBatchDownload()}
              title={t('batchDownload')}
            >
              <Download size={13} />
              <span>
                {isDownloadingBatch && batchDownloadStatus
                  ? batchDownloadStatus
                  : isDownloadingBatch && batchDownloadProgress
                    ? t('batchDownloading', {
                        current: batchDownloadProgress.split('/')[0] ?? '',
                        total: batchDownloadProgress.split('/')[1] ?? '',
                      })
                    : t('batchDownload')}
              </span>
            </button>

            {isZipDownload && (
              <button
                type="button"
                className="dsh-ig-batch-btn"
                onClick={() => void cancelZipDownload()}
                title={t('cancel')}
              >
                <X size={13} />
                <span>{t('cancel')}</span>
              </button>
            )}

            <span className="dsh-ig-batch-divider" />

            <button
              type="button"
              className="dsh-ig-batch-btn dsh-ig-batch-btn-danger"
              disabled={selectedIds.size === 0}
              onClick={() => setShowDeleteModal(true)}
            >
              <Trash2 size={13} />
              <span>{t('batchDelete')}{selectedIds.size > 0 ? ` (${selectedIds.size})` : ''}</span>
            </button>

            <button
              type="button"
              className="dsh-ig-batch-btn dsh-ig-batch-btn-exit"
              onClick={handleExitManage}
            >
              {t('exitManage')}
            </button>
          </div>
        </div>
      )}

      <div ref={bodyRef} className={`dsh-ig-gallery-page-body ${activeTab === 'studio' || activeTab === 'canvas' || activeTab === 'video-studio' ? 'is-workbench' : ''}`}>
        {gridVisible ? (
          activeTab === 'gallery' && library.length === 0 ? (
            <div className="dsh-ig-gallery-empty">
              <svg className="dsh-ig-gallery-empty-icon" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                <circle cx="9" cy="9" r="2" />
                <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
              </svg>
              <div className="dsh-ig-gallery-empty-title">{t('emptyTitle')}</div>
              <div className="dsh-ig-gallery-empty-desc">{t('emptyDesc')}</div>
            </div>
          ) : activeTab === 'favorites' && scopedItems.length === 0 ? (
            <FirstPicks items={onlyCurrentWorkspace?items.filter(item=>isItemInWorkspace(item,activeWorkspace)):items} zh={lang==='zh'} toast={showToast} library={()=>setActiveTab('gallery')}/>
          ) : activeTab === 'favorites' && scopedItems.length === 0 ? (
            <div className="dsh-ig-gallery-empty">
              <svg className="dsh-ig-gallery-empty-icon" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
              </svg>
              <div className="dsh-ig-gallery-empty-title">{t('favEmptyTitle')}</div>
              <div className="dsh-ig-gallery-empty-desc">{t('favEmptyDesc')}</div>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="dsh-ig-gallery-empty">
              <svg className="dsh-ig-gallery-empty-icon" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <div className="dsh-ig-gallery-empty-title">{t('noMatchTitle')}</div>
              <div className="dsh-ig-gallery-empty-desc">{t('noMatchDesc')}</div>
            </div>
          ) : (
            <div ref={printRows.ref} className="dsh-ig-gallery-grid" data-prints={printRows.sizes.length>0||undefined}>
              {visibleRows.slice(0, renderLimit).map(({ item, clips: group, originals }, index) => {
                const renderCard=()=>{
                if (group) return <GalleryClipGroup key={item.id} clips={group} t={t}
                  isManageMode={isManageMode} isSelected={group.every(clip => selectedIds.has(clip.id))}
                  onSelect={event => handleToggleSelect(index, event)}
                  onDelete={() => requestDelete(group)}
                  onOpen={() => openClips(videoGroupId(group[0]!)!, false)} />
                const common = { lang, index, isManageMode, isSelected: selectedIds.has(item.id), t, actions: cardActions }
                return isVideo(item) ? <GalleryVideoCard key={item.id} item={item} {...common}
                  {...(originals ? { originals: originals.length, onOpen: () => openClips(item.id, true) } : {})}
                  {...(clips ? { position: index + 1 } : {})} /> : <GalleryCard key={item.id} item={item} {...common} />
                }
                return <Tile size={printRows.sizes[index]} key={activeTab+item.id} index={index}>{renderCard()}</Tile>
              })}
              {visibleRows.length > renderLimit && (
                <div ref={gallerySentinelRef} className="dsh-ig-gallery-sentinel" aria-hidden="true" />
              )}
            </div>
          )
        ) : activeTab === 'video-studio' ? (
          <VideoStudio key={videoWorkspace?.workspaceId ?? 'local'} lang={lang}
            {...(videoImage ? { initialImage: videoImage } : {})}
            {...(videoFrames ? { initialFrames: videoFrames } : {})}
            {...(videoSource ? { initialSource: videoSource } : {})}
            workspaceId={videoWorkspace?.workspaceId}
            onSendFrameToCanvas={(attachment, prompt) => {
              pushTlLandings([{
                galleryId: `frame-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                attachment,
                prompt: prompt.slice(0, 1000),
                provider: 'import',
                model: 'video-frame',
                focus: true,
              }])
              setActiveTab('canvas')
            }} />
        ) : activeTab === 'inspiration' ? (
          <InspirationView key={JSON.stringify([owner, inSidebar])} workspace={owner ?? ''} sidebar={!!inSidebar} home={home}
            locale={locale}
            onUsePrompt={useInspirationPrompt}
            onSendToCanvas={sendInspirationToCanvas}
            characterRecipe={characterRecipe}
            onCharacterRecipeChange={setCharacterRecipe}
            onUseCharacterRecipe={useCharacterRecipe}
            onUseCharacterRecipeToSession={useCharacterRecipeInSession}
          />
        ) : (
          <CanvasArt.Provider value={items.filter(item=>isItemInWorkspace(item,activeWorkspace)).slice(0,3)}><CanvasDraftContext.Provider value={canvasDraft?.owner===owner?canvasDraft:null}><div className="ig-canvas-split">
            <div className="ig-canvas-stage" tabIndex={assistant && assistantOpen ? -1 : undefined}>
              <StudioView
                key="canvas"
                sessionKey={`${inSidebar ? 'sidebar' : 'main'}:canvas`}
                locale={locale}
                credentialEvents={credentialEvents}
                workspace={activeWorkspace}
                workspaces={allWorkspaces}
                onSelectWorkspace={!inSidebar ? (wsId: string) => setManualWorkspaceId(wsId) : undefined}
                initialPrompt={studioDraft}
                initialReference={studioReference}
                initialReferences={studioReferences}
                initialCanvasSurface="infinite"
                showInfiniteCanvasHint={!inSidebar && !assistant}
                onInitialPromptApplied={clearStudioDraft}
                onInitialReferenceApplied={clearStudioReference}
                onInitialReferencesApplied={() => setStudioReferences(undefined)}
                onOpenInspiration={() => setActiveTab('inspiration')}
                onOpenSettings={onOpenSettings}
                onSendToVideo={attachment => {
                  setVideoImage(attachment)
                  setActiveTab('video-studio')
                }}
                onSendFramesToVideo={attachments => {
                  setVideoFrames(attachments)
                  setActiveTab('video-studio')
                }}
                onOpenVideoInStudio={asset => {
                  setVideoSource({ asset })
                  setActiveTab('video-studio')
                }}
                onSendToStudioEdit={file => {
                  setStudioReference(file)
                  setActiveTab('canvas')
                }}
              />
            </div>
            {assistant && assistantOpen && <StudioDraft.Provider value={staged?.session===chatSession?staged:null}><StudioAssistant
              {...assistant}
              key={chatSession}
              panelId={panelId}
              lang={lang}
              sessionId={chatSession}
              loading={workspaceList?.phase === 'pending' || liveSessions?.phase === 'pending'}
              title={chatSession ? liveSessions?.byId?.[chatSession]?.title : undefined}
              onClose={closeAssistant}
            /></StudioDraft.Provider>}
          </div></CanvasDraftContext.Provider></CanvasArt.Provider>
        )}
      </div>

      <StudioToast message={toast} />

      {/* 4. Floating Batch Action Bar */}
      {/* 5. Delete Confirmation Modal (Unified for single & batch) */}
      {showDeleteModal && (
        <dialog {...deleteDialog} className="dsh-ig-modal-backdrop" aria-labelledby={deleteTitleId} onClick={cancelDelete}>
          <div className="dsh-ig-modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="dsh-ig-modal-header">
              <div className="dsh-ig-modal-icon-danger">
                <AlertTriangle size={20} />
              </div>
              <div className="dsh-ig-modal-title" id={deleteTitleId}>
                {selectedVideoIds.length > 0 && selectedImageIds.length === 0
                  ? t('removeVideosTitle', { n: String(selectedVideoIds.length) })
                  : selectedIds.size === 1
                  ? t('batchDeleteTitleSingle')
                  : t('batchDeleteTitle', { count: String(selectedIds.size) })}
              </div>
            </div>

            <div className="dsh-ig-modal-body">
              <p className="dsh-ig-modal-desc">
                {selectedImageIds.length > 0 && t('batchDeleteDesc')}
                {selectedVideoIds.length > 0 && t('videoDeleteDesc')}
              </p>

              {eligiblePaths && items.some(item => selectedIds.has(item.id) && item.savedTo && !eligiblePaths.includes(item.savedTo)) &&
                <p className="dsh-ig-modal-desc">{props.workspaceDeletion?.retainedHint}</p>}
              {hasWorkspaceFilesToDelete && (eligiblePaths === undefined || eligiblePaths.length > 0) && (
                <label className="dsh-ig-modal-checkbox-label">
                  <input
                    type="checkbox"
                    checked={deleteWorkspaceFiles}
                    onChange={(e) => setDeleteWorkspaceFiles(e.target.checked)}
                    disabled={isDeleting}
                  />
                  <span>{t('deleteWorkspaceFilesOpt')}</span>
                </label>
              )}
            </div>

            <div className="dsh-ig-modal-footer">
              <button
                type="button"
                className="dsh-ig-modal-btn dsh-ig-modal-btn-cancel"
                onClick={cancelDelete}
                disabled={isDeleting}
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                className="dsh-ig-modal-btn dsh-ig-modal-btn-danger"
                onClick={handleConfirmBatchDelete}
                disabled={isDeleting}
              >
                {isDeleting
                  ? '...'
                  : selectedIds.size === 1
                  ? t('confirmDeleteSingle')
                  : t('confirmBatchDelete', { count: String(selectedIds.size) })}
              </button>
            </div>
          </div>
        </dialog>
      )}

      {/* 5b. Storage usage modal (read-only) */}
      {showStorageModal && (
        <div
          className="dsh-ig-modal-backdrop"
          onClick={() => {
            if (!isStorageScanning) setShowStorageModal(false)
          }}
        >
          <div className="dsh-ig-modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="dsh-ig-modal-header">
              <div className="dsh-ig-regenerate-modal-icon"><HardDrive size={18} /></div>
              <div className="dsh-ig-modal-title">{t('storageTitle')}</div>
            </div>
            <div className="dsh-ig-modal-body">
              {isStorageScanning || storageStats === null ? (
                <p className="dsh-ig-modal-desc">{t('storageScanning')}</p>
              ) : (
                <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                      <span>{t('storageAttachments')}</span>
                      <span>{t('storageItems', { n: String(storageStats.attachments.count) })} · {formatStorageBytes(storageStats.attachments.bytes)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                      <span>{t('storageThumbs')}</span>
                      <span>{t('storageItems', { n: String(storageStats.thumbs.count) })} · {formatStorageBytes(storageStats.thumbs.bytes)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                      <span>{t('storageRequestCache')}</span>
                      <span>{t('storageItems', { n: String(storageStats.requestImages.count) })} · {formatStorageBytes(storageStats.requestImages.bytes)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                      <span>{t('storageOrphans')}</span>
                      <span>{t('storageItems', { n: String(storageStats.orphans.count) })} · {formatStorageBytes(storageStats.orphans.bytes)}</span>
                    </div>
                  </div>
                  <p className="dsh-ig-modal-desc">{t('storageThumbsHint')}</p>
                  <p className="dsh-ig-modal-desc">{t('storageOrphanHint')}</p>
                  <button
                    type="button"
                    className="dsh-ig-modal-btn"
                    onClick={exportOrphanList}
                    disabled={storageStats.orphans.count === 0}
                  >
                    {t('storageExport')}
                  </button>
                </>
              )}
            </div>
            <div className="dsh-ig-modal-footer">
              <button
                type="button"
                className="dsh-ig-modal-btn dsh-ig-modal-btn-cancel"
                onClick={() => setShowStorageModal(false)}
                disabled={isStorageScanning}
              >
                {t('storageClose')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. Regenerate Prompt Modal */}
      {showRegenerateModal && canRegenerate && (
        <dialog {...regenerateDialog} aria-label={t('regenerateTitle')}
          className="dsh-ig-modal-backdrop"
          onClick={handleCancelRegeneratePrompt}
        >
          <div className="dsh-ig-modal-box dsh-ig-regenerate-modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="dsh-ig-modal-header">
              <div className="dsh-ig-regenerate-modal-icon">
                <Sparkles size={18} />
              </div>
              <div className="dsh-ig-regenerate-modal-title-wrap">
                <div className="dsh-ig-modal-title">{t('regenerateTitle')}</div>
                <div className="dsh-ig-regenerate-modal-meta">
                  <span className="dsh-ig-tag">{previewItem.provider === 'import' ? t('filterImport') : previewItem.provider}</span>
                  {previewItem.model && <span className="dsh-ig-tag dsh-ig-tag-model">{previewItem.model}</span>}
                  <span className="dsh-ig-tag">{formatCardMeta(previewItem)}</span>
                </div>
              </div>
            </div>

            <div className="dsh-ig-modal-body">
              <p className="dsh-ig-modal-desc">{t('regenerateHint')}</p>
              {props.regeneration && <select className="dsh-ig-regenerate-target" value={destination}
                aria-label={destinations?.placeholder ?? t('regenerateTitle')} onChange={e => setDestination(e.target.value)}>
                <option value="" disabled>{destinations?.placeholder ?? '…'}</option>
                {destinations?.choices.map(choice => <option key={choice.id} value={choice.id}>{choice.label}</option>)}
              </select>}
              <textarea
                className="dsh-ig-regenerate-modal-textarea"
                value={regeneratePrompt}
                onChange={(e) => setRegeneratePrompt(e.target.value)}
                placeholder={t('prompt')}
                rows={4}
              />
            </div>

            <div className="dsh-ig-modal-footer">
              <button
                type="button"
                className="dsh-ig-modal-btn dsh-ig-modal-btn-cancel"
                onClick={handleCancelRegeneratePrompt}
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                className="dsh-ig-modal-btn dsh-ig-modal-btn-primary"
                onClick={handleConfirmRegenerate}
                disabled={regeneratePrompt.trim().length === 0 || (!!props.regeneration && !target)}
              >
                <Sparkles size={14} />
                <span>{t('confirmRegenerate')}</span>
              </button>
            </div>
          </div>
        </dialog>
      )}

      {/* 4. Lightbox Preview Modal */}
      {preview && (
        <StudioViewer
          lang={lang}
          video={isVideo(preview)}
          close={handleClosePreview}
          prompt={preview.prompt}
          provider={
            isVideo(preview)
              ? t('videos') + ' · ' + preview.seconds + 's'
              : preview.provider === 'import'
                ? t('filterImport')
                : preview.provider
          }
          model={preview.model || ''}
          warnings={isVideo(preview) ? preview.warnings : []}
          size={
            !isVideo(preview) && preview.attachment.width && preview.attachment.height
              ? preview.attachment.width + ' × ' + preview.attachment.height
              : ''
          }
          position={currentPreviewIndex + 1}
          total={filteredItems.length}
          previous={hasPrev ? goToPrev : undefined}
          next={hasNext ? goToNext : undefined}
          actions={
            <>
              {isVideo(preview) ? (
                <>
                  {!clips && films.has(preview.id) && (
                    <button
                      className="dsh-ig-lightbox-btn"
                      type="button"
                      onClick={() => {
                        handleClosePreview()
                        openClips(preview.id, true)
                      }}
                    >
                      <Clapperboard size={14} />
                      {t('originalCount', { n: String(films.get(preview.id)!.length) })}
                      <ChevronRight size={13} />
                    </button>
                  )}
                  <a className="dsh-ig-lightbox-btn" href={videoUrl(preview.id) + '&download=1'} download>
                    <Download size={14} />
                    {t('downloadVideo')}
                  </a>
                  <button
                    className="dsh-ig-lightbox-btn"
                    type="button"
                    onClick={() => {
                      handleClosePreview()
                      setVideoSource({ asset: preview, ...(openGroup ? { parentId: openGroup.id } : {}) })
                      setActiveTab('video-studio')
                    }}
                  >
                    <Clapperboard size={14} />
                    {t('useVideoPrompt')}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="dsh-ig-lightbox-btn"
                    title={t('copyImg')}
                    onClick={async () => {
                      try {
                        const target =
                          preview.original !== undefined
                            ? await fetchOriginalBlob(preview)
                            : (previewBlob ?? (await fetchAttachmentBlob(preview.attachment)))
                        const ok = await copyImageBlob(target)
                        showToast(ok ? t('copiedImage') : t('copyFailed'))
                      } catch {
                        showToast(t('copyFailed'))
                      }
                    }}
                  >
                    <Copy size={14} />
                    <span>{t('copyImg')}</span>
                  </button>

                  {gifPreview === undefined && (
                    <button
                      type="button"
                      className="dsh-ig-lightbox-btn"
                      onClick={() => openImageInVideo(preview.attachment)}
                    >
                      <Clapperboard size={14} />
                      <span>
                        {pickLocaleText(lang, {
                          zh: '用作视频参考图',
                          en: 'Use in video',
                          fr: 'Utiliser en vidéo',
                          ru: 'Для видео',
                        })}
                      </span>
                    </button>
                  )}

                  {gifPreview !== undefined ? (
                    <GalleryGifDownload preview={gifPreview} />
                  ) : (
                    <button
                      type="button"
                      className="dsh-ig-lightbox-btn"
                      title={t('download')}
                      onClick={async () => {
                        // The lightbox shows a 1600 px variant; downloads keep the
                        // original bytes and fall back to the attachment when the vault
                        // copy was evicted.
                        try {
                          const blob =
                            preview.original !== undefined
                              ? await fetchOriginalBlob(preview)
                              : (previewBlob ?? (await fetchAttachmentBlob(preview.attachment)))
                          const objectUrl = URL.createObjectURL(blob)
                          downloadBlobUrl(objectUrl, galleryDownloadName(preview, blob), preview.id)
                          URL.revokeObjectURL(objectUrl)
                        } catch {
                          showToast(t('batchDownloadFailed'))
                        }
                      }}
                    >
                      <Download size={14} />
                      <span>{t('download')}</span>
                    </button>
                  )}

                  {gifPreview === undefined && (
                    <button
                      type="button"
                      className="dsh-ig-lightbox-btn"
                      title={t('editInCanvas')}
                      onClick={handleEditInCanvas}
                    >
                      <Frame size={14} />
                      <span>{t('editInCanvas')}</span>
                    </button>
                  )}

                  {canRegenerate && (
                    <button
                      type="button"
                      className="dsh-ig-lightbox-btn dsh-ig-lightbox-btn-regenerate"
                      title={t('regenerate')}
                      disabled={isRegenerating}
                      onClick={handleOpenRegenerate}
                    >
                      <Sparkles size={14} />
                      <span>{t('regenerate')}</span>
                    </button>
                  )}

                  {isRegenerating && (
                    <div className="dsh-ig-lightbox-generating-indicator">
                      <div className="dsh-ig-lightbox-spinner-sm" />
                      <span>{t('regenerating')}</span>
                      <button type="button" className="dsh-ig-lightbox-abort-btn" onClick={handleAbortRegenerating}>
                        {t('cancel')}
                      </button>
                    </div>
                  )}
                </>
              )}
              <button
                type="button"
                className="dsh-ig-lightbox-btn dsh-ig-lightbox-btn-danger"
                title={t('delete')}
                onClick={() => {
                  requestDelete([preview])
                }}
              >
                <Trash2 size={14} />
                <span>{t('delete')}</span>
              </button>
            </>
          }
        >
          {/* Centered Image / Loading state. Clicks on the empty lane bubble
                    up to the backdrop and close the lightbox; only the image itself
                    swallows them. */}
          <div className="dsh-ig-lightbox-img-wrap">
            {/* Render the image first: the GET route paints progressively, and
                      gating it on previewLoading left the spinner on screen forever
                      because the <img> never mounted to fire onLoad. */}
            {isVideo(preview) ? (
              <video
                key={preview.id}
                className="dsh-ig-lightbox-img"
                controls
                autoPlay
                playsInline
                src={videoUrl(preview.id)}
                aria-label={preview.prompt}
                onClick={(event) => event.stopPropagation()}
                onError={() => showToast(t('videoFailed'))}
              />
            ) : gifPreview !== undefined ? (
              <GalleryGifStage preview={gifPreview} poster={previewUrl ?? undefined} />
            ) : previewUrl ? (
              <img
                key={preview.id}
                className="dsh-ig-lightbox-img"
                src={previewUrl}
                alt={preview.prompt}
                decoding="async"
                onClick={(e) => e.stopPropagation()}
                onLoad={() => setPreviewLoading(false)}
                onError={() => {
                  const failedUrl = previewUrl
                  // A blob URL that cannot be decoded is terminal; retrying
                  // would bounce between the original and a fresh blob forever.
                  if (failedUrl.startsWith('blob:')) {
                    setPreviewLoading(false)
                    return
                  }
                  const original = imageUrlFor(preview.attachment)
                  if (failedUrl !== original) {
                    // The 1600 px variant is unavailable; fall back to the
                    // original GET before giving up on the route entirely.
                    if (previewUrlRef.current !== null) URL.revokeObjectURL(previewUrlRef.current)
                    previewUrlRef.current = null
                    setPreviewBlob(null)
                    setPreviewUrl(original)
                    return
                  }
                  const requestId = previewRequestRef.current
                  fetchAttachmentBlob(preview.attachment)
                    .then((fetched) => {
                      if (previewRequestRef.current !== requestId) return
                      if (previewUrlRef.current !== null) URL.revokeObjectURL(previewUrlRef.current)
                      const objectUrl = URL.createObjectURL(fetched)
                      previewUrlRef.current = objectUrl
                      setPreviewBlob(fetched)
                      setPreviewUrl(objectUrl)
                      setPreviewLoading(false)
                    })
                    .catch(() => setPreviewLoading(false))
                }}
              />
            ) : null}
          </div>

          {gifPreview !== undefined ? <GalleryGifBar preview={gifPreview} /> : null}
        </StudioViewer>
      )}
    </div>
  )
}

interface PlaceholderViewProps {
  icon: string
  title: string
  description: string
  tip?: string
  badge?: string
}

const PlaceholderView: FC<PlaceholderViewProps> = ({
  icon,
  title,
  description,
  tip,
  badge,
}) => {
  return (
    <div className="dsh-ig-placeholder-view">
      <div className="dsh-ig-placeholder-card">
        <div className="dsh-ig-placeholder-icon">{icon}</div>
        <div className="dsh-ig-placeholder-header">
          <h2 className="dsh-ig-placeholder-title">{title}</h2>
          {badge && <span className="dsh-ig-placeholder-badge">{badge}</span>}
        </div>
        <p className="dsh-ig-placeholder-desc">{description}</p>
        {tip && <div className="dsh-ig-placeholder-tip">{tip}</div>}
      </div>
    </div>
  )
}

export { copyImageBlob } from './browser-image-utils.js'
