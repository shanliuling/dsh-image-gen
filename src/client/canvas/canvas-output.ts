import { studioProfileForModel, studioWatermarkCapability, studioWorkflow, STUDIO_MAX_REFERENCES,
  type StudioProviderProfile, type VideoStudioInput, type VideoStudioState } from '../../shared.js'
import { workbenchGifOutput } from '../../openai-output.js'
import { durationRange, inputError, sameShot } from '../../video-plan.js'
import { videoCapability } from '../../video-capabilities.js'
import { buildComparisonTargets } from '../multi-model-compare.js'
import type { CanvasImageSettings, CanvasVideoNodeData } from './canvas-types.js'
import type { ImageGenerationOptions, VideoDraft, imageModelChoices } from './canvas-composer.js'

export type ModelChoice = ReturnType<typeof imageModelChoices>[number]

export function imageOutput(baseProfile: StudioProviderProfile | undefined, model: string, ratio: string,
  settings: CanvasImageSettings = {}, refs: number, zh: boolean) {
  // Resolve capabilities for the selected model when the provider row publishes
  // per-model matrices (Qwen vs Wan tiers on the same Token Plan / DashScope row).
  const profile = baseProfile === undefined ? undefined : studioProfileForModel(baseProfile, model)
  const mode = refs ? 'edit' : 'generate'
  const workflow = studioWorkflow(profile, model)
  const seedEnabled = !!workflow && workflow.seed !== false
  const seed = seedEnabled && settings.seed?.trim() ? Number(settings.seed) : undefined
  const gifEnabled = !!(refs ? profile?.supportsGifEditing : profile?.supportsGif)
  const gif = gifEnabled ? settings.gif : undefined
  const output = gif && workbenchGifOutput(gif.frames, gif.duration)
  const limit = gif ? 1 : profile?.provider === 'dashscope' || profile?.provider === 'qwen-token-plan' ? 3 : STUDIO_MAX_REFERENCES
  const resolutions = profile?.resolutionOptions?.[ratio] ?? []
  const resolution = resolutions.find(o => o.value === settings.resolution)?.value
    ?? resolutions.find(o => o.value === profile?.defaultResolution)?.value ?? resolutions[0]?.value
  const generationQuality = profile?.generationQualityOptions?.find(o => o.value === settings.generationQuality)?.value
    ?? profile?.defaultGenerationQuality
  const watermark = studioWatermarkCapability(profile, mode)
  let issue = ''
  if (refs > limit) issue = zh ? '最多使用 ' + limit + ' 张参考图' : 'Maximum references: ' + limit
  else if (workflow && workflow.images !== refs) issue = zh ? '该工作流需要 ' + workflow.images + ' 张参考图' : 'Required references: ' + workflow.images
  else if (seed !== undefined && (!Number.isSafeInteger(seed) || seed < 0 || !/^\d+$/.test(settings.seed!.trim()))) {
    issue = zh ? '种子须为非负安全整数' : 'Enter a non-negative safe integer seed'
  } else if (gif && !output) issue = zh ? 'GIF 需 2–16 帧，每帧 20–2000 毫秒，步长 10' : 'Use 2–16 frames and 20–2000 ms in steps of 10'
  const request = {
    ...(profile?.provider === 'openai' && resolution ? { resolution } : {}),
    ...(profile?.provider === 'openai-compat' && generationQuality ? { generationQuality } : {}),
    ...(watermark.status === 'supported' && settings.watermark ? { watermark: settings.watermark } : {}),
    ...(output ? { output } : {}),
    ...(seed === undefined ? {} : { seed }),
  }
  return { request, issue, seedEnabled, gifEnabled, resolutions, resolution, generationQuality, watermark, single: !!gif || seed !== undefined }
}

// Normalize each model separately, including models that share the same channel.
export function compareOutput(choice: ModelChoice, base: ImageGenerationOptions, refs: number, zh: boolean) {
  const profile = { ...choice.profile, model: choice.model }
  const settings = base.imageSettings
  const [target] = buildComparisonTargets([profile], [
    profile.provider === 'comfyui' ? 'comfyui:' + choice.model : choice.target,
  ], base.ratio, base.quality ?? '', {
    resolution: settings?.resolution ?? base.quality ?? '',
    generationQuality: settings?.generationQuality ?? base.quality ?? '',
  }, refs ? 'edit' : 'generate')
  if (!target) return
  const imageSettings = {
    resolution: target.resolution, generationQuality: target.generationQuality, watermark: settings?.watermark,
  }
  const { issue } = imageOutput(profile, choice.model, target.ratio, imageSettings, refs, zh)
  const options: ImageGenerationOptions = {
    provider: profile.provider, channel: profile.channel, model: choice.model, ratio: target.ratio,
    quality: target.quality, count: 1, imageSettings, inputImages: base.inputImages,
  }
  return { options, issue }
}

type Channel = VideoStudioState['channels'][number]
export function clipInput(draft: VideoDraft, channel: Channel, prompt: string, size: string, seconds: string): VideoStudioInput {
  return {
    prompt, size, provider: channel.provider,
    ...(channel.provider === 'openai-compat' && channel.channel ? { channel: channel.channel } : {}),
    ...draft.frames,
    ...(draft.story ?? (seconds ? { seconds } : {})),
  }
}

export type FrameLinks = { firstFrame?: boolean; lastFrame?: boolean; mediaTypes?: (string | undefined)[] }

export function videoImageIssue(input: VideoStudioInput, channel: Channel, zh: boolean, links: FrameLinks) {
  const allowed = channel.capabilities?.imageTypes ?? videoCapability(channel.provider, channel.model)?.imageTypes
  const types = [input.firstFrame, input.lastFrame, input.reference, ...input.shotFrames ?? []].map(ref => ref?.mediaType)
  const unsupported = [...types, ...links.mediaTypes ?? []].find(type => type &&
    (type === 'image/gif' || (allowed?.length && !allowed.includes(type))))
  if (!unsupported) return ''
  const name = (type: string) => type === 'image/webp' ? 'WebP' : type.replace(/^image\//, '').toUpperCase()
  const formats = (allowed?.length ? allowed : ['image/png', 'image/jpeg', 'image/webp']).map(name).join(' / ')
  return zh ? `当前模型不支持 ${name(unsupported)}，请改用 ${formats}` : `Unsupported ${name(unsupported)}. Use ${formats}`
}

export function frameConflict(input: VideoStudioInput, links: FrameLinks) {
  return !!((links.firstFrame && input.firstFrame) || (links.lastFrame && input.lastFrame)
    || ((links.firstFrame || links.lastFrame) && input.reference))
}

export function videoIssue(input: VideoStudioInput, channel: Channel, zh: boolean, links: FrameLinks = {}) {
  const cap = channel.capabilities ?? videoCapability(channel.provider, channel.model)
  const first = input.firstFrame || links.firstFrame
  const last = input.lastFrame || links.lastFrame
  const frames = first || input.shotFrames?.some(Boolean)
  if (frameConflict(input, links)) return zh ? '图片与画布连线冲突，请移除重复的图片或解除连线' : 'Remove duplicate images or detach the linked frames'
  const format = videoImageIssue(input, channel, zh, links)
  if (format) return format
  if (last && (input.shots || !first || cap?.frames !== 'first-last')) {
    return zh ? '尾帧需要支持首尾帧的单镜头和一张首帧图' : 'A last frame requires one supported clip and a first frame'
  }
  if (frames && (!cap || cap.frames === 'none')) return zh ? '当前渠道不支持首帧，请更换渠道或移除图片' : 'First frames are unsupported'
  if (input.reference && (!cap?.reference || frames || last)) return zh ? '参考图需使用支持的渠道，且不能同时设置首尾帧' : 'Check reference support and remove frame inputs'
  if (input.shotFrames && input.shotFrames.length !== input.shots?.length) return zh ? '请检查分镜首帧数量' : 'Check shot frame count'
  const issue = inputError(input, durationRange(channel.provider, channel.model))
  if (issue === 'prompt') return zh ? '请填写视频提示词，最多 8000 字' : 'Enter a prompt of up to 8000 characters'
  if (issue) return zh ? '请检查分镜描述、时长和比例' : 'Check shot descriptions, timing and aspect ratio'
  return ''
}

export function reusableShots(reuse: CanvasVideoNodeData['reuseDraft'], input: VideoStudioInput, model: string) {
  return reuse && reuse.model === model ? reuse.indices.filter(i => sameShot(reuse.input, input, i)) : []
}

export function draftFromInput(input: VideoStudioInput, model?: string): VideoDraft {
  const { prompt, provider, channel, size, shots, shotSeconds, shotFrames, seconds, firstFrame, lastFrame, reference } = input
  return {
    prompt, provider, channel, model, size,
    seconds: shots && shotSeconds ? String(shotSeconds.reduce((sum, n) => sum + n, 0)) : seconds ?? '',
    frames: { ...(firstFrame && { firstFrame }), ...(lastFrame && { lastFrame }), ...(reference && { reference }) },
    story: shots && shotSeconds ? { shots, shotSeconds, ...(shotFrames && { shotFrames }) } : undefined,
  }
}
