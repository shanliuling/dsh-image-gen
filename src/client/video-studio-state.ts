import { useEffect, useState } from 'react'
import { VIDEO_STUDIO_ROUTE, type VideoAsset, type VideoStudioState, type VideoStudioTask } from '../shared.js'
import { type GalleryVideo, galleryVideos, subscribeGallery, syncGalleryVideos } from './gallery-store.js'

export function running(task: VideoStudioTask): boolean {
  return ['submitting', 'processing', 'downloading'].includes(task.status)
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
    if (!enabled) return
    let active = true
    let timer: ReturnType<typeof setTimeout>
    const load = () => void galleryVideos().then(list => {
      if (active) setItems(list)
    }, () => { if (active) setError(zh ? '无法读取视频素材' : 'Could not read video library') })
    load()
    const stop = subscribeGallery(load)
    const synced = new Set<string>()
    async function check(poll = false) {
      try {
        const state = await videoRequest<Pick<VideoStudioState, 'tasks'> & Partial<VideoStudioState>>(poll ? '?poll' : '')
        if (!active) return
        if (!poll) {
          setChannels(state.channels)
          setDefaultSource(state.defaultSource)
        }
        const assets = new Map<string, VideoAsset>()
        for (const asset of state.history ?? []) assets.set(asset.id, asset)
        for (const { asset } of state.tasks) if (asset && !synced.has(asset.id)) assets.set(asset.id, asset)
        await syncGalleryVideos([...assets.values()])
        if (!active) return
        for (const id of assets.keys()) synced.add(id)
        setTasks(state.tasks)
        setError('')
        if (state.tasks.some(running)) timer = setTimeout(() => void check(true), 2500)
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
