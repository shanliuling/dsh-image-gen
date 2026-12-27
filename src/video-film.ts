import type { Context } from '@deepseek-ai/cordis'
import { joinMp4, type JoinMp4Options } from './video-remux.js'
import type { VideoAsset, VideoHistoryAsset } from './shared.js'
import { MAX_VIDEO_BYTES } from './video-api.js'
import { readVideoForZip, saveVideoBytes, storeVideo, type StoredVideo } from './video-store.js'

class FilmError extends Error {}

/** Join finished clips in the given order into one stored MP4 (keeping original audio unless muted). */
export async function mergeVideos(
  ctx: Context,
  film: { id: string; title: string; reference?: VideoHistoryAsset['reference']; storyboard?: VideoHistoryAsset['storyboard'] },
  owner: string,
  clips: VideoAsset[],
  signal: AbortSignal,
  target?: { root: string; path: string },
  options?: JoinMp4Options,
): Promise<StoredVideo> {
  if (clips.reduce((sum, clip) => sum + clip.bytes, 0) > MAX_VIDEO_BYTES) throw new FilmError('Combined clips exceed 256 MB.')
  const start = Date.now()
  let bytes: Uint8Array
  try {
    bytes = await joinMp4(clips, id => readVideoForZip(ctx, id), signal, options)
  } catch (error) {
    signal.throwIfAborted()
    throw error instanceof FilmError ? error
      : new Error(options?.mute === true
        ? 'Could not join the clips. Check that every file is available and the MP4 clips have matching H.264 video dimensions and codec.'
        : 'Could not join the clips. Check that every file is available and the MP4 clips have matching H.264 video and AAC audio or are all silent (try enabling Mute if clips have mismatched audio tracks).', { cause: error })
  }
  async function* chunks() { yield bytes }
  const { info, source, warning } = await saveVideoBytes(ctx, chunks(), signal, target)
  const first = clips[0]!
  const workspaceId = first.workspaceId
  const asset = { ...(workspaceId ? { workspaceId } : {}), ...(first.provider ? { provider: first.provider } : {}),
    ...(first.channel ? { channel: first.channel } : {}), ...(first.size ? { size: first.size } : {}),
    id: film.id, model: first.model, prompt: film.title,
    ...info, createdAt: Date.now(), warnings: warning ? [warning] : [] }
  const record = { owner, asset, ...source, elapsed: Math.floor((Date.now() - start) / 1000), clipIds: clips.map(clip => clip.id),
    ...(film.reference ? { reference: film.reference } : {}),
    ...(film.storyboard ? { storyboard: film.storyboard } : {}) }
  await storeVideo(record)
  return record
}
