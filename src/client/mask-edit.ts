import type { StudioGenerateRequest, StudioProvider, StudioProviderProfile } from '../shared.js'
import { studioModelForMode } from '../shared.js'
import { PROVIDER_DEFAULT_QUALITY } from '../openai-output.js'
import { ASPECT_TOLERANCE, type MaskPlane, type RgbaImage } from './mask-composite.js'

/** Prompt sent with the red-marked erase input. */
export const ERASE_PROMPT = '图中有一块半透明红色标记。移除红色标记覆盖区域内的物体，同时去掉红色标记本身，用周围的背景自然补全这块区域。除此之外，画面里其他所有内容、构图和尺寸都保持完全不变。'

/** Maximum accepted length of one local redraw instruction. */
export const REDRAW_MAX_CHARS = 500

/** Whether an upstream error came from a channel safety or content-policy rejection. */
export function isSafetyRejection(message: string): boolean {
  return /safety system|moderation_blocked|content_policy_violation|content policy|safety_violation/i.test(message)
}

/** Build the prompt sent with one red-marked local redraw input. */
export function redrawPrompt(instruction: string): string {
  const trimmed = instruction.trim().replace(/[。.!！]$/u, '')
  return `图中有一块半透明红色标记。只修改红色标记覆盖的区域：${trimmed}。新内容的整个轮廓必须完全落在红色标记的范围以内，宁可画小一些也不要超出边界。同时去掉红色标记本身，让修改后的内容和周围自然衔接。除此之外，画面里其他所有内容、构图和尺寸都保持完全不变。`
}

/** Convert exported alpha coverage into a painted mask plane. */
export function maskFromAlpha(image: RgbaImage): MaskPlane {
  const data = new Uint8Array(image.width * image.height)
  for (let pixel = 0; pixel < data.length; pixel += 1) {
    data[pixel] = image.data[pixel * 4 + 3]!
  }
  return { width: image.width, height: image.height, data }
}

/** Paint a translucent red overlay into painted pixels and copy everything else verbatim. */
export function markImage(original: RgbaImage, mask: MaskPlane): Uint8ClampedArray {
  if (original.width !== mask.width || original.height !== mask.height) {
    throw new Error('markImage mask dimensions differ')
  }
  const overlayAlpha = 140
  const output = new Uint8ClampedArray(original.data)
  for (let pixel = 0; pixel < mask.data.length; pixel += 1) {
    if (mask.data[pixel] === 0) continue
    const index = pixel * 4
    const sourceAlpha = original.data[index + 3]!
    const outputAlpha = Math.round(overlayAlpha + sourceAlpha * (1 - overlayAlpha / 255))
    for (let channel = 0; channel < 3; channel += 1) {
      const target = channel === 0 ? 255 : 0
      output[index + channel] = Math.round((target * overlayAlpha + original.data[index + channel]! * sourceAlpha * (1 - overlayAlpha / 255)) / outputAlpha)
    }
    output[index + 3] = outputAlpha
  }
  return output
}

/** Pick a matching fixed aspect ratio; use the provider's automatic mode only when no fixed ratio matches. */
export function pickEditRatio(ratioOptions: readonly string[], width: number, height: number): string | undefined {
  let best: { ratio: string; error: number } | undefined
  for (const ratio of ratioOptions) {
    const match = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(ratio)
    if (!match) continue
    const ratioWidth = Number(match[1])
    const ratioHeight = Number(match[2])
    if (ratioWidth <= 0 || ratioHeight <= 0) continue
    const error = Math.abs((ratioWidth * height - ratioHeight * width) / (ratioHeight * width))
    if (best === undefined || error < best.error) best = { ratio, error }
  }
  if (best !== undefined && best.error <= ASPECT_TOLERANCE) return best.ratio
  return ratioOptions.includes('auto') ? 'auto' : undefined
}

/** Validation result for one masked edit request. */
export type MaskEditRequestResult = { ok: true; request: StudioGenerateRequest } | { ok: false; reason: 'editing-unsupported' | 'ratio-unsupported' }

/** Build the provider edit request for one red-marked masked edit input. */
export function buildMaskEditRequest(
  profile: StudioProviderProfile,
  form: {
    provider: StudioProvider
    channel?: string | undefined
    model: string
    quality: string
    resolution: string
    generationQuality: string
  },
  image: { width: number; height: number },
  markedPngBase64: string,
  prompt: string,
): MaskEditRequestResult {
  if (!profile.supportsEditing) return { ok: false, reason: 'editing-unsupported' }
  // A mask job always sends exactly one composited reference.
  const singleInput = profile.workflows?.filter(workflow => workflow.images === 1)
  const workflow = singleInput?.find(item => item.name === form.model) ?? singleInput?.[0]
  if (singleInput && !workflow) return { ok: false, reason: 'editing-unsupported' }
  const ratio = pickEditRatio(profile.ratioOptions.map(option => option.value), image.width, image.height)
  if (ratio === undefined) return { ok: false, reason: 'ratio-unsupported' }

  const qualityOptions = profile.provider === 'openai-compat'
    ? profile.resolutionOptions?.[ratio] ?? profile.qualityOptions
    : profile.qualityOptions
  const quality = qualityOptions.some(option => option.value === form.quality)
    ? form.quality
    : qualityOptions[0]?.value ?? form.quality

  const resolutions = profile.resolutionOptions?.[ratio] ?? []
  const resolution = resolutions.length === 0
    ? undefined
    : resolutions.some(option => option.value === form.resolution)
      ? form.resolution
      : profile.defaultResolution !== undefined && resolutions.some(option => option.value === profile.defaultResolution)
        ? profile.defaultResolution
        : resolutions[0]!.value

  const generationQuality = profile.generationQualityOptions?.some(option => option.value === form.generationQuality)
    ? form.generationQuality
    : profile.defaultGenerationQuality ?? PROVIDER_DEFAULT_QUALITY

  return {
    ok: true,
    request: {
      mode: 'edit',
      provider: form.provider,
      model: workflow?.name ?? (profile.editModel !== undefined ? studioModelForMode(profile, 'edit') : form.model),
      prompt,
      ratio,
      quality,
      ...(profile.channel === undefined ? {} : { channel: profile.channel }),
      ...(resolution === undefined ? {} : { resolution }),
      ...(form.provider === 'openai-compat' ? { generationQuality } : {}),
      references: [{ mediaType: 'image/png', data: markedPngBase64, name: 'mask-edit-marked.png' }],
    },
  }
}
