import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import {
  GIF_FRAME_COUNT_MAX,
  GIF_FRAME_COUNT_MIN,
  GIF_FRAME_DURATION_MS_MAX,
  GIF_FRAME_DURATION_MS_MIN,
  GIF_SHEET_MAX_EDGE,
  isStudioProvider,
  isSubscriptionProvider,
  type CloudImageProvider,
  type GifOutputRequest,
  type StudioGenerateRequest,
  type StudioWatermark,
} from '../shared.js'
import { gifFrameDurationMs, type GifInfo } from '../gif-info.js'
import { cloudCapability, CLOUD_CAPABILITIES, SUBSCRIPTION_CAPABILITIES } from '../capabilities.js'
import { officialSizeTable } from '../openai-output.js'

export interface RegeneratableImage {
  provider: string
  channel?: string | undefined
  model: string
  output?: string | undefined
}

/** Build the workbench request that reproduces a conversation image with an edited prompt. */
export function conversationRegenerateRequest(
  image: RegeneratableImage,
  prompt: string,
  remembered?: { ratio: string; quality: string; resolution?: string | undefined; generationQuality?: string | undefined; watermark?: StudioWatermark | undefined } | undefined,
  source?: ImageAttachmentRef,
): StudioGenerateRequest {
  if (!canRegenerateProvider(image.provider)) {
    throw new Error('当前图片使用的 Provider 暂不支持重新生成')
  }
  const mode = source ? { mode: 'edit' as const, references: [{ attachment: source }] } : { mode: 'generate' as const }
  // A provider can choose a different shape for "auto". Match only supported
  // ratios close to the displayed version and preserve custom channel settings.
  const capability = isSubscriptionProvider(image.provider) ? SUBSCRIPTION_CAPABILITIES[image.provider]
    : image.provider === 'openai-compat' ? undefined
    : cloudCapability(image.provider as Exclude<CloudImageProvider, 'openai-compat'>, image.model)
  const aspect = source && capability?.ratioOptions.find(({ value }) => {
    const [w, h] = value.split(':').map(Number)
    return w && h && Math.abs(source.width * h / (source.height * w) - 1) < 0.015
  })?.value
  if (isSubscriptionProvider(image.provider)) {
    const provider = image.provider
    const capability = SUBSCRIPTION_CAPABILITIES[provider]
    return {
      ...mode,
      provider,
      model: image.model,
      prompt: prompt.trim(),
      // Subscription chat results historically stored only "subscription" as
      // output. Use the channel capability defaults when no studio settings
      // were persisted. For edits, prefer the actual image aspect.
      ratio: aspect ?? remembered?.ratio ?? capability.defaultRatio,
      quality: remembered?.quality ?? capability.defaultQuality,
    }
  }
  const provider = image.provider as CloudImageProvider
  const settings = remembered ?? outputSettings(provider, image.output, image.model)
  return {
    ...mode,
    provider,
    ...(provider === 'openai-compat' && image.channel !== undefined ? { channel: image.channel } : {}),
    model: image.model,
    prompt: prompt.trim(),
    ratio: aspect ?? settings.ratio,
    quality: settings.quality,
    ...(settings.resolution === undefined ? {} : { resolution: settings.resolution }),
    ...(settings.generationQuality === undefined ? {} : { generationQuality: settings.generationQuality }),
    ...(settings.watermark === undefined ? {} : { watermark: settings.watermark }),
  }
}

/** Studio accepts GIF output only on OpenAI routes, even when a subscription can edit a GIF in chat. */
export function canRegenerateProvider(provider: string, animated = false): boolean {
  // ComfyUI results run through the workbench's workflow picker, not this prompt-only rerun.
  return animated ? provider === 'openai' || provider === 'openai-compat' : isStudioProvider(provider) && provider !== 'comfyui'
}

function outputSettings(provider: CloudImageProvider, output?: string | undefined, model = ''): { ratio: string; quality: string; resolution?: string; generationQuality?: string; watermark?: StudioWatermark } {
  const normalized = (output ?? '').trim()
  if (provider === 'google') {
    const [rawRatio, rawQuality] = normalized.split(',').map(value => value.trim())
    return {
      ratio: isRatio(rawRatio) ? rawRatio : '1:1',
      quality: rawQuality === '1K' || rawQuality === '2K' || rawQuality === '4K' ? rawQuality : '1K',
    }
  }
  if (provider === 'seedream') {
    // 1K/1.5K/2K on Seedream 5.0 pro/flash, 2K/3K/4K on the earlier models.
    return { ratio: 'auto', quality: ['1K', '1.5K', '2K', '3K', '4K'].includes(normalized) ? normalized : '2K' }
  }
  if (provider === 'openai' || provider === 'openai-compat' || provider === 'xai' || provider === 'zhipu') {
    const [size, qualityPart] = normalized.split(',').map(value => value.trim())
    const requestedQuality = qualityPart?.startsWith('quality=') ? qualityPart.slice(8) : undefined
    const resolution = provider === 'openai' ? Object.values(officialSizeTable({}, model)).flatMap(tiers => Object.entries(tiers)).find(([, pixels]) => pixels === size)?.[0] : undefined
    return { ratio: ratioFromSize(size ?? '', 'x'), quality: provider === 'openai' ? requestedQuality ?? 'auto' : 'standard',
      ...(resolution === undefined ? {} : { resolution }),
      ...(provider === 'openai-compat' && requestedQuality ? { generationQuality: requestedQuality } : {}) }
  }
  if (provider === 'dashscope' || provider === 'qwen-token-plan') {
    const pixels = normalized.replace('*', 'x')
    // 1664x928 is the historical 16:9 size and sits just outside the geometric
    // ratio tolerance, so it is named explicitly. Every other published size
    // matches its ratio directly.
    const known: Record<string, string> = { '1664x928': '16:9', '928x1664': '9:16' }
    const ratio = known[pixels] ?? ratioFromSize(pixels, 'x', ['4:5', '5:4'])
    const cap = cloudCapability(provider === 'qwen-token-plan' ? provider : 'dashscope', model)
    // Walk only the tiers this model actually offers (and largest first so a
    // wide tier that shares pixels with another wins deterministically).
    const tier = [...cap.qualityOptions].reverse().find(option => cap.sizeFor?.(ratio, option.value) === pixels)?.value
    return { ratio, quality: tier ?? '1K' }
  }
  return { ratio: ratioFromSize(normalized, '*'), quality: 'standard' }
}

function ratioFromSize(size: string, separator: 'x' | '*', extraRatios: readonly string[] = []): string {
  const dimensions = size.split(separator).map(Number)
  if (dimensions.length === 2 && dimensions.every(value => Number.isFinite(value) && value > 0)) {
    const target = dimensions[0]! / dimensions[1]!
    for (const ratio of ['1:1', '3:2', '2:3', '4:3', '3:4', ...extraRatios, '16:9', '9:16', '21:9']) {
      const [width, height] = ratio.split(':').map(Number)
      if (Math.abs(target - width! / height!) < 0.015) return ratio
    }
  }
  const sizes: Record<string, string> = separator === 'x'
    ? { '1024x1024': '1:1', '1536x1024': '3:2', '1024x1536': '2:3' }
    : { '1024*1024': '1:1', '1536*1024': '3:2', '1024*1536': '2:3', '1664*928': '16:9', '928*1664': '9:16' }
  return sizes[size] ?? '1:1'
}

function isRatio(value: string | undefined): value is string {
  return value === '1:1' || value === '3:2' || value === '2:3' || value === '4:3' || value === '3:4' || value === '16:9' || value === '9:16'
}

/**
 * Ask for a GIF again, keeping whichever of the current animation's frame
 * count, frame delay and frame size the provider contract accepts; an imported
 * GIF outside the contract on one of them falls back to the provider default
 * for that field alone.
 */
export function gifOutputRequest(info: Pick<GifInfo, 'frames' | 'delaysMs' | 'width' | 'height'> | undefined): GifOutputRequest {
  if (info === undefined) return { format: 'gif' }
  const frameDurationMs = gifFrameDurationMs(info.delaysMs)
  const frameSize = (edge: number) => edge > 0 && edge % 16 === 0 && edge <= GIF_SHEET_MAX_EDGE
  return {
    format: 'gif',
    ...(info.frames >= GIF_FRAME_COUNT_MIN && info.frames <= GIF_FRAME_COUNT_MAX ? { frameCount: info.frames } : {}),
    ...(frameDurationMs >= GIF_FRAME_DURATION_MS_MIN && frameDurationMs <= GIF_FRAME_DURATION_MS_MAX ? { frameDurationMs } : {}),
    ...(frameSize(info.width) && frameSize(info.height) ? { size: `${String(info.width)}x${String(info.height)}` } : {}),
  }
}
