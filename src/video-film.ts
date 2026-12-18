import type { Context } from '@deepseek-ai/cordis'
import { joinMp4 } from './video-remux.js'
import type { VideoAsset } from './shared.js'
import { MAX_VIDEO_BYTES } from './video-api.js'
import { readVideoForZip, saveVideoBytes, storeVideo, type StoredVideo } from './video-store.js'

class FilmError extends Error {}

/** Join finished clips in the given order into one stored MP4 that keeps their original audio. */
export async function mergeVideos(ctx: Context, film: { id: string; title: string }, owner: string, clips: VideoAsset[],
  signal: AbortSignal, target?: { root: string; path: string }): Promise<StoredVideo> {
  if (clips.reduce((sum, clip) => sum + clip.bytes, 0) > MAX_VIDEO_BYTES) throw new FilmError('Combined clips exceed 256 MB.')
  const start = Date.now()
  let bytes: Uint8Array
  try {
    bytes = await joinMp4(clips, id => readVideoForZip(ctx, id), signal)
  } catch (error) {
    signal.throwIfAborted()
    throw error instanceof FilmError ? error
      : new Error('Could not join the clips. Check that every file is available and the MP4 clips have matching H.264 video and AAC audio or are all silent.', { cause: error })
  }
  async function* chunks() { yield bytes }
  const { info, source, warning } = await saveVideoBytes(ctx, chunks(), signal, target)
  const workspaceId = clips[0]?.workspaceId
  const asset = { ...(workspaceId ? { workspaceId } : {}), id: film.id, model: clips[0]!.model, prompt: film.title,
    ...info, createdAt: Date.now(), warnings: warning ? [warning] : [] }
  const record = { owner, asset, ...source, elapsed: Math.floor((Date.now() - start) / 1000), clipIds: clips.map(clip => clip.id) }
  await storeVideo(record)
  return record
}
