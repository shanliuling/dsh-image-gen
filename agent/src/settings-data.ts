import { createHash, randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { z } from 'zod'
import { accountStatus, isSubscription, origins, newManager } from './accounts.js'
import { configure, load, channelId, keyPath, keyEnv, key, file, usesKey, describe, type Channel } from './channels.js'
import { atomicJson, atomicText, optionalText } from './files.js'
import * as engine from './engine.js'
import { saveSecret } from './vault.js'

const revision = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const defaults = {
  baseURL: { ...engine.DEFAULT_BASE_URLS, ...origins, kling: engine.DEFAULT_KLING_BASE_URL },
  image: engine.DEFAULT_MODELS,
  video: { seedream: 'doubao-seedance-2-0-260128', dashscope: 'wan3.0-video', google: 'gemini-omni-1.2-flash', kling: 'kling-4.0' },
}

async function snapshot() {
  const config = await load()
  const channels = await Promise.all(config.channels.map(async c => {
    const { ready, problem, keyEnv: variable } = await describe(c)
    const env = !!variable && !!process.env[variable]?.trim()
    return { ...c, ready, problem, env }
  }))
  const subscriptions = Object.fromEntries(await Promise.all(engine.SUBSCRIPTION_PROVIDERS.map(async p => [p, await accountStatus(p)])))
  return { channels, subscriptions, defaults: config.defaults, presets: defaults, revision: revision(config) }
}

const form = z.strictObject({
  channel: z.record(z.string(), z.unknown()),
  apiKey: z.string().max(8192).trim().regex(/^[^\r\n]*$/).default(''),
  makeDefault: z.boolean().default(false),
  revision: z.string(),
})
type Form = z.infer<typeof form>

async function draft(input: Form, probing: boolean) {
  const config = await load()
  if (revision(config) !== input.revision) throw new Error('配置已在别处修改，请刷新后重试。')
  const data = input.channel
  const editing = data.id !== undefined
  const previous = editing ? config.channels.find(c => c.id === data.id) : undefined
  if (editing && !previous) throw new Error('渠道已删除，请刷新。')
  const sub = typeof data.provider === 'string' && isSubscription(data.provider) ? data.provider : undefined
  if (sub && config.channels.some(c => c.provider === sub && c.id !== data.id)) throw new Error('这个订阅已添加，请从左侧选择。')
  const id = previous?.id ?? (data.kind === 'video' ? 'vid_' : 'img_') + randomUUID().replaceAll('-', '')
  const { next } = await configure({
    ...data, id, ...(probing && !data.model ? { model: 'lookup' } : {}),
    ...(sub ? { baseURL: origins[sub], model: engine.DEFAULT_SUBSCRIPTION_MODELS[sub] } : {}),
  }, false, false)
  if (sub && (await accountStatus(sub)).state !== 'logged-in') throw new Error('请先完成订阅登录。')
  if (!usesKey(next) && input.apiKey) throw new Error('此渠道无需 API Key。')
  if (usesKey(next) && input.apiKey && process.env[keyEnv(next)]?.trim()) throw new Error('此渠道由环境变量提供密钥，请先在宿主中修改。')
  return next
}

async function save(input: Form) {
  const c = await draft(input, false)
  if (usesKey(c) && !input.apiKey) {
    try { await key(c) } catch { throw new Error('请输入 API Key。') }
  }
  const path = keyPath(c)
  const old = input.apiKey ? await optionalText(path) : undefined
  if (input.apiKey) await saveSecret(path, input.apiKey)
  try {
    await configure(c, input.makeDefault, true)
  } catch (error) {
    if (input.apiKey) {
      if (old === undefined) await rm(path, { force: true })
      else await atomicText(path, old)
    }
    throw error
  }
  return { id: c.id, ...await snapshot() }
}

async function remove(input: unknown) {
  const { id, revision: rev } = z.strictObject({ id: channelId, revision: z.string() }).parse(input)
  const config = await load()
  if (rev !== revision(config)) throw new Error('配置已在别处修改，请刷新后重试。')
  const current = config.channels.find(c => c.id === id)
  if (!current) throw new Error('找不到渠道。')
  config.channels = config.channels.filter(c => c.id !== id)
  if (config.defaults[current.kind] === id) {
    if (config.channels.some(c => c.kind === current.kind)) throw new Error('请先把其他渠道设为默认。')
    delete config.defaults[current.kind]
  }
  await atomicJson(file, config)
  if (usesKey(current)) await rm(keyPath(current), { force: true })
  return snapshot()
}

// Only a read-only discovery request to the explicitly selected API. Never follow redirects.
async function probe(input: Form) {
  const c: Channel = await draft(input, true)
  const google = c.provider === 'google'
  const local = c.provider === 'comfyui'
  if (!google && !local && c.provider !== 'openai-compat') throw new Error('此渠道暂不支持获取模型列表。')
  const endpoint = google ? engine.googleModelsEndpoint(c.baseURL, c.kind === 'image' && !!c.native)
    : c.baseURL + (local ? '/system_stats' : '/models')
  const secret = input.apiKey || await key(c).catch(() => { throw new Error('请先填写 API Key。') })
  const headers: Record<string, string> = { accept: 'application/json' }
  if (secret) {
    if (google) headers['x-goog-api-key'] = secret
    else headers.authorization = 'Bearer ' + secret
  }
  const res = await fetch(endpoint, { headers, redirect: 'error', signal: AbortSignal.timeout(12_000) })
    .catch(() => { throw new Error('连接失败，请核对地址和网络。') })
  if (!res.ok) {
    await res.body?.cancel()
    throw new Error('服务返回 HTTP ' + res.status + (res.status === 401 || res.status === 403
      ? '，请核对密钥和访问权限。' : '，此渠道可能不支持模型列表，可手动填写。'))
  }
  const text = await engine.readBoundedText(res, 3_000_000)
  let body
  try { body = JSON.parse(text) } catch { throw new Error('未收到 JSON 响应，请核对 API 地址。') }
  if (local && body?.system) return { models: [] }
  const list: unknown = body?.data ?? body?.models
  if (!Array.isArray(list)) throw new Error('没有找到模型列表，请手动填写模型名称。')
  const models = list.map(item => typeof item === 'string' ? item : item?.id ?? item?.name)
    .filter((m): m is string => typeof m === 'string' && !!m && m.length <= 200 && !m.includes(secret))
    .map(m => google ? m.replace(/^models\//, '') : m)
  return { models: [...new Set(models)].sort() }
}

export function sessionActions() {
  let manager = newManager()
  let writing = false
  return {
    close: () => manager.dispose(),
    async run(action: string, input: unknown) {
      if (action === 'state') return snapshot()
      if (action === 'probe') return probe(form.parse(input))
      if (writing) throw new Error('正在保存，请稍候。')
      writing = true
      try {
        if (action === 'save') return await save(form.parse(input))
        if (action === 'remove') return await remove(input)
        const { provider } = z.strictObject({ provider: z.enum(engine.SUBSCRIPTION_PROVIDERS) }).parse(input)
        const vendor = engine.vendorOf(provider)
        if (action === 'login') {
          try { return await manager.beginLogin(vendor) }
          catch { throw new Error('无法启动登录。请检查本机登录端口是否被占用。') }
        }
        if (action === 'logout') {
          await manager.dispose()
          manager = newManager()
          await manager.logout(vendor)
          return snapshot()
        }
        throw new Error('未知设置操作。')
      } finally { writing = false }
    },
  }
}
