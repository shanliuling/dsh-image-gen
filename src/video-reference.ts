import type { Context } from '@deepseek-ai/cordis'
import { parseImageAttachmentRef } from './reference-image.js'
import type { VideoProvider } from './shared.js'
import { supportsVideoReference } from './video-plan.js'

/** Canonicalize host references before saving. Never accept a file path, URL or inline image. */
export function videoReference(value: unknown, provider: VideoProvider, model: string) {
  if (!supportsVideoReference(provider, model)) throw new Error('This video channel does not support reference images')
  const ref = parseImageAttachmentRef(value)
  if (!ref || !ref.attachmentId.trim() || ref.attachmentId.length > 256 || ref.bytes <= 0
    || !['image/jpeg', 'image/png', 'image/webp'].includes(ref.mediaType)) throw new Error('Invalid video reference image')
  return ref
}

/** Resolve once before scheduling any billable requests, including multi-shot jobs. */
export async function readVideoReference(ctx: Context, value: unknown, provider: VideoProvider, model: string) {
  const ref = videoReference(value, provider, model)
  const limit = ctx.attachments.imageLimits.maxImageBytes
  if (ref.bytes > limit) throw new Error('Video reference image too large')
  const stored = await ctx.attachments.readImage(ref, AbortSignal.timeout(15000))
  if (stored.ref.attachmentId !== ref.attachmentId || stored.ref.mediaType !== ref.mediaType
    || stored.data.byteLength !== ref.bytes || stored.data.byteLength > limit) throw new Error('Video reference image changed')
  return { mediaType: stored.ref.mediaType, data: Buffer.from(stored.data).toString('base64') }
}
