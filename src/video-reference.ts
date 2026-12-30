import type { Context } from '@deepseek-ai/cordis'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { parseImageAttachmentRef } from './reference-image.js'
import type { VideoProvider, VideoStudioInput } from './shared.js'
import type { VideoImage } from './video-api.js'
import type { CustomVideoProtocol } from './custom-video-protocol.js'
import { frameProblem, supportsVideoReference, videoCapability } from './video-capabilities.js'

type FrameInput = {
  reference?: VideoStudioInput['reference']
  firstFrame?: VideoStudioInput['firstFrame']
  lastFrame?: VideoStudioInput['lastFrame']
  shotFrames?: VideoStudioInput['shotFrames']
  shots?: VideoStudioInput['shots']
}

function attachment(value: unknown, label: string, provider: VideoProvider, model: string, customProtocol?: CustomVideoProtocol): ImageAttachmentRef {
  const ref = parseImageAttachmentRef(value)
  const types = videoCapability(provider, model, customProtocol)?.imageTypes ?? []
  if (!ref || !ref.attachmentId.trim() || ref.attachmentId.length > 256 || ref.bytes <= 0 || !types.includes(ref.mediaType)) {
    throw new Error(`Invalid video ${label} image`)
  }
  return ref
}

/** Canonicalize host references before saving. Never accept a file path, URL or inline image. */
export function videoReference(value: unknown, provider: VideoProvider, model: string, customProtocol?: CustomVideoProtocol) {
  if (!supportsVideoReference(provider, model, customProtocol)) throw new Error('This video channel does not support reference images')
  return attachment(value, 'reference', provider, model, customProtocol)
}

/** Canonicalize every image of one request, or throw before anything is sent. */
export function checkVideoFrames(input: FrameInput, provider: VideoProvider, model: string, customProtocol?: CustomVideoProtocol): void {
  const slots = input.shotFrames
  if (slots !== undefined && (!Array.isArray(slots) || !input.shots || slots.length !== input.shots.length)) {
    throw new Error('Provide exactly one first frame slot per shot')
  }
  const problem = frameProblem(provider, model, {
    first: input.firstFrame !== undefined, last: input.lastFrame !== undefined, reference: input.reference !== undefined,
    shotFrames: slots?.some(slot => slot != null) ?? false, shotCount: input.shots?.length ?? 1,
  }, customProtocol)
  if (problem) throw new Error(problem)
  if (input.reference !== undefined) input.reference = videoReference(input.reference, provider, model, customProtocol)
  if (input.firstFrame !== undefined) input.firstFrame = attachment(input.firstFrame, 'first frame', provider, model, customProtocol)
  if (input.lastFrame !== undefined) input.lastFrame = attachment(input.lastFrame, 'last frame', provider, model, customProtocol)
  if (slots) input.shotFrames = slots.map(slot => slot == null ? null : attachment(slot, 'first frame', provider, model, customProtocol))
}

async function readImage(ctx: Context, ref: ImageAttachmentRef, label: string): Promise<VideoImage> {
  const limit = ctx.attachments.imageLimits.maxImageBytes
  if (ref.bytes > limit) throw new Error(`Video ${label} image too large`)
  const stored = await ctx.attachments.readImage(ref, AbortSignal.timeout(15000))
  if (stored.ref.attachmentId !== ref.attachmentId || stored.ref.mediaType !== ref.mediaType
    || stored.data.byteLength !== ref.bytes || stored.data.byteLength > limit) throw new Error(`Video ${label} image changed`)
  return { mediaType: stored.ref.mediaType, data: Buffer.from(stored.data).toString('base64') }
}

/** Resolve once before scheduling any billable requests, including multi-shot jobs. */
export async function readVideoReference(ctx: Context, value: unknown, provider: VideoProvider, model: string, customProtocol?: CustomVideoProtocol) {
  return readImage(ctx, videoReference(value, provider, model, customProtocol), 'reference')
}

export interface VideoImages {
  reference?: VideoImage
  firstFrame?: VideoImage
  lastFrame?: VideoImage
  /** Parallel to `shots`. A shot without its own frame uses the shared first frame. */
  shotFrames: (VideoImage | undefined)[]
}

/** Read every image of one request, so no billable request starts before all of them are in hand. */
export async function readVideoFrames(ctx: Context, input: FrameInput, provider: VideoProvider, model: string, customProtocol?: CustomVideoProtocol): Promise<VideoImages> {
  checkVideoFrames(input, provider, model, customProtocol)
  const cache = new Map<string, Promise<VideoImage>>()
  const read = (ref: ImageAttachmentRef | null | undefined, label: string) => {
    if (!ref) return undefined
    const known = cache.get(ref.attachmentId)
    if (known) return known
    const pending = readImage(ctx, ref, label)
    cache.set(ref.attachmentId, pending)
    return pending
  }
  const [reference, firstFrame, lastFrame] = await Promise.all([
    read(input.reference, 'reference'), read(input.firstFrame, 'first frame'), read(input.lastFrame, 'last frame'),
  ])
  const shotFrames = await Promise.all((input.shotFrames ?? []).map(slot => read(slot, 'first frame')))
  return {
    ...(reference ? { reference } : {}), ...(firstFrame ? { firstFrame } : {}), ...(lastFrame ? { lastFrame } : {}),
    shotFrames,
  }
}
