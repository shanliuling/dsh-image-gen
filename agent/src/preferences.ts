import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { rm } from 'node:fs/promises'
import { Config, resolveProvider } from '../../src/config.js'
import { CLOUD_CREDENTIAL_REFS, CLOUD_IMAGE_PROVIDERS, resolveOpenAICompatChannels } from '../../src/shared.js'
import { defaultVideoKeyRef, videoRows, videoKeyRef } from '../../src/video-config.js'
import { credentials as accounts } from './accounts.js'
import { atomicJson, home, optionalText, parseJson } from './files.js'
import { exclusive, readSecret, saveSecret } from './vault.js'
import { assertSecureVideoEndpoint } from './engine.js'

const file = join(home, 'workbench.json')
const digest = (x: unknown) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const composerOnly = new Set(['showChatLauncher', 'showProviderPill'])
const hidden = new Set(['vaultDir', 'requestCacheDir', 'requireHostAdmission', 'strictImageDownloads', 'tldrawLicenseKey', ...composerOnly])
const keys = new Set<string>(Object.values(CLOUD_CREDENTIAL_REFS))
const oauth = /^(CODEX|GROK|ANTIGRAVITY)_OAUTH_1$/

function pathFor(ref: string) {
  if (typeof ref !== 'string' || ref.length > 180 ||
      !(keys.has(ref) || /^DSH_IMAGE_GEN_OPENAI_COMPAT_KEY_[A-Z0-9_]+$/.test(ref) ||
      /^DSH_VIDEO_GEN_(GOOGLE|OPENAI_COMPAT|SEEDREAM|DASHSCOPE|KLING)_KEY(?:_[A-Z0-9_]+)?$/.test(ref))) {
    throw new Error('不支持的凭证名称。')
  }
  return join(home, 'vault', ref + '.enc')
}

export const credentials = {
  withSubscriptionRefresh: accounts.withSubscriptionRefresh,
  async resolve(ref: string) {
    if (oauth.test(ref)) return accounts.resolve(ref)
    const value = await readSecret(pathFor(ref))
    return value ? { value } : undefined
  },
  async set(ref: string, value: string) {
    if (oauth.test(ref)) return accounts.set(ref, value)
    if (typeof value !== 'string' || !value.trim() || value.length > 8192 || /[\r\n]/.test(value)) throw new Error('无效的 API Key。')
    await saveSecret(pathFor(ref), value.trim())
  },
  async unset(ref: string) {
    if (oauth.test(ref)) return accounts.unset(ref)
    await rm(pathFor(ref), { force: true })
  },
}

function checkFields(value: unknown) {
  if (value === null || typeof value !== 'object') return
  for (const [key, v] of Object.entries(value)) {
    if (/^(?:__proto__|constructor|prototype|api[_-]?key|authorization|secret|password|token)$/i.test(key))
      throw new Error('请使用独立密钥输入框，勿把凭证放入配置。')
    if (/baseurl$|endpoint$/i.test(key) && typeof v === 'string' && v.trim()) {
      const url = assertSecureVideoEndpoint(v)
      if (url.search || url.hash || url.username || url.password) throw new Error('请填写不含凭证和参数的服务地址。')
    }
    if (key === 'keyRef' && v) pathFor(String(v))
    if (key === 'url' && typeof v === 'string' && v.trim()) {
      const parsed = new URL(v)
      if (parsed.username || parsed.password || parsed.search || parsed.hash) throw new Error('请勿在代理地址中保存凭证。')
    }
    if (key === 'workspaceFolder' && typeof v === 'string' && (/^[\\/]|:/.test(v) || v.split(/[\\/]/).includes('..')))
      throw new Error('保存目录必须位于当前项目内。')
    checkFields(v)
  }
}

// Match the UI's rotate-before-rebind rule even when a stale client writes settings.
function destinations(config: Config) {
  const targets = new Map<string, string>()
  const add = (ref: string, address: string) => {
    const url = address.trim().replace(/\/+$/, '')
    if (!url) return
    if (targets.has(ref) && targets.get(ref) !== url) throw new Error('不同服务不能共用一个密钥位置。')
    targets.set(ref, url)
  }
  for (const provider of CLOUD_IMAGE_PROVIDERS) {
    if (provider === 'openai-compat') continue
    const active = resolveProvider({ ...config, provider })
    if ('apiKeyEnv' in active) add(active.apiKeyEnv, 'baseURL' in active ? active.baseURL : active.endpoint)
  }
  for (const row of resolveOpenAICompatChannels(config)) add(row.keyRef, row.baseURL)
  for (const row of videoRows(config)) {
    if (!config.videoChannels?.[row.id]) continue
    const base = defaultVideoKeyRef(row.provider, row.channel)
    const ref = videoKeyRef(row)
    if (!base || !ref) continue
    if (ref !== base && !ref.startsWith(base + '_')) throw new Error('视频渠道需要独立的密钥位置。')
    add(ref, row.baseURL)
  }
  return targets
}

export async function preferences() {
  const raw = parseJson(await optionalText(file) ?? '{}') as Record<string, unknown>
  if (!raw || Array.isArray(raw) || typeof raw !== 'object') throw new Error('工作台设置文件格式无效。')
  // Future settings stay on disk and participate in revision checks, but are
  // never exposed to an older client or passed into the DSH runtime.
  const known = Object.fromEntries(Object.entries(raw).filter(([k]) => {
    // Preserve native composer preferences on disk like unknown keys from newer versions.
    if (composerOnly.has(k)) return false
    if (hidden.has(k) || ['__proto__', 'prototype', 'constructor'].includes(k)) throw new Error('不支持的设置项。')
    return Object.hasOwn(Config.dict ?? {}, k)
  }))
  checkFields(known)
  const value = { workspaceFolder: 'image-gen', ...known, strictImageDownloads: true } as Config
  return { value, revision: digest(raw) }
}

export async function settingsAction(body: Record<string, unknown>) {
  const { action, ref, key, value } = body
  if (action === 'read') return preferences()
  if (action === 'describe' && Array.isArray(body.refs) && body.refs.length <= 512) {
    const info: Record<string, unknown> = {}
    for (const name of body.refs) {
      pathFor(name)
      info[name] = { configured: !!await credentials.resolve(name), writable: true }
    }
    return { ok: true, value: info }
  }
  return exclusive('workbench', async () => {
    const current = await preferences()
    if (body.revision !== current.revision) throw new Error('设置已在其他窗口更新，请刷新后重试。')
    if (action === 'write' && typeof key === 'string' && !hidden.has(key) && Object.hasOwn(Config.dict ?? {}, key)) {
      checkFields({ [key]: value })
      const raw = parseJson(await optionalText(file) ?? '{}') as Record<string, unknown>
      if (value === undefined) delete raw[key]
      else {
        try { Config.dict![key]!(structuredClone(value)) } catch { throw new Error('请检查设置项的格式。') }
        raw[key] = value
      }
      const previous = destinations(current.value)
      for (const [ref, address] of destinations(raw as Config)) {
        if (previous.has(ref) && previous.get(ref) !== address && await credentials.resolve(ref))
          throw new Error('切换服务地址时，请为新地址重新输入密钥。')
      }
      await atomicJson(file, raw)
      return preferences()
    }
    if ((action === 'set' || action === 'unset') && typeof ref === 'string') {
      pathFor(ref)
      if (action === 'set' && typeof value === 'string') await credentials.set(ref, value)
      else if (action === 'unset') await credentials.unset(ref)
      else throw new Error('缺少密钥。')
      return { ok: true }
    }
    throw new Error('未知设置操作。')
  })
}
