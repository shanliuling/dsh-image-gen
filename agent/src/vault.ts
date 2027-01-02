import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'
import { mkdir, rm, open, lstat } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { atomicText, home, optionalText } from './files.js'

// A single OS-protected wrapping key also works for large OAuth refresh records.
// An unavailable/locked system store must never trigger plaintext fallback.
const prefix = 'image-gen:v1:'
let wrapping: Promise<Buffer> | undefined

// The desktop client may kill the MCP process without running finally.
// Never evict a live owner on a timer: a refresh can wait on network I/O.
async function recoverAbandonedLock(lock: string) {
  const owner = await optionalText(lock)
  if (!owner || !/^[1-9]\d{0,9}-[a-f0-9]{16}$/.test(owner)) return
  try { process.kill(Number(owner.split('-')[0]), 0); return }
  catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ESRCH') return }
  // Serialize competing cleaners of this particular dead owner. A newer
  // holder has a different nonce and must never be removed.
  const guard = lock + '.' + owner + '.recover'
  const handle = await open(guard, 'wx', 0o600).catch(e => {
    if (e.code !== 'EEXIST') throw e
    return undefined
  })
  if (!handle) return
  try {
    if (await optionalText(lock) === owner) await rm(lock, { force: true })
  } finally { await handle.close(); await rm(guard, { force: true }) }
}

export async function exclusive<T>(name: string, fn: () => Promise<T>): Promise<T> {
  await mkdir(home, { recursive: true, mode: 0o700 })
  const lock = join(home, name + '.lock')
  for (let i = 0; i < 80; i++) {
    const handle = await open(lock, 'wx', 0o600).catch(e => {
      if (e.code !== 'EEXIST') throw e
      return undefined
    })
    if (handle) {
      try {
        await handle.writeFile(process.pid + '-' + randomBytes(8).toString('hex'))
        return await fn()
      }
      finally { await handle.close(); await rm(lock, { force: true }) }
    }
    if (i % 10 === 0) await recoverAbandonedLock(lock)
    await delay(50)
  }
  throw new Error('另一个本地窗口正在保存。请稍后重试。')
}

async function fromSystem() {
  try {
    const { AsyncEntry } = await import('@napi-rs/keyring')
    const entry = new AsyncEntry('dsh-image-gen-agent', 'vault-v1', { linux: { store: 'secret-service' } })
    let value = await entry.getPassword()
    if (!value) {
      await entry.setPassword(randomBytes(32).toString('base64'))
      value = await entry.getPassword()
    }
    if (!value || Buffer.from(value, 'base64').length !== 32) throw new Error()
    return Buffer.from(value, 'base64')
  } catch {
    throw new Error('系统凭证库不可用。请解锁系统钥匙串，Linux 请检查 Secret Service。无桌面环境可通过安全的环境变量提供原有 IMGGEN_VAULT_KEY。请勿将密钥写入聊天或配置文件。已停止读写，不会改用明文。')
  }
}
async function master() {
  // Explicit external secret for headless hosts. Never persist it or pass it in MCP arguments.
  const supplied = process.env.IMGGEN_VAULT_KEY
  if (supplied !== undefined) {
    const bytes = Buffer.from(supplied, 'base64')
    if (bytes.length !== 32 || bytes.toString('base64') !== supplied) throw new Error('IMGGEN_VAULT_KEY 必须为 Base64 编码的 32 字节随机密钥。')
    return bytes
  }
  wrapping ??= exclusive('system-vault', fromSystem).catch(e => { wrapping = undefined; throw e })
  return wrapping
}

const aad = (path: string) => Buffer.from(relative(home, path).replaceAll('\\', '/'))
async function seal(path: string, value: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', await master(), iv)
  cipher.setAAD(aad(path))
  const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return prefix + Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64')
}

async function unseal(path: string, data: string) {
  const secret = await master()
  try {
    const raw = Buffer.from(data.slice(prefix.length), 'base64')
    const cipher = createDecipheriv('aes-256-gcm', secret, raw.subarray(0, 12))
    cipher.setAAD(aad(path))
    cipher.setAuthTag(raw.subarray(12, 28))
    return Buffer.concat([cipher.update(raw.subarray(28)), cipher.final()]).toString('utf8')
  } catch { throw new Error('凭证无法解密，请检查系统用户或凭证库。') }
}

export async function saveSecret(path: string, value: string) {
  // A replaced OS entry or a different headless key must not silently destroy
  // a still recoverable credential. Verify the old envelope before rotation.
  const previous = await optionalText(path)
  if (previous?.startsWith(prefix)) await unseal(path, previous)
  const encrypted = await seal(path, value)
  if (await unseal(path, encrypted) !== value) throw new Error('密钥校验失败。')
  await atomicText(path, encrypted)
}

export async function readSecret(path: string, legacy = false): Promise<string | undefined> {
  const stat = await lstat(path).catch(e => {
    if (e.code !== 'ENOENT') throw e
    return undefined
  })
  if (!stat) return
  if (!stat.isFile() || stat.size > 1024 * 1024) throw new Error('无效凭证文件。')
  const data = await optionalText(path)
  if (data === undefined) return
  if (data.startsWith(prefix)) return unseal(path, data)
  if (!legacy || data.startsWith('image-gen:')) throw new Error('凭证格式不正确。')
  // Upgrade 0.2 files in place only after a verified encryption round trip.
  return exclusive('legacy-vault', async () => {
    const latest = await optionalText(path)
    if (latest === undefined) return
    if (latest.startsWith(prefix)) return unseal(path, latest)
    await saveSecret(path, latest)
    return latest
  })
}
