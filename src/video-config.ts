/** Video settings shared by the settings form and the host. Secrets live in DSH Credentials. */
import type { Config } from './config.js'
import {
  DEFAULT_COMFYUI_BASE_URL, DEFAULT_DASHSCOPE_ENDPOINT, DEFAULT_GOOGLE_ENDPOINT, DEFAULT_KLING_BASE_URL,
  DEFAULT_SEEDREAM_BASE_URL, VIDEO_PROVIDER_NAMES, resolveComfyUIWorkflows,
  localizeChannelLabel, openAICompatKeyRef, type VideoProvider, type ComfyUIWorkflowEntry,
} from './shared.js'

const KLING_API_KEY_ENV = 'KLING_API_KEY'

export interface VideoChannelSettings {
  model: string
  baseURL: string
  /** A legacy reference stays in use until a video key is entered or explicitly copied. */
  keyRef: string | undefined
  /** Hide a deleted legacy relay without changing its image channel. */
  removed?: boolean
  label?: string
  extraBody?: Record<string, unknown>
  workflows?: ComfyUIWorkflowEntry[]
  timeoutMs?: number
}

export interface VideoSettings {
  /** Keys are the existing source IDs used by the studio, plans and chat. */
  videoChannels?: Record<string, VideoChannelSettings>
  videoSource?: string
  /** Pre-split fields are read only. An explicit videoChannels entry always wins, even if disabled. */
  googleVideoModel?: string
  seedreamVideoModel?: string
  dashscopeVideoModel?: string
  klingBaseURL?: string
  klingVideoModel?: string
  openaiCompatVideoModel?: string
  openaiCompatVideoExtraBody?: Record<string, unknown>
  comfyuiVideoWorkflow?: string
  videoExtraBody?: Record<string, Record<string, unknown>>
}

export const VIDEO_ENDPOINTS: Record<VideoProvider, string> = {
  'openai-compat': '', google: DEFAULT_GOOGLE_ENDPOINT, seedream: DEFAULT_SEEDREAM_BASE_URL,
  dashscope: DEFAULT_DASHSCOPE_ENDPOINT, kling: DEFAULT_KLING_BASE_URL, comfyui: DEFAULT_COMFYUI_BASE_URL,
}

export const DEFAULT_VIDEO_RELAY = 'openai-compat:default'

/** Compare the labels users see, including the built-in translated relay names. */
export function videoLabelKey(label: string): string {
  const name = label.normalize('NFKC').trim().replace(/\s+/g, ' ') || 'OpenAI 兼容'
  return localizeChannelLabel(name, 'en').toLowerCase()
}

/** Legacy configurations can have identical labels, even identical models.
 * Number collisions in saved order, without changing the stored label or ID. */
export function videoDisplayLabels(rows: readonly Pick<VideoRow, 'id' | 'label'>[]): Map<string, string> {
  const groups = new Map<string, string[]>()
  const labels = new Map<string, string>()
  for (const { id, label } of rows) {
    const key = videoLabelKey(label)
    const group = groups.get(key) ?? []
    group.push(id)
    groups.set(key, group)
    labels.set(id, label)
  }
  for (const ids of groups.values()) {
    if (ids.length > 1) ids.forEach((id, i) => labels.set(id, `#${i + 1} · ${labels.get(id)}`))
  }
  return labels
}

export interface VideoRow extends VideoChannelSettings {
  id: string
  provider: VideoProvider
  channel?: string
  label: string
  needsSetup: boolean
  legacy: boolean
  keyRef: string | undefined
}

export function videoKeyRef(row: Pick<VideoRow, 'provider' | 'channel' | 'keyRef'>): string | undefined {
  if (row.provider === 'comfyui') return undefined
  if (row.keyRef !== undefined && row.keyRef.trim().length > 0) return row.keyRef.trim()
  return defaultVideoKeyRef(row.provider, row.channel)
}

export function defaultVideoKeyRef(provider: VideoProvider, channel?: string): string | undefined {
  if (provider === 'comfyui') return undefined
  if (provider === 'kling') return 'DSH_VIDEO_GEN_KLING_KEY'
  if (provider === 'openai-compat') {
    const suffix = channel && channel !== 'default' ? '_' + channel.replace(/[^A-Za-z0-9]/g, '_').toUpperCase() : ''
    return 'DSH_VIDEO_GEN_OPENAI_COMPAT_KEY' + suffix
  }
  return 'DSH_VIDEO_GEN_' + provider.toUpperCase() + '_KEY'
}

/**
 * Allocate a new video-owned slot when replacing an already active video key.
 * Keeping the old slot untouched until the settings row is committed prevents
 * an interrupted save from changing the credential used by the old endpoint.
 */
export function videoCredentialRefForWrite(provider: VideoProvider, channel: string | undefined, current: string | undefined, replaceActive: boolean): string | undefined {
  const base = defaultVideoKeyRef(provider, channel)
  if (!base || !replaceActive || !current?.startsWith('DSH_VIDEO_GEN_')) return base
  const random = globalThis.crypto?.randomUUID?.().replaceAll('-', '').toUpperCase()
    ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`.toUpperCase()
  return `${base}_${random.slice(0, 24)}`
}

function legacyKeyRef(provider: VideoProvider, channel?: string): string | undefined {
  if (provider === 'comfyui') return undefined
  if (provider === 'kling') return KLING_API_KEY_ENV
  if (provider === 'openai-compat') {
    return openAICompatKeyRef(channel ?? 'default')
  }
  return ({ google: 'GEMINI_API_KEY', seedream: 'ARK_API_KEY', dashscope: 'DASHSCOPE_API_KEY' } as Record<string, string>)[provider]
}

/** Legacy rows are read as a migration fallback until the video row is saved. */
export function videoRows(config: Config): VideoRow[] {
  const saved = config.videoChannels ?? {}
  const rows: VideoRow[] = []
  const relay = (channel: string, label: string, model = '', extraBody = {}, legacyBaseURL = '', legacyRef?: string) => {
    const id = 'openai-compat:' + channel
    const entry = saved[id]
    rows.push({
      id, provider: 'openai-compat', channel, label: entry?.label?.trim() || label,
      baseURL: entry?.baseURL?.trim() ?? (model.trim() ? legacyBaseURL.trim() : ''), model: (entry?.model ?? model).trim(),
      extraBody: entry ? entry.extraBody ?? {} : extraBody, needsSetup: false, legacy: entry === undefined,
      keyRef: entry?.keyRef ?? (model.trim() ? legacyRef ?? legacyKeyRef('openai-compat', channel) : defaultVideoKeyRef('openai-compat', channel)),
    })
  }
  relay('default', config.openaiCompatVideoModel?.trim() && config.openaiCompatLabel?.trim() || 'OpenAI 兼容',
    config.openaiCompatVideoModel, config.openaiCompatVideoExtraBody, config.openaiCompatBaseURL ?? '')
  const seen = new Set(['default'])
  for (const [index, old] of (config.openaiCompatChannels ?? []).entries()) {
    const channel = old?.id?.trim()
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(channel) || seen.has(channel)) continue
    seen.add(channel)
    if (saved['openai-compat:' + channel] || !old.videoModel?.trim() && !Object.keys(old.videoExtraBody ?? {}).length) continue
    relay(channel, old.label?.trim() || 'OpenAI 兼容 ' + String(index + 2), old.videoModel, old.videoExtraBody, old.baseURL,
      /^DSH_IMAGE_GEN_OPENAI_COMPAT_KEY(?:_[A-Z0-9_]+)?$/.test(old.keyRef) ? old.keyRef : undefined)
  }
  for (const id of Object.keys(saved)) {
    const channel = /^openai-compat:([A-Za-z0-9][A-Za-z0-9_-]{0,63})$/.exec(id)?.[1]
    if (channel && channel !== 'default' && !saved[id]?.removed) relay(channel, channel)
  }
  const legacy = { seedream: config.seedreamVideoModel, dashscope: config.dashscopeVideoModel,
    kling: config.klingVideoModel, google: config.googleVideoModel, comfyui: config.comfyuiVideoWorkflow }
  const legacyEndpoints = { seedream: config.seedreamBaseURL, dashscope: config.dashscopeEndpoint,
    kling: config.klingBaseURL, google: config.googleEndpoint, comfyui: config.comfyuiBaseURL }
  for (const provider of Object.keys(legacy) as Array<keyof typeof legacy>) {
    const entry = saved[provider]
    const model = (entry ? entry.model : legacy[provider])?.trim() ?? ''
    const needsSetup = !entry && provider !== 'kling' && Boolean(model)
    const legacyEndpoint = model ? legacyEndpoints[provider]?.trim() : undefined
    rows.push({
      id: provider, provider, label: VIDEO_PROVIDER_NAMES[provider], model, needsSetup, legacy: entry === undefined,
      baseURL: entry?.baseURL?.trim() ?? legacyEndpoint ?? VIDEO_ENDPOINTS[provider],
      extraBody: entry ? entry.extraBody ?? {} : config.videoExtraBody?.[provider] ?? {},
      keyRef: entry?.keyRef ?? (model ? legacyKeyRef(provider) : defaultVideoKeyRef(provider)),
      ...(provider === 'comfyui' ? {
        workflows: entry ? entry.workflows ?? [] : needsSetup ? resolveComfyUIWorkflows(config).filter(w => w.name === model) : [],
        timeoutMs: entry?.timeoutMs || (needsSetup ? config.comfyuiTimeoutMs : undefined) || 600_000,
      } : {}),
    })
  }
  return rows
}

/** Whether a credential reference still points at the legacy image-side slot. */
export function isLegacyVideoKeyRef(provider: VideoProvider, channel: string | undefined, keyRef: string | undefined): boolean {
  const value = keyRef?.trim()
  if (!value || provider === 'comfyui') return false
  if (provider === 'openai-compat') return /^DSH_IMAGE_GEN_OPENAI_COMPAT_KEY(?:_[A-Z0-9_]+)?$/.test(value)
  return value === legacyKeyRef(provider, channel)
}

/** Reject enabled video rows that would charge through one credential slot. */
export function assertUniqueVideoCredentialRefs(rows: readonly Pick<VideoRow, 'id' | 'provider' | 'keyRef' | 'model' | 'baseURL'>[]): void {
  const owners = new Map<string, string>()
  for (const row of rows) {
    if (row.provider === 'comfyui' || !row.model.trim() || !row.baseURL.trim() || !row.keyRef?.trim()) continue
    const key = row.keyRef.trim()
    const previous = owners.get(key)
    if (previous !== undefined && previous !== row.id) {
      throw new Error(`Video channel ${row.id} shares credential slot ${key} with ${previous}. Save a unique video credential before submitting.`)
    }
    owners.set(key, row.id)
  }
}
