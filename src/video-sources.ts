import { credentialRef } from '@deepseek-ai/dsh-credentials'
import type { Context } from '@deepseek-ai/cordis'
import type { Config } from './config.js'
import { providerTransport } from './provider-transport.js'
import { VIDEO_PROVIDER_NAMES, mergeComfyUIPrompt, type VideoProvider } from './shared.js'
import { videoCredentialConflictMessage, videoCredentialConflicts, videoDisplayLabels, videoKeyRef, videoRows } from './video-config.js'
import { usableVideoWorkflow } from './comfyui-workflow.js'
import { customVideoApi, openaiVideoApi, type VideoApi, type VideoApiOptions } from './video-api.js'
import type { CustomVideoProtocol } from './custom-video-protocol.js'
import { comfyVideoApi } from './video-comfyui.js'
import { klingApi } from './video-kling.js'
import { omniApi } from './video-omni.js'
import { seedanceApi } from './video-seedance.js'
import { wanApi } from './video-wan.js'

export const VIDEO_TIMEOUT_MS = 600_000

/** One configured video source, shared by tools and the studio. */
export interface VideoSource {
  id: string
  provider: VideoProvider
  channel?: string
  label: string
  model: string
  baseURL: string
  keyRef?: string
  /** Why this source cannot be submitted even though it is configured. */
  blocked?: string
  ready: boolean
  timeoutMs: number
  extra: Record<string, unknown>
  customProtocol?: CustomVideoProtocol
  prompt(text: string, model: string): string
  api(key: string, model: string, signal: AbortSignal): VideoApi
}

export function videoSources(config: Config): VideoSource[] {
  const rows = videoRows(config)
  // A shared slot blocks only the rows involved. Listing, prompts and the
  // other channels keep working so the conflict stays visible and fixable.
  const conflicts = videoCredentialConflicts(rows)
  const labels = videoDisplayLabels(rows)
  return rows.filter(row => {
    if (!row.model.trim() || !row.baseURL.trim()) return false
    return row.provider !== 'comfyui' || row.workflows?.some(workflow => workflow.name === row.model && usableVideoWorkflow(workflow)) === true
  }).map(row => {
    const { provider, id, channel, model, baseURL, workflows = [] } = row
    const label = labels.get(id) ?? row.label
    const keyRef = videoKeyRef(row)
    const workflow = (name: string) => {
      const found = workflows.find(entry => entry.name === name)
      if (!found) throw new Error(`No ComfyUI workflow named "${name}" is configured. Available workflows: ${workflows.map(entry => entry.name).join(', ')}.`)
      if (!usableVideoWorkflow(found)) throw new Error('Choose a ComfyUI video workflow that saves an MP4 in plugin settings.')
      return found
    }
    const conflict = conflicts.get(id)
    return {
      id, provider, label, model, baseURL, ...(channel ? { channel } : {}), ...(keyRef ? { keyRef } : {}),
      ...(conflict ? { blocked: videoCredentialConflictMessage(id, conflict) } : {}),
      ready: !conflict && Boolean(baseURL) && (provider !== 'comfyui' || workflows.some(w => w.name === model)),
      timeoutMs: Math.max(VIDEO_TIMEOUT_MS, row.timeoutMs ?? 0), extra: row.extraBody ?? {},
      ...(row.customProtocol !== undefined ? { customProtocol: row.customProtocol } : {}),
      prompt: (text, name) => provider === 'comfyui' ? mergeComfyUIPrompt(workflow(name).presetPrompt, text) : text,
      api(key, name, signal) {
        const options: VideoApiOptions = {
          base: baseURL, key, strictDownloads: config.strictImageDownloads === true,
          transport: provider === 'kling' ? undefined : providerTransport(config.providerProxies, provider),
        }
        switch (provider) {
          case 'openai-compat': return row.customProtocol !== undefined
            ? customVideoApi({ ...options, protocol: row.customProtocol })
            : openaiVideoApi(options)
          case 'seedream': return seedanceApi(options)
          case 'dashscope': return wanApi(options)
          case 'kling': return klingApi(options)
          case 'google': return omniApi({ ...options, signal })
          case 'comfyui': return comfyVideoApi({ ...options, workflowJson: workflow(name).json })
        }
      },
    }
  })
}

function describe(source: VideoSource): string {
  return source.channel ? `provider=${source.provider} channel=${source.channel}` : `provider=${source.provider}`
}

/** Explicit tool arguments win. A removed pinned source must never charge another provider. */
export function selectVideoSource(config: Config, provider?: VideoProvider, channel?: string): VideoSource {
  const source = selectConfiguredSource(config, provider, channel)
  if (source.blocked) throw new Error(source.blocked)
  return source
}

function selectConfiguredSource(config: Config, provider?: VideoProvider, channel?: string): VideoSource {
  const sources = videoSources(config)
  const pinned = config.videoSource?.trim()
  if (pinned && !channel && (!provider || (provider === 'openai-compat' && pinned.startsWith('openai-compat:')))) {
    const source = sources.find(entry => entry.id === pinned)
    if (!source) throw new Error('The selected video source is no longer configured. Choose another in the chat video menu.')
    return source
  }
  const missing = 'Set a video model in Settings > Plugins > Video generation first.'
  if (provider && provider !== 'openai-compat') {
    if (channel) throw new Error('channel is only valid with provider=openai-compat')
    const source = sources.find(entry => entry.provider === provider)
    if (!source) throw new Error(`${VIDEO_PROVIDER_NAMES[provider]} video is not configured. ` + missing)
    return source
  }
  const relays = sources.filter(entry => entry.provider === 'openai-compat')
  if (channel) {
    const selected = relays.find(entry => entry.channel === channel)
    if (selected) return selected
    if (channel === 'default') throw new Error('Set the video model and base URL in the OpenAI-compatible channel settings first.')
    throw new Error('Unknown OpenAI-compatible channel "' + channel + '" in video settings.')
  }
  const candidates = provider ? relays : sources
  // An image relay selection must never determine which video account pays.
  if (candidates.length === 1) return candidates[0]!
  if (!candidates.length) throw new Error(provider ? 'Set the video model and base URL in the OpenAI-compatible channel settings first.' : missing)
  throw new Error('Several video sources are configured. Select one: ' + candidates.map(describe).join(', '))
}

export async function videoKey(ctx: Context, source: Pick<VideoSource, 'keyRef'>): Promise<string | undefined> {
  if (!source.keyRef) return ''
  const credential = await ctx.credentials.resolve(credentialRef(source.keyRef))
  return credential?.value.trim() || undefined
}
