/** Restricted HTTP surface for the public inspiration snapshot and its images. */
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, stat, unlink, utimes, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { resolveDshHome } from './dsh-home.js'
import {
  BUNDLED_INSPIRATION_CATALOG,
  HANDDRAW_SOURCE_ID,
  HANDDRAW_SOURCE_VERSION,
  INSPIRATION_SOURCE_ID,
  INSPIRATION_SOURCE_IMAGE_MIRROR,
  INSPIRATION_SOURCE_VERSION,
  MAX_INSPIRATION_CASES,
  findInspirationCase,
  parseInspirationSnapshot,
  publicInspirationCatalog,
  type ResolvedInspirationCatalog,
  type ResolvedSource,
} from './inspiration.js'
import {
  CHARACTER_REFERENCE_SOURCE_VERSION,
  characterReferenceImageCandidates,
  publicCharacterReferenceCatalog,
  type CharacterReferenceImageVariant,
  type CharacterReferenceKind,
} from './character-reference.js'

const MAX_INDEX_BYTES = 3 * 1024 * 1024
const MAX_IMAGE_BYTES = 12 * 1024 * 1024
/** 默认磁盘缓存上限 512MB，足够容纳灵感库与角色参考库缩略图工作集 */
const DEFAULT_CACHE_MAX_BYTES = 512 * 1024 * 1024
/** 单域名连续网络/超时失败达到该阈值后触发短时熔断 */
const DEFAULT_HOST_FAILURE_THRESHOLD = 3
/** 域名熔断冷却时间，避免不可达域名持续占满浏览器同源并发连接 */
const DEFAULT_HOST_FAILURE_TTL_MS = 60_000
/** 单次上游图片拉取超时 */
const DEFAULT_UPSTREAM_TIMEOUT_MS = 12_000
/** 命中缓存时回写 mtime 的节流间隔，兼顾重启后 LRU 顺序与读取性能 */
const UTIME_TOUCH_INTERVAL_MS = 60_000
const REMOTE_API = 'https://api.github.com/repos/freestylefly/awesome-gpt-image-2/commits/main'
const REMOTE_RAW = 'https://raw.githubusercontent.com/freestylefly/awesome-gpt-image-2'

export interface InspirationRouteDeps {
  fetch?: typeof fetch
  /** Resolve the transport for each request so settings changes take effect without a restart. */
  getFetch?: () => typeof fetch
  /** Maximum total disk cache size in bytes (default: 512 MiB). */
  cacheMaxBytes?: number
  /** Consecutive network/timeout failures before temporarily skipping a host (default: 3). */
  hostFailureThreshold?: number
  /** How long a tripped host is skipped before allowing a probe request (default: 60_000 ms). */
  hostFailureTtlMs?: number
  /** Per-request upstream fetch timeout (default: 12_000 ms). */
  upstreamTimeoutMs?: number
  /** Clock hook for deterministic circuit-breaker tests (default: Date.now). */
  now?: () => number
}

interface HostFailureState {
  consecutiveFailures: number
  openUntil: number
}

/**
 * The browser can request only catalog metadata or a `(sourceId, caseId)` pair.
 * It cannot provide a URL, filename, host or image path to proxy.
 */
export function createInspirationRoute(deps: InspirationRouteDeps = {}) {
  const getRequest = () => deps.getFetch?.() ?? deps.fetch ?? fetch
  const now = deps.now ?? Date.now
  const hostFailureThreshold = deps.hostFailureThreshold ?? DEFAULT_HOST_FAILURE_THRESHOLD
  const hostFailureTtlMs = deps.hostFailureTtlMs ?? DEFAULT_HOST_FAILURE_TTL_MS
  const upstreamTimeoutMs = deps.upstreamTimeoutMs ?? DEFAULT_UPSTREAM_TIMEOUT_MS
  const cache = createDiskImageCache(deps.cacheMaxBytes ?? DEFAULT_CACHE_MAX_BYTES, now)
  const hostFailures = new Map<string, HostFailureState>()
  let diskCacheEpoch = 0
  let activeCatalog = BUNDLED_INSPIRATION_CATALOG
  let triedRefreshForUnknownCase = false

  return async function serveInspiration(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!sameOrigin(req)) return jsonError(res, 403, 'origin-rejected')
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)
    if (req.method === 'GET' && url.pathname === '/catalog') {
      return json(res, 200, publicInspirationCatalog(activeCatalog))
    }
    if (req.method === 'GET' && url.pathname === '/character/catalog') {
      return json(res, 200, publicCharacterReferenceCatalog())
    }
    if (req.method === 'POST' && url.pathname === '/refresh') {
      try {
        const refreshed = await fetchSnapshot(getRequest())
        // 刷新目录时重置熔断记录，方便用户切代理后立即重试
        hostFailures.clear()
        // Only the awesome-gpt-image-2 source is refreshable at runtime; the
        // handraw-style source is pinned to the bundled snapshot.
        const handdraw = BUNDLED_INSPIRATION_CATALOG.sources.find(source => source.id === HANDDRAW_SOURCE_ID)
        activeCatalog = { schemaVersion: 1, sources: [...refreshed.sources, ...(handdraw !== undefined ? [handdraw] : [])] }
        return json(res, 200, publicInspirationCatalog(activeCatalog))
      } catch (error) {
        return jsonError(res, 502, message(error, 'refresh-failed'))
      }
    }
    if (req.method === 'POST' && url.pathname === '/cache/clear') {
      diskCacheEpoch += 1
      hostFailures.clear()
      await cache.clear()
      return json(res, 200, { ok: true })
    }
    const characterMatch = /^\/character\/(portrait|costume|pose)\/([a-zA-Z0-9_-]{1,120})\/(thumbnail|original|depth-thumbnail|depth-original)$/u.exec(url.pathname)
    if (req.method === 'GET' && characterMatch !== null) {
      const [, rawKind, id, rawVariant] = characterMatch
      const kind = rawKind as CharacterReferenceKind | undefined
      const variant = rawVariant as CharacterReferenceImageVariant | undefined
      if (kind === undefined || id === undefined || variant === undefined) return jsonError(res, 404, 'character-reference-not-found')
      const urls = characterReferenceImageCandidates(kind, id, variant)
      if (urls.length === 0) return jsonError(res, 404, 'character-reference-not-found')
      const result = await serveRemoteImage(req, res, getRequest(), `character_${CHARACTER_REFERENCE_SOURCE_VERSION}_${kind}_${id}_${variant}`, urls)
      if (result.served) return
      return jsonError(res, 502, result.failure === undefined ? 'source-image-unavailable' : `source-image-unavailable: ${result.failure}`)
    }
    const match = /^\/image\/([a-z0-9-]{1,80})\/([a-zA-Z0-9_-]{1,120})$/u.exec(url.pathname)
    if (req.method !== 'GET' || match === null) return jsonError(res, 404, 'not-found')
    const [, sourceId, caseId] = match
    if (sourceId === undefined || caseId === undefined || ![INSPIRATION_SOURCE_ID, HANDDRAW_SOURCE_ID].includes(sourceId)) return jsonError(res, 404, 'source-not-found')
    let item = findInspirationCase(activeCatalog, sourceId, caseId)
    // A browser can retain a manually refreshed catalog across a plugin restart.
    // Resolve one unknown case against the fixed upstream source, then keep the
    // result in this process. Do not retry arbitrary misses indefinitely.
    if (item === undefined && sourceId === INSPIRATION_SOURCE_ID && !triedRefreshForUnknownCase) {
      triedRefreshForUnknownCase = true
      try {
        activeCatalog = await fetchSnapshot(getRequest())
        item = findInspirationCase(activeCatalog, sourceId, caseId)
      } catch { /* best effort */ }
    }
    if (item === undefined) return jsonError(res, 404, 'case-not-found')
    const cacheKey = `${sourceId}_${caseId}`
    const source = activeCatalog.sources.find(candidate => candidate.id === sourceId)
    const result = await serveRemoteImage(req, res, getRequest(), cacheKey, imageUrls(source, item.imagePath))
    if (result.served) return
    jsonError(res, 502, result.failure === undefined ? 'source-image-unavailable' : `source-image-unavailable: ${result.failure}`)
  }

  async function serveRemoteImage(
    req: IncomingMessage,
    res: ServerResponse,
    request: typeof fetch,
    cacheKey: string,
    urls: readonly string[],
  ): Promise<{ served: true } | { served: false; failure?: string }> {
    const cached = await cache.read(cacheKey)
    if (cached !== undefined) {
      sendImage(req, res, 200, cached.data, cached.type)
      return { served: true }
    }
    const requestEpoch = diskCacheEpoch
    let lastFailure: string | undefined
    for (const imageUrl of urls) {
      const host = extractHost(imageUrl)
      const failureState = host === undefined ? undefined : hostFailures.get(host)
      if (failureState !== undefined && now() < failureState.openUntil) {
        lastFailure = `${host}: skipped after repeated connection failures`
        continue
      }
      try {
        const upstream = await request(imageUrl, {
          signal: AbortSignal.timeout(upstreamTimeoutMs),
          redirect: 'error',
          headers: { accept: 'image/avif,image/webp,image/png,image/jpeg' },
        })
        // 只要拿到 HTTP 响应即证明该域名可达，404/503 等单资源状态码不计入域名熔断
        if (host !== undefined) hostFailures.delete(host)
        if (!upstream.ok) continue
        const type = upstream.headers.get('content-type')?.toLowerCase().split(';')[0] ?? ''
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(type)) continue
        const declaredBytes = Number(upstream.headers.get('content-length') ?? '0')
        if (Number.isFinite(declaredBytes) && declaredBytes > MAX_IMAGE_BYTES) continue
        const body = await readLimitedStream(upstream, MAX_IMAGE_BYTES)
        if (body === null || body.byteLength === 0) continue
        if (requestEpoch === diskCacheEpoch) cache.write(cacheKey, type, body)
        sendImage(req, res, 200, body, type)
        return { served: true }
      } catch (error) {
        lastFailure = upstreamFailure(error, imageUrl)
        if (host !== undefined) {
          const nextCount = (hostFailures.get(host)?.consecutiveFailures ?? 0) + 1
          hostFailures.set(host, {
            consecutiveFailures: nextCount,
            openUntil: nextCount >= hostFailureThreshold ? now() + hostFailureTtlMs : 0,
          })
        }
      }
    }
    return { served: false, ...(lastFailure === undefined ? {} : { failure: lastFailure }) }
  }
}

function extractHost(rawUrl: string): string | undefined {
  try {
    return new URL(rawUrl).host
  } catch {
    return undefined
  }
}

/**
 * 发送图片字节。缓存策略是 ETag 协商而非长 max-age：同一 URL 的图片内容
 * 会随包更新（风格瓦片重裁、上游重拉），浏览器必须每次带 If-None-Match
 * 回源确认，未变化时以 304 复用本地副本。
 */
function sendImage(req: IncomingMessage, res: ServerResponse, status: number, data: Uint8Array, type: string): void {
  const etag = `"${createHash('sha1').update(data).digest('hex').slice(0, 16)}"`
  const headers: Record<string, string> = {
    etag,
    'cache-control': 'private, no-cache',
    'x-content-type-options': 'nosniff',
  }
  if (status === 200) {
    headers['content-type'] = type
    headers['content-length'] = String(data.byteLength)
  }
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers)
    res.end()
    return
  }
  res.writeHead(status, headers)
  res.end(data)
}

/**
 * 边下边读的流式防爆读取器：累计超过 maxBytes 立刻 cancel reader 并返回 null。
 * 防御 chunked 传输缺失 content-length 时的内存尖峰。
 */
async function readLimitedStream(upstream: Response, maxBytes: number): Promise<Uint8Array | null> {
  const stream = upstream.body
  if (!stream) {
    try {
      const buffer = await upstream.arrayBuffer()
      return buffer.byteLength <= maxBytes ? new Uint8Array(buffer) : null
    } catch {
      return null
    }
  }
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let totalBytes = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        totalBytes += value.byteLength
        if (totalBytes > maxBytes) {
          await reader.cancel('exceeded-max-bytes')
          return null
        }
        chunks.push(value)
      }
    }
  } catch {
    return null
  }
  const result = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    result.set(chunk, offset)
    offset += chunk.byteLength
  }
  return result
}

async function fetchSnapshot(request: typeof fetch): Promise<ResolvedInspirationCatalog> {
  const commitResponse = await requestUpstream(request, REMOTE_API, { cache: 'no-store', signal: AbortSignal.timeout(10_000), headers: { accept: 'application/vnd.github+json' } })
  if (!commitResponse.ok) throw new Error(`素材源不可用 (${String(commitResponse.status)})`)
  const commit = await commitResponse.json() as { sha?: unknown; commit?: { author?: { date?: unknown } } }
  const sha = typeof commit.sha === 'string' && /^[a-f0-9]{40}$/i.test(commit.sha) ? commit.sha : undefined
  if (sha === undefined) throw new Error('素材源版本无效')
  const rawUrl = `${REMOTE_RAW}/${sha}/data/cases.json`
  const response = await requestUpstream(request, rawUrl, { cache: 'no-store', signal: AbortSignal.timeout(15_000), redirect: 'error' })
  if (!response.ok) throw new Error(`素材索引不可用 (${String(response.status)})`)
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_INDEX_BYTES) throw new Error('素材索引体积无效')
  const catalog = parseInspirationSnapshot(JSON.parse(new TextDecoder().decode(bytes)), sha)
  if (catalog.sources[0]?.cases.length === 0 || catalog.sources[0]!.cases.length > MAX_INSPIRATION_CASES) {
    throw new Error('素材索引校验失败')
  }
  // The upstream repository does not publish a manifest yet. Keep the digest
  // with the versioned catalog so a later manifest can verify it before publish.
  catalog.sources[0]!.integritySha256 = createHash('sha256').update(bytes).digest('hex')
  const updatedAt = commit.commit?.author?.date
  if (typeof updatedAt === 'string' && Number.isFinite(Date.parse(updatedAt))) catalog.sources[0]!.updatedAt = updatedAt
  return catalog
}

async function requestUpstream(request: typeof fetch, url: string, init: RequestInit): Promise<Response> {
  try {
    return await request(url, init)
  } catch (error) {
    throw new Error(upstreamFailure(error, url), { cause: error })
  }
}

function upstreamFailure(error: unknown, url: string): string {
  let host = url
  try { host = new URL(url).host } catch { /* keep the safe input */ }
  const code = typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' ? error.code : undefined
  const detail = error instanceof Error && error.message.trim() ? error.message.trim() : 'request failed'
  return `${host}${code === undefined ? '' : ` (${code})`}: ${detail.slice(0, 160)}`
}

function imageUrls(source: ResolvedSource | undefined, imagePath: string): string[] {
  if (source?.id === HANDDRAW_SOURCE_ID) {
    // handraw-style 静态仓库：jsDelivr CDN 优先，GitHub Raw 兜底；版本钉死在快照提交。
    return [
      `https://cdn.jsdelivr.net/gh/yang0/handraw-style@${HANDDRAW_SOURCE_VERSION}${imagePath}`,
      `https://raw.githubusercontent.com/yang0/handraw-style/${HANDDRAW_SOURCE_VERSION}${imagePath}`,
    ]
  }
  const commit = typeof source?.version === 'string' && /^[a-f0-9]{40}$/i.test(source.version)
    ? source.version
    : INSPIRATION_SOURCE_VERSION
  // 三源瀑布降级：jsDelivr 国内有网宿 CDN 节点可直连 → 苍何镜像 → GitHub Raw（需 VPN）
  // imagePath 形如 /images/case544.jpg，GitHub 仓库实际路径为 data/images/...
  return [
    `https://cdn.jsdelivr.net/gh/freestylefly/awesome-gpt-image-2@${commit}/data${imagePath}`,
    `${INSPIRATION_SOURCE_IMAGE_MIRROR}${imagePath}`,
    `https://raw.githubusercontent.com/freestylefly/awesome-gpt-image-2/${commit}/data${imagePath}`,
  ]
}

function sameOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin
  const host = req.headers.host
  return origin === undefined || host === undefined || origin === `http://${host}` || origin === `https://${host}`
}

function message(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim() ? error.message : fallback
}

function json(res: ServerResponse, status: number, value: unknown): void {
  if (res.headersSent || res.writableEnded || res.destroyed) return
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
  res.end(JSON.stringify(value))
}

function jsonError(res: ServerResponse, status: number, error: string): void {
  json(res, status, { error })
}

// ── 磁盘 LRU 缓存 (内存索引 + O(1) 淘汰 + 全异步非阻塞) ────────────
// 缓存目录跟随 DSH 用户数据目录 (~/.dsh/cache/dsh-image-gen/inspiration/)
// 首次访问时扫描一次目录并按 mtime 建好内存 LRU Map，后续读写不再全量扫描目录。

const MIME_TO_EXT: Record<string, string> = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }
const EXT_TO_MIME: Record<string, string> = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }

interface CacheEntry {
  fileName: string
  size: number
  mimeType: string
  lastUtimeMs: number
}

const activeWriteChains = new Set<Promise<void>>()

/** 等待所有路由实例当前已入队的磁盘写入与清理任务结束 */
export async function drainCacheWrites(): Promise<void> {
  while (activeWriteChains.size > 0) {
    await Promise.allSettled(Array.from(activeWriteChains))
  }
}

async function getCacheDir(): Promise<string> {
  const dir = join(resolveDshHome(), 'cache', 'dsh-image-gen', 'inspiration')
  try {
    await mkdir(dir, { recursive: true })
    return dir
  } catch {
    return ''
  }
}

function createDiskImageCache(maxBytes: number, now: () => number) {
  // JS Map 迭代顺序即 LRU 顺序：队首最久未用，队尾最近使用
  const entries = new Map<string, CacheEntry>()
  let totalBytes = 0
  let indexedDir: string | undefined
  let indexingDir: string | undefined
  let indexPromise: Promise<void> | undefined
  let writeChain: Promise<void> = Promise.resolve()

  function enqueue(task: () => Promise<void>): Promise<void> {
    let tracked: Promise<void>
    tracked = writeChain.then(task).catch(() => {}).finally(() => {
      activeWriteChains.delete(tracked)
    })
    writeChain = tracked
    activeWriteChains.add(tracked)
    return tracked
  }

  async function ensureIndex(dir: string): Promise<void> {
    if (indexedDir === dir) return
    if (indexPromise !== undefined && indexingDir === dir) {
      await indexPromise
      return
    }
    if (indexPromise !== undefined) {
      await indexPromise
      if (indexedDir === dir) return
    }
    entries.clear()
    totalBytes = 0
    indexedDir = undefined
    indexingDir = dir
    let pending: Promise<void> | undefined
    pending = (async () => {
      try {
        const names = await readdir(dir)
        const validNames = names.filter(name => /\.(jpg|png|webp)$/i.test(name))
        const scanned = await Promise.all(
          validNames.map(async name => {
            const extMatch = /\.(jpg|png|webp)$/i.exec(name)
            if (extMatch === null) return undefined
            const ext = extMatch[0].toLowerCase()
            const mimeType = EXT_TO_MIME[ext]
            if (mimeType === undefined) return undefined
            try {
              const s = await stat(join(dir, name))
              if (!s.isFile()) return undefined
              return {
                key: name.slice(0, -ext.length),
                fileName: name,
                size: s.size,
                mimeType,
                mtimeMs: s.mtimeMs,
              }
            } catch {
              return undefined
            }
          }),
        )
        scanned.sort((a, b) => (a?.mtimeMs ?? 0) - (b?.mtimeMs ?? 0))
        for (const item of scanned) {
          if (item === undefined) continue
          const existing = entries.get(item.key)
          if (existing !== undefined) {
            totalBytes = Math.max(0, totalBytes - existing.size)
            entries.delete(item.key)
          }
          entries.set(item.key, {
            fileName: item.fileName,
            size: item.size,
            mimeType: item.mimeType,
            lastUtimeMs: item.mtimeMs,
          })
          totalBytes += item.size
        }
        indexedDir = dir
      } catch {
        // 保持 indexedDir 为空，下次访问时重试
      } finally {
        if (indexPromise === pending) {
          indexPromise = undefined
          indexingDir = undefined
        }
      }
    })()
    indexPromise = pending
    await pending
  }

  async function read(key: string): Promise<{ type: string; data: Uint8Array } | undefined> {
    const dir = await getCacheDir()
    if (!dir) return undefined
    await ensureIndex(dir)
    const entry = entries.get(key)
    if (entry === undefined) return undefined
    const file = join(dir, entry.fileName)
    try {
      const data = await readFile(file)
      if (data.byteLength < 64) {
        if (entries.get(key) === entry) {
          entries.delete(key)
          totalBytes = Math.max(0, totalBytes - entry.size)
        }
        return undefined
      }
      // 仅当并发 clear 未重置该条目时提升至 MRU，避免把已删除条目写回索引
      if (entries.get(key) === entry) {
        entries.delete(key)
        entries.set(key, entry)
        const currentMs = now()
        // 节流回写 mtime：重启重建索引时保留真实 LRU 顺序，同时避免每次读都触发磁盘元数据写
        if (currentMs - entry.lastUtimeMs >= UTIME_TOUCH_INTERVAL_MS) {
          entry.lastUtimeMs = currentMs
          const ts = new Date(currentMs)
          void utimes(file, ts, ts).catch(() => {})
        }
      }
      return { type: entry.mimeType, data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength) }
    } catch {
      if (entries.get(key) === entry) {
        entries.delete(key)
        totalBytes = Math.max(0, totalBytes - entry.size)
      }
      return undefined
    }
  }

  function write(key: string, mimeType: string, data: Uint8Array): void {
    const ext = MIME_TO_EXT[mimeType]
    if (ext === undefined || data.byteLength < 64 || data.byteLength > maxBytes) return
    void enqueue(async () => {
      const dir = await getCacheDir()
      if (!dir) return
      await ensureIndex(dir)
      const fileName = `${key}${ext}`
      await writeFile(join(dir, fileName), data)
      const existing = entries.get(key)
      if (existing !== undefined) {
        totalBytes = Math.max(0, totalBytes - existing.size)
        if (existing.fileName !== fileName) {
          await unlink(join(dir, existing.fileName)).catch(() => {})
        }
        entries.delete(key)
      }
      entries.set(key, {
        fileName,
        size: data.byteLength,
        mimeType,
        lastUtimeMs: now(),
      })
      totalBytes += data.byteLength
      // O(k) 淘汰：仅从 Map 头部移除最久未访问条目，不再全量扫描目录
      for (const [oldestKey, oldest] of entries) {
        if (totalBytes <= maxBytes) break
        if (oldestKey === key) continue
        entries.delete(oldestKey)
        totalBytes = Math.max(0, totalBytes - oldest.size)
        await unlink(join(dir, oldest.fileName)).catch(() => {})
      }
    })
  }

  async function clear(): Promise<void> {
    await enqueue(async () => {
      const dir = await getCacheDir()
      if (!dir) return
      try {
        const names = await readdir(dir)
        const valid = names.filter(name => /\.(jpg|png|webp)$/i.test(name))
        await Promise.all(valid.map(name => unlink(join(dir, name)).catch(() => {})))
      } catch { /* best effort */ }
      entries.clear()
      totalBytes = 0
      indexedDir = dir
    })
  }

  return { read, write, clear }
}
