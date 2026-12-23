/** Video settings shared by the settings form and the host. Secrets live in DSH Credentials. */
import type { Config } from './config.js'
import {
  DEFAULT_COMFYUI_BASE_URL, DEFAULT_DASHSCOPE_ENDPOINT, DEFAULT_GOOGLE_ENDPOINT, DEFAULT_KLING_BASE_URL,
  DEFAULT_SEEDREAM_BASE_URL, VIDEO_PROVIDER_NAMES, resolveComfyUIWorkflows,
  localizeChannelLabel, openAICompatKeyRef, type VideoProvider, type ComfyUIWorkflowEntry,
} from './shared.js'
import { validateCustomVideoProtocol, type CustomVideoProtocol } from './custom-video-protocol.js'
export { validateCustomVideoProtocol, type CustomVideoProtocol } from './custom-video-protocol.js'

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
  customProtocol?: CustomVideoProtocol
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

/**
 * Whether a credential slot can be cleared: it is owned by the video settings
 * and no video row refers to it. Image-side and environment slots are never
 * released from here.
 */
export function releasableVideoSlot(slot: string | undefined, rows: readonly Pick<VideoRow, 'provider' | 'channel' | 'keyRef'>[]): slot is string {
  return slot !== undefined && slot.startsWith('DSH_VIDEO_GEN_') && !rows.some(row => videoKeyRef(row) === slot)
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
    let customProtocol: CustomVideoProtocol | undefined
    try { customProtocol = validateCustomVideoProtocol(entry?.customProtocol) } catch { customProtocol = undefined }
    rows.push({
      id, provider: 'openai-compat', channel, label: entry?.label?.trim() || label,
      baseURL: entry?.baseURL?.trim() ?? (model.trim() ? legacyBaseURL.trim() : ''), model: (entry?.model ?? model).trim(),
      extraBody: entry ? entry.extraBody ?? {} : extraBody, needsSetup: false, legacy: entry === undefined,
      keyRef: entry?.keyRef ?? (model.trim() ? legacyRef ?? legacyKeyRef('openai-compat', channel) : defaultVideoKeyRef('openai-compat', channel)),
      ...(customProtocol !== undefined ? { customProtocol } : {}),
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

/**
 * Why a video endpoint cannot be used, checked by the settings form on save
 * and by the host before any credential is sent. A credential-bearing
 * endpoint must use HTTPS unless it is a loopback service.
 * @returns `invalid` for an unparsable or non-HTTP URL, `insecure` for plaintext remote HTTP, otherwise undefined.
 */
export function videoEndpointProblem(value: string, credentialBearing: boolean): 'invalid' | 'insecure' | undefined {
  let root: URL
  try { root = new URL(value.trim()) } catch { return 'invalid' }
  if (!['http:', 'https:'].includes(root.protocol) || root.username || root.password || root.search || root.hash) return 'invalid'
  const loopback = root.hostname === 'localhost' || root.hostname === '127.0.0.1' || root.hostname === '[::1]'
  return credentialBearing && root.protocol !== 'https:' && !loopback ? 'insecure' : undefined
}

type CredentialRow = Pick<VideoRow, 'id' | 'provider' | 'channel' | 'keyRef' | 'model' | 'baseURL'>

/**
 * Enabled video rows that would charge through one credential slot, keyed by
 * row ID. Each value names the slot and the first other row that uses it.
 */
export function videoCredentialConflicts(rows: readonly CredentialRow[]): Map<string, { slot: string; other: string }> {
  const owners = new Map<string, string[]>()
  for (const row of rows) {
    const slot = videoKeyRef(row)
    if (slot === undefined || !row.model.trim() || !row.baseURL.trim()) continue
    owners.set(slot, [...owners.get(slot) ?? [], row.id])
  }
  const conflicts = new Map<string, { slot: string; other: string }>()
  for (const [slot, ids] of owners) {
    if (ids.length < 2) continue
    for (const id of ids) conflicts.set(id, { slot, other: ids.find(other => other !== id)! })
  }
  return conflicts
}

/** The actionable error for one row reported by {@link videoCredentialConflicts}. */
export function videoCredentialConflictMessage(id: string, conflict: { slot: string; other: string }): string {
  return `Video channel ${id} shares credential slot ${conflict.slot} with ${conflict.other}. Save a unique video credential before submitting.`
}

/** Reject enabled video rows that would charge through one credential slot. */
export function assertUniqueVideoCredentialRefs(rows: readonly CredentialRow[]): void {
  const [first] = videoCredentialConflicts(rows)
  if (first) throw new Error(videoCredentialConflictMessage(...first))
}
