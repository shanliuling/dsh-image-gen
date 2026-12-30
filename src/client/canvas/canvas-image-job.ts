import { STUDIO_ROUTE, isStudioProvider, type StudioGenerateResponse } from '../../shared.js'
import { getGalleryItems } from '../gallery-store.js'

export function imageJobId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
}

// Keep the pending request outside React. Returning before or after completion
// must also work when only the browser bundle has been hot-reloaded.
const submissions = new Map<string, ReturnType<typeof requestImage>>()

export function canvasImageResult(id: string, current: () => boolean, zh: boolean, body?: string) {
  const previous = submissions.get(id)
  if (previous) return previous
  if (body === undefined) return recoverImage(id, current, zh)
  const pending = requestImage(id, () => true, zh, body)
  submissions.set(id, pending)
  void pending.then(() => setTimeout(() => submissions.delete(id), 60 * 60 * 1000))
  return pending
}

async function recoverImage(id: string, current: () => boolean, zh: boolean) {
  // The original page can finish the gallery write while the canvas is closed.
  // Match only the exact job, never a prompt, a date or the latest picture.
  const items = (await getGalleryItems())
    .filter(item => item.id.startsWith(`canvas-${id}-`)).sort((a, b) => a.id.localeCompare(b.id))
  const first = items[0]
  if (first?.id === `canvas-${id}-0` && isStudioProvider(first.provider)) {
    const results = items.map(item => ({
      attachment: item.attachment, output: item.output ?? '', seed: item.seed, original: item.original,
    }))
    const payload: StudioGenerateResponse = {
      ...results[0]!, items: results, provider: first.provider, model: first.model,
      prompt: first.prompt, createdAt: first.createdAt, elapsedMs: 0,
    }
    return { payload }
  }
  return submissions.get(id) ?? requestImage(id, current, zh)
}

/** POST at most once. A remount or lost connection may only read that same receipt. */
async function requestImage(id: string, current: () => boolean, zh: boolean, body?: string) {
  const headers = { 'x-canvas-job': id }
  let retries = 0
  while (true) {
    try {
      const response = await fetch(STUDIO_ROUTE, body === undefined
        ? { headers, cache: 'no-store', signal: AbortSignal.timeout(15_000) }
        : { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body })
      const payload = await response.json() as StudioGenerateResponse & { error?: string; pending?: boolean }
      if (response.status === 404 || (response.ok && !payload.pending && !payload.attachment && !payload.error)) {
        // A remount can precede the original POST during reference preparation.
        retries++
      } else if (!response.ok || payload.error) {
        return { error: payload.error || `HTTP ${response.status}` }
      } else if (!payload.pending) {
        return { payload }
      } else {
        retries = 0
      }
    } catch {
      retries++
    }
    body = undefined
    if (!current()) return
    if (retries >= 4) return { error: zh ? '暂时无法确认生成结果，请先查看最近生成，避免重复扣费。' : 'Could not verify this job. Check recent results before generating again.' }
    await new Promise(resolve => setTimeout(resolve, 1500))
    if (!current()) return
  }
}
