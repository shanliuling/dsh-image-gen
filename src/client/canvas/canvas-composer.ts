import {
  studioModelForMode,
  studioModelOptionsForMode,
  studioProfileConfigured,
  studioTargetKey,
  VIDEO_RATIOS,
  type StudioProvider,
  type StudioProviderProfile,
  type VideoStudioState,
} from '../../shared.js'
import { acceptsDuration, durationRange } from '../../video-plan.js'
import type { CanvasImageNodeData, CanvasVideoNodeData, CanvasImageSettings } from './canvas-types.js'

export interface ImageGenerationOptions {
  provider: StudioProvider
  channel?: string | undefined
  model: string
  ratio: string
  quality?: string | undefined
  count: 1 | 2 | 4
  imageSettings?: CanvasImageSettings | undefined
  inputImages?: CanvasImageNodeData['inputImages']
}

export type ImageDraft = Pick<CanvasImageNodeData, 'prompt' | 'ratio' | 'quality' | 'batchCount' | 'generationTarget' | 'generationModel' | 'imageSettings' | 'inputImages'>
export type VideoDraft = Pick<CanvasVideoNodeData, 'prompt' | 'provider' | 'channel' | 'model' | 'size' | 'seconds' | 'story' | 'frames' | 'reuseDraft'>

export function imageModelChoices(profiles: readonly StudioProviderProfile[], mode: 'edit' | 'generate') {
  return profiles.filter(p => studioProfileConfigured(p, mode)).flatMap(profile => {
    const target = studioTargetKey(profile.provider, profile.channel)
    const preferred = studioModelForMode(profile, mode)
    const models = studioModelOptionsForMode(profile, mode)
    return (models.length ? models : [{ value: preferred, label: preferred }]).map(option => ({
      profile, target, model: option.value, label: option.label, preferred: option.value === preferred,
    }))
  })
}

export function activeImageChoice(
  choices: ReturnType<typeof imageModelChoices>,
  data: ImageDraft & Pick<CanvasImageNodeData, 'provider' | 'model'>,
  defaultTarget: string,
) {
  const target = data.generationTarget ?? data.provider ?? defaultTarget
  const matching = choices.filter(choice => choice.target === target)
  const available = matching.length ? matching : choices.filter(choice => choice.target === defaultTarget)
  return available.find(choice => choice.model === (data.generationModel ?? data.model))
    ?? available.find(choice => choice.preferred) ?? available[0]
    ?? choices.find(choice => choice.preferred) ?? choices[0]
}

type Channel = VideoStudioState['channels'][number]

export function activeVideoChannel(channels: readonly Channel[] = [], defaultSource: string | undefined, draft: Pick<VideoDraft, 'provider' | 'channel'>) {
  const id = draft.provider === 'openai-compat' ? 'openai-compat:' + (draft.channel ?? '') : draft.provider
  return channels.find(c => c.id === id)
    ?? channels.find(c => c.id === defaultSource && c.configured)
    ?? channels.find(c => c.configured) ?? channels[0]
}

/** Keep valid custom durations from existing nodes, even outside the quick presets. */
export function videoParameters(channel: Channel | undefined, draft: Pick<VideoDraft, 'size' | 'seconds'>) {
  const ratios: string[] = channel?.provider === 'google' ? ['16:9', '9:16'] : [...VIDEO_RATIOS]
  const range = durationRange(channel?.provider, channel?.model)
  const durations = [4, 5, 6, 8, 10, 12, 15].filter(s => acceptsDuration(range, s))
  const requested = Number(draft.seconds)
  if (acceptsDuration(range, requested) && !durations.includes(requested)) {
    durations.push(requested)
    durations.sort((a, b) => a - b)
  }
  if (!durations.length) durations.push(range.min)
  return {
    ratios,
    durations: durations.map(String),
    size: ratios.includes(draft.size) ? draft.size : ratios[0] ?? '16:9',
    // The duration picker uses an empty selection for model-defined timing.
    seconds: draft.seconds === '' ? '' : String(durations.includes(requested) ? requested : durations[0]),
  }
}
