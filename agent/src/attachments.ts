import { createHash, randomUUID } from 'node:crypto'
import { lstat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { imageSize } from 'image-size'
import { controlledDir, maxBytes, reference } from './files.js'
import { detectImageMediaType } from './engine.js'

type ImageInput = { data: Uint8Array; mediaType: string; name?: string }
type Ref = { attachmentId: string; mediaType: string }
const types = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
const hash = (data: Uint8Array) => 'sha256:' + createHash('sha256').update(data).digest('hex')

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
      return ref
    },
    readImage,
    async readImageRequest(ref: Ref) {
      const image = await readImage(ref)
      return { ...image, variantId: image.attachmentId }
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
