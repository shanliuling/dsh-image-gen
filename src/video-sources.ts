import { credentialRef } from '@deepseek-ai/dsh-credentials'
import type { Context } from '@deepseek-ai/cordis'
import {
  DEFAULT_COMFYUI_BASE_URL, DEFAULT_COMFYUI_TIMEOUT_MS, DEFAULT_DASHSCOPE_ENDPOINT, DEFAULT_GOOGLE_ENDPOINT, DEFAULT_SEEDREAM_BASE_URL,
  DASHSCOPE_API_KEY_ENV, GOOGLE_API_KEY_ENV, SEEDREAM_API_KEY_ENV, resolveComfyUIWorkflows, type Config,
} from './config.js'
import { providerTransport } from './provider-transport.js'
import {
  DEFAULT_KLING_BASE_URL, KLING_API_KEY_ENV, VIDEO_PROVIDER_NAMES, mergeComfyUIPrompt, resolveOpenAICompatChannel, resolveOpenAICompatChannels,
  type ImageProvider, type VideoProvider,
} from './shared.js'
import { openaiVideoApi, type VideoApi, type VideoApiOptions } from './video-api.js'
import { comfyVideoApi } from './video-comfyui.js'
import { klingApi } from './video-kling.js'
import { omniApi } from './video-omni.js'
import { seedanceApi } from './video-seedance.js'
import { wanApi } from './video-wan.js'

export const VIDEO_TIMEOUT_MS = 600_000

/** One configured place a video can be generated: a relay channel or a native provider row. */
export interface VideoSource {
  id: string
  provider: VideoProvider
  channel?: string
  label: string
  model: string
  keyRef?: string
  ready: boolean
  timeoutMs: number
  extra: Record<string, unknown>
  prompt(text: string, model: string): string
  api(key: string, model: string, signal: AbortSignal): VideoApi
}

export function videoSources(config: Config): VideoSource[] {
  const options = (provider: VideoProvider, base: string, key: string): VideoApiOptions => ({
    base, key, strictDownloads: config.strictImageDownloads === true,
    // Kling has no image row. It follows the process proxy until it gets its own setting.
    transport: provider === 'kling' ? undefined : providerTransport(config.providerProxies, provider satisfies ImageProvider),
  })
  const sources: VideoSource[] = []
  const add = (source: Pick<VideoSource, 'id' | 'provider' | 'label' | 'model' | 'api'> & Partial<VideoSource>) => {
    if (source.model) sources.push({ ready: true, timeoutMs: VIDEO_TIMEOUT_MS, extra: {}, prompt: text => text, ...source })
  }
  for (const channel of resolveOpenAICompatChannels(config)) {
    add({
      id: 'openai-compat:' + channel.id, provider: 'openai-compat', channel: channel.id, label: channel.label,
      model: channel.videoModel ?? '', keyRef: channel.keyRef, ready: Boolean(channel.baseURL.trim()), extra: channel.videoExtraBody ?? {},
      api: key => openaiVideoApi(options('openai-compat', channel.baseURL, key)),
    })
  }
  const native = (provider: Exclude<VideoProvider, 'openai-compat' | 'comfyui'>, model: string | undefined, base: string, keyRef: string,
    api: (options: VideoApiOptions, signal: AbortSignal) => VideoApi) => add({
    id: provider, provider, label: VIDEO_PROVIDER_NAMES[provider], model: model?.trim() ?? '', keyRef, ready: Boolean(base.trim()),
    extra: config.videoExtraBody?.[provider] ?? {}, api: (key, _model, signal) => api(options(provider, base, key), signal),
  })
  native('seedream', config.seedreamVideoModel, config.seedreamBaseURL ?? DEFAULT_SEEDREAM_BASE_URL, SEEDREAM_API_KEY_ENV, seedanceApi)
  native('dashscope', config.dashscopeVideoModel, config.dashscopeEndpoint ?? DEFAULT_DASHSCOPE_ENDPOINT, DASHSCOPE_API_KEY_ENV, wanApi)
  native('kling', config.klingVideoModel, config.klingBaseURL ?? DEFAULT_KLING_BASE_URL, KLING_API_KEY_ENV, klingApi)
  native('google', config.googleVideoModel, config.googleEndpoint ?? DEFAULT_GOOGLE_ENDPOINT, GOOGLE_API_KEY_ENV,
    (options, signal) => omniApi({ ...options, signal }))
  const workflows = resolveComfyUIWorkflows(config)
  const workflow = (name: string) => {
    const found = workflows.find(entry => entry.name === name)
    if (!found) throw new Error(`No ComfyUI workflow named "${name}" is configured. Available workflows: ${workflows.map(entry => entry.name).join(', ')}.`)
    return found
  }
  const base = config.comfyuiBaseURL ?? DEFAULT_COMFYUI_BASE_URL
  add({
    id: 'comfyui', provider: 'comfyui', label: VIDEO_PROVIDER_NAMES.comfyui, model: config.comfyuiVideoWorkflow?.trim() ?? '', ready: Boolean(base.trim()),
    timeoutMs: Math.max(VIDEO_TIMEOUT_MS, config.comfyuiTimeoutMs ?? DEFAULT_COMFYUI_TIMEOUT_MS),
    prompt: (text, name) => mergeComfyUIPrompt(workflow(name).presetPrompt, text),
    api: (_key, name) => comfyVideoApi({ ...options('comfyui', base, ''), workflowJson: workflow(name).json }),
  })
  return sources
}

function describe(source: VideoSource): string {
  return source.channel ? `provider=${source.provider} channel=${source.channel}` : `provider=${source.provider}`
}

/** Explicit tool arguments win. A removed pinned source must never charge another provider. */
export function selectVideoSource(config: Config, provider?: VideoProvider, channel?: string): VideoSource {
  const sources = videoSources(config)
  const pinned = config.videoSource?.trim()
  if (pinned && !channel && (!provider || (provider === 'openai-compat' && pinned.startsWith('openai-compat:')))) {
    const source = sources.find(entry => entry.id === pinned)
    if (!source) throw new Error('The selected video source is no longer configured. Choose another in the chat video menu.')
    return source
  }
  const missing = 'Set a video model in Settings > Plugins > Image generation first.'
  if (provider && provider !== 'openai-compat') {
    if (channel) throw new Error('channel is only valid with provider=openai-compat')
    const source = sources.find(entry => entry.provider === provider)
    if (!source) throw new Error(`${VIDEO_PROVIDER_NAMES[provider]} video is not configured. ` + missing)
    return source
  }
  const relays = sources.filter(entry => entry.provider === 'openai-compat')
  const selected = resolveOpenAICompatChannel(config, channel).id
  const active = relays.find(entry => entry.channel === selected)
  if (active) return active
  if (channel) throw new Error('Set the video model and base URL in the OpenAI-compatible channel settings first.')
  const candidates = provider ? relays : sources
  if (candidates.length === 1) return candidates[0]!
  if (!candidates.length) throw new Error(provider ? 'Set the video model and base URL in the OpenAI-compatible channel settings first.' : missing)
  throw new Error('Several video sources are configured. Select one: ' + candidates.map(describe).join(', '))
}

export async function videoKey(ctx: Context, source: VideoSource): Promise<string | undefined> {
  if (!source.keyRef) return ''
  const credential = await ctx.credentials.resolve(credentialRef(source.keyRef))
  return credential?.value.trim() || undefined
}
