/** DashScope Qwen Image / Wan 2.7 image generation and editing adapter. */
import type { ImageAttachmentRef, ImageMediaType } from '@deepseek-ai/dsh-attachment'
import { isDashScopeImageModel, QWEN_TOKEN_PLAN_IMAGE_MODELS } from './shared.js'
import { assertStrictDownloadTransport, type WithProviderTransport } from './provider-transport.js'
import { downloadPublicImage } from './public-image-download.js'
import { guardedFetch, readResponseBody } from './fetch-diagnostics.js'
import { redactSecrets } from './redact.js'
import { detectImageMediaType } from './reference-image.js'

export interface DashScopeImageOptions extends WithProviderTransport {
  apiKey: string
  endpoint: string
  model: string
  prompt: string
  size?: string
  watermark?: boolean
  maxBytes: number
  strictImageDownloads?: boolean
  signal?: AbortSignal
  /** Restrict the adapter to the Qwen Token Plan catalog instead of all DashScope image models. */
  tokenPlanCatalog?: boolean
}

export interface DashScopeEditOptions extends DashScopeImageOptions {
  sourceImages: Array<{ data: Uint8Array; mediaType: ImageMediaType }>
}

interface DashScopeChoiceMessageContent {
  text?: string
  image?: string
  image_url?: string
  url?: string
}

interface DashScopeResponse {
  output?: {
    choices?: Array<{ message?: { content?: DashScopeChoiceMessageContent[] } }>
  }
  message?: string
  code?: string
}

export async function generateDashScopeImage(options: DashScopeImageOptions): Promise<{
  data: Uint8Array
  mediaType: ImageAttachmentRef['mediaType']
}> {
  assertDashScopeImageModel(options.model)
  assertImageCatalogModel(options)
  const formattedSize = formatSize(options.size)
  return requestQwenImage({
    ...options,
    requestBody: {
      model: options.model,
      input: {
        messages: [{ role: 'user', content: [{ text: options.prompt }] }],
      },
      parameters: {
        ...(formattedSize === undefined ? {} : { size: formattedSize }),
        ...(options.watermark === undefined ? {} : { watermark: options.watermark }),
      },
    },
    operation: 'generation',
  })
}

export async function editDashScopeImage(options: DashScopeEditOptions): Promise<{
  data: Uint8Array
  mediaType: ImageAttachmentRef['mediaType']
}> {
  if (options.sourceImages.length > 3) throw new Error(`DashScope image editing supports at most 3 reference images; this selection resolved ${options.sourceImages.length}. Select fewer images or choose a provider that supports more references. No images were omitted.`)
  assertDashScopeImageModel(options.model)
  assertImageCatalogModel(options)
  const formattedSize = formatSize(options.size)
  return requestQwenImage({
    ...options,
    requestBody: {
      model: options.model,
      input: {
        messages: [{
          role: 'user',
          content: [
            ...options.sourceImages.map(sourceImage => ({ image: toDataUrl(sourceImage) })),
            { text: options.prompt },
          ],
        }],
      },
      parameters: {
        prompt_extend: true,
        ...(formattedSize === undefined ? {} : { size: formattedSize }),
        ...(options.watermark === undefined ? {} : { watermark: options.watermark }),
      },
    },
    operation: 'editing',
  })
}

function assertDashScopeImageModel(model: string): void {
  if (!isDashScopeImageModel(model)) {
    throw new Error(`Unsupported DashScope image model ${model}. Configure a qwen-image or wan2.7-image model.`)
  }
}

function assertImageCatalogModel(options: DashScopeImageOptions): void {
  if (options.tokenPlanCatalog === true && !QWEN_TOKEN_PLAN_IMAGE_MODELS.includes(options.model as (typeof QWEN_TOKEN_PLAN_IMAGE_MODELS)[number])) {
    throw new Error(`Unsupported Qwen Token Plan image model ${options.model}. Supported models: ${QWEN_TOKEN_PLAN_IMAGE_MODELS.join(', ')}.`)
  }
}

function formatSize(size: string | undefined): string | undefined {
  if (size === undefined || size.length === 0) return undefined
  return size.replace('x', '*')
}

function toDataUrl(image: { data: Uint8Array; mediaType: ImageMediaType }): string {
  return `data:${image.mediaType};base64,${Buffer.from(image.data).toString('base64')}`
}

async function requestQwenImage(options: DashScopeImageOptions & {
  requestBody: unknown
  operation: 'generation' | 'editing'
}): Promise<{ data: Uint8Array; mediaType: ImageAttachmentRef['mediaType'] }> {
  if (options.strictImageDownloads === true) assertStrictDownloadTransport(options.transport)
  const base = options.endpoint.replace(/\/+$/, '')
  const response = await guardedFetch(`DashScope image ${options.operation}`, options.signal, () => (options.transport?.fetch ?? fetch)(`${base}/services/aigc/multimodal-generation/generation`, {
    method: 'POST',
    ...(options.signal ? { signal: options.signal } : {}),
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${options.apiKey}`,
    },
    body: JSON.stringify(options.requestBody),
  }), options.apiKey)

  if (!response.ok) {
    const errorText = redactSecrets(await readResponseBody(response, () => response.text()), options.apiKey)
    throw new Error(`DashScope image ${options.operation} failed (${String(response.status)}): ${errorText}`)
  }

  const payload = JSON.parse(await readResponseBody(response, () => response.text())) as DashScopeResponse
  const imageUrl = extractImageUrl(payload)
  if (imageUrl === undefined) {
    throw new Error(`DashScope image ${options.operation} returned no image URL: ${redactSecrets(payload.message ?? JSON.stringify(payload), options.apiKey)}`)
  }
  if (/^data:image\/[a-zA-Z0-9.+-]+;base64,/i.test(imageUrl)) {
    const data = Uint8Array.from(Buffer.from(imageUrl.slice(imageUrl.indexOf(',') + 1), 'base64'))
    if (data.byteLength === 0) throw new Error(`DashScope image ${options.operation} returned empty image data`)
    if (data.byteLength > options.maxBytes) throw new Error(`DashScope generated image (${String(data.byteLength)} bytes) exceeds the ${String(options.maxBytes)} byte limit`)
    const mediaType = detectImageMediaType(data) ?? imageMediaType(imageUrl.slice(0, imageUrl.indexOf(';')))
    if (mediaType === undefined) throw new Error('DashScope image download returned an unsupported content type')
    return { data, mediaType }
  }
  return downloadImageBlob(imageUrl, options)
}

function extractImageUrl(response: DashScopeResponse): string | undefined {
  const contents = response.output?.choices?.[0]?.message?.content
  if (!Array.isArray(contents)) return undefined
  for (const item of contents) {
    if (item.image !== undefined && item.image.length > 0) return item.image
    if (item.image_url !== undefined && item.image_url.length > 0) return item.image_url
    if (item.url !== undefined && item.url.length > 0) return item.url
  }
  return undefined
}

async function downloadImageBlob(
  imageUrl: string,
  options: DashScopeImageOptions,
): Promise<{ data: Uint8Array; mediaType: ImageAttachmentRef['mediaType'] }> {
  if (options.strictImageDownloads === true) {
    const { data, contentType } = await downloadPublicImage(imageUrl, options)
    const mediaType = detectImageMediaType(data) ?? imageMediaType(contentType)
    if (mediaType === undefined) throw new Error('DashScope image download returned an unsupported content type')
    return { data, mediaType }
  }
  const imageResponse = await guardedFetch('DashScope image download', options.signal, () => (options.transport?.fetch ?? fetch)(imageUrl, {
    ...(options.signal ? { signal: options.signal } : {}),
  }), options.apiKey)
  if (!imageResponse.ok) {
    throw new Error(`Failed to fetch DashScope image from URL (${String(imageResponse.status)})`)
  }
  const buffer = await readResponseBody(imageResponse, () => imageResponse.arrayBuffer())
  if (buffer.byteLength > options.maxBytes) {
    throw new Error(`DashScope generated image (${String(buffer.byteLength)} bytes) exceeds the ${String(options.maxBytes)} byte limit`)
  }
  // Sniff first: the OSS CDN can answer a generic content-type (or none) while
  // the bytes stay PNG/WebP, and a mis-declared type fails the host attachment
  // service with IMAGE_TYPE_MISMATCH (#61).
  const data = new Uint8Array(buffer)
  const mediaType = detectImageMediaType(data) ?? imageMediaType(imageResponse.headers.get('content-type'))
  if (mediaType === undefined) {
    throw new Error(`DashScope image download returned an unsupported content type: ${imageResponse.headers.get('content-type') ?? 'none'}`)
  }
  return { data, mediaType }
}

function imageMediaType(value: string | null | undefined): ImageMediaType | undefined {
  const mediaType = value?.split(';', 1)[0]?.trim().toLowerCase()
  return mediaType === 'image/png' || mediaType === 'image/jpeg' || mediaType === 'image/webp' || mediaType === 'image/gif' ? mediaType : undefined
}
