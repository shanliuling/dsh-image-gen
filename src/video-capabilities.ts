import type { VideoProvider } from './shared.js'
import { customVideoProtocolCapabilities, type CustomVideoProtocol } from './custom-video-protocol.js'

/** How a model takes images besides plain text-to-video. */
export type VideoFrameSupport = 'none' | 'first' | 'first-last'

export interface VideoCapability {
  duration: { min: number; max: number; step: number }
  automaticDuration?: boolean
  frames: VideoFrameSupport
  requiresFirstFrame?: boolean
  followFrameRatio?: boolean
  /** A soft reference image sent with the prompt. It is never an exact frame. */
  reference: boolean
  /** Image media types this channel accepts for frames and references. */
  imageTypes: readonly string[]
}

interface Entry extends VideoCapability {
  provider: VideoProvider
  match: RegExp
}

const JPEG_PNG = ['image/jpeg', 'image/png'] as const
const JPEG_PNG_WEBP = ['image/jpeg', 'image/png', 'image/webp'] as const

/**
 * Declared per channel and model. A model that is absent, or reached through an
 * OpenAI-compatible relay or ComfyUI, has no image-to-video: the same model
 * name can carry a different contract there.
 */
const TABLE: readonly Entry[] = [
  { provider: 'google', match: /^(?:models\/)?gemini-omni-(?:1\.1-flash|1\.2-flash)(?:-preview)?$/,
    duration: { min: 3, max: 15, step: 1 }, frames: 'none', reference: true, imageTypes: JPEG_PNG_WEBP },
  { provider: 'seedream', match: /seedance[-_.]?2[-_.]?[56](?:[-_.]|$)/,
    duration: { min: 4, max: 30, step: 1 }, automaticDuration: true, frames: 'first-last', followFrameRatio: true, reference: false, imageTypes: JPEG_PNG_WEBP },
  { provider: 'seedream', match: /seedance[-_.]?2[-_.]?0(?:[-_.]|$)/,
    duration: { min: 4, max: 15, step: 1 }, automaticDuration: true, frames: 'first-last', reference: false, imageTypes: JPEG_PNG_WEBP },
  { provider: 'seedream', match: /seedance[-_.]?1[-_.]?5(?:[-_.]|$)/,
    duration: { min: 4, max: 12, step: 1 }, frames: 'first-last', reference: false, imageTypes: JPEG_PNG_WEBP },
  { provider: 'seedream', match: /seedance[-_.]?1[-_.]?0(?:[-_.]|$)/,
    duration: { min: 2, max: 12, step: 1 }, frames: 'first-last', reference: false, imageTypes: JPEG_PNG_WEBP },
  { provider: 'dashscope', match: /^wan3\.0-video(?:-prime)?(?:-\d{4}-\d{2}-\d{2})?$/,
    duration: { min: 2, max: 30, step: 1 }, frames: 'first-last', reference: false, imageTypes: JPEG_PNG_WEBP },
  { provider: 'dashscope', match: /^wan2\.7-i2v(?:-\d{4}-\d{2}-\d{2})?$/, requiresFirstFrame: true,
    duration: { min: 2, max: 15, step: 1 }, frames: 'first-last', reference: false, imageTypes: JPEG_PNG_WEBP },
  { provider: 'dashscope', match: /^wan2\.[67]-t2v(?:-\d{4}-\d{2}-\d{2})?$/,
    duration: { min: 2, max: 15, step: 1 }, frames: 'none', reference: false, imageTypes: JPEG_PNG_WEBP },
  { provider: 'dashscope', match: /^wan2\.5-t2v-preview$/,
    duration: { min: 5, max: 10, step: 5 }, frames: 'none', reference: false, imageTypes: JPEG_PNG_WEBP },
  { provider: 'dashscope', match: /^(?:wan2\.2-t2v-plus|wanx2\.1-t2v-(?:plus|turbo))$/,
    duration: { min: 5, max: 5, step: 1 }, frames: 'none', reference: false, imageTypes: JPEG_PNG_WEBP },
  { provider: 'kling', match: /^kling[-_.]?4[-_.]?5(?:[-_.]|$)/,
    duration: { min: 3, max: 45, step: 1 }, frames: 'first-last', reference: false, imageTypes: JPEG_PNG },
  { provider: 'kling', match: /^kling[-_.]?4[-_.]?0(?:[-_.]|$)/,
    duration: { min: 3, max: 30, step: 1 }, frames: 'first-last', reference: false, imageTypes: JPEG_PNG },
  { provider: 'kling', match: /^kling[-_.]?3(?:[-_.]|$)/,
    duration: { min: 3, max: 15, step: 1 }, frames: 'first-last', reference: false, imageTypes: JPEG_PNG },
]

export function videoCapability(provider?: VideoProvider, model = '', customProtocol?: CustomVideoProtocol): VideoCapability | undefined {
  if (provider === 'openai-compat' && customProtocol !== undefined) {
    const derived = customVideoProtocolCapabilities(customProtocol)
    if (derived !== undefined) {
      return {
        duration: { min: 1, max: 99, step: 1 },
        frames: derived.frames,
        reference: derived.reference,
        imageTypes: JPEG_PNG_WEBP,
      }
    }
  }
  const name = model.trim().toLowerCase()
  return TABLE.find(entry => entry.provider === provider && entry.match.test(name))
}

/** Explain the selected contract without applying it to explicit overrides. */
export function videoImageGuidance(capability?: VideoCapability): string {
  const instructions = []
  if (capability && capability.frames !== 'none') {
    instructions.push('For an exact first frame use first_frame_index (1 for the first distinct chat image, -1 for the latest).')
    if (capability.frames === 'first-last') instructions.push('A single clip can also take last_frame with the first frame.')
  }
  if (capability?.reference) instructions.push('Use reference with the chat attachmentId for a soft reference, never promise an exact frame or combine it with frame inputs.')
  if (!instructions.length) instructions.push(capability ? 'Text-to-video only. Omit all image inputs.' : 'Image support is unknown. Do not assume it or send images.')
  return instructions.join(' ')
}

export function supportsVideoReference(provider?: VideoProvider, model = '', customProtocol?: CustomVideoProtocol): boolean {
  return videoCapability(provider, model, customProtocol)?.reference === true
}

export function supportsVideoFrames(provider?: VideoProvider, model = '', customProtocol?: CustomVideoProtocol): boolean {
  return (videoCapability(provider, model, customProtocol)?.frames ?? 'none') !== 'none'
}

/** An advanced duration must not override the selected clip or exceed the model's range. */
export function checkVideoDuration(provider: VideoProvider, model: string, duration: unknown, seconds?: string): void {
  if (duration === undefined) return
  const capability = videoCapability(provider, model)
  if (!capability) return
  const range = capability.duration
  const n = typeof duration === 'number' || typeof duration === 'string' ? Number(duration) : NaN
  // Ark uses -1 to choose the length automatically. An explicit clip still takes precedence.
  const automatic = capability.automaticDuration && n === -1
  if (!automatic && (!Number.isInteger(n) || n < range.min || n > range.max || (n - range.min) % range.step !== 0)) {
    throw new Error('duration must be ' + range.min + '–' + range.max + ' seconds (step ' + range.step + ').')
  }
  if (seconds && (automatic || n !== Number(seconds))) throw new Error('Remove duration from advanced parameters or match the selected clip length.')
}

export interface FrameSelection {
  first?: boolean
  last?: boolean
  reference?: boolean
  /** At least one shot carries its own first frame. */
  shotFrames?: boolean
  shotCount?: number
}

/** Why this combination of images cannot be sent, or undefined when it can. */
export function frameProblem(provider: VideoProvider | undefined, model: string, selection: FrameSelection, customProtocol?: CustomVideoProtocol): string | undefined {
  const capability = videoCapability(provider, model, customProtocol)
  if (selection.reference && !capability?.reference) return 'This video channel does not support reference images.'
  const framed = Boolean(selection.first || selection.last || selection.shotFrames)
  if (!framed && capability?.requiresFirstFrame) return 'This model needs a first frame. Add a starting image or choose a text-to-video model.'
  if (!framed) return undefined
  if (selection.reference) return 'A first or last frame cannot be combined with a reference image.'
  if (!capability || capability.frames === 'none') return 'This video channel does not support first or last frame images.'
  if (selection.last && capability.frames !== 'first-last') return 'This video model takes a first frame only, not a last frame.'
  if (selection.last && !selection.first) return 'A last frame needs a first frame as well.'
  if (selection.last && (selection.shotCount ?? 1) > 1) return 'A last frame needs a single clip. Give each shot its own first frame instead.'
  return undefined
}
