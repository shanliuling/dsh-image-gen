import { createHash, randomUUID } from 'node:crypto'
import { lstat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { imageSize } from 'image-size'
import { projectScope } from './project.js'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { controlledDir, maxBytes, reference } from './files.js'
import { detectImageMediaType } from './engine.js'

type ImageInput = { data: Uint8Array; mediaType: string; name?: string }
type Ref = { attachmentId: string; mediaType: string }
const types = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
const hash = (data: Uint8Array) => 'sha256:' + createHash('sha256').update(data).digest('hex')

// Originals stay untouched. A client that cannot render an App gets a bounded
// user-facing image block, never the full high-resolution batch.
type Target = { width: number; height: number; maxBytes: number }
export async function previewImage(image: ImageInput, target: Target) {
  const { width, height } = imageSize(image.data)
  if (!width || !height || width * height > 120_000_000) return
  if (width <= target.width && height <= target.height && image.data.length <= target.maxBytes &&
    (image.mediaType === 'image/jpeg' || image.mediaType === 'image/png')) return image
  try {
    const { default: sharp } = await import('sharp')
    const pipeline = sharp(image.data, { limitInputPixels: 120_000_000, pages: 1 })
      .rotate().resize({ width: target.width, height: target.height, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
    for (const quality of [85, 60, 40]) {
      const data = await pipeline.clone().jpeg({ quality }).toBuffer()
      if (data.length <= target.maxBytes) return { data, mediaType: 'image/jpeg' }
    }
  } catch { /* Optional codec unavailable. The caller can still use the original. */ }
}

function describe({ data, mediaType, name }: ImageInput) {
  if (data.length > maxBytes || !types.includes(mediaType) || detectImageMediaType(data) !== mediaType)
    throw new Error('不支持的图片类型或文件过大。')
  const { width, height } = imageSize(data)
  if (!width || !height || width * height > 120_000_000) throw new Error('图片尺寸无效。')
  return { attachmentId: hash(data), mediaType, bytes: data.length, width, height, ...(name ? { name } : {}) }
}

export async function attachmentStore(dir: string) {
  const files = await controlledDir(dir, 'media')
  function imagePath(id: string) {
    if (!/^sha256:[0-9a-f]{64}$/.test(id)) throw new Error('Invalid image ID')
    return join(files, id.slice(7) + '.image')
  }
  async function readImage(ref: Ref) {
    const { data, mediaType } = await reference(files, imagePath(ref.attachmentId))
    const stored = describe({ data, mediaType })
    if (stored.attachmentId !== ref.attachmentId || mediaType !== ref.mediaType) throw new Error('Image changed')
    projectScope.getStore()?.selectionSources?.push(stored.attachmentId)
    return { ...stored, ref: stored, data }
  }
  return {
    imageLimits: { maxImageBytes: maxBytes, mediaTypes: types },
    async validateImage(image: ImageInput) { return describe(image) },
    async saveImage(image: ImageInput) {
      const ref = describe(image)
      const path = imagePath(ref.attachmentId)
      try { await writeFile(path, image.data, { flag: 'wx', mode: 0o600 }) }
      catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
        await readImage(ref)
      }
      return ref as ImageAttachmentRef
    },
    readImage,
    async readImageRequest(ref: Ref, target: Target) {
      const image = await readImage(ref)
      const variant = await previewImage(image, target) ?? image
      return { ...variant, variantId: hash(variant.data) }
    },
    async saveFileStream({ data, signal }: { data: AsyncIterable<Uint8Array>; signal: AbortSignal }) {
      const attachmentId = randomUUID()
      const path = join(files, attachmentId + '.mp4')
      await writeFile(path, data, { flag: 'wx', mode: 0o600, signal })
      return { attachmentId, bytes: (await lstat(path)).size, name: 'video.mp4', mediaType: 'video/mp4' }
    },
    fileHostPath(ref: { attachmentId: string }) {
      if (!/^[a-f0-9-]{36}$/.test(ref.attachmentId)) throw new Error('Invalid file ID')
      return join(files, ref.attachmentId + '.mp4')
    },
  }
}
