import { afterEach, describe, expect, it, vi } from 'vitest'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { serveVault, serveVaultDelete, serveVaultRefs } from '../src/vault-route.js'
import { keepGeneratedOriginal } from '../src/vault-registry.js'
import { readOriginal, saveOriginal, type VaultConfig } from '../src/vault-store.js'
import { apply } from '../src/index.js'
import { gifBytes } from './gif-fixture.js'
import type { Context } from '@deepseek-ai/cordis'
import type { WebRoute } from '@deepseek-ai/dsh-host-webserver'

const io = vi.hoisted(() => ({
  beforeReadDirectory: undefined as ((path: string) => Promise<void>) | undefined,
  beforeRename: undefined as ((target: string) => void) | undefined,
}))
vi.mock('node:fs/promises', async original => {
  const actual = await original<typeof import('node:fs/promises')>()
  return { ...actual,
    readdir: async (...args: Parameters<typeof actual.readdir>) => {
      await io.beforeReadDirectory?.(String(args[0]))
      return actual.readdir(...args)
    },
    rename: async (...args: Parameters<typeof actual.rename>) => {
      io.beforeRename?.(String(args[1]))
      return actual.rename(...args)
    },
  }
})

class FakeResponse {
  chunks: Buffer[] = []
  status = 0
  headers: Record<string, string> = {}
  ended = false
  writeHead(status: number, headers: Record<string, string> = {}): this {
    this.status = status
    this.headers = { ...headers }
    return this
  }
  write(chunk: Buffer | string): boolean {
    this.chunks.push(Buffer.from(chunk))
    return true
  }
  end(chunk?: Buffer | string): void {
    if (chunk !== undefined) this.chunks.push(Buffer.from(chunk))
    this.ended = true
  }
  body(): Buffer {
    return Buffer.concat(this.chunks)
  }
}

function request(method: string, url: string, body?: string): IncomingMessage {
  const stream = body === undefined ? undefined : body
  const req = {
    method,
    url,
    headers: { host: '127.0.0.1:8765', 'content-type': 'application/json' },
    async *[Symbol.asyncIterator]() {
      if (stream !== undefined) yield Buffer.from(stream)
    },
  }
  return req as unknown as IncomingMessage
}

const configs: VaultConfig[] = []
async function makeConfig(): Promise<VaultConfig> {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-vault-route-'))
  const config = { enabled: true, dir, maxBytes: 0 }
  configs.push(config)
  return config
}

afterEach(async () => {
  io.beforeReadDirectory = undefined
  io.beforeRename = undefined
  for (const config of configs.splice(0)) await rm(config.dir, { recursive: true, force: true })
})

describe('generated original keeping', () => {
  const generatedPng = { data: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), mediaType: 'image/png' as const }
  const jpegAttachment = { attachmentId: 'sha256:jpeg' as never, mediaType: 'image/jpeg' as const, bytes: 20 }
  const pngAttachment = { attachmentId: 'sha256:png' as never, mediaType: 'image/png' as const, bytes: generatedPng.data.byteLength }

  it('saves a requested PNG original when the host attachment changed it to JPEG', async () => {
    const config = await makeConfig()
    const warn = vi.fn()
    const saved = await keepGeneratedOriginal(config, generatedPng, jpegAttachment, 'image/png', warn)
    expect(warn).not.toHaveBeenCalled()
    expect(saved).toMatchObject({ bytes: generatedPng.data.byteLength, mediaType: 'image/png' })
    const stored = await readOriginal(config, saved!.key, 'image/png')
    expect(stored?.mediaType).toBe('image/png')
    expect(new Uint8Array(stored!.data)).toEqual(generatedPng.data)
  })

  it('keeps nothing when the host preserved the requested PNG', async () => {
    const config = await makeConfig()
    await expect(keepGeneratedOriginal(config, generatedPng, pngAttachment, 'image/png', vi.fn())).resolves.toBeUndefined()
  })

  it('keeps a normalized still format even when nobody explicitly requested it', async () => {
    const config = await makeConfig()
    const saved = await keepGeneratedOriginal(config, generatedPng, jpegAttachment, undefined, vi.fn())
    expect(saved).toMatchObject({ bytes: generatedPng.data.byteLength, mediaType: 'image/png' })
    const stored = await readOriginal(config, saved!.key, 'image/png')
    expect(new Uint8Array(stored!.data)).toEqual(generatedPng.data)
  })

  it('saves a same-format JPEG when the host changed its byte length', async () => {
    const config = await makeConfig()
    const generatedJpeg = { data: new Uint8Array([255, 216, 255, 224, 1, 2, 3, 4]), mediaType: 'image/jpeg' as const }
    const attachment = { attachmentId: 'sha256:jpeg-normalized' as never, mediaType: 'image/jpeg' as const, bytes: 4 }
    const saved = await keepGeneratedOriginal(config, generatedJpeg, attachment, undefined, vi.fn())
    expect(saved).toMatchObject({ bytes: generatedJpeg.data.byteLength, mediaType: 'image/jpeg' })
    const stored = await readOriginal(config, saved!.key, 'image/jpeg')
    expect(new Uint8Array(stored!.data)).toEqual(generatedJpeg.data)
  })
})

describe('raw vault routes', () => {
  it('protects an imported original before the browser can publish its new gallery snapshot', async () => {
    const config = await makeConfig()
    const data = new Uint8Array([9, 7, 5])
    const saved = await saveOriginal(config, { data, mediaType: 'image/png' })
    await serveVaultRefs(request('POST', '/', JSON.stringify({ profileId: 'profile-a-1234', keys: [saved!.key] })), new FakeResponse() as unknown as ServerResponse, config)
    const routes: WebRoute[] = [], cleanup: Array<() => void> = []
    const ctx = {
      tools: { register: vi.fn() },
      effect: (setup: () => unknown) => { const dispose = setup(); if (typeof dispose === 'function') cleanup.push(dispose as () => void) },
      webServer: { register: (route: WebRoute) => { routes.push(route); return () => {} } },
      connection: { requestRejection: () => undefined },
      credentials: { resolve: async () => undefined },
      inject: (services: readonly string[], callback: (owner: Context) => void) => { if (services.includes('webServer') || services.includes('connection')) callback(ctx as unknown as Context) },
      attachments: {
        imageLimits: { maxImageBytes: 1024, mediaTypes: ['image/png', 'image/jpeg'] },
        saveImage: async () => ({ attachmentId: 'sha256:' + 'c'.repeat(64), mediaType: 'image/jpeg', bytes: 1 }),
        readImageRequest: async () => { throw new Error('no thumbnail needed') },
      },
      logger: { warn: vi.fn(), info: vi.fn() },
    }
    try {
      apply(ctx as unknown as Context, { vaultEnabled: true, vaultDir: config.dir, saveToWorkspace: false })
      const req = request('POST', '/plugins/dsh-image-gen/import', JSON.stringify({ images: [{ data: Buffer.from(data).toString('base64'), mediaType: 'image/png' }] }))
      req.headers['x-dsh-vault-profile'] = 'profile-b-5678'
      const imported = new FakeResponse()
      await routes.find(route => route.path === '/plugins/dsh-image-gen/import')!.handler(req, imported as unknown as ServerResponse)
      expect(JSON.parse(imported.body().toString()).images[0].original.key).toBe(saved!.key)
      // An older empty snapshot may arrive after the server-side import claim.
      await serveVaultRefs(request('POST', '/', JSON.stringify({ profileId: 'profile-b-5678', keys: [] })), new FakeResponse() as unknown as ServerResponse, config)
      const deleted = new FakeResponse()
      await serveVaultDelete(request('POST', '/', JSON.stringify({ profileId: 'profile-a-1234', keys: [], deleteKeys: [saved!.key], confirm: true })), deleted as unknown as ServerResponse, config)
      expect(await readOriginal(config, saved!.key)).toBeDefined()
      expect(JSON.parse(deleted.body().toString()).removed).toBe(0)
    } finally { for (const dispose of cleanup.reverse()) dispose() }
  })
  it('serves an original with immutable headers and a 304 on ETag match', async () => {
    const config = await makeConfig()
    const saved = await saveOriginal(config, { data: new Uint8Array([9, 8, 7]), mediaType: 'image/png' })
    const res = new FakeResponse()
    await serveVault(request('GET', '/plugins/dsh-image-gen/vault?key=' + saved!.key + '&mediaType=image%2Fpng'), res as unknown as ServerResponse, config)
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toBe('image/png')
    expect(res.headers['cache-control']).toContain('immutable')
    expect(res.headers.etag).toBe('"sha256:' + saved!.key + '"')
    expect(Array.from(res.body())).toEqual([9, 8, 7])

    const cached = new FakeResponse()
    const req = request('GET', '/plugins/dsh-image-gen/vault?key=' + saved!.key)
    ;(req.headers as Record<string, string>)['if-none-match'] = '"sha256:' + saved!.key + '"'
    await serveVault(req, cached as unknown as ServerResponse, config)
    expect(cached.status).toBe(304)
    expect(cached.body().length).toBe(0)
  })

  it('rejects malformed keys and reports missing files', async () => {
    const config = await makeConfig()
    const bad = new FakeResponse()
    await serveVault(request('GET', '/plugins/dsh-image-gen/vault?key=nope'), bad as unknown as ServerResponse, config)
    expect(bad.status).toBe(400)
    const missing = new FakeResponse()
    await serveVault(request('GET', '/plugins/dsh-image-gen/vault?key=' + 'a'.repeat(64)), missing as unknown as ServerResponse, config)
    expect(missing.status).toBe(404)
    // A vault that is switched off says so; a client must not read it as a file that is gone.
    const stored = await saveOriginal(config, { data: new Uint8Array([7]), mediaType: 'image/png' })
    const disabled = new FakeResponse()
    await serveVault(request('GET', '/plugins/dsh-image-gen/vault?key=' + stored!.key), disabled as unknown as ServerResponse, { ...config, enabled: false })
    expect(disabled.status).toBe(503)
    expect(JSON.parse(disabled.body().toString())).toEqual({ error: 'vault-disabled' })
  })

  it('syncs references without deleting originals', async () => {
    const config = await makeConfig()
    const kept = await saveOriginal(config, { data: new Uint8Array([1]), mediaType: 'image/png' })
    const unreferenced = await saveOriginal(config, { data: new Uint8Array([2]), mediaType: 'image/png' })
    const res = new FakeResponse()
    await serveVaultRefs(request('POST', '/plugins/dsh-image-gen/vault-refs', JSON.stringify({ profileId: 'profile-a-1234', keys: [kept!.key] })), res as unknown as ServerResponse, config)
    expect(res.status).toBe(200)
    expect(JSON.parse(res.body().toString())).toMatchObject({ removed: 0, bytes: 0 })
    expect(await readOriginal(config, kept!.key)).toBeDefined()
    expect(await readOriginal(config, unreferenced!.key)).toBeDefined()
  })

  it('deletes only keys unreferenced by every profile', async () => {
    const config = await makeConfig()
    const kept = await saveOriginal(config, { data: new Uint8Array([1]), mediaType: 'image/png' })
    const deleted = await saveOriginal(config, { data: new Uint8Array([2]), mediaType: 'image/png' })
    await serveVaultRefs(request('POST', '/plugins/dsh-image-gen/vault-refs', JSON.stringify({ profileId: 'profile-a-1234', keys: [kept!.key, deleted!.key] })), new FakeResponse() as unknown as ServerResponse, config)

    const res = new FakeResponse()
    await serveVaultDelete(request('POST', '/plugins/dsh-image-gen/vault-delete', JSON.stringify({
      profileId: 'profile-a-1234',
      keys: [kept!.key],
      deleteKeys: [deleted!.key],
      confirm: true,
    })), res as unknown as ServerResponse, config)
    expect(res.status).toBe(200)
    expect(JSON.parse(res.body().toString())).toEqual({ removed: 1, bytes: 1 })
    expect(await readOriginal(config, kept!.key)).toBeDefined()
    expect(await readOriginal(config, deleted!.key)).toBeUndefined()
  })

  it('keeps an original that another profile still references', async () => {
    const config = await makeConfig()
    const kept = await saveOriginal(config, { data: new Uint8Array([1]), mediaType: 'image/png' })
    const shared = await saveOriginal(config, { data: new Uint8Array([2]), mediaType: 'image/png' })
    await serveVaultRefs(request('POST', '/plugins/dsh-image-gen/vault-refs', JSON.stringify({ profileId: 'profile-a-1234', keys: [kept!.key, shared!.key] })), new FakeResponse() as unknown as ServerResponse, config)
    await serveVaultRefs(request('POST', '/plugins/dsh-image-gen/vault-refs', JSON.stringify({ profileId: 'profile-b-5678', keys: [shared!.key] })), new FakeResponse() as unknown as ServerResponse, config)

    const blocked = new FakeResponse()
    await serveVaultDelete(request('POST', '/plugins/dsh-image-gen/vault-delete', JSON.stringify({
      profileId: 'profile-a-1234',
      keys: [kept!.key],
      deleteKeys: [shared!.key],
      confirm: true,
    })), blocked as unknown as ServerResponse, config)
    expect(JSON.parse(blocked.body().toString())).toEqual({ removed: 0, bytes: 0 })
    expect(await readOriginal(config, shared!.key)).toBeDefined()

    const allowed = new FakeResponse()
    await serveVaultDelete(request('POST', '/plugins/dsh-image-gen/vault-delete', JSON.stringify({
      profileId: 'profile-b-5678',
      keys: [],
      deleteKeys: [shared!.key],
      confirm: true,
    })), allowed as unknown as ServerResponse, config)
    expect(JSON.parse(allowed.body().toString())).toEqual({ removed: 1, bytes: 1 })
  })

  it('does not delete when a legacy client omits profileId', async () => {
    const config = await makeConfig()
    const original = await saveOriginal(config, { data: new Uint8Array([1]), mediaType: 'image/png' })
    const res = new FakeResponse()
    await serveVaultRefs(request('POST', '/plugins/dsh-image-gen/vault-refs', JSON.stringify({ keys: [] })), res as unknown as ServerResponse, config)
    expect(res.status).toBe(200)
    expect(JSON.parse(res.body().toString())).toEqual({ removed: 0, bytes: 0 })
    expect(await readOriginal(config, original!.key)).toBeDefined()
  })

  it('adopts pre-existing originals into the legacy profile', async () => {
    const config = await makeConfig()
    const old = await saveOriginal(config, { data: new Uint8Array([7]), mediaType: 'image/png' })
    const sync = new FakeResponse()
    await serveVaultRefs(request('POST', '/plugins/dsh-image-gen/vault-refs', JSON.stringify({ profileId: 'profile-a-1234', keys: [] })), sync as unknown as ServerResponse, config)
    expect(sync.status).toBe(200)

    const registry = JSON.parse(await readFile(join(config.dir, '.refs.json'), 'utf8')) as { profiles: Record<string, { keys: string[] }> }
    expect(registry.profiles['legacy-vault'].keys).toContain(old!.key)

    const res = new FakeResponse()
    await serveVaultDelete(request('POST', '/plugins/dsh-image-gen/vault-delete', JSON.stringify({
      profileId: 'profile-a-1234',
      keys: [],
      deleteKeys: [old!.key],
      confirm: true,
    })), res as unknown as ServerResponse, config)
    expect(JSON.parse(res.body().toString())).toEqual({ removed: 0, bytes: 0 })
    expect(await readOriginal(config, old!.key)).toBeDefined()
    // One upgraded browser claiming a legacy key cannot speak for another
    // legacy browser that has not opened yet.
    await serveVaultRefs(request('POST', '/', JSON.stringify({ profileId: 'profile-a-1234', keys: [old!.key] })), new FakeResponse() as unknown as ServerResponse, config)
    await serveVaultDelete(request('POST', '/', JSON.stringify({ profileId: 'profile-a-1234', keys: [], deleteKeys: [old!.key], confirm: true })), new FakeResponse() as unknown as ServerResponse, config)
    expect(await readOriginal(config, old!.key)).toBeDefined()
  })

  it('keeps generated originals deletable when the first browser claim arrives after several were stored', async () => {
    const config = await makeConfig()
    // A file from before any registry existed stays protected as legacy.
    const old = await saveOriginal(config, { data: new Uint8Array([7]), mediaType: 'image/png' })
    const webp = { attachmentId: 'sha256:webp' as never, mediaType: 'image/webp' as const, bytes: 48 }
    const warn = vi.fn()
    const keys: string[] = []
    for (const frames of [2, 3, 4]) {
      const saved = await keepGeneratedOriginal(config, { data: gifBytes(frames), mediaType: 'image/gif' }, webp, undefined, warn)
      keys.push(saved!.key)
    }
    expect(warn).not.toHaveBeenCalled()
    // Cards claim one key at a time; the first claim is the first sync this vault sees.
    for (const key of keys) {
      const res = new FakeResponse()
      await serveVaultRefs(request('POST', '/', JSON.stringify({ profileId: 'profile-a-1234', keys: [key] })), res as unknown as ServerResponse, config)
      expect(res.status).toBe(200)
    }
    const registry = JSON.parse(await readFile(join(config.dir, '.refs.json'), 'utf8')) as { profiles: Record<string, { keys: string[] }> }
    expect(registry.profiles['legacy-vault']?.keys).toEqual([old!.key])
    expect(registry.profiles['profile-a-1234']?.keys).toEqual(keys)

    const res = new FakeResponse()
    await serveVaultDelete(request('POST', '/', JSON.stringify({ profileId: 'profile-a-1234', keys: [keys[0], keys[2]], deleteKeys: [keys[1]], confirm: true })), res as unknown as ServerResponse, config)
    expect(JSON.parse(res.body().toString())).toMatchObject({ removed: 1 })
    expect(await readOriginal(config, keys[1]!)).toBeUndefined()
    expect(await readOriginal(config, keys[0]!)).toBeDefined()
    expect(await readOriginal(config, old!.key)).toBeDefined()
  })

  it('does not rewrite the registry when a sync adds nothing new', async () => {
    const config = await makeConfig()
    const kept = await saveOriginal(config, { data: new Uint8Array([1]), mediaType: 'image/png' })
    const sync = (key: string) => serveVaultRefs(request('POST', '/', JSON.stringify({ profileId: 'profile-a-1234', keys: [key] })), new FakeResponse() as unknown as ServerResponse, config)
    await sync(kept!.key)
    let registryWrites = 0
    io.beforeRename = target => { if (target.endsWith('.refs.json')) registryWrites += 1 }
    await sync(kept!.key)
    expect(registryWrites).toBe(0)
    const more = await saveOriginal(config, { data: new Uint8Array([2]), mediaType: 'image/png' })
    await sync(more!.key)
    expect(registryWrites).toBe(1)
  })

  it('does not delete when the registry is corrupt', async () => {
    const config = await makeConfig()
    const original = await saveOriginal(config, { data: new Uint8Array([1]), mediaType: 'image/png' })
    await writeFile(join(config.dir, '.refs.json'), '{not-json')
    const res = new FakeResponse()
    await serveVaultDelete(request('POST', '/plugins/dsh-image-gen/vault-delete', JSON.stringify({
      profileId: 'profile-a-1234',
      keys: [],
      deleteKeys: [original!.key],
      confirm: true,
    })), res as unknown as ServerResponse, config)
    expect(res.status).toBe(409)
    expect(await readOriginal(config, original!.key)).toBeDefined()
  })

  it.each([
    { keys: 'not-an-array', updatedAt: 1 },
    { keys: ['invalid-key'], updatedAt: 1 },
    { keys: [], updatedAt: 'invalid-time' },
  ])('preserves files and the registry when another profile is malformed: %j', async malformed => {
    const config = await makeConfig()
    const original = await saveOriginal(config, { data: new Uint8Array([4, 5]), mediaType: 'image/png' })
    const contents = JSON.stringify({ version: 1, profiles: {
      'profile-a-1234': { keys: [original!.key], updatedAt: 1 },
      'profile-b-5678': malformed,
    } })
    await writeFile(join(config.dir, '.refs.json'), contents)
    const res = new FakeResponse()
    await serveVaultDelete(request('POST', '/plugins/dsh-image-gen/vault-delete', JSON.stringify({
      profileId: 'profile-a-1234', keys: [], deleteKeys: [original!.key], confirm: true,
    })), res as unknown as ServerResponse, config)
    expect(res.status).toBe(409)
    expect(await readFile(join(config.dir, '.refs.json'), 'utf8')).toBe(contents)
    expect(await readOriginal(config, original!.key)).toBeDefined()
  })

  it('refuses deletion when no reference registry exists', async () => {
    const config = await makeConfig()
    const original = await saveOriginal(config, { data: new Uint8Array([3]), mediaType: 'image/png' })
    const res = new FakeResponse()
    await serveVaultDelete(request('POST', '/plugins/dsh-image-gen/vault-delete', JSON.stringify({
      profileId: 'profile-a-1234', keys: [], deleteKeys: [original!.key], confirm: true,
    })), res as unknown as ServerResponse, config)
    expect(res.status).toBe(409)
    expect(await readOriginal(config, original!.key)).toBeDefined()
  })

  it('never acknowledges a new reference to an original removed by a racing deletion', async () => {
    const config = await makeConfig()
    const original = await saveOriginal(config, { data: new Uint8Array([8, 9]), mediaType: 'image/png' })
    await serveVaultRefs(request('POST', '/plugins/dsh-image-gen/vault-refs', JSON.stringify({
      profileId: 'profile-a-1234', keys: [original!.key],
    })), new FakeResponse() as unknown as ServerResponse, config)
    let entered!: () => void, release!: () => void
    const held = new Promise<void>(resolve => { entered = resolve })
    const resume = new Promise<void>(resolve => { release = resolve })
    let paused = false
    io.beforeReadDirectory = async path => {
      if (path !== config.dir || paused) return
      paused = true
      entered()
      await resume
    }
    const deleted = new FakeResponse(), synced = new FakeResponse()
    const deleting = serveVaultDelete(request('POST', '/plugins/dsh-image-gen/vault-delete', JSON.stringify({
      profileId: 'profile-a-1234', keys: [], deleteKeys: [original!.key], confirm: true,
    })), deleted as unknown as ServerResponse, config)
    await held
    const syncing = serveVaultRefs(request('POST', '/plugins/dsh-image-gen/vault-refs', JSON.stringify({
      profileId: 'profile-b-5678', keys: [original!.key],
    })), synced as unknown as ServerResponse, config)
    release()
    await Promise.all([deleting, syncing])
    const retained = await readOriginal(config, original!.key)
    if (synced.status === 200) expect(retained).toBeDefined()
    else expect(synced.status).toBe(410)
    expect(deleted.status).toBe(200)
  })

  it('retains the old registry and original if the atomic replacement fails', async () => {
    const config = await makeConfig()
    const original = await saveOriginal(config, { data: new Uint8Array([1, 2, 3]), mediaType: 'image/png' })
    await serveVaultRefs(request('POST', '/plugins/dsh-image-gen/vault-refs', JSON.stringify({
      profileId: 'profile-a-1234', keys: [original!.key],
    })), new FakeResponse() as unknown as ServerResponse, config)
    const previous = await readFile(join(config.dir, '.refs.json'), 'utf8')
    io.beforeRename = target => {
      if (target === join(config.dir, '.refs.json')) throw Object.assign(new Error('file locked'), { code: 'EPERM' })
    }
    const res = new FakeResponse()
    await serveVaultDelete(request('POST', '/plugins/dsh-image-gen/vault-delete', JSON.stringify({
      profileId: 'profile-a-1234', keys: [], deleteKeys: [original!.key], confirm: true,
    })), res as unknown as ServerResponse, config)
    expect(res.status).toBe(409)
    expect(await readFile(join(config.dir, '.refs.json'), 'utf8')).toBe(previous)
    expect(await readOriginal(config, original!.key)).toBeDefined()
  })

  it('refuses nonexistent new references without replacing the previous registry', async () => {
    const config = await makeConfig()
    const original = await saveOriginal(config, { data: new Uint8Array([4]), mediaType: 'image/png' })
    await serveVaultRefs(request('POST', '/plugins/dsh-image-gen/vault-refs', JSON.stringify({
      profileId: 'profile-a-1234', keys: [original!.key],
    })), new FakeResponse() as unknown as ServerResponse, config)
    const previous = await readFile(join(config.dir, '.refs.json'), 'utf8')
    const res = new FakeResponse()
    await serveVaultRefs(request('POST', '/plugins/dsh-image-gen/vault-refs', JSON.stringify({
      profileId: 'profile-b-5678', keys: ['f'.repeat(64)],
    })), res as unknown as ServerResponse, config)
    expect(res.status).toBe(410)
    expect(JSON.parse(res.body().toString())).toEqual({ error: 'original-missing' })
    expect(await readFile(join(config.dir, '.refs.json'), 'utf8')).toBe(previous)
  })

  it('tells a claim for an original that is not on disk apart from a registry no profile can write', async () => {
    const config = await makeConfig()
    const original = await saveOriginal(config, { data: new Uint8Array([6]), mediaType: 'image/png' })
    const claim = (keys: string[]) => {
      const res = new FakeResponse()
      return serveVaultRefs(request('POST', '/plugins/dsh-image-gen/vault-refs', JSON.stringify({ profileId: 'profile-a-1234', keys })), res as unknown as ServerResponse, config).then(() => res)
    }
    // A corrupt registry cannot vouch for any key, present or not: 409 either way, never a verdict on the file.
    await writeFile(join(config.dir, '.refs.json'), '{not-json')
    expect((await claim([original!.key])).status).toBe(409)
    expect((await claim(['f'.repeat(64)])).status).toBe(409)
    expect(JSON.parse((await claim(['f'.repeat(64)])).body().toString())).toEqual({ error: 'registry-unavailable' })
    // A missing registry is rebuilt, so the verdict is about the file again.
    await rm(join(config.dir, '.refs.json'))
    expect((await claim(['f'.repeat(64)])).status).toBe(410)
    expect((await claim([original!.key])).status).toBe(200)
  })
});
