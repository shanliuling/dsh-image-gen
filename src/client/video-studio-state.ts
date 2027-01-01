import { useEffect, useState } from 'react'
import { galleryHost } from './gallery-host.js'
import { VIDEO_RATIOS, VIDEO_STUDIO_ROUTE, type VideoAsset, type VideoHistoryAsset, type VideoStudioInput, type VideoStudioState, type VideoStudioTask } from '../shared.js'
import { type GalleryVideo, galleryVideos, isVideo, subscribeGallery, syncGalleryVideos } from './gallery-store.js'
import { galleryRows, getItemRatio, videoGroupId } from './gallery-format.js'
import type { PlanAction } from '../video-plans.js'
import { durationRange, inputError, type VideoPlan } from '../video-plan.js'

export function planRequest(id: string, action: PlanAction) {
  return videoRequest<VideoPlan>('?plan=' + encodeURIComponent(id), {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(action),
  })
}

export function usePlanStatus(id?: string, revision?: number) {
  // A chat card is addressed by its original ID even when the visible version changes.
  const [loaded, setLoaded] = useState<{ id: string; plan: VideoPlan }>()
  const [error, setError] = useState('')
  const [reload, refresh] = useState(0)
  useEffect(() => {
    if (!id) return
    let active = true
    let timer: ReturnType<typeof setTimeout>
    const check = async () => {
      try {
        const next = await planRequest(id, { action: 'read' })
        if (!active) return
        setLoaded(old => old?.id === id && old.plan.id === next.id
          && old.plan.revision > next.revision ? old : { id, plan: next })
        setError('')
        if (next.task && running(next.task)) timer = setTimeout(check, 2200)
      } catch (cause) {
        if (active) setError((cause as Error).message)
      }
    }
    void check()
    return () => { active = false; clearTimeout(timer) }
  }, [id, revision, reload])
  return { plan: loaded && loaded.id === id ? loaded.plan : undefined,
    error, reload: () => refresh(n => n + 1) }
}

export function running(task: VideoStudioTask): boolean {
  return ['submitting', 'processing', 'downloading'].includes(task.status)
}

/** Keep only process-persisted videos and clips referenced by a persisted film. */
export function visibleStudioVideos(items: readonly GalleryVideo[], studioIds: ReadonlySet<string>): GalleryVideo[] {
  return items.filter(item => studioIds.has(item.id)
    || (item.filmId !== undefined && studioIds.has(item.filmId))
    || (item.clipGroup !== undefined && studioIds.has(item.clipGroup)))
}

export interface StudioEntry {
  id: string
  prompt: string
  createdAt: number
  asset?: VideoHistoryAsset
  parts?: VideoAsset[]
  task?: VideoStudioTask
}

/** Reopen a finished asset with the parameters that are safe to reuse. */
export function videoInputFromAsset(asset: VideoHistoryAsset): VideoStudioInput {
  const size = VIDEO_RATIOS.find(ratio => ratio === asset.size)
    ?? VIDEO_RATIOS.find(ratio => ratio === getItemRatio(asset)) ?? '9:16'
  const provider = asset.provider ?? (asset.channel ? 'openai-compat' : undefined)
  const base = { size, ...(asset.reference ? { reference: asset.reference } : {}), ...(provider ? { provider } : {}),
    ...(provider === 'openai-compat' && asset.channel ? { channel: asset.channel } : {}) }
  if (asset.storyboard) {
    const { prompt, shots, shotSeconds } = asset.storyboard
    const input = { ...base, prompt, shots, shotSeconds }
    if (Array.isArray(shots) && Array.isArray(shotSeconds) && !inputError(input, durationRange())) return input
  }
  const seconds = asset.requestedSeconds && /^[1-9]\d?$/.test(asset.requestedSeconds) ? asset.requestedSeconds
    : Number.isFinite(asset.seconds) && asset.seconds > 0 ? String(Math.max(1, Math.round(asset.seconds))) : undefined
  return { ...base, prompt: asset.prompt, ...(seconds ? { seconds } : {}) }
}

/** A source may be shared by several cuts. Prefer the work the user opened. */
export function studioSelection(entries: StudioEntry[], selected: string, partId: string) {
  const entry = entries.find(c => c.id === selected)
    ?? entries.find(c => c.parts?.some(part => part.id === selected))
  const part = entry?.id === selected ? partId : selected
  return { entry, partIndex: entry?.parts?.findIndex(item => item.id === part) ?? -1 }
}

/** A live task can finish before the next full history sync. Keep its editable inputs. */
function taskMovie(task: VideoStudioTask, asset: VideoAsset): VideoHistoryAsset {
  return {
    ...asset,
    ...(task.reference ? { reference: task.reference } : {}),
    ...(task.clips?.length ? { clipIds: task.clips.map(clip => clip.id) } : {}),
    ...(task.shots && task.shotSeconds ? { storyboard: { prompt: task.prompt, shots: task.shots, shotSeconds: task.shotSeconds } } : {}),
  }
}

/** Keep one history slot while shots arrive and when the finished film replaces the job. */
export function studioEntries(items: GalleryVideo[], tasks: VideoStudioTask[]) {
  const entries = new Map<string, StudioEntry>()
  const library = new Map(items.map(asset => [asset.id, asset]))
  for (const task of tasks) {
    if (!entries.has(task.task_id)) entries.set(task.task_id, {
      id: task.task_id, prompt: task.prompt, createdAt: task.createdAt, task,
      ...(task.clips?.length ? { parts: task.clips.map(c => library.get(c.id) ?? c) } : {}),
      ...(task.asset ? { asset: library.get(task.asset.id) ?? taskMovie(task, task.asset) } : {}),
    })
  }
  for (const { item, clips, originals } of galleryRows(items, false).rows) {
    if (!isVideo(item)) continue
    const key = videoGroupId(item)
    const job = key && entries.get(key)
    if (job && job.task) {
      job.parts ??= clips ?? [item]
      continue
    }
    if (clips && key) {
      entries.set(key, { id: key, prompt: clips[0]!.prompt, createdAt: item.createdAt, parts: clips })
    } else {
      entries.set(item.id, { id: item.id, prompt: item.prompt, createdAt: item.createdAt, asset: item,
        ...(originals ? { parts: originals } : {}) })
    }
  }
  return [...entries.values()].sort((a, b) => b.createdAt - a.createdAt)
}

export async function videoRequest<T>(query: string, init?: RequestInit): Promise<T> {
  const response = await fetch(VIDEO_STUDIO_ROUTE + query, { ...init, signal: AbortSignal.timeout(15000) })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || response.statusText)
  return data as T
}

/** Both tabs can be opened directly, including after the submitting tab closed. */
export function useStudioVideos(zh: boolean, enabled = true) {
  const [items, setItems] = useState<GalleryVideo[]>([])
  const [tasks, setTasks] = useState<VideoStudioTask[]>([])
  const [channels, setChannels] = useState<VideoStudioState['channels']>()
  const [defaultSource, setDefaultSource] = useState<string>()
  const [error, setError] = useState('')
  const [revision, refresh] = useState(0)

  useEffect(() => {
    if (enabled) return galleryHost?.subscribeVideoHistory?.(() => refresh(n => n + 1))
  }, [enabled])

  useEffect(() => {
    if (!enabled) return
    let active = true
    let timer: ReturnType<typeof setTimeout>
    const studioIds = new Set<string>()
    let hasAuthoritativeHistory = false
    const load = () => void galleryVideos().then(list => {
      if (active) setItems(hasAuthoritativeHistory ? visibleStudioVideos(list, studioIds) : list)
    }, () => { if (active) setError(zh ? '无法读取视频素材' : 'Could not read video library') })
    load()
    const stop = subscribeGallery(load)
    async function check(poll = false) {
      try {
        const state = await videoRequest<Pick<VideoStudioState, 'tasks'> & Partial<VideoStudioState>>(poll ? '?poll' : '')
        if (!active) return
        if (!poll) {
          setChannels(state.channels)
          setDefaultSource(state.defaultSource)
        }
        const assets = new Map<string, GalleryVideo>()
        const serverHistory = [...(state.history ?? []), ...(state.gallery ?? [])]
        if (!poll) {
          studioIds.clear()
          for (const asset of serverHistory) {
            studioIds.add(asset.id)
            for (const clipId of asset.clipIds ?? []) studioIds.add(clipId)
          }
          hasAuthoritativeHistory = true
        }
        for (const asset of serverHistory) assets.set(asset.id, asset)
        for (const task of state.tasks) {
          const { asset, clips, reference } = task
          for (const clip of clips ?? []) {
            if (!studioIds.has(clip.id) && !assets.has(clip.id)) assets.set(clip.id, reference ? { ...clip, reference } : clip)
          }
          if (asset && !studioIds.has(asset.id) && !assets.has(asset.id)) assets.set(asset.id, taskMovie(task, asset))
        }
        for (const asset of assets.values()) {
          studioIds.add(asset.id)
          for (const clipId of asset.clipIds ?? []) studioIds.add(clipId)
        }
        await syncGalleryVideos([...assets.values()])
        load()
        if (!active) return
        setTasks(state.tasks)
        setError('')
        if (state.tasks.some(running)) timer = setTimeout(() => void check(true), 2500)
        else if (poll) void check()
      } catch (cause) {
        if (!active) return
        setError((zh ? '视频同步失败，正在重试。' : 'Sync failed. Retrying. ') + (cause as Error).message)
        timer = setTimeout(() => void check(poll), 6000)
      }
    }
    void check()
    return () => { active = false; stop(); clearTimeout(timer) }
  }, [zh, revision, enabled])

  return { items, tasks, channels, defaultSource, error, reload: () => refresh(n => n + 1) }
}
