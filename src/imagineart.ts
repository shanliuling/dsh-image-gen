/** ImagineArt image generation and editing adapter (async submit-and-poll). */
import type { ImageAttachmentRef, ImageMediaType } from '@deepseek-ai/dsh-attachment'
import { assertStrictDownloadTransport, type WithProviderTransport } from './provider-transport.js'
import { downloadPublicImage } from './public-image-download.js'
import { guardedFetch, readResponseBody } from './fetch-diagnostics.js'
import { redactSecrets } from './redact.js'
import { detectImageMediaType } from './reference-image.js'
import { IMAGINEART_ASPECT_RATIOS, imagineArtRatiosForModel } from './shared.js'

export interface ImagineArtImageOptions extends WithProviderTransport {
  apiKey: string
  baseURL: string
  model: string
  prompt: string
  aspectRatio?: string
  maxBytes: number
  strictImageDownloads?: boolean
  signal?: AbortSignal
  /** Poll cadence override; tests use 0 so a stubbed task settles immediately. */
  pollIntervalMs?: number
}

export interface ImagineArtEditOptions extends ImagineArtImageOptions {
  sourceImages: Array<{ data: Uint8Array; mediaType: ImageMediaType }>
}

export { IMAGINEART_ASPECT_RATIOS }

const MAX_PROMPT_CHARS = 2000
const DEFAULT_POLL_INTERVAL_MS = 3_000
const UPLOAD_MEDIA_TYPES: ReadonlySet<string> = new Set(['image/png', 'image/jpeg', 'image/webp'])

interface ImagineArtEnvelope {
  status?: string
  message?: string
  error?: unknown
  data?: {
    id?: string
    status?: string
    images?: Array<string | { url?: string }>
    url?: string
    upload_url?: string
    error?: unknown
    message?: string
  }
}

/**
 * The aspect_ratio a chat call should send: an explicit ratio wins, a pixel
 * `size` maps to the nearest declared ratio, and `auto`/absent omits the
 * field so the model picks the framing from the prompt.
 */
export function imagineArtAspectRatio(aspectRatio?: string, size?: string, model?: string): string | undefined {
  const declared = model === undefined ? IMAGINEART_ASPECT_RATIOS : imagineArtRatiosForModel(model)
  const ratio = aspectRatio?.trim()
  if (ratio !== undefined && ratio.length > 0 && ratio !== 'auto') {
    if (!declared.includes(ratio)) {
      throw new Error(`ImagineArt model ${model ?? 'imagineart-2.0'} does not declare aspect ratio ${ratio}; it accepts ${declared.join(', ')}.`)
    }
    return ratio
  }
  const raw = size?.trim()
  if (raw === undefined || raw.length === 0 || raw === 'auto') return undefined
  if (/^\d+:\d+$/.test(raw)) {
    if (!declared.includes(raw)) {
      throw new Error(`ImagineArt model ${model ?? 'imagineart-2.0'} does not declare aspect ratio ${raw}; it accepts ${declared.join(', ')}.`)
    }
    return raw
  }
  const match = /^(\d+)x(\d+)$/.exec(raw)
  if (match === null) return undefined
  const target = Number(match[1]) / Number(match[2])
  let nearest: string | undefined
  let nearestDistance = Number.POSITIVE_INFINITY
  for (const candidate of declared) {
    const [width, height] = candidate.split(':').map(Number)
    const distance = Math.abs(Math.log(target / (width! / height!)))
    if (distance < nearestDistance) {
      nearestDistance = distance
      nearest = candidate
    }
  }
  return nearest
}

export async function generateImagineArtImage(options: ImagineArtImageOptions): Promise<{
  data: Uint8Array
  mediaType: ImageAttachmentRef['mediaType']
}> {
  assertImagineArtModel(options.model, 'generation')
  imagineArtAspectRatio(options.aspectRatio, undefined, options.model)
  return runImagineArtTask(options, options.model, {})
}

export async function editImagineArtImage(options: ImagineArtEditOptions): Promise<{
  data: Uint8Array
  mediaType: ImageAttachmentRef['mediaType']
}> {
  // Validate everything that can fail locally before any reference bytes
  // leave the machine: prompt, strict transport, ratio, and the edit twin.
  assertPrompt(options.prompt)
  if (options.strictImageDownloads === true) assertStrictDownloadTransport(options.transport)
  imagineArtAspectRatio(options.aspectRatio, undefined, options.model)
  const model = resolveImagineArtEditModel(options.model)
  if (options.sourceImages.length === 0) throw new Error('ImagineArt image editing requires a reference image')
  if (options.sourceImages.length > 3) throw new Error(`ImagineArt image editing supports at most 3 reference images; this selection resolved ${options.sourceImages.length}. Select fewer images or choose a provider that supports more references. No images were omitted.`)
  for (const source of options.sourceImages) {
    if (!UPLOAD_MEDIA_TYPES.has(source.mediaType)) {
      throw new Error(`ImagineArt reference upload accepts PNG, JPEG, or WebP images; got ${source.mediaType}. Convert the reference first.`)
    }
  }
  const imageUrls: string[] = []
  for (const source of options.sourceImages) imageUrls.push(await uploadReferenceImage(options, source))
  return runImagineArtTask(options, model, { image_urls: imageUrls })
}

function assertImagineArtModel(model: string, operation: 'generation' | 'editing'): void {
  if (model.trim().length === 0) throw new Error('ImagineArt model is not configured; set it in Settings > Plugins > Image generation.')
  if (operation === 'generation' && model.endsWith('-edit')) {
    throw new Error(`ImagineArt model ${model} is an editing model and needs reference images; configure its generation twin (without -edit) or use edit_image.`)
  }
}

/** Generation models the public catalog pairs with an `-edit` twin. */
const IMAGINEART_EDIT_TWINS: ReadonlySet<string> = new Set([
  'imagineart-2.0',
  'gpt-image-2.0', 'gpt-image-2.5-flare', 'gpt-image-2.5-sunburst',
  'gpt-image-2.6-flare', 'gpt-image-2.6-sunburst',
  'grok-imagine-2.0',
  'nano-banana-2.0', 'nano-banana-2.1', 'nano-banana-3', 'nano-banana-pro',
  'seedream-5.5',
])

/**
 * The model an edit submits. A configured edit model is used as-is; a
 * generation model only resolves when the catalog actually lists its twin
 * (z-image-turbo and the 1.5 models have none; the partner families
 * above do), so an invented `-edit` id
 * never reaches submit.
 */
function resolveImagineArtEditModel(model: string): string {
  assertImagineArtModel(model, 'editing')
  if (model.endsWith('-edit')) return model
  if (IMAGINEART_EDIT_TWINS.has(model)) return `${model}-edit`
  throw new Error(`ImagineArt model ${model} has no edit twin in the catalog, so it cannot edit images; configure an editing model (for example imagineart-2.0-edit) or choose another provider.`)
}

function assertPrompt(prompt: string): void {
  if (prompt.length > MAX_PROMPT_CHARS) {
    throw new Error(`ImagineArt prompt is ${prompt.length} characters; the API accepts at most ${MAX_PROMPT_CHARS}. Shorten the prompt and retry.`)
  }
}

async function runImagineArtTask(
  options: ImagineArtImageOptions,
  model: string,
  extraInput: Record<string, unknown>,
): Promise<{ data: Uint8Array; mediaType: ImageAttachmentRef['mediaType'] }> {
  assertPrompt(options.prompt)
  if (options.strictImageDownloads === true) assertStrictDownloadTransport(options.transport)
  const base = options.baseURL.replace(/\/+$/, '')
  const aspectRatio = options.aspectRatio?.trim()
  const submitted = await imagineArtJson(options, 'image generation submit', `${base}/image/generate`, {
    method: 'POST',
    body: JSON.stringify({
      model,
      input: {
        prompt: options.prompt,
        ...(aspectRatio === undefined || aspectRatio.length === 0 || aspectRatio === 'auto' ? {} : { aspect_ratio: aspectRatio }),
        ...extraInput,
      },
    }),
  })
  const generationId = submitted.data?.id
  if (generationId === undefined || generationId.length === 0) {
    throw new Error('ImagineArt image generation submit returned no generation id')
  }
  const completed = await pollGeneration(options, base, generationId)
  const imageUrl = extractImageUrl(completed)
  if (imageUrl === undefined) throw new Error('ImagineArt generation completed without an image URL')
  return downloadImageBlob(imageUrl, options)
}

/** Poll the generation status until it completes, fails, or the caller aborts. */
async function pollGeneration(options: ImagineArtImageOptions, base: string, generationId: string): Promise<ImagineArtEnvelope> {
  const interval = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS
  let serverErrors = 0
  for (;;) {
    options.signal?.throwIfAborted()
    const response = await guardedFetch('ImagineArt generation status', options.signal, () => (options.transport?.fetch ?? fetch)(`${base}/generations/${encodeURIComponent(generationId)}/status`, {
      ...(options.signal ? { signal: options.signal } : {}),
      headers: { authorization: `Bearer ${options.apiKey}` },
    }), options.apiKey)
    if (response.status === 429) {
      const retryAfter = Number(response.headers.get('retry-after'))
      await response.body?.cancel().catch(() => undefined)
      await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 60_000) : interval, options.signal)
      continue
    }
    // A transient 5xx must not fail a generation the server already
    // accepted (and may still charge for); ride out a few, then surface it.
    if (response.status >= 500 && ++serverErrors <= 3) {
      await response.body?.cancel().catch(() => undefined)
      await sleep(interval, options.signal)
      continue
    }
    serverErrors = 0
    const payload = await parseEnvelope(response, options, 'generation status')
    const status = payload.data?.status?.toLowerCase()
    if (status === 'completed') return payload
    if (status === 'failed') {
      throw new Error(`ImagineArt generation failed: ${errorDetail(payload.data?.error ?? payload.data?.message ?? payload.message, options.apiKey)}`)
    }
    await sleep(interval, options.signal)
  }
}

/**
 * Upload one local reference through the assets API: create the upload, PUT
 * the raw bytes to the signed storage URL (no API key on that request), then
 * wait for processing. URL inputs take no local files, so this is the only
 * way a chat attachment reaches an edit model.
 */
async function uploadReferenceImage(
  options: ImagineArtImageOptions,
  source: { data: Uint8Array; mediaType: ImageMediaType },
): Promise<string> {
  const base = options.baseURL.replace(/\/+$/, '')
  const created = await imagineArtJson(options, 'reference upload create', `${base}/assets/files/uploads`, {
    method: 'POST',
    body: JSON.stringify({ content_type: source.mediaType, content_length: source.data.byteLength }),
  })
  const uploadId = created.data?.id
  const uploadUrl = created.data?.upload_url
  if (uploadId === undefined || uploadId.length === 0 || uploadUrl === undefined || uploadUrl.length === 0) {
    throw new Error('ImagineArt reference upload create returned no id/upload_url')
  }
  const put = await guardedFetch('ImagineArt reference upload', options.signal, () => (options.transport?.fetch ?? fetch)(uploadUrl, {
    method: 'PUT',
    ...(options.signal ? { signal: options.signal } : {}),
    headers: { 'content-type': source.mediaType },
    body: source.data as BodyInit,
  }), options.apiKey)
  if (!put.ok) {
    const errorText = redactSecrets(await readResponseBody(put, () => put.text()).catch(() => ''), options.apiKey)
    throw new Error(`ImagineArt reference upload failed (${String(put.status)}): ${errorText}`)
  }
  const interval = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS
  for (;;) {
    options.signal?.throwIfAborted()
    const response = await guardedFetch('ImagineArt reference upload status', options.signal, () => (options.transport?.fetch ?? fetch)(`${base}/assets/files/${encodeURIComponent(uploadId)}/status`, {
      ...(options.signal ? { signal: options.signal } : {}),
      headers: { authorization: `Bearer ${options.apiKey}` },
    }), options.apiKey)
    // The status can briefly answer 500 while the asset is still processing.
    if (response.status >= 500) {
      await sleep(Math.min(interval, 2_000), options.signal)
      continue
    }
    const payload = await parseEnvelope(response, options, 'reference upload status')
    const status = payload.data?.status?.toLowerCase()
    if (status === 'finished') return `https://asset.imagine.art/processed/${uploadId}`
    if (status === 'error') throw new Error('ImagineArt could not process the reference image')
    await sleep(Math.min(interval, 2_000), options.signal)
  }
}

/** One authenticated JSON call against the ImagineArt API, envelope unwrapped. */
async function imagineArtJson(
  options: ImagineArtImageOptions,
  label: string,
  url: string,
  init: { method: string; body: string },
): Promise<ImagineArtEnvelope> {
  const response = await guardedFetch(`ImagineArt ${label}`, options.signal, () => (options.transport?.fetch ?? fetch)(url, {
    method: init.method,
    ...(options.signal ? { signal: options.signal } : {}),
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${options.apiKey}`,
    },
    body: init.body,
  }), options.apiKey)
  return parseEnvelope(response, options, label)
}

async function parseEnvelope(response: Response, options: ImagineArtImageOptions, label: string): Promise<ImagineArtEnvelope> {
  const text = await readResponseBody(response, () => response.text())
  let payload: ImagineArtEnvelope | undefined
  try {
    payload = JSON.parse(text) as ImagineArtEnvelope
  } catch {
    payload = undefined
  }
  if (!response.ok || payload === undefined || payload.data === undefined) {
    const detail = payload === undefined ? text : errorDetail(payload.message ?? payload.error, options.apiKey)
    throw new Error(`ImagineArt ${label} failed (${String(response.status)}): ${redactSecrets(detail, options.apiKey)}`)
  }
  return payload
}

function errorDetail(error: unknown, apiKey: string): string {
  if (typeof error === 'string' && error.length > 0) return redactSecrets(error, apiKey)
  if (typeof error === 'object' && error !== null) {
    const record = error as Record<string, unknown>
    const message = record.message ?? record.code
    if (typeof message === 'string' && message.length > 0) return redactSecrets(message, apiKey)
  }
  return 'no detail given'
}

function extractImageUrl(payload: ImagineArtEnvelope): string | undefined {
  for (const item of payload.data?.images ?? []) {
    const url = typeof item === 'string' ? item : item.url
    if (url !== undefined && url.length > 0) return url
  }
  const fallback = payload.data?.url
  return fallback !== undefined && fallback.length > 0 ? fallback : undefined
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = (): void => {
      clearTimeout(timer)
      reject(signal?.reason instanceof Error ? signal.reason : new Error('ImagineArt request aborted'))
    }
    if (signal?.aborted) {
      onAbort()
      return
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * Read a download body without buffering past the cap first: a response
 * with no Content-Length and a body far above maxBytes must not be fully
 * allocated before the limit is checked.
 */
async function readCappedBody(response: Response, maxBytes: number): Promise<ArrayBuffer> {
  const declared = Number(response.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel().catch(() => undefined)
    throw new Error(`ImagineArt generated image (${String(declared)} bytes) exceeds the ${String(maxBytes)} byte limit`)
  }
  if (!response.body) {
    const buffer = await readResponseBody(response, () => response.arrayBuffer())
    if (buffer.byteLength > maxBytes) {
      throw new Error(`ImagineArt generated image (${String(buffer.byteLength)} bytes) exceeds the ${String(maxBytes)} byte limit`)
    }
    return buffer
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await readResponseBody(response, () => reader.read())
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined)
      throw new Error(`ImagineArt generated image exceeds the ${String(maxBytes)} byte limit`)
    }
    chunks.push(value)
  }
  const data = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    data.set(chunk, offset)
    offset += chunk.byteLength
  }
  return data.buffer
}

async function downloadImageBlob(
  imageUrl: string,
  options: ImagineArtImageOptions,
): Promise<{ data: Uint8Array; mediaType: ImageAttachmentRef['mediaType'] }> {
  if (options.strictImageDownloads === true) {
    const { data, contentType } = await downloadPublicImage(imageUrl, options)
    const mediaType = detectImageMediaType(data) ?? imageMediaType(contentType)
    if (mediaType === undefined) throw new Error('ImagineArt image download returned an unsupported content type')
    return { data, mediaType }
  }
  const imageResponse = await guardedFetch('ImagineArt image download', options.signal, () => (options.transport?.fetch ?? fetch)(imageUrl, {
    ...(options.signal ? { signal: options.signal } : {}),
  }), options.apiKey)
  if (!imageResponse.ok) {
    await imageResponse.body?.cancel().catch(() => undefined)
    throw new Error(`Failed to fetch ImagineArt image from URL (${String(imageResponse.status)})`)
  }
  const buffer = await readCappedBody(imageResponse, options.maxBytes)
  // Sniff first: the CDN can answer a generic content-type while the bytes
  // stay PNG/WebP, and a mis-declared type fails the host attachment service.
  const data = new Uint8Array(buffer)
  const mediaType = detectImageMediaType(data) ?? imageMediaType(imageResponse.headers.get('content-type'))
  if (mediaType === undefined) {
    throw new Error(`ImagineArt image download returned an unsupported content type: ${imageResponse.headers.get('content-type') ?? 'none'}`)
  }
  return { data, mediaType }
}

function imageMediaType(value: string | null | undefined): ImageMediaType | undefined {
  const mediaType = value?.split(';', 1)[0]?.trim().toLowerCase()
  return mediaType === 'image/png' || mediaType === 'image/jpeg' || mediaType === 'image/webp' || mediaType === 'image/gif' ? mediaType : undefined
}
