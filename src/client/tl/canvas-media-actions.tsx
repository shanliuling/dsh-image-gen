import { useEffect, useRef, useState } from 'react'
import { Camera, Clapperboard, Film, Pause, Play } from 'lucide-react'
import { AssetRecordType, createShapeId, useValue, type Editor, type TLImageShape, type TLVideoShape } from 'tldraw'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { galleryVideos, type GalleryVideo } from '../gallery-store.js'
import { previewUrlFor, videoUrl } from '../../shared.js'
import { requestShotEditDraft } from '../shot-edit-draft-bridge.js'

export interface CanvasMediaHandlers {
  onOpenVideo?: ((source: { asset: GalleryVideo; parentId?: string }) => void) | undefined
  onAnimate?: ((image: ImageAttachmentRef) => void) | undefined
  conversationSessionId?: string | undefined
}

function player(editor: Editor, shape: TLVideoShape) {
  return editor.getContainer().querySelector<HTMLVideoElement>('#' + CSS.escape(shape.id) + ' video')
}

interface CanvasShotRow {
  index: number
  start: number
  end: number
  seconds: number
  prompt: string
  asset?: GalleryVideo
}

export function shotRows(film: GalleryVideo, parts: readonly { asset: GalleryVideo; n: number }[]): CanvasShotRow[] {
  const prompts = film.storyboard?.shots ?? []
  const durations = film.storyboard?.shotSeconds ?? []
  const partByIndex = new Map(parts.map(part => [part.n - 1, part.asset]))
  const count = Math.max(prompts.length, durations.length, ...parts.map(part => part.n))
  const rows: CanvasShotRow[] = []
  let start = 0
  for (let index = 0; index < count; index++) {
    const part = partByIndex.get(index)
    const seconds = Number.isFinite(durations[index]) && durations[index]! > 0 ? durations[index]! : part?.seconds ?? 0
    const end = start + seconds
    rows.push({
      index,
      start,
      end,
      seconds,
      prompt: prompts[index] ?? part?.prompt ?? '',
      ...(part ? { asset: part } : {}),
    })
    start = end
  }
  return rows
}

/** Freeze exactly the displayed frame. Keep the image and both arrow bindings in one undo step. */
export function captureCanvasFrame(editor: Editor, shape: TLVideoShape, video: HTMLVideoElement) {
  const box = editor.getShapePageBounds(shape.id)
  if (!box || video.readyState < 2 || video.seeking || !video.videoWidth || !video.videoHeight) throw new Error('frame-unavailable')
  video.pause()
  const canvas = video.ownerDocument.createElement('canvas')
  canvas.width = video.videoWidth
  canvas.height = video.videoHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('frame-unavailable')
  ctx.drawImage(video, 0, 0)
  const src = canvas.toDataURL('image/jpeg', 0.95)
  if (!src.startsWith('data:image/jpeg;base64,')) throw new Error('frame-unavailable')
  const seconds = Number(video.currentTime.toFixed(3))
  const name = 'frame-' + seconds + 's.jpg'
  const assetId = AssetRecordType.createId()
  const id = createShapeId()
  const arrow = createShapeId()
  const scale = Math.min(380, Math.max(box.w, box.h)) / Math.max(canvas.width, canvas.height)
  const w = canvas.width * scale, h = canvas.height * scale
  const x = box.maxX + 80
  let y = box.y + (box.h - h) / 2
  const obstacles = editor.getCurrentPageShapes().flatMap(other => {
    const bounds = editor.getShapePageBounds(other.id)
    return bounds && bounds.maxX > x && bounds.x < x + w ? [bounds] : []
  }).sort((a, b) => a.y - b.y)
  for (const bounds of obstacles) {
    if (bounds.y >= y + h + 32) break
    if (bounds.maxY + 32 > y) y = bounds.maxY + 32
  }
  const meta = { role: 'frame', seconds, ...(typeof shape.meta.videoId === 'string' ? { sourceVideoId: shape.meta.videoId } : {}) }
  editor.markHistoryStoppingPoint('capture frame')
  editor.run(() => {
    editor.createAssets([{ id: assetId, type: 'image', typeName: 'asset', meta: {}, props: {
      name, src, w: canvas.width, h: canvas.height, mimeType: 'image/jpeg', isAnimated: false,
    } }])
    editor.createShapes([
      { id, type: 'image', x, y, props: { assetId, w, h }, meta: { ...meta, name } },
      { id: arrow, type: 'arrow', x: box.maxX, y: box.y + box.h / 2, meta,
        props: { start: { x: 0, y: 0 }, end: { x: x - box.maxX, y: y + h / 2 - box.y - box.h / 2 }, color: 'blue', size: 's' } },
    ])
    editor.createBindings([
      { type: 'arrow', fromId: arrow, toId: shape.id, props: { terminal: 'start', normalizedAnchor: { x: 1, y: .5 }, isPrecise: true } },
      { type: 'arrow', fromId: arrow, toId: id, props: { terminal: 'end', normalizedAnchor: { x: 0, y: .5 }, isPrecise: true } },
    ])
    editor.select(id)
  })
  const top = Math.min(box.y, y)
  editor.zoomToBounds({ x: box.x, y: top, w: x + w - box.x, h: Math.max(box.maxY, y + h) - top },
    { animation: { duration: 220 }, inset: 64 })
}

function CanvasShotInspector({ film, rows, activeShot, onSelect, onOpenVideo, conversationSessionId, zh }: {
  film: GalleryVideo
  rows: readonly CanvasShotRow[]
  activeShot: number
  onSelect: (index: number) => void
  onOpenVideo?: CanvasMediaHandlers['onOpenVideo']
  conversationSessionId?: string | undefined
  zh: boolean
}) {
  const [review, setReview] = useState(false)
  const current = rows[activeShot] ?? rows[0]
  if (!current) return null
  const editInChat = () => {
    if (!conversationSessionId) return
    const range = `${current.start.toFixed(2)}–${current.end.toFixed(2)}s`
    requestShotEditDraft({
      sessionId: conversationSessionId,
      text: zh
        ? `请只修改这部视频的第${current.index + 1}镜（${range}）。\n当前镜头提示词：${current.prompt || '沿用当前动作与风格'}\n保留其他镜头和作品设定，只调整这一镜。先给我修改后的方案，等我确认后再生成，不要直接生成。`
        : `Please edit only shot ${current.index + 1} (${range}) of this video.\nCurrent shot direction: ${current.prompt || 'Keep the current action and style.'}\nKeep the other shots and film settings unchanged. Show the revised plan first, wait for my confirmation, and do not generate yet.`,
    })
  }
  return <aside className="dsh-ig-shot-inspector" aria-label={zh ? '镜头检查器' : 'Shot inspector'}>
    <header className="dsh-ig-shot-inspector-head">
      <div>
        <small>{zh ? '当前作品' : 'Current film'}</small>
        <strong>{film.storyboard?.prompt ? film.storyboard.prompt.slice(0, 30) : zh ? '视频作品' : 'Video film'}</strong>
      </div>
      <span>{zh ? '镜头检查' : 'Shot review'}</span>
    </header>
    <div className="dsh-ig-shot-inspector-tabs" role="tablist" aria-label={zh ? '选择镜头' : 'Select shot'}>
      {rows.map(row => <button key={row.index} type="button" role="tab" aria-selected={row.index === current.index}
        className={row.index === current.index ? 'is-active' : ''} onClick={() => onSelect(row.index)}>
        <b>{String(row.index + 1).padStart(2, '0')}</b><small>{row.seconds}s</small>
      </button>)}
    </div>
    <div className="dsh-ig-shot-inspector-title">
      <strong>{zh ? '第 ' + (current.index + 1) + ' 镜' : 'Shot ' + (current.index + 1)}</strong>
      <span>{current.start}–{current.end}s</span>
    </div>
    <div className="dsh-ig-shot-sources">
      <small className="dsh-ig-shot-section-label">{zh ? '画面来源' : 'Sources'}</small>
      {current.asset && <div className="dsh-ig-shot-source">
        <div className="dsh-ig-shot-thumb"><video src={videoUrl(current.asset.id)} muted playsInline preload="metadata" /></div>
        <div><b>{zh ? '原片' : 'Original clip'}</b><span>{current.asset.seconds.toFixed(2)}s · {current.asset.width} × {current.asset.height}</span></div>
      </div>}
      {activeShot > 0 && <div className="dsh-ig-shot-source is-muted">
        <div className="dsh-ig-shot-source-mark">↗</div>
        <div><b>{zh ? '上一镜末帧' : 'Previous end frame'}</b><span>{zh ? '取帧后可作为参考' : 'Capture to use as a reference'}</span></div>
      </div>}
      {film.reference && <div className="dsh-ig-shot-source">
        <img src={previewUrlFor(film.reference)} alt={zh ? '人物参考' : 'Character reference'} />
        <div><b>{zh ? '人物参考' : 'Character reference'}</b><span>{film.reference.width} × {film.reference.height}</span></div>
      </div>}
      {!film.reference && <div className="dsh-ig-shot-source is-empty"><div><b>{zh ? '人物参考' : 'Character reference'}</b><span>{zh ? '可从画布图片带入' : 'Add from a canvas image'}</span></div></div>}
    </div>
    <div className="dsh-ig-shot-prompt">
      <small className="dsh-ig-shot-section-label">{zh ? '镜头描述' : 'Shot direction'}</small>
      <p>{current.prompt || (zh ? '暂无镜头描述' : 'No shot direction')}</p>
    </div>
    {onOpenVideo && current.asset && <button type="button" className="dsh-ig-shot-primary" onClick={() => onOpenVideo({ asset: current.asset!, parentId: film.id })}>
      <Clapperboard size={14} />{zh ? '在工作台改这一镜' : 'Edit this shot in Studio'}
    </button>}
    {conversationSessionId && <button type="button" className="dsh-ig-shot-chat" onClick={editInChat}>
      {zh ? '在对话里改这一镜' : 'Edit this shot in chat'} <span aria-hidden="true">↗</span>
    </button>}
    <button type="button" className="dsh-ig-shot-review" onClick={() => setReview(value => !value)}>
      {review ? (zh ? '收起范围预览' : 'Hide scope preview') : (zh ? '查看重做范围' : 'Review redo scope')}
    </button>
    {review && <div className="dsh-ig-shot-scope" role="status">
      <b>{zh ? '本次范围预览' : 'Scope preview'}</b>
      <span>{zh ? '保留其他镜头 · 只编辑第 ' + (current.index + 1) + ' 镜 · 预计 1 次请求' : 'Keep other shots · edit shot ' + (current.index + 1) + ' · 1 request'}</span>
      <small>{zh ? '这里只预览范围，不会自动发起生成。' : 'Preview only. No generation is started.'}</small>
    </div>}
  </aside>
}

function VideoActions({ editor, shape, zh, onOpenVideo, conversationSessionId }: CanvasMediaHandlers & { editor: Editor; shape: TLVideoShape; zh: boolean }) {
  const id = shape.meta.videoId
  const [film, setFilm] = useState<GalleryVideo>()
  const [parts, setParts] = useState<Array<{ asset: GalleryVideo; n: number }>>([])
  const [failed, setFailed] = useState(false)
  const [error, setError] = useState('')
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState(0)
  const [duration, setDuration] = useState(Number(shape.meta.seconds) || 0)
  const [activeShot, setActiveShot] = useState(Math.max(0, (Number(shape.meta.shotIndex) || 1) - 1))
  useEffect(() => {
    if (!id) return
    let active = true
    void galleryVideos().then(items => {
      if (!active) return
      const byId = new Map(items.map(item => [item.id, item]))
      const asset = byId.get(String(id))
      if (!asset) return setFailed(true)
      setFilm(asset)
      setParts((asset.clipIds ?? []).flatMap((key, index) => {
        const clip = byId.get(key)
        return clip ? [{ asset: clip, n: index + 1 }] : []
      }))
    }, () => { if (active) setFailed(true) })
    return () => { active = false }
  }, [id])
  const rows = film ? shotRows(film, parts) : []
  useEffect(() => {
    if (rows.length > 0) setActiveShot(value => Math.min(value, rows.length - 1))
  }, [rows.length])
  useEffect(() => {
    const container = editor.getContainer()
    let activePlayer: HTMLVideoElement | null = null
    const update = () => {
      const video = activePlayer = player(editor, shape)
      if (!video) return
      setPlaying(!video.paused)
      setPosition(video.currentTime)
      if (Number.isFinite(video.duration)) setDuration(video.duration)
      const filmRows = film ? shotRows(film, parts) : []
      if (filmRows.length > 1 && Number.isFinite(video.currentTime)) {
        const index = filmRows.findIndex(row => video.currentTime < row.end - 0.02)
        if (index >= 0) setActiveShot(index)
      }
    }
    const events = ['loadedmetadata', 'timeupdate', 'play', 'pause']
    events.forEach(event => container.addEventListener(event, update, true))
    update()
    return () => {
      events.forEach(event => container.removeEventListener(event, update, true))
      activePlayer?.pause()
    }
  }, [editor, shape.id, film, parts])
  // The host can move the canvas between full width and a narrow sidebar.
  // Keep the selected movie visible after a resize without overriding a manual pan.
  useEffect(() => {
    const container = editor.getContainer()
    let frame = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (!container.clientWidth || editor.getOnlySelectedShape()?.id !== shape.id) return
        editor.updateViewportScreenBounds(container)
        const bounds = editor.getShapePageBounds(shape.id)
        if (bounds && !editor.getViewportPageBounds().includes(bounds)) editor.zoomToSelection()
      })
    })
    observer.observe(container)
    return () => { observer.disconnect(); cancelAnimationFrame(frame) }
  }, [editor, shape.id])
  const unavailable = zh ? '请等画面加载完成后重试' : 'Wait for the frame to load and retry'
  function act(action: (video: HTMLVideoElement) => void) {
    setError('')
    try {
      const video = player(editor, shape)
      if (!video) throw new Error()
      action(video)
    } catch { setError(unavailable) }
  }
  function selectShot(index: number) {
    setActiveShot(index)
    const row = rows[index]
    if (!row) return
    act(video => {
      video.pause()
      video.currentTime = Math.min(Math.max(0, row.start + 0.02), Math.max(0, video.duration - 0.02))
    })
  }
  return <>
    <div>
      <button type="button" aria-label={playing ? zh ? '暂停' : 'Pause' : zh ? '播放' : 'Play'}
        onClick={() => act(v => v.paused ? void v.play().catch(() => setError(unavailable)) : v.pause())}>
        {playing ? <Pause size={14} /> : <Play size={14} />}
      </button>
      <input type="range" min={0} max={duration} step={0.01} value={position} aria-label={zh ? '定位画面' : 'Seek'}
        onChange={e => act(v => { v.pause(); v.currentTime = Number(e.target.value) })} />
      <small>{position.toFixed(2)} / {Number(duration.toFixed(2))}s</small>
    </div>
    <div>
      <button type="button" onClick={() => act(v => captureCanvasFrame(editor, shape, v))}><Camera size={14} />{zh ? '取当前帧' : 'Capture frame'}</button>
      {film && onOpenVideo && <button type="button" className="ig-media-primary" onClick={() => onOpenVideo({ asset: film })}>
        <Clapperboard size={14} />{zh ? '视频工作台' : 'Video studio'}</button>}
    </div>
    {film && rows.length > 1 && <small className="dsh-ig-shot-hint">{zh ? '点击右侧镜头编号可定位到这一段' : 'Select a shot on the right to seek this segment'}</small>}
    {(error || failed) && <small role="alert">{error || (zh ? '素材库中未找到该视频' : 'Video missing from library')}</small>}
    {film && rows.length > 0 && <CanvasShotInspector film={film} rows={rows} activeShot={activeShot} onSelect={selectShot} onOpenVideo={onOpenVideo} conversationSessionId={conversationSessionId} zh={zh} />}
  </>
}

type MediaProps = CanvasMediaHandlers & {
  editor: Editor
  zh: boolean
  resolveImage: (shape: TLImageShape, signal: AbortSignal) => Promise<ImageAttachmentRef>
}

function ImageActions({ editor, shape, zh, onAnimate, resolveImage }: MediaProps & { shape: TLImageShape }) {
  const pending = useRef<AbortController | undefined>(undefined)
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  useEffect(() => () => pending.current?.abort(), [shape.props.assetId])
  async function animate() {
    if (pending.current && !pending.current.signal.aborted) return
    const controller = pending.current = new AbortController()
    setState('busy')
    try {
      const ref = await resolveImage(shape, controller.signal)
      if (!controller.signal.aborted && editor.getOnlySelectedShape()?.id === shape.id) onAnimate?.(ref)
    } catch { if (!controller.signal.aborted) setState('failed') }
    finally { if (pending.current === controller) pending.current = undefined }
  }
  return <div>
    <button type="button" className="ig-media-primary" disabled={state === 'busy'} onClick={() => void animate()}>
      <Film size={14} />{state === 'busy' ? zh ? '准备中…' : 'Preparing…' : zh ? '用作视频参考图' : 'Use in video'}
    </button>
    {state === 'failed' && <small role="alert">{zh ? '无法读取原图，请重试' : 'Cannot load image. Retry.'}</small>}
  </div>
}

export function CanvasMediaActions({ editor, zh, onAnimate, onOpenVideo, resolveImage, conversationSessionId }: MediaProps) {
  const shape = useValue('selected media', () => editor.getOnlySelectedShape(), [editor])
  if (shape?.type !== 'video' && !(shape?.type === 'image' && onAnimate)) return null
  return <div className="dsh-ig-media-actions" key={shape.id}>
    {shape.type === 'video'
      ? <VideoActions editor={editor} shape={shape} zh={zh} onOpenVideo={onOpenVideo} conversationSessionId={conversationSessionId} />
      : <ImageActions resolveImage={resolveImage} editor={editor} shape={shape} zh={zh} onAnimate={onAnimate} />}
  </div>
}
