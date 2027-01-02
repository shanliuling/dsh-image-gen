import { readFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { z } from 'zod'
import * as engine from './engine.js'
import { atomicJson, home, optionalText, parseJson } from './files.js'
import { accountStatus, isSubscription, origins } from './accounts.js'
import { exclusive, readSecret } from './vault.js'

export const file = join(home, 'config.json')
const reserved = 'Channel ID "vault" is reserved. Create a new channel with a different ID and key.'
export const channelId = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/)
const common = {
  id: channelId,
  label: z.string().trim().min(1).max(64).optional(),
  baseURL: z.string().trim().min(1).max(1024),
  model: z.string().trim().min(1).max(200),
  workflow: z.string().max(1024).optional(),
  protocol: z.record(z.string(), z.unknown()).optional(),
}
const image = z.strictObject({
  ...common,
  kind: z.literal('image'),
  provider: z.enum(['openai-compat', 'google', 'seedream', 'dashscope', 'comfyui', ...engine.SUBSCRIPTION_PROVIDERS]),
  native: z.boolean().optional(),
  editFormat: z.enum(['multipart', 'jsonImageUrlArray', 'formReferenceImages', 'siliconflowJson',
    'xaiJson', 'qwenJson', 'modelscopeAsync', 'openrouterJson']).optional(),
})
const video = z.strictObject({ ...common, kind: z.literal('video'), provider: z.enum(engine.VIDEO_PROVIDERS) })
const channelSchema = z.discriminatedUnion('kind', [image, video])
export type Channel = z.infer<typeof channelSchema>
export type ImageChannel = z.infer<typeof image>
export type VideoChannel = z.infer<typeof video>

export function checkChannel(input: unknown): Channel {
  const c = channelSchema.parse(input)
  const url = engine.assertSecureVideoEndpoint(c.baseURL)
  if (c.baseURL.includes('\\') || /[?#]/.test(c.baseURL)) throw new Error('Use a plain API base URL.')
  c.baseURL = url.href.replace(/\/+$/, '')
  if (c.kind === 'image') {
    if (isSubscription(c.provider) && (c.baseURL !== origins[c.provider] || c.model !== engine.DEFAULT_SUBSCRIPTION_MODELS[c.provider])) {
      throw new Error('Subscription endpoints and models are fixed.')
    }
    if (c.native !== undefined && c.provider !== 'google') throw new Error('native is a Google image option.')
    if (c.editFormat && (c.provider !== 'openai-compat' || c.protocol)) throw new Error('editFormat requires a compatible channel without a protocol override.')
  }
  if (c.provider === 'comfyui') {
    if (!c.workflow || !isAbsolute(c.workflow)) throw new Error('Provide an absolute path to a trusted ComfyUI API workflow.')
  } else if (c.workflow) throw new Error('workflow is a ComfyUI option.')
  if (c.protocol) {
    if (c.provider !== 'openai-compat') throw new Error('Custom protocols require openai-compat.')
    const value = JSON.stringify(c.protocol)
    if (value.length > 32768 || /"(api[_-]?key|authorization|token|password|secret|__proto__|constructor|prototype)"\s*:/i.test(value)) {
      throw new Error('Use a small JSON template without credentials.')
    }
    const protocol = c.kind === 'image' ? engine.validateCustomImageProtocol(c.protocol) : engine.validateCustomVideoProtocol(c.protocol)
    if (!protocol) throw new Error('Provide at least one protocol option.')
  }
  if (engine.redactSecrets(JSON.stringify(c)) !== JSON.stringify(c)) throw new Error('Do not include credentials in channel definitions.')
  return c
}

const settings = z.strictObject({
  channels: z.array(channelSchema),
  defaults: z.strictObject({ image: channelId.optional(), video: channelId.optional() }),
})

export async function load() {
  const text = await optionalText(file)
  const config = settings.parse(text === undefined ? { channels: [], defaults: {} } : parseJson(text))
  config.channels = config.channels.map(checkChannel)
  if (new Set(config.channels.map(c => c.id)).size !== config.channels.length) throw new Error('Duplicate channel ID.')
  return config
}

export class ChannelUnavailable extends Error {}

export function select<K extends Channel['kind']>(config: Awaited<ReturnType<typeof load>>, kind: K, id?: string) {
  const target = id ?? config.defaults[kind]
  const c = config.channels.find((item): item is Extract<Channel, { kind: K }> => item.kind === kind && item.id === target)
  if (!c) throw new ChannelUnavailable('未找到可用的' + (kind === 'image' ? '图片' : '视频') + '渠道。请打开设置添加渠道并检查默认模型。')
  if (c.id === 'vault') throw new Error(reserved)
  return c
}

export function usesKey(c: Channel) {
  return c.provider !== 'comfyui' && !isSubscription(c.provider)
}
export function keyEnv(c: Channel) {
  if (c.id === 'vault') throw new Error(reserved)
  return 'IMGGEN_' + c.id.toUpperCase() + '_KEY'
}
export function keyPath(c: Channel) {
  return join(home, 'keys', c.id + '.txt')
}

// A channel never selects an arbitrary environment variable or file.
export async function key(c: Channel) {
  if (!usesKey(c)) return ''
  const value = process.env[keyEnv(c)]?.trim() || (await readSecret(keyPath(c), true))?.trim()
  if (!value || /[\r\n]/.test(value)) throw new Error('Set ' + keyEnv(c) + ' in the host or save a single key locally in ' + keyPath(c))
  return value
}

export async function workflow(c: Channel) {
  if (!c.workflow) throw new Error('Missing workflow file.')
  const json = await readFile(c.workflow, 'utf8')
  if (c.kind === 'video') {
    if (!['video', 'custom'].includes(engine.inspectVideoWorkflow(json))) throw new Error('Choose an MP4 workflow.')
  } else engine.validateComfyUIWorkflowJson(json)
  return json
}

export async function describe(c: Channel) {
  let problem: string | undefined
  try {
    if (c.id === 'vault') problem = reserved
    else if (isSubscription(c.provider)) {
      if ((await accountStatus(c.provider)).state !== 'logged-in') problem = 'Sign in from open_settings'
    } else if (c.provider === 'comfyui') await workflow(c)
    else await key(c)
  } catch { problem = c.provider === 'comfyui' ? 'Check workflow' : 'Missing key' }
  const capability = c.kind === 'video'
    ? engine.videoCapability(c.provider, c.model, engine.validateCustomVideoProtocol(c.protocol))
    : undefined
  return {
    id: c.id, label: c.label, kind: c.kind, model: c.model, provider: c.provider, origin: new URL(c.baseURL).origin,
    ready: !problem, problem, capability,
    ...(usesKey(c) && c.id !== 'vault' ? { keyEnv: keyEnv(c), keyFile: keyPath(c) } : {}),
  }
}

export async function configure(input: unknown, makeDefault: boolean, apply: boolean) {
  const next = checkChannel(input)
  if (next.id === 'vault') throw new Error(reserved)
  const update = () => updateChannel(next, makeDefault, apply)
  // Serialize the entire read/modify/write across CLI processes. Previews stay read-only.
  return apply ? exclusive('channels', update) : update()
}

async function updateChannel(next: Channel, makeDefault: boolean, apply: boolean) {
  const config = await load()
  const index = config.channels.findIndex(c => c.id === next.id)
  const previous = config.channels[index]
  if (previous && (previous.baseURL !== next.baseURL || previous.kind !== next.kind || previous.provider !== next.provider)) {
    throw new Error('Use a new channel ID and separate credential for a different endpoint, provider or media type.')
  }
  if (next.workflow && apply) await workflow(next)
  if (index < 0) config.channels.push(next)
  else config.channels[index] = next
  const previousDefault = config.defaults[next.kind]
  if (makeDefault || !previousDefault) config.defaults[next.kind] = next.id
  if (apply) await atomicJson(file, config)
  return {
    saved: apply, file, previous, next, previousDefault, defaults: config.defaults,
    ...(usesKey(next) ? { keyEnv: keyEnv(next), keyFile: keyPath(next) } : {}),
  }
}

export const proposalInput = z.strictObject({
  id: channelId, kind: z.enum(['image', 'video']), baseURL: common.baseURL, model: common.model,
  protocol: common.protocol.describe('Optional existing dsh-image-gen JSON protocol template. No secrets.'),
  makeDefault: z.boolean().optional(),
})

export async function propose({ makeDefault, ...draft }: z.infer<typeof proposalInput>) {
  // Read-only. Only the local configure command can persist a proposal.
  return configure({ ...draft, provider: 'openai-compat' }, makeDefault === true, false)
}

export function cleanError(error: unknown, secret?: string) {
  if (error instanceof z.ZodError) return '输入参数无效，请检查 '  + error.issues.map(i => i.path.join('.') + ' (' + i.code + ')').join(', ')
  const message = error instanceof Error ? error.message : 'Unexpected error'
  if (message.includes('Strict image downloads cannot use')) return '代理模式无法严格校验外部图片下载。请改用内联图片响应或直连，先核对服务商记录，勿重复生成。'
  if (message.includes('Reference image must be inside')) return '参考图必须位于当前工作区，请先导入素材或传入本项目的素材编号。'
  if (message.includes('Unknown video task')) return '未找到视频任务，请核对原项目和任务编号，勿重复提交。'
  return engine.redactSecrets(secret ? message.replaceAll(secret, '[redacted]') : message).slice(0, 900)
}
