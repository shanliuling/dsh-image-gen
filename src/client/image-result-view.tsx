import { StudioViewer } from './studio-viewer.js'
import { StudioToast, useStudioToast } from './studio-nav.js'
import { createContext, useContext, useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { ChatContext, ChatDialog, PictureActions, type Picture } from './chat-create.js'
import type { ChatBindings } from './chat-draft.js'
import { ChatGrid, pictureSlots } from './chat-picture-grid.js'
import { batchFailures, type BatchFailure } from './image-result-node.js'
import { ImagePending, VersionCompare } from './chat-media.js'
import { ChevronLeft, ChevronRight, Download, Copy, Ellipsis, ExternalLink, Maximize2, RotateCw, Grid2X2, Columns2, Archive } from 'lucide-react'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { imageRef, toolResultError, type ToolCallBlock } from './image-ref.js'
import { imageResultsFromMeta, imageVersionKey, isRasterResult, originalFromMeta, resultIdentity, type ImageResultPresentation, type RasterImageResult } from './image-result-node.js'
import {
  appendConversationImageRevision,
  loadConversationImageRevisionChain,
  selectConversationImageRevision,
  type ConversationImageRevision,
  type ConversationImageRevisionChain,
} from './conversation-image-revisions.js'
import { saveGalleryItem } from './gallery-store.js'
import { canUseServerZip, extensionFor, fetchGalleryItemBlob, persistGalleryRecord, postZipDownload, type GalleryRecord } from './gallery-media.js'
import { copyImageBlob, createZipBlob, downloadBlobUrl, type ZipFileInput } from './browser-image-utils.js'
import type { LocaleService } from './gallery-view.js'
import { fetchAttachmentBlob } from './image-cache.js'
import { pluginT, usePluginLanguage } from './plugin-i18n.js'
import { STUDIO_ROUTE, ZIP_PROGRESS_ROUTE, type ImageProvider, type StudioGenerateResponse } from '../shared.js'
import { canRegenerateProvider, conversationRegenerateRequest, gifOutputRequest } from './conversation-regenerate.js'
import { GifCardOverlay, GifToolbarDownload, useGifCard } from './gif-card.js'
import { GIF_EDIT_PREFETCH_WAIT_MS, GIF_EDIT_SENT_TOAST_MS, GifCardEditChip, GifEditDoneDock, GifEditLightbox, GifEditNotice, useGifEdit, waitAtMost } from './gif-edit.js'
import { GifStage } from './gif-player.js'
import { startGalleryImageDrag } from './tl/gallery-image-transfer.js'

/** A host that already filed the results owns their versions and paid actions.
 * Without a provider the native card keeps its original gallery and composer. */
export interface StoredImageHost {
  preview?(id: string): void
  history(id: string): ConversationImageRevisionChain
  select(id: string, index: number): ConversationImageRevisionChain
  targets(id: string, edit?: boolean): readonly { id: string; label: string; model?: string; selected: boolean }[]
  regenerate(id: string, target: string, prompt: string, edit: boolean): Promise<ConversationImageRevisionChain>
  actions(id: string): ReactNode
}
export const StoredImages = createContext<StoredImageHost | undefined>(undefined)

export interface ImageCardFace extends Pick<ChatBindings, 'draftOwner' | 'openSettings'> { locale?: LocaleService | undefined; promoted: boolean }
export type ImageCardProps = PropsRuntime<'tool.call.toolview'> & InjectFace<ImageCardFace> & { sessionId?: string | undefined }
export interface ImageResultNodeProps extends ChatBindings {
  node: { data: { results: readonly ImageResultPresentation[]; failures?: readonly BatchFailure[] } }
  locale?: LocaleService | undefined
  sessionId?: string | undefined
  /** The host's file opener, the one reply file links use; hosts that do not pass it get the plain path. */
  openFile?: ((path: string) => void) | undefined
}

export function GeneratedImageCard(props: ImageCardProps) {
  const result = imageResultFromBlock(props.block)
  const failure = toolResultError(props.block)
  if (props.promoted && result !== undefined) return null
  if (result === undefined) return <ImagePending locale={props.locale} block={props.block} error={failure} />
  return <ChatContext.Provider value={props as ChatBindings}><ResultCard result={result} locale={props.locale} sessionId={props.sessionId} openFile={props.openFile} /></ChatContext.Provider>
}

/** Suppress the folded duplicate on modern hosts; render every image on legacy hosts. */
export function GeneratedImagesCard(props: ImageCardProps) {
  const block = props.block as unknown as {
    kind?: string
    meta?: unknown
    resultView?: { card?: string; meta?: unknown; content?: Array<{ type: string; text?: string; attachment?: ImageResultPresentation['attachment'] }> }
    content?: Array<{ type: string; text?: string; attachment?: ImageResultPresentation['attachment'] }>
  }
  const failures = batchFailures(block.meta ?? block.resultView?.meta)
  let results = imageResultsFromMeta(block.meta ?? block.resultView?.meta)
  if (results.length === 0 && 'kind' in block) {
    const content = block.resultView?.card === 'generic' ? block.resultView.content : block.content
    results = (content ?? []).flatMap(item => item.type === 'image' && item.attachment !== undefined
      ? [{ attachment: item.attachment, prompt: 'Generated Image', provider: '', model: '', output: '' }]
      : [])
  }
  if (props.promoted && results.length > 0) return null
  if (results.length === 0) {
    if (!('kind' in block)) return <ImagePending locale={props.locale} block={props.block} />
    return <ChatContext.Provider value={props as ChatBindings}><ImagePending locale={props.locale} block={props.block} failures={failures} error={toolResultError(block as never)} /></ChatContext.Provider>
  }
  return <ChatContext.Provider value={props as ChatBindings}><div className="dsh-ig-promoted-results">
    {results.length === 1 && !failures.length
      ? <ResultCard result={results[0]!} locale={props.locale} sessionId={props.sessionId} openFile={props.openFile} />
      : <ImageCollectionCard results={results} failures={failures} locale={props.locale} sessionId={props.sessionId} openFile={props.openFile} />}
  </div></ChatContext.Provider>
}

interface Collection {
  position: number
  navigation: ReactNode
  downloadAll: ReactNode
  pictures: readonly Picture[]
  focused: boolean
  focus(value: boolean): void
  changed(id: string, revision?: ConversationImageRevision): void
}

/** Route one result to its card: vector markup has no attachment to render. */
function ResultCard({ result, locale, sessionId, openFile, hidden = false, collection }: {
  collection?: Collection | undefined
  result: ImageResultPresentation
  locale?: LocaleService | undefined
  sessionId?: string | undefined
  openFile?: ((path: string) => void) | undefined
  hidden?: boolean
}) {
  if (!isRasterResult(result)) return <SvgResultCard result={result} locale={locale} openFile={openFile} hidden={hidden} />
  return <ImageResultCard result={result} collection={collection} locale={locale} sessionId={sessionId} openFile={openFile} hidden={hidden} />
}

/** Render modern image artifacts as final conversation output instead of Tool process content. */
export function PromotedImageResultNode(props: ImageResultNodeProps) {
  return <ChatContext.Provider value={props}><div className="dsh-ig-promoted-results">
    {props.node.data.results.length === 1 && !props.node.data.failures?.length
      ? <ResultCard result={props.node.data.results[0]!} locale={props.locale} sessionId={props.sessionId} openFile={props.openFile} />
      : <ImageCollectionCard results={props.node.data.results} failures={props.node.data.failures} locale={props.locale} sessionId={props.sessionId} openFile={props.openFile} />}
  </div></ChatContext.Provider>
}

/**
 * Keep a batch compact while retaining the full result card for the selected
 * image. Every result is still written to Gallery when the collection mounts,
 * including images the user never opens from the strip.
 */
function ImageCollectionCard({ results, locale, sessionId, openFile, failures = [] }: {
  failures?: readonly BatchFailure[] | undefined
  results: readonly ImageResultPresentation[]
  locale?: LocaleService | undefined
  sessionId?: string | undefined
  openFile?: ((path: string) => void) | undefined
}) {
  const [selected, setSelected] = useState(0)
  const stored = useContext(StoredImages)
  const [focus, setFocus] = useState(false)
  const collectionRef = useRef<HTMLDivElement>(null)
  const [versions, setVersions] = useState<Record<string, ConversationImageRevision | undefined>>({})
  const displayed: ImageResultPresentation[] = results.map(r => {
    if (!isRasterResult(r)) return r
    const id = String(r.attachment.attachmentId)
    const existing = Object.hasOwn(versions, id) ? undefined : stored?.history(id) ?? loadConversationImageRevisionChain(id)
    const revision = existing ? existing.revisions[existing.currentIndex - 1] : versions[id]
    if (!revision) return r
    const { original, ...other } = revision
    return original ? { ...other, original } : other
  })
  const identities = results.map(resultIdentity)
  const identityKey = identities.join('\u0000')
  const current = Math.min(selected, Math.max(results.length - 1, 0))
  const selectedResult = results[current]
  const slots = pictureSlots(displayed, failures)
  const position = slots.find(s => s.at === current)?.position ?? 1
  const pictures = slots.flatMap(s => s.result?.attachment && s.result.original?.mediaType !== 'image/gif'
    ? [{ attachment: s.result.attachment, position: s.position }] : [])
  const focused = focus || !!selectedResult?.svg || displayed[current]?.original?.mediaType === 'image/gif'
  const [isDownloadingAll, setIsDownloadingAll] = useState(false)
  const [downloadStatus, setDownloadStatus] = useState('')
  const downloadStatusTimer = useRef<number>()
  const zipEventSourceRef = useRef<EventSource | null>(null)
  const zipWatchdogRef = useRef<number | null>(null)
  const lang = usePluginLanguage(locale)
  const zh = lang === 'zh'
  const downloadableCount = results.length

  useEffect(() => {
    setSelected(previous => Math.min(previous, Math.max(results.length - 1, 0)))
  }, [identityKey, results.length])


  const closeZipProgress = () => {
    if (zipWatchdogRef.current !== null) {
      window.clearTimeout(zipWatchdogRef.current)
      zipWatchdogRef.current = null
    }
    zipEventSourceRef.current?.close()
    zipEventSourceRef.current = null
  }

  useEffect(() => () => {
    if (downloadStatusTimer.current !== undefined) window.clearTimeout(downloadStatusTimer.current)
    closeZipProgress()
  }, [])

  const move = (next: number) => {
    if (next < 0 || next >= results.length) return
    if (next === current) setFocus(true)
    else setSelected(next)
  }

  const flashDownloadStatus = (message: string) => {
    setDownloadStatus(message)
    if (downloadStatusTimer.current !== undefined) window.clearTimeout(downloadStatusTimer.current)
    downloadStatusTimer.current = window.setTimeout(() => {
      downloadStatusTimer.current = undefined
      setDownloadStatus('')
    }, 4000)
  }

  const watchServerZip = (token: string, total: number) => {
    const source = new EventSource(ZIP_PROGRESS_ROUTE + '?token=' + encodeURIComponent(token))
    zipEventSourceRef.current = source
    const armWatchdog = () => {
      if (zipWatchdogRef.current !== null) window.clearTimeout(zipWatchdogRef.current)
      zipWatchdogRef.current = window.setTimeout(() => {
        closeZipProgress()
        setIsDownloadingAll(false)
        flashDownloadStatus(zh ? '打包下载超时，请稍后重试' : 'Archive download timed out. Please try again.')
      }, 30_000)
    }
    armWatchdog()
    source.addEventListener('progress', event => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as { done?: number; total?: number; written?: number; skipped?: number; state?: string }
        armWatchdog()
        const done = typeof data.done === 'number' ? data.done : 0
        const count = typeof data.total === 'number' && data.total > 0 ? data.total : total
        if (data.state === 'done') {
          closeZipProgress()
          setIsDownloadingAll(false)
          const written = typeof data.written === 'number' ? data.written : count
          const skipped = typeof data.skipped === 'number' ? data.skipped : 0
          flashDownloadStatus(skipped > 0
            ? (zh ? `已打包 ${written}/${count} 项，跳过 ${skipped} 项` : `Packed ${written}/${count}; skipped ${skipped}`)
            : (zh ? `已打包 ${count} 张图片` : `Packed ${count} images`))
        } else if (data.state === 'cancelled' || data.state === 'error') {
          closeZipProgress()
          setIsDownloadingAll(false)
          flashDownloadStatus(zh ? '打包下载失败，请稍后重试' : 'Archive download failed. Please try again.')
        } else {
          setDownloadStatus(zh ? `正在打包 ${done}/${count}` : `Packing ${done}/${count}`)
        }
      } catch {
        // The next progress event carries the complete state.
      }
    })
    source.onerror = () => {
      if (source.readyState === EventSource.CLOSED) {
        closeZipProgress()
        setIsDownloadingAll(false)
        flashDownloadStatus(zh ? '打包下载失败，请稍后重试' : 'Archive download failed. Please try again.')
      }
    }
  }

  const downloadAll = async (event: React.MouseEvent) => {
    event.stopPropagation()
    if (isDownloadingAll || downloadableCount === 0) return
    setIsDownloadingAll(true)
    let awaitingServer = false
    try {
      const rasterResults = displayed.filter(isRasterResult)
      // The server archive route accepts stored attachments and preserves raw
      // GIF originals. Mixed SVG/raster sets use the browser packer below so
      // the vector files are included as well.
      if (!stored && rasterResults.length === results.length && await canUseServerZip()) {
        const items = rasterResults.map(result => ({
          ...galleryRecordForResult(result, sessionId),
          createdAt: result.createdAt ?? Date.now(),
        }))
        if (typeof EventSource === 'function' && typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
          const token = crypto.randomUUID()
          watchServerZip(token, items.length)
          postZipDownload(items, token)
          setDownloadStatus(zh ? `正在打包 0/${items.length}` : `Packing 0/${items.length}`)
          awaitingServer = true
        } else {
          postZipDownload(items, '')
        }
      } else {
        const files: ZipFileInput[] = []
        for (const [index, result] of displayed.entries()) {
          const provider = result.provider.replace(/[^a-z0-9_-]+/gi, '-') || 'image'
          const stem = `dsh-${provider}-${String(index + 1).padStart(2, '0')}`
          if (isRasterResult(result)) {
            const blob = await fetchGalleryItemBlob({ createdAt: 0, ...galleryRecordForResult(result, sessionId) })
            files.push({ name: `${stem}.${extensionFor(blob.type || result.attachment.mediaType)}`, data: new Uint8Array(await blob.arrayBuffer()) })
          } else {
            files.push({ name: `${stem}.svg`, data: new TextEncoder().encode(result.svg ?? '') })
          }
        }
        const zipUrl = URL.createObjectURL(createZipBlob(files))
        downloadBlobUrl(zipUrl, `dsh-images-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.zip`)
        window.setTimeout(() => URL.revokeObjectURL(zipUrl), 10_000)
      }
      if (!awaitingServer) flashDownloadStatus(zh ? `已开始打包 ${results.length} 张图片` : `Started packing ${results.length} images`)
    } catch {
      flashDownloadStatus(zh ? '打包下载失败，请稍后重试' : 'Archive download failed. Please try again.')
    } finally {
      if (!awaitingServer) setIsDownloadingAll(false)
    }
  }

  if (selectedResult === undefined) return null
  const navigation = (
    <div className="ig-chat-collection">
      <button type="button" disabled={current === 0} onClick={() => move(current - 1)} aria-label={zh ? '上一张图片' : 'Previous image'}><ChevronLeft size={15}/></button>
      <span aria-live="polite">{position} / {slots.length}</span>
      <button type="button" disabled={current >= results.length - 1} onClick={() => move(current + 1)} aria-label={zh ? '下一张图片' : 'Next image'}><ChevronRight size={15}/></button>
      {focused && <button className="ig-grid-back" type="button" onClick={event => {
        if (event.detail === 0) collectionRef.current?.querySelector<HTMLButtonElement>('.ig-grid-tile[aria-pressed=true]')?.focus()
        setFocus(false); if (selectedResult.svg || displayed[current]?.original?.mediaType === 'image/gif') {
        const first = displayed.findIndex(r => r.attachment && r.original?.mediaType !== 'image/gif')
        if (first >= 0) setSelected(first)
      } }} disabled={!pictures.length} aria-label={zh ? '组图' : 'Grid'}><Grid2X2 size={14}/></button>}
    </div>
  )
  const collection: Collection = {
    position, pictures, focused, focus: setFocus, navigation,
    downloadAll: (
      <button type="button" onClick={downloadAll} disabled={isDownloadingAll}
        aria-label={zh ? '下载全部图片' : 'Download all images'}><Archive size={14}/>{zh ? '全部下载' : 'Download all'}</button>
    ),
    changed(id, revision) { setVersions(all => ({ ...all, [id]: revision })) },
  }
  const grid = <ChatGrid slots={slots} current={current} zh={zh} select={move} compact={focused}/>
  return <div className="dsh-ig-image-collection ig-chat" ref={collectionRef}>
    {grid}
    {results.map((result, index) => <ResultCard key={resultIdentity(result) + ':' + index} result={result} locale={locale}
      collection={collection} sessionId={sessionId} openFile={openFile} hidden={index !== current} />)}
    {selectedResult.svg && <div className="ig-chat-row">{navigation}{collection.downloadAll}</div>}
    {downloadStatus && <div className="ig-chat-note" role="status">{downloadStatus}</div>}
  </div>
}

function galleryRecordForResult(presentation: RasterImageResult, sessionId?: string): GalleryRecord {
  return {
    id: imageVersionKey(String(presentation.attachment.attachmentId), presentation.original),
    attachment: presentation.attachment,
    ...(presentation.createdAt ? { createdAt: presentation.createdAt } : {}),
    prompt: presentation.prompt,
    provider: presentation.provider as ImageProvider,
    ...(presentation.channel === undefined ? {} : { channel: presentation.channel }),
    model: presentation.model,
    output: presentation.output,
    ...(presentation.savedTo ? { savedTo: presentation.savedTo } : {}),
    ...(presentation.seed !== undefined ? { seed: presentation.seed } : {}),
    ...(presentation.sourceAttachmentIds !== undefined && presentation.sourceAttachmentIds.length > 0
      ? { sourceAttachmentIds: [...presentation.sourceAttachmentIds] }
      : {}),
    ...(sessionId ? { sessionId } : {}),
    ...(presentation.original === undefined ? {} : { original: presentation.original }),
  }
}

function ImageResultCard({
  result,
  locale,
  sessionId,
  openFile,
  collection,
  hidden = false,
}: {
  collection?: Collection | undefined
  result?: RasterImageResult | undefined
  locale?: LocaleService | undefined
  sessionId?: string | undefined
  openFile?: ((path: string) => void) | undefined
  hidden?: boolean
}) {
  const attachment = result?.attachment
  const originId = attachment?.attachmentId
  const stored = useContext(StoredImages)
  const [target, chooseTarget] = useState('')
  const [revisionChain, setRevisionChain] = useState<ConversationImageRevisionChain>(() =>
    stored?.history(String(originId)) ?? loadConversationImageRevisionChain(String(originId ?? ''))
  )
  const originRef = useRef(originId)
  originRef.current = originId
  const selectedRevision = revisionChain.revisions[revisionChain.currentIndex - 1]
  const activeAttachment = selectedRevision?.attachment ?? attachment
  // The animation follows the version on display: a still revision of a GIF
  // card must not borrow the base animation.
  const activeOriginal = selectedRevision === undefined ? result?.original : selectedRevision.original
  const activeResult = selectedRevision !== undefined ? {
    prompt: selectedRevision.prompt,
    provider: selectedRevision.provider,
    ...(selectedRevision.channel === undefined ? {} : { channel: selectedRevision.channel }),
    model: selectedRevision.model,
    output: selectedRevision.output,
    createdAt: selectedRevision.createdAt,
    ...(result?.sourceAttachmentIds !== undefined && result.sourceAttachmentIds.length > 0
      ? { sourceAttachmentIds: result.sourceAttachmentIds }
      : {}),
  } : result
  const savedTo = selectedRevision === undefined ? result?.savedTo : undefined
  const [details, showDetails] = useState(false)
  const [compare, setCompare] = useState(false)
  const [attempt, refresh] = useState(0)
  const [loadedId, setLoadedId] = useState<string>()
  const [url, setUrl] = useState<string>()
  const [blob, setBlob] = useState<Blob>()
  const [error, setError] = useState<string>()
  const [previewOpen, setPreviewOpenState] = useState(false)
  const previewOpenRef = useRef(false)
  const setPreviewOpen = (open: boolean) => {
    previewOpenRef.current = open
    setPreviewOpenState(open)
  }
  const [toast, setToast] = useStudioToast()
  const [regenerateOpen, setRegenerateOpen] = useState(false)
  const [regeneratePrompt, setRegeneratePrompt] = useState('')
  const [useCurrentImage, setUseCurrentImage] = useState(true)
  const [regenerateError, setRegenerateError] = useState<string>()
  // Set when the dialog regenerates from frame notes instead of the plain prompt.
  const [regenerateHint, setRegenerateHint] = useState<string>()
  const [isRegenerating, setIsRegenerating] = useState(false)
  const regenerateControllerRef = useRef<AbortController>()
  const regenerateTextareaRef = useRef<HTMLTextAreaElement>(null)
  const lang = usePluginLanguage(locale)

  const t = pluginT(lang)

  const baseGalleryRecord = (presentation: RasterImageResult): GalleryRecord => galleryRecordForResult(presentation, sessionId)
  const revisionGalleryRecord = (revision: ConversationImageRevision): GalleryRecord => ({
    id: imageVersionKey(String(revision.attachment.attachmentId), revision.original),
    attachment: revision.attachment,
    prompt: revision.prompt,
    provider: revision.provider,
    ...(revision.channel === undefined ? {} : { channel: revision.channel }),
    model: revision.model,
    createdAt: revision.createdAt,
    aspectRatio: revision.ratio,
    imageSize: revision.quality,
    resolution: revision.resolution,
    generationQuality: revision.generationQuality,
    watermark: revision.watermark,
    output: revision.output,
    ...(sessionId ? { sessionId } : {}),
    ...(revision.original === undefined ? {} : { original: revision.original }),
  })
  const currentGalleryRecord = (): GalleryRecord | undefined =>
    selectedRevision !== undefined ? revisionGalleryRecord(selectedRevision) : result === undefined ? undefined : baseGalleryRecord(result)

  const [gifPopupOpen, setGifPopupOpen] = useState(false)
  const gif = useGifCard({
    lang,
    original: activeOriginal,
    attachmentMediaType: activeAttachment?.mediaType,
    attachmentBlob: blob,
    onOriginalGone: () => {
      const record = currentGalleryRecord()
      if (!stored && record !== undefined) void saveGalleryItem({ ...record, original: undefined })
    },
  })
  const edit = useGifEdit({
    gif,
    image: originId && !stored ? activeResult : undefined,
    versionKey: activeAttachment === undefined ? undefined : imageVersionKey(String(activeAttachment.attachmentId), activeOriginal),
    busy: { running: isRegenerating, setRunning: setIsRegenerating, controller: regenerateControllerRef },
    addRevision: async revision => {
      // The new version's picture is fetched (and cached) alongside, so a preview still open switches straight to it rather than showing the old one while it loads.
      const [savedOk] = await Promise.all([
        persistGalleryRecord(revisionGalleryRecord(revision)),
        waitAtMost(fetchAttachmentBlob(revision.attachment).catch(() => undefined), GIF_EDIT_PREFETCH_WAIT_MS),
      ])
      const chain = appendConversationImageRevision(String(originId), revision)
      // Filed under the image it was made from; a card handed another image meanwhile keeps that image's versions.
      if (originRef.current === originId) {
        setRevisionChain(chain)
        collection?.changed(String(originId), revision)
      }
      return savedOk
    },
    isPreviewOpen: () => originRef.current === originId && previewOpenRef.current,
    onSent: message => {
      // Said of the image the edit was made on; a card handed another image meanwhile has nothing to report.
      if (originRef.current !== originId) return
      setPreviewOpen(false)
      setToast(message, GIF_EDIT_SENT_TOAST_MS)
    },
    onFallback: (prompt, hint) => {
      setPreviewOpen(false)
      setRegeneratePrompt(prompt)
      setRegenerateError(undefined)
      setRegenerateHint(hint)
      setRegenerateOpen(true)
    },
  })

  // Historical cards still populate the gallery. Canvas delivery subscribes
  // to live session events instead, so mounting old cards cannot replay images.
  useEffect(() => {
    if (stored || result === undefined) return
    void persistGalleryRecord(baseGalleryRecord(result))
  }, [result?.attachment.attachmentId, result?.createdAt, sessionId])

  useEffect(() => {
    if (!originId) return
    regenerateControllerRef.current?.abort()
    regenerateControllerRef.current = undefined
    setIsRegenerating(false)
    setRegenerateOpen(false)
    setRevisionChain(stored?.history(String(originId)) ?? loadConversationImageRevisionChain(String(originId)))
  }, [originId])

  useEffect(() => () => { regenerateControllerRef.current?.abort() }, [])

  useEffect(() => {
    if (!regenerateOpen || isRegenerating) return
    const frame = requestAnimationFrame(() => {
      regenerateTextareaRef.current?.focus()
      regenerateTextareaRef.current?.select()
    })
    return () => cancelAnimationFrame(frame)
  }, [regenerateOpen, isRegenerating])

  useEffect(() => {
    if (!previewOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => { window.removeEventListener('keydown', onKeyDown) }
  }, [previewOpen])

  // Keep the completion attached to the preview and the original image it came back to.
  useEffect(() => { edit.dismissDone() }, [previewOpen, originId])

  const currentUrlRef = useRef<string | undefined>()

  useEffect(() => {
    return () => {
      if (currentUrlRef.current !== undefined) {
        URL.revokeObjectURL(currentUrlRef.current)
        currentUrlRef.current = undefined
      }
    }
  }, [])

  useEffect(() => {
    if (activeAttachment === undefined || hidden) return
    setError(undefined)
    let canceled = false
    void fetchAttachmentBlob(activeAttachment).then(resBlob => {
      if (canceled) return
      setLoadedId(String(activeAttachment.attachmentId))
      setBlob(resBlob)
      setError(undefined)
      const nextUrl = URL.createObjectURL(resBlob)
      if (currentUrlRef.current !== undefined) {
        URL.revokeObjectURL(currentUrlRef.current)
      }
      currentUrlRef.current = nextUrl
      setUrl(nextUrl)
    }).catch(cause => {
      if (canceled) return
      setError(cause instanceof Error ? cause.message : String(cause))
    })
    return () => {
      canceled = true
    }
  }, [activeAttachment?.attachmentId, hidden, attempt])

  const fetchStillOriginalDelivery = async (): Promise<Blob | undefined> => {
    if (activeOriginal === undefined || activeOriginal.mediaType === 'image/gif' || gif.player !== undefined) return undefined
    const record = currentGalleryRecord()
    if (record === undefined) return undefined
    return fetchGalleryItemBlob({ createdAt: 0, ...record }).catch(() => undefined)
  }

  const copy = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (gif.player !== undefined) {
      const message = await gif.copyFrame()
      if (message === undefined) return
      setToast(message, 3500)
      return
    }
    const targetPromise = fetchStillOriginalDelivery().then(delivered => {
      const target = delivered ?? blob
      if (!target) throw new Error('No image is available to copy')
      return target
    })
    const ok = await copyImageBlob(targetPromise)
    setToast(ok ? t('copiedImage') : t('copyFailed'), 2000)
  }

  const download = async (e: React.MouseEvent) => {
    e.stopPropagation()
    const delivered = await fetchStillOriginalDelivery()
    const targetBlob = delivered ?? blob
    if (targetBlob === undefined) return
    // The displayed URL can be revoked while the original is fetched, so both paths download from their own URL.
    const temporaryUrl = URL.createObjectURL(targetBlob)
    const baseName = activeAttachment?.name?.replace(/\.[^.]+$/, '') || `dsh-image-${Date.now()}`
    try {
      const name = baseName + '.' + extensionFor(targetBlob.type || activeAttachment?.mediaType || 'image/png')
      downloadBlobUrl(temporaryUrl, name, stored && activeId.startsWith('gallery:') ? activeId.slice(8) : undefined)
    } finally {
      URL.revokeObjectURL(temporaryUrl)
    }
  }

  // A host that opens files shows the saved one in its sidebar, and cannot open a new tab; only the conversation image has a saved file.
  const opensSavedFile = openFile !== undefined && savedTo !== undefined && selectedRevision === undefined
  const browserPreview = stored?.preview && activeAttachment?.attachmentId.startsWith('gallery:')
  const openNewTab = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (browserPreview) return stored.preview?.(activeId)
    if (opensSavedFile) {
      openFile(savedTo)
      return
    }
    const target = gif.player?.url ?? url
    if (!target) return
    window.open(target, '_blank', 'noopener,noreferrer')
  }

  /** Drag the GIF out as a file, the same bytes a download would give. */
  const onDragStart = (event: DragEvent<HTMLElement>) => {
    const record = currentGalleryRecord()
    if (record === undefined) return
    startGalleryImageDrag(event, { createdAt: 0, ...record }, gif.file())
  }

  const activeId = String(activeAttachment?.attachmentId)
  const targets = stored?.targets(activeId, useCurrentImage)
  const canRegenerate = activeResult !== undefined && (!stored || (!gif.animated && !!targets?.length))
    && canRegenerateProvider(activeResult.provider, gif.animated)
    && activeResult.model.trim().length > 0

  const openRegenerate = (event: React.MouseEvent) => {
    event.stopPropagation()
    if (!canRegenerate || isRegenerating) return
    setCompare(false)
    collection?.focus(true)
    setRegeneratePrompt(activeResult.prompt)
    if (stored) chooseTarget(targets?.find(t => t.selected)?.id ?? '')
    setUseCurrentImage(!gif.animated)
    setRegenerateError(undefined)
    setRegenerateHint(undefined)
    setRegenerateOpen(true)
  }

  const cancelRegenerate = () => {
    regenerateControllerRef.current?.abort()
    regenerateControllerRef.current = undefined
    setIsRegenerating(false)
    setRegenerateOpen(false)
    setRegenerateError(undefined)
  }

  const regenerateRequest = !stored && canRegenerate && activeAttachment && regenerateOpen
    ? conversationRegenerateRequest(activeResult, regeneratePrompt, selectedRevision,
      useCurrentImage && !gif.animated ? activeAttachment : undefined)
    : undefined

  const regenerate = async () => {
    if (!originId || isRegenerating || regenerateControllerRef.current || !regeneratePrompt.trim()) return
    if (stored ? !target : !regenerateRequest) return
    setIsRegenerating(true)
    setRegenerateError(undefined)
    // Non-blocking: close dialog immediately so user can continue chatting/scrolling!
    setRegenerateOpen(false)
    const controller = new AbortController()
    regenerateControllerRef.current = controller
    try {
      if (stored) {
        const next = await stored.regenerate(activeId, target, regeneratePrompt.trim(), useCurrentImage)
        if (originRef.current !== originId) return
        setRevisionChain(next)
        collection?.changed(String(originId), next.revisions[next.currentIndex - 1])
        setToast(lang === 'zh' ? '已生成新版本' : 'New version ready', 2000)
        return
      }
      if (!regenerateRequest) return
      const base = regenerateRequest
      // An animated card asks for an animation again, with the frames and frame size it has.
      const request = gif.animated ? { ...base, output: gifOutputRequest(await gif.info()) } : base
      const response = await fetch(STUDIO_ROUTE, {
        method: 'POST',
        credentials: 'same-origin',
        signal: controller.signal,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(request),
      })
      const payload = await response.json().catch(() => null) as StudioGenerateResponse | { error?: string } | null
      if (!response.ok || payload === null || !('attachment' in payload)) {
        throw new Error(payload && 'error' in payload && payload.error ? payload.error : t('regenerateFailed'))
      }
      const original = originalFromMeta(payload.original)
      const revision: ConversationImageRevision = {
        attachment: payload.attachment,
        prompt: payload.prompt,
        provider: payload.provider,
        ...(payload.channel === undefined ? {} : { channel: payload.channel }),
        model: payload.model,
        output: payload.output,
        createdAt: payload.createdAt,
        ratio: request.ratio,
        quality: request.quality,
        ...(request.resolution === undefined ? {} : { resolution: request.resolution }),
        ...(request.generationQuality === undefined ? {} : { generationQuality: request.generationQuality }),
        ...(request.watermark === undefined ? {} : { watermark: request.watermark }),
        ...(original === undefined ? {} : { original }),
      }
      const savedOk = await persistGalleryRecord(revisionGalleryRecord(revision))
      const next = appendConversationImageRevision(String(originId), revision)
      setRevisionChain(next)
      collection?.changed(String(originId), revision)
      setToast(savedOk ? (lang === 'zh' ? '已生成新版本' : 'New version ready') : t('regenerateSaveFailed'), 2000)
    } catch (cause) {
      if (!controller.signal.aborted) {
        const errMsg = cause instanceof Error ? cause.message : String(cause)
        setError(errMsg)
        setToast(errMsg, 3500)
      }
    } finally {
      if (regenerateControllerRef.current === controller) {
        regenerateControllerRef.current = undefined
        setIsRegenerating(false)
      }
    }
  }

  const selectVersion = (index: number) => {
    if (!originId || isRegenerating) return
    const next = stored?.select(String(originId), index) ?? selectConversationImageRevision(String(originId), index)
    setRevisionChain(next)
    setCompare(false)
    collection?.changed(String(originId), next.revisions[index - 1])
  }

  const versionTotal = revisionChain.revisions.length + 1
  const versionCurrent = revisionChain.currentIndex + 1

  if (hidden || !attachment || !activeAttachment) return null
  const zh = lang === 'zh'
  const shown = url && blob && loadedId === activeAttachment.attachmentId
  const single = !collection || collection.focused
  const expand = zh ? '放大查看' : 'View full size'
  const more = zh ? '更多操作与详情' : 'Actions and details'
  const comparing = compare && single && !!selectedRevision && !gif.animated
  return <section className="dsh-ig-result" aria-label={t('generatedTitle')}>
    {gif.animated && <span className="dsh-ig-tag dsh-ig-gif-badge" title={gif.t('gifBadge')}>GIF</span>}
    {error && <div className="ig-chat-row ig-chat-error" role="alert">{error}
      {!shown && <button type="button" onClick={() => refresh(n => n + 1)}><RotateCw size={14}/>{zh ? '重新加载' : 'Reload'}</button>}
    </div>}
    <GifEditNotice edit={edit} />
    {!shown && collection ? <div className="ig-chat-row ig-chat-fetch">
      {collection.navigation}<span role="status">{!error && t('loading')}</span>{collection.downloadAll}
    </div> : !shown && !error && <div className="ig-chat-pending" role="status">{t('loading')}</div>}
    {shown && comparing ? <VersionCompare original={attachment} url={url} version={versionCurrent} zh={zh}/>
      : shown && single ? <div className={gifPopupOpen ? 'dsh-ig-container is-gif-open' : 'dsh-ig-container'}>
      {gif.player !== undefined
        ? <GifStage player={gif.player} stage="card" className="dsh-ig-image" alt={activeAttachment?.name ?? 'Generated image'} poster={url} onClick={() => { if (!isRegenerating) setPreviewOpen(true) }} onDragStart={onDragStart} />
        : <img
        className="dsh-ig-image"
        src={url}
        key={url}
        role="button"
        tabIndex={0}
        onKeyDown={event => {
          if (!isRegenerating && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault()
            setPreviewOpen(true)
          }
        }}
        alt={activeResult?.prompt || expand}
        onClick={() => { if (!isRegenerating) setPreviewOpen(true) }}
      />}
      <GifCardOverlay gif={gif} onOpenChange={setGifPopupOpen} />
      <GifCardEditChip edit={edit} onOpen={() => { if (!isRegenerating) setPreviewOpen(true) }} />
      {isRegenerating ? (
        <div className="dsh-ig-regenerate-overlay">
          <div className="dsh-ig-regenerate-spinner" />
          <span className="dsh-ig-regenerate-overlay-text">{t('regenerating')}</span>
          {/* Once an edit's reply is in it is filed whatever happens, as in the preview's overlay: a cancel would only free the card while it is still being filed. */}
          {stored || edit.finishing ? null : <button type="button" className="dsh-ig-regenerate-overlay-cancel" onClick={cancelRegenerate}>
            {t('cancel')}
          </button>}
        </div>
      ) : null}
    </div> : null}
    {!shown && error && collection && <div className="ig-chat-row">{collection.downloadAll}</div>}
    {shown && !isRegenerating && <div className="ig-chat-row ig-chat-actions">
      {collection?.navigation}
      {stored?.actions(activeId)}
      {!gif.animated && <PictureActions key={String(activeAttachment.attachmentId)} zh={zh} blob={blob}
        current={{ attachment: activeAttachment, position: collection?.position ?? 1 }} pictures={collection?.pictures}/>}
      <span className="ig-chat-end"/>
      {canRegenerate && <button type="button" onClick={openRegenerate} aria-label={t('regenerate')} title={t('regenerate')}><RotateCw size={15}/></button>}
      <button type="button" className="ig-chat-zoom" aria-label={expand} title={expand} onClick={() => setPreviewOpen(true)}><Maximize2 size={15}/></button>
      {gif.player ? <GifToolbarDownload gif={gif} onOpenChange={setGifPopupOpen}/> :
        <button type="button" aria-label={t('download')} title={t('download')} onClick={download}><Download size={16}/></button>}
      <button type="button" aria-expanded={details} aria-label={more} title={more} onClick={() => showDetails(!details)}><Ellipsis size={17}/></button>
    </div>}
    {toast && <div role="status" className="ig-chat-note">{toast}</div>}
    {versionTotal > 1 && <div className="ig-chat-row ig-chat-versions">
      <button type="button" title={t('versionPrevious')} disabled={revisionChain.currentIndex === 0 || isRegenerating} onClick={() => selectVersion(revisionChain.currentIndex - 1)}><ChevronLeft size={15}/></button>
      <span aria-live="polite">V{versionCurrent} / {versionTotal}</span>
      <button type="button" title={t('versionNext')} disabled={versionCurrent === versionTotal || isRegenerating} onClick={() => selectVersion(revisionChain.currentIndex + 1)}><ChevronRight size={15}/></button>
      {selectedRevision && !gif.animated && !isRegenerating && <button type="button" aria-pressed={comparing} onClick={() => {
        collection?.focus(true)
        setCompare(!comparing)
      }}><Columns2 size={14}/>{zh ? '对比原图' : 'Compare'}</button>}
      {selectedRevision && <small>{zh ? '原回答对应 V1' : 'Original reply refers to V1'}</small>}
    </div>}
    {details && shown && <div className="ig-chat-details">
      <div className="ig-chat-row">
        {collection?.downloadAll}
        <button type="button" onClick={copy}><Copy size={14}/>{gif.player ? gif.t('gifCopyFrame') : t('copyImg')}</button>
        {(opensSavedFile || !openFile) && <button type="button" onClick={openNewTab}><ExternalLink size={14}/>{browserPreview ? (zh ? '在浏览器查看' : 'View in browser') : opensSavedFile ? gif.t('openInSidebar') : t('openNewTab')}</button>}
        <button type="button" onClick={async () => {
          try { await navigator.clipboard.writeText(activeResult?.prompt ?? ''); setToast(zh ? '已复制提示词' : 'Prompt copied', 1800) }
          catch { setToast(t('copyFailed'), 1800) }
        }}><Copy size={14}/>{zh ? '复制提示词' : 'Copy prompt'}</button>
      </div>
      <span>{[activeResult?.model, activeAttachment.width + ' × ' + activeAttachment.height, selectedRevision === undefined && result?.seed !== undefined ? 'Seed ' + result.seed : ''].filter(Boolean).join(' · ')}</span>
      <p>{activeResult?.prompt}</p>
      {savedTo && <div className="dsh-ig-savedto">{t('savedToPath')} {openFile ? <button type="button" className="dsh-ig-savedto-open" onClick={() => openFile(savedTo)}>{savedTo}</button> : savedTo}</div>}
    </div>}
    {previewOpen && shown && gif.player !== undefined
      ? <GifEditLightbox edit={edit} gif={gif} player={gif.player} alt={activeAttachment?.name ?? 'Generated image preview'} poster={url} onClose={() => { setPreviewOpen(false) }} onDragStart={onDragStart} />
      : null}
    {previewOpen && shown && gif.player === undefined ? <StudioViewer compact={!!stored} lang={lang} provider={activeResult?.provider ?? ''} model={activeResult?.model ?? ''} prompt={activeResult?.prompt ?? ''} close={() => setPreviewOpen(false)} actions={<>
      <button className="dsh-ig-lightbox-btn" type="button" onClick={copy}>{t("copyImg")}</button>
      <button className="dsh-ig-lightbox-btn" type="button" onClick={download}>{t("download")}</button>
    </>}>
      <div className="dsh-ig-lightbox-img-wrap">
        <img
          className="dsh-ig-lightbox-img"
          src={url}
          alt={activeAttachment?.name ?? 'Generated image preview'}
          onClick={(e) => { e.stopPropagation() }}
        />
      </div>
      <GifEditDoneDock edit={edit} onFinish={() => { setPreviewOpen(false) }} />
    </StudioViewer> : null}
    {regenerateOpen && canRegenerate ? <ChatDialog title={t('regenerateTitle')} close={cancelRegenerate}>
        <div className="ig-chat-row ig-chat-regen">
          {shown && <img src={url} alt=""/>}
          <div><strong>{t('regenerateTitle')}</strong><small>{targets ? targets.find(item => item.id === target)?.model : activeResult?.model}</small></div>
        </div>
        {!gif.animated && <>
          <div className="ig-chat-switch" data-redraw={!useCurrentImage}>
            <button type="button" aria-pressed={useCurrentImage} onClick={() => setUseCurrentImage(true)}>{zh ? '用当前图修改' : 'Edit current image'}</button>
            <button type="button" aria-pressed={!useCurrentImage} onClick={() => setUseCurrentImage(false)}>{zh ? '仅按文字重画' : 'Text only'}</button>
          </div>
          <small>{stored && useCurrentImage
            ? (zh ? `参考 V${versionCurrent}，写下想改的地方。` : `Use V${versionCurrent}. Describe your changes.`)
            : useCurrentImage
            ? (zh ? `参考 V${versionCurrent} · 比例 ${regenerateRequest?.ratio === 'auto' ? '自动' : regenerateRequest?.ratio}，写下想改的地方。` : `Use V${versionCurrent} · ${regenerateRequest?.ratio}. Describe your changes.`)
            : (zh ? '不使用参考图，主体、构图和比例可能改变。' : 'No reference image. The subject, composition and aspect ratio may change.')}</small>
        </>}
        <div className="ig-chat-brief">
          <textarea aria-label={t('prompt')} rows={5}
            ref={regenerateTextareaRef}
            value={regeneratePrompt}
            disabled={isRegenerating}
            onChange={(event) => setRegeneratePrompt(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                event.preventDefault()
                void regenerate()
              }
            }}
          />
        </div>
        {regenerateError ? <span className="ig-chat-error" role="alert">{regenerateError}</span> : null}
        {targets && <select aria-label={zh ? '生成渠道' : 'Channel'} value={target} onChange={e => chooseTarget(e.target.value)}>
          <option value="" disabled>{zh ? '请选择生成渠道' : 'Select a channel'}</option>
          {targets.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>}
        <small>{stored ? (zh ? '确认后将提交一次生成请求，可能计费。' : 'Submitting one request may incur a charge.') : regenerateHint ?? t('regenerateHint')}</small>
        <div className="ig-chat-row">
          <button type="button" className="ig-chat-end" onClick={cancelRegenerate}>{t('cancel')}</button>
          <button type="button" className="ig-chat-primary" disabled={isRegenerating || (!!stored && !target) || regeneratePrompt.trim().length === 0} onClick={() => { void regenerate() }}>
            <RotateCw size={15}/>{t('confirmRegenerate')}
          </button>
        </div>
    </ChatDialog> : null}
  </section>
}


/**
 * Card for a vector result. DSH attachments store raster formats only, so the
 * markup the model received is rendered here as a data URL: the picture shows
 * in the conversation exactly like a bitmap card, with vector-only actions
 * (copy markup, download .svg).
 */
function SvgResultCard({ result, locale, openFile, hidden = false }: {
  result: ImageResultPresentation
  locale?: LocaleService | undefined
  openFile?: ((path: string) => void) | undefined
  hidden?: boolean
}) {
  const lang = usePluginLanguage(locale)
  const t = pluginT(lang)
  const markup = result.svg ?? ''
  const [previewOpen, setPreviewOpen] = useState(false)
  const [toast, setToast] = useStudioToast()
  const savedTo = result.savedTo
  // A percent-encoded data URL avoids base64 limits for large documents and
  // keeps the markup readable in devtools. <img> never runs scripts.
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`
  const copyMarkup = () => {
    const flash = (message: string) => {
      setToast(message, 2000)
    }
    // navigator.clipboard is missing outside a secure context.
    if (typeof navigator.clipboard?.writeText !== 'function') { flash(t('copyFailed')); return }
    void navigator.clipboard.writeText(markup).then(() => { flash(t('svgCopy')) }).catch(() => { flash(t('copyFailed')) })
  }
  const download = () => {
    const name = savedTo?.split(/[\\/]/).pop() ?? 'image.svg'
    const blobUrl = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }))
    const anchor = document.createElement('a')
    anchor.href = blobUrl
    anchor.download = name.endsWith('.svg') ? name : `${name}.svg`
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    setTimeout(() => { URL.revokeObjectURL(blobUrl) }, 10_000)
  }
  if (hidden) return null
  return <section className="dsh-ig-result" aria-label={t('generatedTitle')}>
    <div className="dsh-ig-result-title">
      {t('generatedTitle')}
      <span className="dsh-ig-tag dsh-ig-svg-badge" title={t('svgPreviewHint')}>{t('svgBadge')}</span>
    </div>
    {savedTo !== undefined
      ? <div className="dsh-ig-savedto">{t('savedToPath')}: {openFile === undefined ? savedTo : <button type="button" className="dsh-ig-savedto-open" title={savedTo} onClick={() => { openFile(savedTo) }}>{savedTo}</button>}</div>
      : null}
    <div className="dsh-ig-container">
      <img
        className="dsh-ig-image"
        src={url}
        alt={result.prompt || 'Generated SVG'}
        onClick={() => { setPreviewOpen(true) }}
      />
      <div className={toast !== undefined ? 'dsh-ig-toolbar is-pinned' : 'dsh-ig-toolbar'}>
        <button type="button" className="dsh-ig-tool-btn" title={t('svgCopy')} onClick={copyMarkup}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 18l6-6-6-6"/><path d="M8 6l-6 6 6 6"/></svg>
        </button>
        <button type="button" className="dsh-ig-tool-btn" title={t('svgDownload')} onClick={download}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        </button>
        {openFile !== undefined && savedTo !== undefined
          ? <button type="button" className="dsh-ig-tool-btn" title={t('openNewTab')} onClick={() => { openFile(savedTo) }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
          </button>
          : null}
        {toast && <StudioToast message={toast}/>}
      </div>
    </div>
    {previewOpen ? <StudioViewer lang={lang} provider="SVG" prompt={result.prompt} close={() => setPreviewOpen(false)} actions={<>
      <button type="button" className="dsh-ig-lightbox-btn" onClick={copyMarkup}>{t("svgCopy")}</button>
      <button type="button" className="dsh-ig-lightbox-btn" onClick={download}>{t("svgDownload")}</button>
    </>}>
      <div className="dsh-ig-lightbox-img-wrap">
        <img className="dsh-ig-lightbox-img" src={url} alt={result.prompt || 'Generated SVG preview'} onClick={(event) => { event.stopPropagation() }} />
      </div>
    </StudioViewer> : null}
  </section>
}

function imageResultFromBlock(block: ToolCallBlock): ImageResultPresentation | undefined {
  const attachment = imageRef(block)
  const blockValue = block as unknown as {
    meta?: Record<string, unknown>
    resultView?: { meta?: Record<string, unknown> }
    call?: { args?: { prompt?: string; source_attachment_id?: string; source_attachment_ids?: string[] } }
  }
  const meta = blockValue.meta ?? blockValue.resultView?.meta
  if (attachment === undefined) return imageResultsFromMeta(meta)[0]
  const sourceIds = Array.isArray(blockValue.call?.args?.source_attachment_ids)
    ? blockValue.call?.args?.source_attachment_ids
    : typeof blockValue.call?.args?.source_attachment_id === 'string'
      ? [blockValue.call?.args?.source_attachment_id]
      : undefined
  const original = originalFromMeta(meta?.original)
  return {
    attachment,
    prompt: typeof meta?.prompt === 'string' ? meta.prompt : blockValue.call?.args?.prompt ?? 'Generated Image',
    provider: typeof meta?.provider === 'string' ? meta.provider : 'google',
    model: typeof meta?.model === 'string' ? meta.model : '',
    output: typeof meta?.output === 'string' ? meta.output : '',
    ...(typeof meta?.savedTo === 'string' ? { savedTo: meta.savedTo } : {}),
    ...(typeof meta?.seed === 'number' ? { seed: meta.seed } : {}),
    ...(sourceIds !== undefined && sourceIds.length > 0 ? { sourceAttachmentIds: sourceIds } : {}),
    ...(original === undefined ? {} : { original }),
  }
}
