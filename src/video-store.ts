import type { Context } from '@deepseek-ai/cordis'
import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { access, copyFile, link, mkdir, open, readFile, readdir, realpath, rename, unlink, writeFile, type FileHandle } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { basename, dirname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { videoInfo } from './video-mp4.js'
import { MAX_VIDEO_BYTES } from './video-api.js'
import { prepareWorkspaceImageDir } from './workspace-save.js'
import { resolveDshHome } from './dsh-home.js'
import type { VideoAsset, VideoHistoryAsset } from './shared.js'

type VideoSource =
  | { ref: FileAttachmentRef; savedTo?: string; sha256?: never }
  | { ref?: never; savedTo: string; sha256: string }

export type StoredVideo = VideoSource & {
  clipIds?: string[]
  reference?: VideoHistoryAsset['reference']
  storyboard?: VideoHistoryAsset['storyboard']
  owner: string
  asset: VideoAsset
  elapsed: number
}

function videoDir() {
  return join(resolveDshHome(), 'image-gen', 'videos')
}

function recordPath(id: string): string {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error('Invalid video id')
  return join(videoDir(), id + '.json')
}

export async function storeVideo(record: StoredVideo): Promise<void> {
  const path = recordPath(record.asset.id)
  await mkdir(dirname(path), { recursive: true })
  const staging = path + '.tmp'
  try {
    await writeFile(staging, JSON.stringify(record), { mode: 0o600 })
    await rename(staging, path)
  } finally {
    await unlink(staging).catch(() => {})
  }
}

export async function readVideo(id: string): Promise<StoredVideo | undefined> {
  if (!/^[a-f0-9-]{36}$/.test(id)) return undefined
  try {
    return JSON.parse(await readFile(recordPath(id), 'utf8')) as StoredVideo
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code !== 'ENOENT') throw cause
    return undefined
  }
}

/** Only surface workbench outputs here. Chat results are scoped to their session. */
async function readVideoHistory(owner?: string): Promise<VideoHistoryAsset[]> {
  const dir = videoDir()
  const names = await readdir(dir).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  const assets: VideoHistoryAsset[] = []
  for (const name of names) {
    if (!name.endsWith('.json')) continue
    const record = await readVideo(name.slice(0, -5)).catch(() => undefined)
    if (record && (owner === undefined || record.owner === owner) && record.asset?.id + '.json' === name) {
        assets.push({ ...record.asset, ...(record.clipIds?.length ? { clipIds: record.clipIds } : {}),
          ...(record.reference ? { reference: record.reference } : {}),
          ...(record.storyboard ? { storyboard: record.storyboard } : {}) })
    }
  }
  return assets.sort((a, b) => b.createdAt - a.createdAt)
}

export async function videoHistory(owner: string): Promise<VideoHistoryAsset[]> {
  return readVideoHistory(owner)
}

/** Gallery metadata shared by browser profiles on this DSH process. */
export async function videoGalleryHistory(): Promise<VideoHistoryAsset[]> {
  return readVideoHistory()
}

/** Spool once so an unwritable workspace never requires a second upstream download. */
export async function saveVideoBytes(
  ctx: Context, data: AsyncIterable<Uint8Array>, signal: AbortSignal,
  target?: { root: string; path: string },
) {
  const dir = videoDir()
  await mkdir(dir, { recursive: true })
  const staging = join(dir, randomUUID() + '.part')
  const digest = createHash('sha256')
  let bytes = 0
  async function* chunks() {
    for await (const chunk of data) {
      bytes += chunk.byteLength
      if (bytes > MAX_VIDEO_BYTES) throw new Error('Video exceeds size limit')
      digest.update(chunk)
      yield chunk
    }
  }
  try {
    await writeFile(staging, chunks(), { flag: 'wx', mode: 0o600, signal })
    const info = { ...await videoInfo(staging), bytes }
    let warning: string | undefined
    if (target) {
      try {
        const savedTo = await exportVideo(target.root, target.path, staging, signal)
        return { info, source: { savedTo, sha256: digest.digest('hex') } satisfies VideoSource }
      } catch {
        signal.throwIfAborted()
        warning = 'Could not save to the workspace. The video was saved in DSH attachments instead.'
      }
    }
    const ref = await ctx.attachments.saveFileStream({
      name: 'generated-video.mp4', data: createReadStream(staging, { signal }), signal,
    })
    return { info, source: { ref } satisfies VideoSource, warning }
  } finally {
    await unlink(staging).catch(() => {})
  }
}

// An editable workspace path can be replaced after generation. Verify the opened
// file and stream from that handle. Reuse verification across range requests.
const verified = new Map<string, string>()

async function openVideo(ctx: Context, record: StoredVideo): Promise<FileHandle> {
  const path = record.ref ? ctx.attachments.fileHostPath(record.ref) : record.savedTo
  const size = record.asset.bytes
  if (!path || !Number.isSafeInteger(size) || size <= 0 || size > MAX_VIDEO_BYTES) throw new Error('Video unavailable')
  if (!record.ref && (!record.sha256 || await realpath(path) !== path)) throw new Error('Video path changed')
  const file = await open(path, 'r')
  try {
    const stat = await file.stat({ bigint: true })
    if (!stat.isFile() || Number(stat.size) !== size) throw new Error('Video size changed')
    if (!record.ref) {
      const stamp = [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':')
      if (verified.get(record.sha256) !== stamp) {
        const digest = createHash('sha256')
        const buffer = Buffer.allocUnsafe(Math.min(size, 256 * 1024))
        for (let pos = 0; pos < size;) {
          const { bytesRead } = await file.read(buffer, 0, Math.min(size - pos, buffer.length), pos)
          if (!bytesRead) throw new Error('Video truncated')
          digest.update(buffer.subarray(0, bytesRead))
          pos += bytesRead
        }
        if (digest.digest('hex') !== record.sha256) throw new Error('Video content changed')
        if (verified.size >= 256) verified.clear()
        verified.set(record.sha256, stamp)
      }
    }
    return file
  } catch (error) {
    await file.close()
    throw error
  }
}

export async function readVideoForZip(ctx: Context, id: string): Promise<Buffer> {
  const record = await readVideo(id)
  if (!record) throw new Error('Video unavailable')
  const file = await openVideo(ctx, record)
  try { return await file.readFile() } finally { await file.close() }
}

export function checkVideoPath(path: string): void {
  if (!path || /^(?:[\\/]|[a-z]:)/i.test(path) || path.split(/[\\/]/).some(part => !part || part === '.' || part === '..' || /[:\0]/.test(part)) || !/\.mp4$/i.test(path)) {
    throw new Error('path must be a relative .mp4 file inside the session workspace')
  }
}

export async function exportVideo(root: string, path: string, source: string, signal: AbortSignal): Promise<string> {
  checkVideoPath(path)
  const relative = path.replaceAll('\\', '/')
  const dir = await prepareWorkspaceImageDir(root, dirname(relative))
  const target = join(dir, basename(relative))
  const staging = join(dir, '.' + randomUUID() + '.tmp')
  try {
    await copyFile(source, staging)
    signal.throwIfAborted()
    // Publish without overwriting an existing file or following a symlink.
    try {
      await link(staging, target)
    } catch (cause) {
      // Windows can report ERROR_ACCESS_DENIED/EPERM for a hard-link collision
      // where POSIX reports EEXIST. Preserve the public conflict contract.
      const code = (cause as NodeJS.ErrnoException).code
      if (code === 'EPERM' || code === 'EACCES') {
        try {
          await access(target)
          const conflict = new Error(`Target already exists: ${target}`) as NodeJS.ErrnoException
          conflict.code = 'EEXIST'
          conflict.path = target
          throw conflict
        } catch (probeError) {
          if ((probeError as NodeJS.ErrnoException).code === 'EEXIST') throw probeError
        }
      }
      throw cause
    }
    return target
  } finally {
    await unlink(staging).catch(() => {})
  }
}

export function videoRange(header: string, size: number): [number, number] | undefined {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header)
  if (!match || (!match[1] && !match[2])) return undefined
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1
  return start <= end && start < size ? [start, end] : undefined
}

/** Only plugin-issued IDs are accepted. Never take file paths or upstream URLs from the client. */
export async function serveVideo(ctx: Context, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const fail = (status: number) => { res.writeHead(status); res.end() }
  if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405)
  if (req.headers['sec-fetch-site'] === 'cross-site') return fail(403)
  let file: FileHandle | undefined
  try {
    const params = new URL(req.url ?? '/', 'http://localhost').searchParams
    const record = await readVideo(params.get('id') ?? '')
    if (!record) return fail(404)
    file = await openVideo(ctx, record)
    const size = record.asset.bytes
    const range = req.headers.range ? videoRange(req.headers.range, size) : undefined
    if (req.headers.range && !range) {
      res.setHeader('content-range', 'bytes */' + size)
      return fail(416)
    }
    const [start, end] = range ?? [0, size - 1]
    res.writeHead(range ? 206 : 200, {
      'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': end - start + 1,
      'x-content-type-options': 'nosniff', 'cache-control': 'private, no-cache',
      'cross-origin-resource-policy': 'same-origin',
      ...(range ? { 'content-range': `bytes ${start}-${end}/${size}` } : {}),
      ...(params.has('download') ? { 'content-disposition': 'attachment; filename="video-' + record.asset.id + '.mp4"' } : {}),
    })
    if (req.method === 'HEAD') { res.end(); return }
    await pipeline(file.createReadStream({ start, end }), res)
  } catch {
    if (res.headersSent) res.destroy()
    else fail(404)
  } finally {
    await file?.close()
  }
}
