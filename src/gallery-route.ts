import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ImageMediaType } from '@deepseek-ai/dsh-attachment'
import { parseImageAttachmentRef } from './reference-image.js'
import { GALLERY_ROUTE, IMAGE_PROVIDERS, VAULT_KEY_PATTERN, type ImageProvider, type StudioWatermark } from './shared.js'
import { deleteGalleryRecords, readGalleryRecords, readGalleryTombstones, storeGalleryRecords } from './gallery-store.js'
import { json, jsonError, readBody, sameOrigin } from './studio-route.js'
import type { GalleryItem } from './client/gallery-store.js'

const MAX_BODY_BYTES = 8 * 1024 * 1024
const MAX_RECORDS = 2_000
const IMAGE_MEDIA_TYPES: readonly ImageMediaType[] = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
const WATERMARKS: readonly StudioWatermark[] = ['default', 'off', 'on']

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}

function optionalText(value: unknown, max: number): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || value.length > max) throw new Error('图库记录字段无效')
  return value
}

function optionalNumber(value: unknown): number | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('图库记录字段无效')
  return value
}

function optionalOriginal(value: unknown): GalleryItem['original'] | undefined {
  if (value === undefined) return undefined
  const input = record(value)
  if (input === undefined || typeof input.key !== 'string' || !VAULT_KEY_PATTERN.test(input.key)
    || typeof input.bytes !== 'number' || !Number.isSafeInteger(input.bytes) || input.bytes < 0
    || !IMAGE_MEDIA_TYPES.includes(input.mediaType as ImageMediaType)) throw new Error('图库原图记录无效')
  return { key: input.key, bytes: input.bytes, mediaType: input.mediaType as ImageMediaType }
}

export function parseGalleryRecord(value: unknown, maxPromptLength = 8_000): GalleryItem {
  const input = record(value)
  if (input === undefined || typeof input.id !== 'string' || input.id.length === 0 || input.id.length > 512) throw new Error('图库记录无效')
  const attachment = parseImageAttachmentRef(input.attachment)
  if (attachment === undefined) throw new Error('图库附件无效')
  if (typeof input.prompt !== 'string' || input.prompt.length > maxPromptLength
    || typeof input.provider !== 'string'
    || (input.provider !== 'import' && !(IMAGE_PROVIDERS as readonly string[]).includes(input.provider))
    || typeof input.model !== 'string' || input.model.length > 200
    || typeof input.createdAt !== 'number' || !Number.isFinite(input.createdAt)) throw new Error('图库记录无效')
  const channel = optionalText(input.channel, 200)
  const aspectRatio = optionalText(input.aspectRatio, 32)
  const imageSize = optionalText(input.imageSize, 32)
  const resolution = optionalText(input.resolution, 32)
  const generationQuality = optionalText(input.generationQuality, 100)
  const output = optionalText(input.output, 200)
  const savedTo = optionalText(input.savedTo, 2_000)
  const workspacePath = optionalText(input.workspacePath, 2_000)
  const workspaceId = optionalText(input.workspaceId, 512)
  const sessionId = optionalText(input.sessionId, 512)
  const watermark = input.watermark === undefined ? undefined : WATERMARKS.find(value => value === input.watermark)
  if (input.watermark !== undefined && watermark === undefined) throw new Error('图库记录字段无效')
  const seed = optionalNumber(input.seed)
  const original = optionalOriginal(input.original)
  const sourceAttachmentIds = input.sourceAttachmentIds === undefined
    ? undefined
    : Array.isArray(input.sourceAttachmentIds) && input.sourceAttachmentIds.every(id => typeof id === 'string' && id.length <= 512)
      ? input.sourceAttachmentIds
      : (() => { throw new Error('图库记录字段无效') })()
  const tags = input.tags === undefined
    ? undefined
    : Array.isArray(input.tags) && input.tags.every(tag => typeof tag === 'string' && tag.length <= 200)
      ? input.tags
      : (() => { throw new Error('图库记录字段无效') })()
  return {
    id: input.id,
    attachment,
    prompt: input.prompt,
    provider: input.provider as ImageProvider | 'import',
    ...(channel === undefined ? {} : { channel }),
    model: input.model,
    createdAt: input.createdAt,
    ...(aspectRatio === undefined ? {} : { aspectRatio }),
    ...(imageSize === undefined ? {} : { imageSize }),
    ...(resolution === undefined ? {} : { resolution }),
    ...(generationQuality === undefined ? {} : { generationQuality }),
    ...(watermark === undefined ? {} : { watermark }),
    ...(output === undefined ? {} : { output }),
    ...(seed === undefined ? {} : { seed }),
    ...(savedTo === undefined ? {} : { savedTo }),
    ...(input.isFavorite === undefined ? {} : { isFavorite: Boolean(input.isFavorite) }),
    ...(tags === undefined ? {} : { tags: [...tags] }),
    ...(workspacePath === undefined ? {} : { workspacePath }),
    ...(workspaceId === undefined ? {} : { workspaceId }),
    ...(sessionId === undefined ? {} : { sessionId }),
    ...(sourceAttachmentIds === undefined ? {} : { sourceAttachmentIds: [...sourceAttachmentIds] }),
    ...(original === undefined ? {} : { original }),
  }
}

function parseRequest(value: unknown, parse: (value: unknown) => GalleryItem): { records: GalleryItem[]; deletedIds: string[] } {
  const input = record(value)
  if (input === undefined) throw new Error('请求格式无效')
  const records = input.records === undefined
    ? []
    : Array.isArray(input.records) && input.records.length <= MAX_RECORDS
      ? input.records.map(item => parse(item))
      : (() => { throw new Error('图库记录数量无效') })()
  const deletedIds = input.deletedIds === undefined
    ? []
    : Array.isArray(input.deletedIds) && input.deletedIds.length <= MAX_RECORDS && input.deletedIds.every(id => typeof id === 'string' && id.length > 0 && id.length <= 512)
      ? input.deletedIds
      : (() => { throw new Error('图库删除记录无效') })()
  return { records, deletedIds }
}

export function galleryRoute(parse: (value: unknown) => GalleryItem = parseGalleryRecord): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  return async (req, res) => {
    if (!sameOrigin(req) || req.headers['sec-fetch-site'] === 'cross-site') return jsonError(res, 403, 'origin-rejected')
    if (req.method === 'GET') {
      try { return json(res, 200, { records: await readGalleryRecords(), deletedIds: await readGalleryTombstones() }) }
      catch { return jsonError(res, 500, 'gallery-unavailable') }
    }
    if (req.method !== 'POST') return jsonError(res, 405, 'method-not-allowed')
    if (!(req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json')) return jsonError(res, 415, 'json-required')
    try {
      const parsed = parseRequest(JSON.parse(await readBody(req, MAX_BODY_BYTES)), parse)
      await deleteGalleryRecords(parsed.deletedIds)
      await storeGalleryRecords(parsed.records)
      return json(res, 200, { ok: true })
    } catch (error) {
      return jsonError(res, 400, error instanceof Error ? error.message : 'invalid-request')
    }
  }
}

export { GALLERY_ROUTE }
