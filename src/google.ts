/** Google Gemini Interactions and opt-in generateContent adapters. */
import type { ImageMediaType } from '@deepseek-ai/dsh-attachment'
import type { AspectRatio, ImageSize } from './config.js'
import { guardedFetch, readResponseBody } from './fetch-diagnostics.js'
import { assertStrictDownloadTransport, type WithProviderTransport } from './provider-transport.js'
import { downloadPublicImage } from './public-image-download.js'
import { redactSecrets } from './redact.js'
import { detectImageMediaType } from './reference-image.js'

const ERROR_LIMIT = 4096
const REQUESTED_MEDIA_TYPE = 'image/jpeg'

/** Image bytes returned before Attachment persistence. */
export interface GeneratedImage {
  data: Uint8Array
  mediaType: ImageMediaType
}

interface GoogleRequestBase extends WithProviderTransport {
  apiKey: string
  endpoint: string
  native?: boolean
  model: string
  aspectRatio: AspectRatio
  imageSize: ImageSize
  maxBytes: number
  signal: AbortSignal
  strictImageDownloads?: boolean
}

/** Send one native Google text-to-image request. */
export function generateGoogleImage(input: GoogleRequestBase & { prompt: string }): Promise<GeneratedImage> {
  return requestGoogleImage({
    ...input,
    operation: 'generation',
    interactionInput: input.prompt,
    nativeParts: [{ text: input.prompt }],
  })
}

/** Send one native Google image-editing request using already-resolved bytes. */
export function editGoogleImage(input: GoogleRequestBase & {
  prompt: string
  sourceImages: Array<{ data: Uint8Array; mediaType: ImageMediaType }>
}): Promise<GeneratedImage> {
  const interactionInput = input.native ? [] : input.sourceImages.length === 1
    ? [
        {
          type: 'image',
          mime_type: input.sourceImages[0]!.mediaType,
          data: Buffer.from(input.sourceImages[0]!.data).toString('base64'),
        },
        { type: 'text', text: input.prompt },
      ]
    : [
        ...input.sourceImages.flatMap((sourceImage, index) => [
          { type: 'text', text: `图 ${index + 1} (Image ${index + 1}):` },
          {
            type: 'image',
            mime_type: sourceImage.mediaType,
            data: Buffer.from(sourceImage.data).toString('base64'),
          },
        ]),
        { type: 'text', text: input.prompt },
      ]

  return requestGoogleImage({
    ...input,
    operation: 'editing',
    interactionInput,
    nativeParts: input.native ? [
      ...input.sourceImages.map(image => ({ inlineData: { mimeType: image.mediaType, data: Buffer.from(image.data).toString('base64') } })),
      { text: input.prompt },
    ] : [],
  })
}

/** Shared Google request, response parsing, decoding, and size enforcement. */
async function requestGoogleImage(input: GoogleRequestBase & {
  operation: 'generation' | 'editing'
  interactionInput: string | Array<Record<string, string>>
  nativeParts: Array<Record<string, unknown>>
}): Promise<GeneratedImage> {
  const label = `Google image ${input.operation}`
  const endpoint = input.native ? nativeGoogleUrl(input.endpoint, input.model).toString() : input.endpoint
  const body = input.native ? {
    contents: [{ role: 'user', parts: input.nativeParts }],
    generationConfig: {
      candidateCount: 1,
      responseModalities: ['TEXT', 'IMAGE'],
      imageConfig: { aspectRatio: input.aspectRatio, imageSize: input.imageSize },
    },
  } : {
    model: input.model,
    input: input.interactionInput,
    response_format: {
      type: 'image', mime_type: REQUESTED_MEDIA_TYPE,
      aspect_ratio: input.aspectRatio, image_size: input.imageSize,
    },
  }
  const response = await guardedFetch(`${label} request`, input.signal, () => (input.transport?.fetch ?? fetch)(endpoint, {
    method: 'POST',
    redirect: 'error',
    signal: input.signal,
    headers: { 'content-type': 'application/json', 'x-goog-api-key': input.apiKey },
    body: JSON.stringify(body),
  }), input.apiKey)
  const text = await readBoundedText(response, Math.ceil(input.maxBytes * 1.4) + ERROR_LIMIT, label)
  if (!response.ok) throw new Error(`${label} failed (${response.status}): ${redactSecrets(text, input.apiKey).slice(0, ERROR_LIMIT)}`)
  let payload: unknown
  try {
    payload = JSON.parse(text)
  } catch {
    throw new Error(`${label} returned invalid JSON`)
  }
  const image = input.native ? nativeOutputImage(payload) : outputImage(payload)
  if (image === undefined) throw new Error(`${label} returned no image: ${redactSecrets(text, input.apiKey).slice(0, ERROR_LIMIT)}`)
  const located = 'url' in image
    ? await downloadGoogleFile(input, image.url, label)
    : decodeBase64(image.data, label)
  return enforceImageLimits(located.data, located.mimeType ?? image.mime_type, input.maxBytes, label)
}

/** Apply the shared byte limit and MIME sniffing to inline and downloaded results alike. */
function enforceImageLimits(data: Uint8Array, declaredMimeType: unknown, maxBytes: number, label: string): GeneratedImage {
  // A 200 response can still carry no body (or only an empty one); without this
  // check a zero-byte payload would pass with a declared image MIME type.
  if (data.byteLength === 0) throw new Error(`${label} returned an empty image`)
  if (data.byteLength > maxBytes) throw new Error(`${label} exceeded the ${String(maxBytes)} byte image limit`)
  // Bytes are the ground truth: sniff before honoring the declared type so a
  // proxy that drops or lies about mime_type cannot fail the host attachment
  // service with IMAGE_TYPE_MISMATCH (#61).
  const mediaType = detectImageMediaType(data) ?? mediaTypeOf(declaredMimeType ?? REQUESTED_MEDIA_TYPE)
  if (mediaType === undefined) throw new Error(`${label} returned unsupported media type ${JSON.stringify(declaredMimeType)}`)
  return { data, mediaType }
}

/** What a native response can carry: inline base64 bytes, or a link to them. */
type NativeImage = { data: string; mime_type?: unknown } | { url: string; mime_type?: unknown }

/** Accept a versioned base, the existing interactions URL, or a full native URL. */
function nativeGoogleUrl(endpoint: string, model?: string): URL {
  let url: URL
  try { url = new URL(endpoint) } catch { throw new Error('Google endpoint must be an absolute URL') }
  const base = url.pathname.replace(/\/+$/, '').replace(/\/(?:interactions|models(?:\/[^/]+:generateContent)?)$/, '')
  url.pathname = `${base}/models${model === undefined ? '' : `/${encodeURIComponent(model.replace(/^models\//, ''))}:generateContent`}`
  return url
}

/** The settings probe and model picker use the same base as image requests. */
export function googleModelsEndpoint(endpoint: string, native: boolean): string {
  if (native) return nativeGoogleUrl(endpoint).toString()
  let url: URL
  try { url = new URL(endpoint) } catch { throw new Error('Google endpoint must be an absolute URL') }
  const segments = url.pathname.split('/').filter(Boolean)
  segments[segments.length - 1] = 'models'
  url.pathname = `/${segments.join('/')}`
  return url.toString()
}

function nativeOutputImage(value: unknown): NativeImage | undefined {
  const candidates = record(value)?.candidates
  if (!Array.isArray(candidates)) return undefined
  for (const candidate of candidates) {
    const parts = record(record(candidate)?.content)?.parts
    if (!Array.isArray(parts)) continue
    for (const value of parts) {
      const part = record(value)
      if (part?.thought === true) continue
      const image = record(part?.inlineData ?? part?.inline_data)
      if (typeof image?.data === 'string') return { data: image.data, mime_type: image.mimeType ?? image.mime_type }
      // Gemini's standard file reference. Relays that offload generated media
      // to object storage answer with this instead of inline base64.
      const file = record(part?.fileData ?? part?.file_data)
      const url = [file?.fileUri, file?.file_uri, file?.url, part?.url].find(candidate => typeof candidate === 'string' && candidate.trim().length > 0)
      if (typeof url === 'string') return { url: url.trim(), mime_type: file?.mimeType ?? file?.mime_type }
    }
  }
  return undefined
}

/** Fetch a native `fileData` reference; the API key only travels to the same origin as the endpoint. */
async function downloadGoogleFile(input: GoogleRequestBase, url: string, label: string): Promise<{ data: Uint8Array; mimeType: ImageMediaType | undefined }> {
  let target: URL
  try { target = new URL(url) } catch { throw new Error(`${label} returned an invalid file URI`) }
  if (target.protocol !== 'https:' && target.protocol !== 'http:') throw new Error(`${label} returned a non-HTTP file URI`)
  const sameOrigin = target.origin === endpointOrigin(input.endpoint)
  // The same public-HTTPS policy as every other provider's result download:
  // pinned DNS, no redirects, and no provider proxy behind it.
  if (input.strictImageDownloads === true) {
    assertStrictDownloadTransport(input.transport)
    const { data, contentType } = await downloadPublicImage(target.toString(), {
      maxBytes: input.maxBytes,
      signal: input.signal,
      ...(sameOrigin ? { headers: { 'x-goog-api-key': input.apiKey } } : {}),
    })
    return { data, mimeType: mediaTypeOf(contentType?.split(';')[0]?.trim()) }
  }
  const response = await guardedFetch(`${label} file request`, input.signal, () => (input.transport?.fetch ?? fetch)(target.toString(), {
    method: 'GET',
    redirect: 'error',
    signal: input.signal,
    headers: sameOrigin ? { 'x-goog-api-key': input.apiKey } : {},
  }), input.apiKey)
  if (!response.ok) {
    // An unconsumed body keeps its connection alive; release it with the error.
    if (response.body !== null) await response.body.cancel().catch(() => undefined)
    throw new Error(`${label} file request failed (${response.status})`)
  }
  const reader = response.body?.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  try {
    if (reader !== undefined) for (;;) {
      const next = await readResponseBody(response, () => reader.read())
      if (next.done) break
      bytes += next.value.byteLength
      // Object storage may not enforce maxBytes before the transfer completes.
      if (bytes > input.maxBytes) throw new Error(`${label} exceeded the ${String(input.maxBytes)} byte image limit`)
      chunks.push(next.value)
    }
  } catch (error) {
    // Releasing the lock alone leaves the transfer running; cancel it so an
    // oversized or aborted read stops at the remote instead of draining.
    if (reader !== undefined) await reader.cancel().catch(() => undefined)
    throw error
  } finally {
    reader?.releaseLock()
  }
  const joined = new Uint8Array(bytes)
  let offset = 0
  for (const chunk of chunks) {
    joined.set(chunk, offset)
    offset += chunk.byteLength
  }
  return { data: joined, mimeType: mediaTypeOf(response.headers.get('content-type')?.split(';')[0]?.trim()) }
}

/** The endpoint origin, or `undefined` when the endpoint is missing or unparsable. */
function endpointOrigin(endpoint: string | undefined): string | undefined {
  try { return endpoint === undefined ? undefined : new URL(endpoint).origin } catch { return undefined }
}

function outputImage(value: unknown): { data: string; mime_type?: unknown } | undefined {
  const interaction = record(value)
  if (interaction === undefined) return undefined
  const direct = imageContent(interaction.output_image, false)
  if (direct !== undefined) return direct
  if (!Array.isArray(interaction.steps)) return undefined
  for (const step of interaction.steps) {
    const modelOutput = record(step)
    if (modelOutput?.type !== 'model_output' || !Array.isArray(modelOutput.content)) continue
    for (const content of modelOutput.content) {
      const image = imageContent(content, true)
      if (image !== undefined) return image
    }
  }
  return undefined
}

function imageContent(value: unknown, requiresImageType: boolean): { data: string; mime_type?: unknown } | undefined {
  const image = record(value)
  if (image === undefined || (requiresImageType && image.type !== 'image') || typeof image.data !== 'string') return undefined
  return { data: image.data, mime_type: image.mime_type }
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

function mediaTypeOf(value: unknown): ImageMediaType | undefined {
  return value === 'image/png' || value === 'image/jpeg' || value === 'image/webp' || value === 'image/gif' ? value : undefined
}

function decodeBase64(data: string, label: string): { data: Uint8Array; mimeType: ImageMediaType | undefined } {
  const clean = data.replace(/\s+/g, '')
  if (clean.length === 0) throw new Error(`${label} returned invalid base64 image data`)
  const decoded = Buffer.from(clean, 'base64')
  if (decoded.length === 0) throw new Error(`${label} returned invalid base64 image data`)
  return { data: new Uint8Array(decoded), mimeType: undefined }
}

async function readBoundedText(response: Response, maxBytes: number, label: string): Promise<string> {
  if (response.body === null) return ''
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  try {
    for (;;) {
      const next = await readResponseBody(response, () => reader.read())
      if (next.done) break
      bytes += next.value.byteLength
      if (bytes > maxBytes) throw new Error(`${label} response exceeded the ${String(maxBytes)} byte limit`)
      chunks.push(next.value)
    }
  } finally {
    reader.releaseLock()
  }
  const joined = new Uint8Array(bytes)
  let offset = 0
  for (const chunk of chunks) {
    joined.set(chunk, offset)
    offset += chunk.byteLength
  }
  return new TextDecoder().decode(joined)
}
