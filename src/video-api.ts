import { guardedFetch, readResponseBody } from './fetch-diagnostics.js'
import { redactSecrets } from './redact.js'
import type { ProviderTransport } from './provider-transport.js'

export interface VideoRequest {
  prompt: string
  model: string
  size?: string
  seconds?: string
}

interface VideoStatus {
  id?: string
  status?: string
  progress?: number
  error?: string | { message?: string }
  message?: string
  warnings?: string[]
}

export const MAX_VIDEO_BYTES = 256 * 1024 * 1024

async function* chunks(response: Response, limit: number) {
  if (!response.body || Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel()
    throw new Error('Missing or oversized video API response')
  }
  let total = 0
  const reader = response.body.getReader()
  try {
    for (;;) {
      const { value, done } = await readResponseBody(response, () => reader.read())
      if (done) break
      total += value.byteLength
      if (total > limit) throw new Error('Video API response exceeds the size limit')
      yield value
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}

function message(value: VideoStatus): string {
  return (typeof value.error === 'string' ? value.error : value.error?.message) || value.message || 'No error details'
}

export function videoApi(base: string, key: string, transport?: ProviderTransport) {
  const url = new URL(base.trim())
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('Invalid video endpoint')
  url.pathname = url.pathname.replace(/\/+$/, '') + '/videos'
  const clean = (text: string) => redactSecrets(String(text), key).slice(0, 600)
  const request = async (suffix: string, signal: AbortSignal, input?: VideoRequest) => {
    const label = input ? 'Submit video' : suffix.endsWith('/content') ? 'Download video' : 'Poll video'
    const response = await guardedFetch(label, signal, () => (transport?.fetch ?? fetch)(url.href + suffix, {
      method: input ? 'POST' : 'GET',
      headers: { authorization: 'Bearer ' + key, ...(input ? { 'content-type': 'application/json' } : {}) },
      ...(input ? { body: JSON.stringify(input) } : {}),
      redirect: 'error', signal,
    }), key)
    if (!response.ok) {
      const detail = await json(response).then(message, () => response.statusText)
      throw Object.assign(new Error(`${label} HTTP ${response.status}: ${clean(detail)}`), { status: response.status })
    }
    return response
  }
  async function json(response: Response): Promise<VideoStatus> {
    const parts = []
    for await (const chunk of chunks(response, 1024 * 1024)) parts.push(chunk)
    const text = Buffer.concat(parts).toString()
    try {
      const data = JSON.parse(text) as VideoStatus
      if (data && typeof data === 'object') return data
    } catch { /* A relay can return a plain-text HTTP error. */ }
    if (!response.ok) return { error: clean(text) }
    throw new Error('Video API returned invalid JSON')
  }
  async function check(response: Response) {
    const data = await json(response)
    const status = data.status
    if (status === 'failed' || status === 'cancelled' || status === 'canceled' || data.error) throw new Error('Video generation failed: ' + clean(message(data)))
    if (!status || !['queued', 'pending', 'in_progress', 'processing', 'completed'].includes(status)) throw new Error('Unexpected video status: ' + clean(String(status)))
    const warnings = Array.isArray(data.warnings) ? data.warnings.slice(0, 10).map(clean) : []
    return { status, id: data.id, progress: data.progress, warnings }
  }
  return {
    async submit(input: VideoRequest, signal: AbortSignal) {
      const task = await check(await request('', signal, input))
      // Relay IDs may wrap an internal task_id. Only the public id is valid for /videos.
      if (!task.id || typeof task.id !== 'string' || ['.', '..'].includes(task.id)) throw new Error('Video API did not return a usable id')
      return { ...task, id: task.id }
    },
    async poll(id: string, signal: AbortSignal) {
      return check(await request('/' + encodeURIComponent(id), signal))
    },
    async download(id: string, signal: AbortSignal) {
      const response = await request('/' + encodeURIComponent(id) + '/content', signal)
      if (response.headers.get('content-type')?.includes('json')) throw new Error('Download video: ' + clean(message(await json(response))))
      return chunks(response, MAX_VIDEO_BYTES)
    },
  }
}
