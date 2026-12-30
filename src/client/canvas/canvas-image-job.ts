import { STUDIO_ROUTE, isStudioProvider, type StudioGenerateResponse } from '../../shared.js'
import { getGalleryItems, saveGalleryItem, type GalleryItem } from '../gallery-store.js'

export function imageJobId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
}

export type UnknownResult = 'missing' | 'unreachable' | 'attachment' | 'partial'
type Result = { payload: StudioGenerateResponse; localIds?: string[] } | { unknown: UnknownResult } | { error: string }

export function imageJobNotice(reason: UnknownResult, zh: boolean) {
  if (reason === 'partial') return zh
    ? '已找回本地图片，批量结果尚未确认。请在任务中心重新查询，避免重复扣费。'
    : 'Local images found. Check the original batch again in Tasks to avoid a second charge.'
  const detail = reason === 'missing'
    ? (zh ? '未找到回执，可能已过期或服务已重启。' : 'Receipt missing. It may have expired or the server restarted.')
    : reason === 'attachment'
      ? (zh ? '结果已返回，图片暂时无法读取。' : 'The result arrived but could not be loaded.')
      : (zh ? '暂时无法确认生成结果。' : 'Could not verify this job.')
  return detail + (zh ? '请在任务中心重新查询，避免重复扣费。' : 'Check again in Tasks to avoid a second charge.')
}

// Only an original submission can outlive its observer. Never cache an
// inconclusive lookup: a manual check must be able to reach the server again.
const submissions = new Map<string, Promise<Result | undefined>>()

export function canvasImageResult(id: string, current: () => boolean, body?: string, workspaceId?: string) {
  const key = JSON.stringify([workspaceId, id])
  const previous = submissions.get(key)
  if (previous) return previous
  if (body === undefined) return requestImage(id, current, workspaceId)
  const pending = requestImage(id, () => true, workspaceId, body)
  submissions.set(key, pending)
  void pending.then(result => {
    if (!result || 'unknown' in result || ('localIds' in result && result.localIds)) submissions.delete(key)
    else setTimeout(() => submissions.delete(key), 60 * 60 * 1000)
  })
  return pending
}

type Receipt = Extract<Result, { payload: StudioGenerateResponse }>
type GalleryContext = Pick<GalleryItem, 'workspaceId' | 'prompt' | 'provider' | 'channel' | 'model'
  | 'aspectRatio' | 'imageSize' | 'resolution' | 'generationQuality' | 'watermark'>

/** Store durable attachment references even if the initiating canvas closed during generation. */
export async function storeImageReceipt(id: string, { payload, localIds }: Receipt, context: GalleryContext) {
  const baseTs = payload.createdAt ?? Date.now()
  const validItems = (payload.items?.length ? payload.items : [payload]).filter(item => item.attachment)
  const entries = await Promise.all(validItems.map(async (item, idx) => {
    const galleryId = localIds?.[idx] ?? `canvas-${id}-${idx}`
    const createdAt = baseTs + idx
    if (!localIds) {
      await saveGalleryItem({
        ...context, id: galleryId, createdAt, attachment: item.attachment,
        seed: item.seed, original: item.original, output: item.output,
      })
    }
    return { attachment: item.attachment, galleryId, createdAt, seed: item.seed }
  }))
  return { baseTs, validItems, entries }
}

/** Only a server receipt can confirm fewer successes than the requested upper bound. */
export function unverifiedLocalBatch(id: string, localIds: string[] | undefined, count: number) {
  return !!localIds && (localIds.length < count || localIds.some((key, i) => key !== `canvas-${id}-${i}`))
}

// Gallery writes finish independently. Even index zero says nothing about
// how many images actually succeeded. Use local copies only as a last resort.
async function localResult(id: string, workspaceId: string | undefined, unknown: UnknownResult): Promise<Result> {
  const prefix = `canvas-${id}-`
  const items = (await getGalleryItems())
    .filter(item => item.workspaceId === workspaceId && item.id.startsWith(prefix)
      && /^(0|[1-9]\d*)$/.test(item.id.slice(prefix.length)))
    .sort((a, b) => Number(a.id.slice(prefix.length)) - Number(b.id.slice(prefix.length)))
  const first = items[0]
  if (!first || !isStudioProvider(first.provider)) return { unknown }
  const results = items.map(item => ({
    attachment: item.attachment, output: item.output ?? '', seed: item.seed, original: item.original,
  }))
  return { localIds: items.map(item => item.id), payload: {
    ...results[0]!, items: results, provider: first.provider, model: first.model,
    prompt: first.prompt, createdAt: first.createdAt, elapsedMs: 0,
  } }
}

/** POST at most once. GET errors describe the lookup, not the generation. */
async function requestImage(id: string, current: () => boolean, workspaceId?: string, body?: string): Promise<Result | undefined> {
  const headers = { 'x-canvas-job': id }
  let misses = 0
  while (current()) {
    let unknown: UnknownResult = 'unreachable'
    try {
      const response = await fetch(STUDIO_ROUTE, body === undefined
        ? { headers, cache: 'no-store', signal: AbortSignal.timeout(15_000) }
        : { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body })
      const payload = await response.json() as StudioGenerateResponse & { error?: string; pending?: boolean }
      if (response.ok) {
        if (payload.error) return { error: payload.error }
        if (payload.pending) misses = 0
        else if (payload.attachment || payload.items?.length) return { payload }
        else misses++
      } else if (body !== undefined && [400, 403, 405, 413, 415, 422].includes(response.status)) {
        return { error: payload.error || `HTTP ${response.status}` }
      } else {
        if (response.status === 404) unknown = 'missing'
        misses++
      }
    } catch {
      misses++
    }
    body = undefined
    if (!current()) return
    if (misses >= 4) return localResult(id, workspaceId, unknown)
    await new Promise(resolve => setTimeout(resolve, 1500))
  }
}
