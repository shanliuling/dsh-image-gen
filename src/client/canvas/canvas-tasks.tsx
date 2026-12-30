import { useEffect, useRef, useState } from 'react'
import { Clapperboard, Crosshair, Image as ImageIcon, RefreshCw } from 'lucide-react'
import { thumbUrlFor, type VideoStudioTask } from '../../shared.js'
import { getGalleryItems, subscribeGallery, type GalleryItem } from '../gallery-store.js'
import type { UiLanguage } from '../locale-language.js'
import { planRequest, running, studioEntries, useStudioVideos, videoInputFromAsset, videoRequest } from '../video-studio-state.js'
import type { CanvasNode } from './canvas-types.js'
import type { ImageDraft, VideoDraft } from './canvas-composer.js'
import { draftFromInput } from './canvas-output.js'
import { taskMessage, taskStatusCode } from './task-message.js'
import { imageJobNotice, type UnknownResult } from './canvas-image-job.js'
import { CanvasDialog } from './canvas-dialog.js'

type State = 'unknown' | 'running' | 'failed' | 'completed'
type Row = {
  id: string
  nodeId?: string | undefined
  title: string
  detail: string
  time: number
  state: State
  progress?: number | undefined
  error?: string | undefined
  image?: ImageDraft | undefined
  thumb?: string | undefined
  video?: VideoDraft | undefined
  task?: VideoStudioTask | undefined
  unknown?: { id: string; reason: UnknownResult } | undefined
  resume?: boolean | undefined
}

function galleryDraft(item: GalleryItem): ImageDraft {
  return { prompt: item.prompt, generationModel: item.model, ratio: item.aspectRatio, quality: item.imageSize,
    generationTarget: item.channel ? item.provider + ':' + item.channel : item.provider,
    imageSettings: { resolution: item.resolution, generationQuality: item.generationQuality, watermark: item.watermark, seed: item.seed?.toString() } }
}

export function canvasTasks(nodes: readonly CanvasNode[], tasks: readonly VideoStudioTask[],
  images: readonly GalleryItem[] = [], workspaceId?: string): Row[] {
  const history = new Map(images.filter(item => item.workspaceId === workspaceId && item.provider !== 'import').map(item => [item.id, item]))
  const rows: Row[] = []
  const plans = new Map(tasks.filter(t => t.planId).map(t => [t.planId, t]))
  for (const node of nodes) {
    if (node.type === 'image') {
      const d = node.data
      if (!d.generating && !d.pending && !d.versions?.length && !d.galleryId) continue
      const error = d.generating?.error ?? d.pending?.error
      const item = d.galleryId && history.get(d.galleryId)
      const saved = item ? galleryDraft(item) : undefined
      const target = d.generationTarget ?? d.provider
      const reset = d.imageSettings?.inheritSaved === false
        || (Object.hasOwn(d, 'imageSettings') && d.imageSettings === undefined)
      const image: ImageDraft = {
        prompt: d.prompt ?? saved?.prompt, ratio: d.ratio ?? saved?.ratio, quality: d.quality ?? saved?.quality,
        batchCount: d.batchCount, inputImages: d.inputImages,
        generationTarget: item && (!target || target === item.provider) ? saved?.generationTarget : target,
        generationModel: d.generationModel ?? d.model ?? saved?.generationModel,
        imageSettings: saved && !reset ? { ...saved.imageSettings, ...d.imageSettings } : d.imageSettings,
      }
      rows.push({
        id: node.id, nodeId: node.id, title: d.prompt || d.title || d.name || node.id,
        unknown: d.generating?.unknown && d.generating.job ? { id: d.generating.job.id, reason: d.generating.unknown } : undefined,
        state: d.generating?.unknown ? 'unknown' : error ? 'failed' : d.generating || d.pending ? 'running' : 'completed', error,
        detail: [image.generationModel, image.ratio, image.quality].filter(Boolean).join(' · '),
        time: d.generating?.startedAt ?? d.pending?.startedAt ?? d.versions?.at(-1)?.createdAt ?? 0,
        thumb: d.src || (d.attachment && thumbUrlFor(d.attachment, 96)),
        image,
      })
    }
    if (node.type === 'video' && node.data.status !== 'idle') {
      const d = node.data
      const task = d.planId ? plans.get(d.planId) : undefined
      const status = task?.status ?? d.status
      rows.push({
        id: node.id, nodeId: node.id, task, title: d.prompt || d.title,
        state: status === 'completed' ? 'completed' : status === 'failed' || status === 'timeout' ? 'failed' : 'running',
        progress: task?.progress ?? d.progress, error: task ? task.error : d.error, resume: task?.resumable ?? d.resumable,
        time: task?.createdAt ?? d.startedAt ?? d.asset?.createdAt ?? 0,
        detail: [d.model, d.size, d.seconds && d.seconds + 's'].filter(Boolean).join(' · '),
        video: task ? draftFromInput(task, task.model) : { prompt: d.prompt, provider: d.provider, channel: d.channel, model: d.model, size: d.size, seconds: d.seconds,
          story: d.story, frames: d.frames },
      })
    }
  }
  const seen = new Set(nodes.flatMap(n => n.type === 'image' ? [n.data.galleryId] : []))
  for (const item of history.values()) {
    if (seen.has(item.id)) continue
    rows.push({
      id: 'image:' + item.id, state: 'completed', title: item.prompt, detail: item.model, time: item.createdAt,
      thumb: thumbUrlFor(item.attachment, 96), image: galleryDraft(item),
    })
  }
  return rows
}

interface Props {
  lang: UiLanguage
  workspaceId: string | undefined
  nodes: readonly CanvasNode[]
  locate(id: string): void
  checkImage(id: string, job: string, abandon: boolean): void
  resume(id: string): void
  image(draft: ImageDraft): void
  video(draft: VideoDraft): void
  close(): void
}

export function CanvasTasks({ lang, workspaceId, nodes, locate, checkImage, resume, image, video, close }: Props) {
  const zh = lang === 'zh'
  const library = useStudioVideos(zh)
  const [images, setImages] = useState<GalleryItem[]>([])
  const [filter, setFilter] = useState<State | 'all'>('all')
  const [limit, setLimit] = useState(40)
  const [abandon, setAbandon] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const live = useRef(false)
  useEffect(() => {
    live.current = true
    const load = () => { void getGalleryItems().then(items => {
      if (live.current) setImages(items)
    }).catch(() => { if (live.current) setError(zh ? '无法读取图片记录' : 'Image history unavailable') }) }
    load()
    const stop = subscribeGallery(load)
    return () => { live.current = false; stop() }
  }, [workspaceId, zh])
  const tasks = library.tasks.filter(t => t.workspaceId === workspaceId)
  const all = canvasTasks(nodes, tasks, images, workspaceId)
  const seenPlans = new Set(nodes.flatMap(n => n.type === 'video' ? [n.data.planId] : []))
  const seenVideos = new Set(nodes.flatMap(n => n.type === 'video' ? [n.data.asset?.id] : []))
  for (const entry of studioEntries(library.items.filter(v => v.workspaceId === workspaceId), tasks)) {
    const { asset, task } = entry
    if ((!asset && !task) || (task?.planId && seenPlans.has(task.planId)) || (asset && seenVideos.has(asset.id))) continue
    const model = task?.model ?? asset!.model
    all.push({
      id: 'video:' + entry.id, task, state: task && running(task) ? 'running' : task?.error || !asset ? 'failed' : 'completed',
      title: entry.prompt, detail: model, error: task?.error, resume: task?.resumable,
      time: entry.createdAt, progress: task?.progress,
      video: draftFromInput(task ?? videoInputFromAsset(asset!), model),
    })
  }
  const shown = all.filter(r => filter === 'all' || r.state === filter)
    .sort((a, b) => Number(b.state === 'running') - Number(a.state === 'running') || b.time - a.time)
  const labels = zh ? { unknown: '待确认', all: '全部', running: '进行中', failed: '失败', completed: '已完成' }
    : { unknown: 'Unverified', all: 'All', running: 'Running', failed: 'Failed', completed: 'Done' }
  async function action(row: Row, redo?: number) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const task = row.task
      if (redo !== undefined && task?.planId) {
        const source = await planRequest(task.planId, { action: 'read' })
        if (source.task?.task_id !== task.task_id) throw new Error(zh ? '任务已更新，请刷新' : 'Task changed. Refresh first.')
        const next = await planRequest(source.id, { action: 'fork', revision: source.revision, redo })
        if (!live.current) return
        video({ ...draftFromInput(next.input, next.model), reuseDraft: {
          id: next.id, revision: next.revision, model: next.model, input: next.input, indices: next.reuse ?? [],
        } })
        close()
      } else if (row.nodeId) {
        resume(row.nodeId)
        close()
      } else if (task) {
        if (task.planId) await planRequest(task.planId, { action: 'resume' })
        else await videoRequest('?resume=' + encodeURIComponent(task.task_id), { method: 'POST' })
        library.reload()
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) }
    finally { setBusy(false) }
  }
  return <CanvasDialog lang={lang} label={zh ? '任务中心' : 'Tasks'} variant="tasks" onClose={close}>
    <nav>{(['all', 'running', 'unknown', 'failed', 'completed'] as const).map(key =>
      <button type="button" key={key} aria-pressed={filter === key} onClick={() => { setFilter(key); setLimit(40) }}>{labels[key]} {key === 'all' ? all.length : all.filter(r => r.state === key).length}</button>)}
      <button type="button" aria-label={zh ? '刷新任务' : 'Refresh'} onClick={() => { setError(''); library.reload() }}><RefreshCw size={14}/></button>
    </nav>
    {(error || library.error) && <p role="alert">{taskMessage(error || library.error || '', zh)}</p>}
    <div className="ig-create-body">
      {!shown.length && <p>{zh ? '当前工作区暂无这类任务' : 'No matching tasks in this workspace'}</p>}
      {shown.slice(0, limit).map(row => <article key={row.id} className="ig-create-task" data-state={row.state}>
        <div className="ig-create-thumb">{row.thumb ? <img loading="lazy" src={row.thumb} alt=""/> : row.image ? <ImageIcon size={18}/> : <Clapperboard size={18}/>}</div>
        <div>
          <strong title={row.title}>{row.title}</strong>
          <small>{row.detail} {row.time > 0 && ' · ' + new Date(row.time).toLocaleString()}</small>
          {row.unknown && <div role="status">{imageJobNotice(row.unknown.reason, zh)}</div>}
          {row.error && <div role="alert">{taskMessage(row.error, zh)}
            {taskStatusCode(row.error) && <details><summary>{zh ? '错误详情' : 'Error details'}</summary>
              HTTP {taskStatusCode(row.error)}
            </details>}
          </div>}
          <div className="ig-create-actions">
            {row.nodeId && <button type="button" onClick={() => { locate(row.nodeId!); close() }}><Crosshair size={13}/>{zh ? '定位' : 'Locate'}</button>}
            {row.unknown && (abandon === row.unknown.id ? <>
              <span>{zh ? '放弃查询不会取消渠道任务，重新生成可能再次扣费。' : 'This will not cancel generation. Submitting again may cost extra.'}</span>
              <button type="button" onClick={() => setAbandon(undefined)}>{zh ? '取消' : 'Cancel'}</button>
              <button type="button" onClick={() => { checkImage(row.nodeId!, row.unknown!.id, true); setAbandon(undefined) }}>{zh ? '确认放弃' : 'Confirm'}</button>
            </> : <>
              <button type="button" onClick={() => checkImage(row.nodeId!, row.unknown!.id, false)}>{zh ? '重新查询' : 'Check again'}</button>
              <button type="button" onClick={() => setAbandon(row.unknown!.id)}>{zh ? '放弃查询' : 'Stop checking'}</button>
            </>)}
            {!row.unknown && row.state !== 'running' && <button type="button" disabled={busy} onClick={() => {
              if (row.image) image(row.image)
              if (row.video) video(row.video)
              close()
            }}>{zh ? '复用参数' : 'Reuse settings'}</button>}
            {row.resume && row.state !== 'running' && <button type="button" disabled={busy} onClick={() => void action(row)}>{zh ? '继续完成' : 'Resume'}</button>}
            {row.task?.planId && row.state !== 'running' && row.task.clips?.map(clip => clip.shotIndex && <button type="button" key={clip.id} disabled={busy}
              onClick={() => void action(row, clip.shotIndex! - 1)}>{zh ? '重做第 ' + clip.shotIndex + ' 镜' : 'Redo shot ' + clip.shotIndex}</button>)}
            {row.task?.planId && row.state === 'failed' && !row.resume && !!row.task.clips?.length && row.task.clips.length < (row.task.shot_count ?? 0) &&
              <button type="button" disabled={busy} onClick={() => void action(row, -1)}>{zh ? '只补未完成片段' : 'Retry missing shots'}</button>}
          </div>
        </div>
        <span>{labels[row.state]}{row.state === 'running' && (row.task?.shot_count ? ' ' + (row.task.finished_shots ?? 0) + '/' + row.task.shot_count : row.progress !== undefined ? ' ' + row.progress + '%' : '')}</span>
      </article>)}
      {shown.length > limit && <button type="button" onClick={() => setLimit(limit + 40)}>{zh ? '加载更多' : 'Load more'}</button>}
    </div>
  </CanvasDialog>
}
