import type { Context } from '@deepseek-ai/cordis'
import { randomUUID } from 'node:crypto'
import { joinMp4 } from './video-remux.js'
import type { VideoAsset } from './shared.js'
import { MAX_VIDEO_BYTES } from './video-api.js'
import { readVideoForZip, saveVideoBytes, storeVideo, type StoredVideo } from './video-store.js'
import type { VideoTask } from './video-tools.js'

interface Plan { title: string; index: number; count: number }

export function shotPlan({ film_title, shot_index, shot_count }: {
  film_title?: string; shot_index?: number; shot_count?: number
}): Plan | undefined {
  if (film_title === undefined && shot_index === undefined && shot_count === undefined) return
  const title = film_title?.trim()
  if (!title || title.length > 150 || !shot_count || !Number.isInteger(shot_count) || shot_count < 2 || shot_count > 32
    || !shot_index || !Number.isInteger(shot_index) || shot_index < 1 || shot_index > shot_count) {
    throw new Error('A film requires film_title (1–150 characters), shot_count (2–32) and shot_index (1 to shot_count).')
  }
  return { title, index: shot_index, count: shot_count }
}

export class VideoFilm {
  readonly id = randomUUID()
  readonly shots = new Map<number, VideoTask>()
  result?: StoredVideo
  warning?: string
  private started = false

  constructor(readonly title: string, readonly count: number) {}

  add(task: VideoTask, plan: Plan) {
    if (plan.count !== this.count || plan.title !== this.title) throw new Error('Keep the same film_title and shot_count for all shots.')
    const prior = this.shots.get(plan.index)
    if (prior && prior.status !== 'failed' && prior.status !== 'timeout') return prior
    task.shot = { film: this, index: plan.index }
    this.shots.set(plan.index, task)
    return task
  }

  get clips() {
    return Array.from({ length: this.count }, (_, i) => this.shots.get(i + 1)?.asset).filter((a): a is VideoAsset => !!a)
  }

  async finish(merge: (clips: VideoAsset[]) => Promise<StoredVideo>) {
    if (this.started || this.clips.length !== this.count) return
    this.started = true
    try {
      this.result = await merge(this.clips)
    } catch (error) {
      const reason = error instanceof FilmError ? error.message
        : 'Check that every file is available and the MP4 clips have matching H.264 video and AAC audio or are all silent.'
      this.warning = 'Automatic merge failed. Original clips are available. ' + reason
    }
  }
}

class FilmError extends Error {}

export async function mergeFilm(ctx: Context, film: VideoFilm, owner: string, clips: VideoAsset[],
  signal: AbortSignal, target?: { root: string; path: string }): Promise<StoredVideo> {
  if (clips.reduce((sum, clip) => sum + clip.bytes, 0) > MAX_VIDEO_BYTES) throw new FilmError('Combined clips exceed 256 MB.')
  const start = Date.now()
  const bytes = await joinMp4(clips, id => readVideoForZip(ctx, id), signal)
  async function* chunks() { yield bytes }
  const { info, source, warning } = await saveVideoBytes(ctx, chunks(), signal, target)
  const workspaceId = clips[0]?.workspaceId
  const asset = { ...(workspaceId ? { workspaceId } : {}), id: film.id, model: clips[0]!.model, prompt: film.title,
    ...info, createdAt: Date.now(), warnings: warning ? [warning] : [] }
  const record = { owner, asset, ...source, elapsed: Math.floor((Date.now() - start) / 1000), clipIds: clips.map(clip => clip.id) }
  await storeVideo(record)
  return record
}
