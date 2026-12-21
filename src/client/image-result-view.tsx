import { useEffect, useRef, useState, type DragEvent } from 'react'
import { ChevronLeft, ChevronRight, Download } from 'lucide-react'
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
import { createZipBlob, downloadBlobUrl, type ZipFileInput } from './browser-image-utils.js'
import { copyImageBlob, type LocaleService } from './gallery-view.js'
import { fetchAttachmentBlob } from './image-cache.js'
import { DICT, usePluginLanguage, type DictKey } from './plugin-i18n.js'
import { STUDIO_ROUTE, ZIP_PROGRESS_ROUTE, type ImageProvider, type StudioGenerateResponse } from '../shared.js'
import { canRegenerateProvider, conversationRegenerateRequest, gifOutputRequest } from './conversation-regenerate.js'
import { GifCardOverlay, GifToolbarDownload, useGifCard } from './gif-card.js'
import { GIF_EDIT_PREFETCH_WAIT_MS, GIF_EDIT_SENT_TOAST_MS, GifCardEditChip, GifEditDoneDock, GifEditLightbox, GifEditNotice, useGifEdit, waitAtMost } from './gif-edit.js'
import { GifStage } from './gif-player.js'
import { startGalleryImageDrag } from './tl/gallery-image-transfer.js'

export interface ImageCardFace { locale?: LocaleService | undefined; promoted: boolean }
export type ImageCardProps = PropsRuntime<'tool.call.toolview'> & InjectFace<ImageCardFace> & { sessionId?: string | undefined }
export interface ImageResultNodeProps {
  node: { data: { results: readonly ImageResultPresentation[] } }
  locale?: LocaleService | undefined
  sessionId?: string | undefined
  /** The host's file opener, the one reply file links use; hosts that do not pass it get the plain path. */
  openFile?: ((path: string) => void) | undefined
}

export function GeneratedImageCard(props: ImageCardProps) {
  const result = imageResultFromBlock(props.block)
  const failure = toolResultError(props.block)
  if (props.promoted && result !== undefined) return <PromotedResultNotice locale={props.locale} />
  if (result === undefined) return <ImageResultCard locale={props.locale} error={failure} />
  return <ResultCard result={result} locale={props.locale} sessionId={props.sessionId} openFile={props.openFile} />
}

/** Suppress the folded duplicate on modern hosts; render every image on legacy hosts. */
export function GeneratedImagesCard(props: ImageCardProps) {
  const block = props.block as unknown as {
    kind?: string
    meta?: unknown
    resultView?: { card?: string; meta?: unknown; content?: Array<{ type: string; text?: string; attachment?: ImageResultPresentation['attachment'] }> }
    content?: Array<{ type: string; text?: string; attachment?: ImageResultPresentation['attachment'] }>
  }
  let results = imageResultsFromMeta(block.meta ?? block.resultView?.meta)
  if (results.length === 0 && 'kind' in block) {
    const content = block.resultView?.card === 'generic' ? block.resultView.content : block.content
    results = (content ?? []).flatMap(item => item.type === 'image' && item.attachment !== undefined
      ? [{ attachment: item.attachment, prompt: 'Generated Image', provider: '', model: '', output: '' }]
      : [])
  }
  if (props.promoted && results.length > 0) return <PromotedResultNotice locale={props.locale} />
  if (results.length === 0) {
    if (!('kind' in block)) return <ImageResultCard locale={props.locale} />
    return <ImageResultCard locale={props.locale} error={toolResultError(block as never)} />
  }
  return <div className="dsh-ig-promoted-results">
    {results.length === 1
      ? <ResultCard result={results[0]!} locale={props.locale} sessionId={props.sessionId} openFile={props.openFile} />
      : <ImageCollectionCard results={results} locale={props.locale} sessionId={props.sessionId} openFile={props.openFile} />}
  </div>
}

/** Route one result to its card: vector markup has no attachment to render. */
function ResultCard({ result, locale, sessionId, openFile, hidden = false }: {
  result: ImageResultPresentation
  locale?: LocaleService | undefined
  sessionId?: string | undefined
  openFile?: ((path: string) => void) | undefined
  hidden?: boolean
}) {
  if (!isRasterResult(result)) return <SvgResultCard result={result} locale={locale} openFile={openFile} hidden={hidden} />
  return <ImageResultCard result={result} locale={locale} sessionId={sessionId} openFile={openFile} hidden={hidden} />
}

/** Render modern image artifacts as final conversation output instead of Tool process content. */
export function PromotedImageResultNode(props: ImageResultNodeProps) {
  return <div className="dsh-ig-promoted-results">
    {props.node.data.results.length === 1
      ? <ResultCard result={props.node.data.results[0]!} locale={props.locale} sessionId={props.sessionId} openFile={props.openFile} />
      : <ImageCollectionCard results={props.node.data.results} locale={props.locale} sessionId={props.sessionId} openFile={props.openFile} />}
  </div>
}

/**
 * Keep a batch compact while retaining the full result card for the selected
 * image. Every result is still written to Gallery when the collection mounts,
 * including images the user never opens from the strip.
 */
function ImageCollectionCard({ results, locale, sessionId, openFile }: {
  results: readonly ImageResultPresentation[]
  locale?: LocaleService | undefined
  sessionId?: string | undefined
  openFile?: ((path: string) => void) | undefined
}) {
  const [selected, setSelected] = useState(0)
  const strip = useRef<HTMLDivElement>(null)
  const identities = results.map(resultIdentity)
  const identityKey = identities.join('\u0000')
  const current = Math.min(selected, Math.max(results.length - 1, 0))
  const selectedResult = results[current]
  const [thumbnailUrls, setThumbnailUrls] = useState<Record<string, string>>({})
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

  useEffect(() => {
    let canceled = false
    const createdUrls: string[] = []
    const load = async () => {
      const entries = await Promise.all(results.map(async result => {
        if (!isRasterResult(result)) return [resultIdentity(result), `data:image/svg+xml;charset=utf-8,${encodeURIComponent(result.svg ?? '')}`] as const
        try {
          const blob = await fetchAttachmentBlob(result.attachment)
          if (canceled) return undefined
          const url = URL.createObjectURL(blob)
          createdUrls.push(url)
          return [resultIdentity(result), url] as const
        } catch {
          return undefined
        }
      }))
      if (canceled) {
        for (const url of createdUrls) URL.revokeObjectURL(url)
        return
      }
      setThumbnailUrls(Object.fromEntries(entries.filter((entry): entry is readonly [string, string] => entry !== undefined)))
    }
    void load()
    return () => {
      canceled = true
      for (const url of createdUrls) URL.revokeObjectURL(url)
    }
  }, [identityKey])

  useEffect(() => {
    const list = strip.current
    const button = list?.children[current]
    if (!list || !button) return
    const outer = list.getBoundingClientRect()
    const inner = button.getBoundingClientRect()
    if (inner.left < outer.left) list.scrollLeft += inner.left - outer.left
    else if (inner.right > outer.right) list.scrollLeft += inner.right - outer.right
  }, [current])

  useEffect(() => {
    for (const result of results) {
      if (isRasterResult(result)) void persistGalleryRecord(galleryRecordForResult(result, sessionId))
    }
  }, [identityKey, sessionId])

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
    setSelected(next)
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
      const rasterResults = results.filter(isRasterResult)
      // The server archive route accepts stored attachments and preserves raw
      // GIF originals. Mixed SVG/raster sets use the browser packer below so
      // the vector files are included as well.
      if (rasterResults.length === results.length && await canUseServerZip()) {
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
        for (const [index, result] of results.entries()) {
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
  return <div className="dsh-ig-image-collection">
    {results.map((result, index) => <ResultCard key={resultIdentity(result)} result={result} locale={locale} sessionId={sessionId} openFile={openFile} hidden={index !== current} />)}
    <div className="dsh-ig-image-strip" role="group" aria-label={zh ? '本轮生成的图片' : 'Images in this result'}>
      <div className="dsh-ig-image-strip-nav">
        <span>{zh ? '图片合集' : 'Image set'}</span>
        <button type="button" className="dsh-ig-image-download-all" disabled={isDownloadingAll || downloadableCount === 0} onClick={downloadAll}
          aria-label={zh ? '下载全部图片' : 'Download all images'} title={isDownloadingAll ? (zh ? '正在打包…' : 'Packing…') : (zh ? '下载全部图片（ZIP）' : 'Download all images (ZIP)')}>
          <Download size={14} /><span>{zh ? '全部下载' : 'Download all'}</span>
        </button>
        <button type="button" disabled={current <= 0} onClick={() => move(current - 1)} aria-label={zh ? '上一张图片' : 'Previous image'}><ChevronLeft size={16} /></button>
        <span aria-live="polite">{current + 1} / {results.length}</span>
        <button type="button" disabled={current >= results.length - 1} onClick={() => move(current + 1)} aria-label={zh ? '下一张图片' : 'Next image'}><ChevronRight size={16} /></button>
      </div>
      {downloadStatus ? <div className="dsh-ig-image-download-status" role="status">{downloadStatus}</div> : null}
      <div ref={strip} className="dsh-ig-image-strip-list" onKeyDown={event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        event.stopPropagation()
        const next = current + (event.key === 'ArrowLeft' ? -1 : 1)
        move(next)
        strip.current?.querySelectorAll('button')[next]?.focus({ preventScroll: true })
      }}>
        {results.map((result, index) => {
          const identity = resultIdentity(result)
          return <button
            type="button"
            key={`${identity}:${index}`}
            aria-pressed={index === current}
            aria-label={zh ? `第 ${index + 1} 张图片` : `Image ${index + 1}`}
            title={result.prompt}
            tabIndex={index === current ? 0 : -1}
            onClick={() => move(index)}
          >
            {thumbnailUrls[identity] !== undefined
              ? <img src={thumbnailUrls[identity]} alt="" aria-hidden="true" />
              : <span>{index + 1}</span>}
            <span>{String(index + 1).padStart(2, '0')}</span>
          </button>
        })}
      </div>
    </div>
  </div>
}

function PromotedResultNotice({ locale }: { locale?: LocaleService | undefined }) {
  const lang = usePluginLanguage(locale)
  return <div className="dsh-ig-loading">{DICT[lang].resultShown}</div>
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
  error: terminalError,
  hidden = false,
}: {
  result?: RasterImageResult | undefined
  locale?: LocaleService | undefined
  sessionId?: string | undefined
  openFile?: ((path: string) => void) | undefined
  error?: string | undefined
  hidden?: boolean
}) {
  const attachment = result?.attachment
  const originId = attachment?.attachmentId
  const [revisionChain, setRevisionChain] = useState<ConversationImageRevisionChain>(() =>
    loadConversationImageRevisionChain(String(originId ?? ''))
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
  const savedTo = result?.savedTo
  const [url, setUrl] = useState<string>()
  const [blob, setBlob] = useState<Blob>()
  const [error, setError] = useState<string>()
  const [previewOpen, setPreviewOpenState] = useState(false)
  const previewOpenRef = useRef(false)
  const setPreviewOpen = (open: boolean) => {
    previewOpenRef.current = open
    setPreviewOpenState(open)
  }
  const [toast, setToast] = useState<string>()
  const [regenerateOpen, setRegenerateOpen] = useState(false)
  const [regeneratePrompt, setRegeneratePrompt] = useState('')
  const [regenerateError, setRegenerateError] = useState<string>()
  // Set when the dialog regenerates from frame notes instead of the plain prompt.
  const [regenerateHint, setRegenerateHint] = useState<string>()
  const [isRegenerating, setIsRegenerating] = useState(false)
  const regenerateControllerRef = useRef<AbortController>()
  const regenerateTextareaRef = useRef<HTMLTextAreaElement>(null)
  const lang = usePluginLanguage(locale)

  const t = (keyName: DictKey, params?: Record<string, string>): string => {
    const dict = lang === 'en' ? DICT.en : DICT.zh
    let text: string = dict[keyName] || DICT.zh[keyName] || keyName
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        text = text.replace(`{${k}}`, v)
      }
    }
    return text
  }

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
    ...(savedTo ? { savedTo } : {}),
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
      if (record !== undefined) void saveGalleryItem({ ...record, original: undefined })
    },
  })
  const edit = useGifEdit({
    gif,
    image: originId ? activeResult : undefined,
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
      if (originRef.current === originId) setRevisionChain(chain)
      return savedOk
    },
    isPreviewOpen: () => originRef.current === originId && previewOpenRef.current,
    onSent: message => {
      // Said of the image the edit was made on; a card handed another image meanwhile has nothing to report.
      if (originRef.current !== originId) return
      setPreviewOpen(false)
      setToast(message)
      setTimeout(() => { setToast(undefined) }, GIF_EDIT_SENT_TOAST_MS)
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
    if (result === undefined) return
    void persistGalleryRecord(baseGalleryRecord(result))
  }, [result?.attachment.attachmentId, result?.createdAt, sessionId])

  useEffect(() => {
    if (!originId) return
    regenerateControllerRef.current?.abort()
    regenerateControllerRef.current = undefined
    setIsRegenerating(false)
    setRegenerateOpen(false)
    setRevisionChain(loadConversationImageRevisionChain(String(originId)))
  }, [originId])

  useEffect(() => () => { regenerateControllerRef.current?.abort() }, [])

  useEffect(() => {
    if (!regenerateOpen || isRegenerating) return
    const frame = requestAnimationFrame(() => {
      regenerateTextareaRef.current?.focus()
      regenerateTextareaRef.current?.select()
    })
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setRegenerateOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('keydown', onKeyDown)
    }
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
    if (activeAttachment === undefined) return
    let canceled = false
    void fetchAttachmentBlob(activeAttachment).then(resBlob => {
      if (canceled) return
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
  }, [activeAttachment?.attachmentId])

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
      setToast(message)
      setTimeout(() => { setToast(undefined) }, 3500)
      return
    }
    const targetPromise = fetchStillOriginalDelivery().then(delivered => {
      const target = delivered ?? blob
      if (!target) throw new Error('No image is available to copy')
      return target
    })
    const ok = await copyImageBlob(targetPromise)
    setToast(ok ? t('copiedImage') : t('copyFailed'))
    setTimeout(() => { setToast(undefined) }, 2000)
  }

  const download = async (e: React.MouseEvent) => {
    e.stopPropagation()
    const delivered = await fetchStillOriginalDelivery()
    const targetBlob = delivered ?? blob
    if (targetBlob === undefined) return
    // The displayed URL can be revoked while the original is fetched, so both paths download from their own URL.
    const temporaryUrl = URL.createObjectURL(targetBlob)
    const baseName = activeAttachment?.name?.replace(/\.[^.]+$/, '') || `dsh-image-${Date.now()}`
    const a = document.createElement('a')
    a.href = temporaryUrl
    a.download = `${baseName}.${extensionFor(targetBlob.type || activeAttachment?.mediaType || 'image/png')}`
    document.body.appendChild(a)
    try {
      a.click()
    } finally {
      document.body.removeChild(a)
      URL.revokeObjectURL(temporaryUrl)
    }
  }

  // A host that opens files shows the saved one in its sidebar, and cannot open a new tab; only the conversation image has a saved file.
  const opensSavedFile = openFile !== undefined && savedTo !== undefined && selectedRevision === undefined
  const openNewTab = (e: React.MouseEvent) => {
    e.stopPropagation()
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

  const openRegenerate = (event: React.MouseEvent) => {
    event.stopPropagation()
    if (activeResult === undefined || isRegenerating) return
    setRegeneratePrompt(activeResult.prompt)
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

  const regenerate = async () => {
    if (activeResult === undefined || !originId || isRegenerating || regeneratePrompt.trim().length === 0) return
    setIsRegenerating(true)
    setRegenerateError(undefined)
    // Non-blocking: close dialog immediately so user can continue chatting/scrolling!
    setRegenerateOpen(false)
    const controller = new AbortController()
    regenerateControllerRef.current = controller
    try {
      const base = conversationRegenerateRequest(
        activeResult,
        regeneratePrompt,
        selectedRevision === undefined ? undefined : { ratio: selectedRevision.ratio, quality: selectedRevision.quality, resolution: selectedRevision.resolution, generationQuality: selectedRevision.generationQuality, watermark: selectedRevision.watermark },
      )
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
      setToast(savedOk ? t('regenerate') : t('regenerateSaveFailed'))
      setTimeout(() => { setToast(undefined) }, 2000)
    } catch (cause) {
      if (!controller.signal.aborted) {
        const errMsg = cause instanceof Error ? cause.message : String(cause)
        setError(errMsg)
        setToast(errMsg)
        setTimeout(() => { setToast(undefined) }, 3500)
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
    setRevisionChain(selectConversationImageRevision(String(originId), index))
  }

  const canRegenerate = activeResult !== undefined
    && canRegenerateProvider(activeResult.provider)
    && activeResult.model.trim().length > 0
  const versionTotal = revisionChain.revisions.length + 1
  const versionCurrent = revisionChain.currentIndex + 1

  if (attachment === undefined) return terminalError === undefined
    ? <div className="dsh-ig-loading">{t('generating')}</div>
    : <div className="dsh-ig-error">{terminalError}</div>
  if (hidden) return null
  return <section className="dsh-ig-result" aria-label={t('generatedTitle')}>
    <div className="dsh-ig-result-title">{t('generatedTitle')}{gif.animated ? <span className="dsh-ig-tag dsh-ig-gif-badge" title={gif.t('gifBadge')}>GIF</span> : null}</div>
    {savedTo !== undefined ? <div className="dsh-ig-savedto">{t('savedToPath')}: {openFile === undefined ? savedTo : <button type="button" className="dsh-ig-savedto-open" title={savedTo} onClick={() => { openFile(savedTo) }}>{savedTo}</button>}</div> : null}
    {error !== undefined ? <div className="dsh-ig-error">{error}</div> : null}
    <GifEditNotice edit={edit} />
    {url === undefined && error === undefined ? <div className="dsh-ig-loading">{t('loading')}</div> : null}
    {url !== undefined ? <div className={gifPopupOpen ? 'dsh-ig-container is-gif-open' : 'dsh-ig-container'}>
      {gif.player !== undefined
        ? <GifStage player={gif.player} stage="card" className="dsh-ig-image" alt={activeAttachment?.name ?? 'Generated image'} poster={url} onClick={() => { if (!isRegenerating) setPreviewOpen(true) }} onDragStart={onDragStart} />
        : <img
        className="dsh-ig-image"
        src={url}
        alt={activeAttachment?.name ?? 'Generated image'}
        onClick={() => { if (!isRegenerating) setPreviewOpen(true) }}
      />}
      <GifCardOverlay gif={gif} onOpenChange={setGifPopupOpen} />
      <GifCardEditChip edit={edit} onOpen={() => { if (!isRegenerating) setPreviewOpen(true) }} />
      {isRegenerating ? (
        <div className="dsh-ig-regenerate-overlay">
          <div className="dsh-ig-regenerate-spinner" />
          <span className="dsh-ig-regenerate-overlay-text">{t('regenerating')}</span>
          {/* Once an edit's reply is in it is filed whatever happens, as in the preview's overlay: a cancel would only free the card while it is still being filed. */}
          {edit.finishing ? null : <button type="button" className="dsh-ig-regenerate-overlay-cancel" onClick={cancelRegenerate}>
            {t('cancel')}
          </button>}
        </div>
      ) : null}
      <div className={gifPopupOpen || toast !== undefined ? 'dsh-ig-toolbar is-pinned' : 'dsh-ig-toolbar'}>
        {canRegenerate ? <button type="button" className="dsh-ig-tool-btn" disabled={isRegenerating} title={isRegenerating ? t('regenerating') : t('regenerate')} onClick={openRegenerate}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 11a8.1 8.1 0 0 0-15.5-2M4 4v5h5"/><path d="M4 13a8.1 8.1 0 0 0 15.5 2M20 20v-5h-5"/></svg>
        </button> : null}
        <button type="button" className="dsh-ig-tool-btn" title={gif.player !== undefined ? gif.t('gifCopyFrame') : t('copyImg')} onClick={(e) => { void copy(e) }}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
        </button>
        {gif.player !== undefined ? <GifToolbarDownload gif={gif} onOpenChange={setGifPopupOpen} /> : <button type="button" className="dsh-ig-tool-btn" title={t('download')} onClick={e => { void download(e) }}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        </button>}
        <button type="button" className="dsh-ig-tool-btn" title={opensSavedFile ? gif.t('openInSidebar') : openFile !== undefined ? gif.t('notSavedVersion') : t('openNewTab')} disabled={openFile !== undefined && !opensSavedFile} onClick={openNewTab}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
        </button>
        {toast ? <div className="dsh-ig-toast">{toast}</div> : null}
      </div>
      {versionTotal > 1 ? <div className="dsh-ig-version-nav" aria-label={t('versionLabel', { current: String(versionCurrent), total: String(versionTotal) })}>
        <button type="button" title={t('versionPrevious')} disabled={revisionChain.currentIndex === 0 || isRegenerating} onClick={(event) => { event.stopPropagation(); selectVersion(revisionChain.currentIndex - 1) }}>‹</button>
        <span className="dsh-ig-version-count">{versionCurrent}/{versionTotal}</span>
        <button type="button" title={t('versionNext')} disabled={revisionChain.currentIndex >= revisionChain.revisions.length || isRegenerating} onClick={(event) => { event.stopPropagation(); selectVersion(revisionChain.currentIndex + 1) }}>›</button>
      </div> : null}
    </div> : null}

    {previewOpen && url !== undefined && gif.player !== undefined
      ? <GifEditLightbox edit={edit} gif={gif} player={gif.player} alt={activeAttachment?.name ?? 'Generated image preview'} poster={url} onClose={() => { setPreviewOpen(false) }} onDragStart={onDragStart} />
      : null}
    {previewOpen && url !== undefined && gif.player === undefined ? <div className="dsh-ig-lightbox-backdrop" onClick={() => { setPreviewOpen(false) }}>
      <div className="dsh-ig-lightbox-img-wrap">
        <img
          className="dsh-ig-lightbox-img"
          src={url}
          alt={activeAttachment?.name ?? 'Generated image preview'}
          onClick={(e) => { e.stopPropagation() }}
        />
      </div>
      <GifEditDoneDock edit={edit} onFinish={() => { setPreviewOpen(false) }} />
    </div> : null}
    {regenerateOpen && activeResult !== undefined ? <div className="dsh-ig-regenerate-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !isRegenerating) setRegenerateOpen(false)
    }}>
      <div className="dsh-ig-regenerate-dialog" role="dialog" aria-modal="true" aria-labelledby={`dsh-ig-regenerate-${String(originId)}`}>
        <h3 id={`dsh-ig-regenerate-${String(originId)}`}>{t('regenerateTitle')}</h3>
        <p>{regenerateHint ?? t('regenerateHint')}</p>
        <label>
          <span>{t('prompt')}</span>
          <textarea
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
        </label>
        {regenerateError ? <p className="dsh-ig-regenerate-error" role="alert">{regenerateError}</p> : null}
        <div className="dsh-ig-regenerate-actions">
          <button type="button" className="dsh-ig-regenerate-cancel" onClick={cancelRegenerate}>{t('cancel')}</button>
          <button type="button" className="dsh-ig-regenerate-confirm" disabled={isRegenerating || regeneratePrompt.trim().length === 0} onClick={() => { void regenerate() }}>
            {t('confirmRegenerate')}
          </button>
        </div>
      </div>
    </div> : null}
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
  const t = (keyName: DictKey): string => DICT[lang][keyName] || DICT.zh[keyName] || keyName
  const markup = result.svg ?? ''
  const [previewOpen, setPreviewOpen] = useState(false)
  const [toast, setToast] = useState<string>()
  const savedTo = result.savedTo
  // A percent-encoded data URL avoids base64 limits for large documents and
  // keeps the markup readable in devtools. <img> never runs scripts.
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`
  const copyMarkup = () => {
    const flash = (message: string) => {
      setToast(message)
      setTimeout(() => { setToast(undefined) }, 2000)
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
        {toast ? <div className="dsh-ig-toast">{toast}</div> : null}
      </div>
    </div>
    {previewOpen ? <div className="dsh-ig-lightbox-backdrop" onClick={() => { setPreviewOpen(false) }}>
      <div className="dsh-ig-lightbox-img-wrap">
        <img className="dsh-ig-lightbox-img" src={url} alt={result.prompt || 'Generated SVG preview'} onClick={(event) => { event.stopPropagation() }} />
      </div>
    </div> : null}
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
