import type { Context } from '@deepseek-ai/cordis'
import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { copyFile, link, mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { basename, dirname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { prepareWorkspaceImageDir } from './workspace-save.js'
import { resolveDshHome } from './vault-store.js'
import type { VideoAsset } from './shared.js'

export interface StoredVideo {
  owner: string
  asset: VideoAsset
  ref: FileAttachmentRef
  elapsed: number
  savedTo?: string
}

function recordPath(id: string): string {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error('Invalid video id')
  return join(resolveDshHome(), 'image-gen', 'videos', id + '.json')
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
    // Link the staged copy, never the immutable attachment. A user-supplied
    // destination must not overwrite an existing file or follow a symlink.
    await link(staging, target)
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
  try {
    const params = new URL(req.url ?? '/', 'http://localhost').searchParams
    const record = await readVideo(params.get('id') ?? '')
    const path = record && ctx.attachments.fileHostPath(record.ref)
    if (!path || !record) return fail(404)
    const size = (await stat(path)).size
    if (size !== record.ref.bytes) return fail(404)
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
    await pipeline(createReadStream(path, { start, end }), res)
  } catch {
    if (res.headersSent) res.destroy()
    else fail(404)
  }
}
