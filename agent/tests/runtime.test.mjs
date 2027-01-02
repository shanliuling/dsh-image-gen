import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomBytes, randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { ListRootsRequestSchema } from '@modelcontextprotocol/sdk/types.js'

const cli = process.env.TEST_PACKED_CLI ?? fileURLToPath(new URL('../dist/cli.mjs', import.meta.url))
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const image = Buffer.from(png, 'base64')
const secret = 'only-in-test-credentials'
const json = JSON.stringify
const run = promisify(execFile)
const read = async path => JSON.parse(await readFile(path, 'utf8'))

async function sandbox(t) {
  const home = await realpath(await mkdtemp(join(tmpdir(), 'img-agent-')))
  const cleanup = []
  t.after(async () => {
    for (const fn of cleanup) await fn()
    await rm(home, { recursive: true, force: true, maxRetries: 3 })
  })
  t.closeAgent = fn => cleanup.push(fn)
  const root = join(home, 'my project')
  await mkdir(root)
  const env = { ...process.env, HOME: home, USERPROFILE: home, DSH_HOME: join(home, '.dsh'),
    IMGGEN_VAULT_KEY: randomBytes(32).toString('base64'),
    IMGGEN_STILL_KEY: secret, IMGGEN_FILM_KEY: secret, IMGGEN_GOOGLE_KEY: secret, IMGGEN_CUSTOM_KEY: secret }
  delete env.DSH_SHELL
  delete env.DSH_SESSION_ID
  const command = async (...args) => {
    const { stdout } = await run(process.execPath, [cli, ...args], { cwd: root, env, timeout: 20000 })
    return JSON.parse(stdout)
  }
  const invoke = (tool, input = {}) => command(tool, json(input), '--workspace', root)
  const configure = async (channel, ...flags) => {
    const path = join(home, 'channel.json')
    await writeFile(path, json(channel))
    return command('configure', path, ...flags)
  }
  return { root, home, env, command, invoke, configure }
}

async function connect(t, root, env, nodeArgs = [], capabilities = {}, flags = [], name = 'test') {
  const client = new Client({ name, version: '1.0.0' }, { capabilities })
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [...nodeArgs, cli, 'mcp', '--workspace', root, ...flags], env }))
  t.closeAgent(() => client.close())
  return {
    client,
    call: async (name, args = {}) => {
      const result = await client.callTool({ name, arguments: args })
      assert.ok(!result.isError, result.content[0].text)
      return JSON.parse(result.content[0].text)
    },
  }
}

async function browserClient(t, root, env) {
  const dir = await mkdtemp(join(env.HOME, 'browser-'))
  const mock = join(dir, 'open-test.mjs')
  const launch = join(dir, 'private-test-session')
  await writeFile(mock, `
    import api from 'node:child_process'
    import { syncBuiltinESMExports } from 'node:module'
    import { writeFileSync } from 'node:fs'
    api.execFile = async (_cmd, args, _options, cb) => {
      try {
        const url = new URL(args.at(-1))
        const origin = url.origin
        const headers = { origin, 'content-type': 'application/json' }
        const res = await fetch(origin + '/api/session', { method: 'POST', body: '{}',
          headers: { ...headers, authorization: 'Bearer ' + url.hash.slice(1) } })
        const base = origin + (await res.json()).base
        headers.cookie = res.headers.get('set-cookie').split(';')[0]
        if (url.searchParams.get('page') !== 'canvas') throw new Error('Unexpected browser launch')
        writeFileSync(${json(launch)}, JSON.stringify({ base, headers }))
        cb(null)
      } catch (e) { console.error('Mock browser failed:', e.cause?.code ?? e.cause?.message ?? e.code ?? e.name); cb(e) }
    }
    syncBuiltinESMExports()`)
  const mcp = await connect(t, root, env, ['--import', pathToFileURL(mock).href])
  return { ...mcp, async browser(sessionId) {
    const open = await mcp.client.callTool({ name: 'open_workbench', arguments: {},
      ...(sessionId && { _meta: { 'com.qoder/turnContext': { sessionId } } }) })
    assert.ok(!open.isError, open.content[0].text)
    const { base, headers } = await read(launch)
    const post = async (path, data = {}, status = 200, extra = {}) => {
      const res = await fetch(base + 'api/local/' + path, { method: 'POST', headers: { ...headers, ...extra }, body: json(data) })
      const text = await res.text()
      assert.equal(res.status, status, path + ' ' + text.slice(0, 180))
      return text ? JSON.parse(text) : null
    }
    return { post, base, headers }
  } }
}

async function panelEnv(t, setup) {
  const s = await sandbox(t)
  const nodeArgs = await setup?.(s) ?? []
  const { client, call } = await connect(t, s.root, s.env, nodeArgs, appCapabilities)
  const resource = (await client.readResource({ uri: 'ui://dsh-image-gen/workbench.html' })).contents[0]
  const [origin] = resource._meta.ui.csp.frameDomains
  const tool = (name, args = {}, sessionId = 'A') => client.callTool({
    name, arguments: args, _meta: { 'com.qoder/turnContext': { sessionId } },
  })
  const post = async (path, value = {}, status = 200) => {
    const r = await fetch(origin + path, {
      method: 'POST', headers: { origin, 'Content-Type': 'application/json' }, body: json(value),
    })
    assert.equal(r.status, status, path.split('/').at(-1))
    return r.json()
  }
  async function claim(res, thread = 'A') {
    assert.ok(!res.isError, res.content[0].text)
    const pair = await post('/api/panel/start')
    const linked = await tool('connect_workbench_view', { view: res.structuredContent.view.id, challenge: pair.challenge }, thread)
    assert.ok(!linked.isError)
    return post('/api/panel/claim', pair)
  }
  const attach = async (res, thread) => (await claim(res, thread)).base
  const work = await attach(await tool('open_workbench'))
  const local = (op, payload) => post(work + 'api/local/' + op, payload)
  const cfg = async (settings, refs = []) => {
    let { revision } = await local('settings', { action: 'read' })
    for (const [key, value] of Object.entries(settings)) {
      const result = await local('settings', { action: 'write', revision, key, value })
      assert.ok(result.revision, key)
      revision = result.revision
    }
    for (const ref of refs) assert.ok((await local('settings', { action: 'set', ref, revision, value: secret })).ok)
  }
  return { ...s, client, call, tool, attach, claim, post, local, cfg, origin, work }
}
const canvas = { visible: true, canvas: true }

if (process.env.IMGGEN_TEST_BROWSER === '1') {
  const { registerBrowserTests } = await import('./workbench.browser.mjs')
  registerBrowserTests({ panelEnv, relay })
}

test('reserved channel IDs, broken legacy config and explicit workspace validation', async t => {
  const { home, root, command, configure, invoke } = await sandbox(t)
  const file = join(home, '.dsh-image-gen-agent', 'config.json')
  const channel = { id: 'vault', kind: 'image', provider: 'openai-compat', model: 'stub', baseURL: 'https://example.org' }
  await assert.rejects(configure(channel, '--apply'), /reserved/)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, json({ defaults: { image: 'vault' }, channels: [channel] }))
  const blocked = (await invoke('status')).channels.find(c => c.id === 'vault')
  assert.equal(blocked.ready, false)
  assert.equal(blocked.keyEnv, undefined)
  await assert.rejects(invoke('generate_image', { prompt: 'blocked' }), /reserved/)
  await writeFile(file, '{')
  assert.ok((await invoke('status')).legacyWarning)
  await assert.rejects(invoke('generate_image', { prompt: 'blocked' }), /config.json/)
  for (const host of ['generic', 'qoder', 'workbuddy-desktop'])
    await assert.rejects(command('setup', '--host', host, '--workspace', home))
  await assert.rejects(command('status', '--workspace', file))
  assert.equal((await command('status', '--workspace', '.')).workspace, root)
})

test('ambiguous names require explicit channel selection', async t => {
  const { cfg, call, configure } = await panelEnv(t)
  const old = await relay(t), cur = await relay(t)
  await configure({ id: 'google', kind: 'image', provider: 'openai-compat', model: 'legacy', baseURL: old.baseURL }, '--apply')
  await cfg({ provider: 'google', googleNative: true, googleEndpoint: cur.baseURL, googleModel: 'gemini-2.5-flash-image' }, ['GEMINI_API_KEY'])
  const status = await call('status')
  assert.equal(status.defaults.image, undefined)
  assert.equal(status.ambiguousDefaults.image, 'google')
  const ids = status.channels.map(c => c.id)
  assert.ok(ids.includes('legacy:google') && ids.includes('native:google'))
  await assert.rejects(call('generate_image', { prompt: 'local' }), /legacy:google/)
  await assert.rejects(call('generate_image', { prompt: 'local', channel: 'google' }), /legacy:google/)
  await call('generate_image', { prompt: 'local', channel: 'legacy:google' })
  await call('generate_image', { prompt: 'local', channel: 'native:google' })
  assert.deepEqual([old.requests.length, cur.requests.length], [1, 1])
})

test('one damaged credential does not prevent a relay from using its server default model', async t => {
  const { cfg, call, home } = await panelEnv(t)
  const { baseURL, requests } = await relay(t)
  await cfg({ provider: 'openai-compat', openaiCompatBaseURL: baseURL, openaiCompatModel: '' }, ['DSH_IMAGE_GEN_OPENAI_COMPAT_KEY'])
  const bad = join(home, '.dsh-image-gen-agent', 'vault', 'GEMINI_API_KEY.enc')
  await writeFile(bad, 'invalid-fixture')
  const status = await call('status')
  const google = status.channels.find(c => c.id === 'google')
  assert.equal(google.ready, false)
  assert.ok(google.problem)
  assert.ok(!json(status).includes('invalid-fixture'))
  await assert.rejects(call('generate_image', { channel: 'google', prompt: 'blocked' }), /密钥/)
  const a = await call('generate_image', { prompt: 'first' })
  const b = await call('generate_image', { prompt: 'second' })
  assert.equal(requests.length, 2)
  assert.equal(JSON.parse(requests[0].body).model, undefined)
  assert.equal(a.assetId, 'gallery:' + a.galleryId)
  assert.notEqual(a.assetId, b.assetId)
  assert.equal(await readFile(bad, 'utf8'), 'invalid-fixture')
})

test('a delayed result is saved but never forwarded to a replacement editor in the same conversation', { timeout: 20000 }, async t => {
  const { local, attach, tool, configure, post } = await panelEnv(t)
  const buildId = JSON.parse((await tool('status')).content[0].text).buildId
  assert.match(buildId, /^[a-f0-9]{12}$/)
  assert.equal((await local('workspace')).buildId, buildId)
  const started = Promise.withResolvers(), release = Promise.withResolvers()
  const { baseURL } = await relay(t, png, () => { started.resolve(); return release.promise })
  await configure({ id: 'still', kind: 'image', provider: 'openai-compat', model: 'img', baseURL }, '--apply')
  assert.ok((await local('events', canvas)).allowed)
  const pending = tool('generate_image', { prompt: 'keep in gallery' })
  let replacement
  const poll = () => post(replacement + 'api/local/events', { ...canvas, foreground: true })
  try {
    await Promise.race([started.promise, pending.then(() => assert.fail('request did not reach the provider'))])
    replacement = await attach(await tool('open_workbench'))
    assert.ok((await poll()).allowed)
    assert.ok((await local('events', { ...canvas, connection: true })).busy)
  } finally { release.resolve() }
  const result = await pending
  assert.ok(!result.isError, result.content[0].text)
  assert.ok(result.structuredContent.view.id)
  assert.ok(result.structuredContent.assetId)
  assert.deepEqual((await poll()).items, [])
  await tool('add_image_to_canvas', { assetId: result.structuredContent.assetId })
  assert.equal((await poll()).items.length, 1)
})

test('re-enabling a canvas requires a current selection before an edit can be sent', async t => {
  const { local, tool, work, origin, post, cfg } = await panelEnv(t)
  const { baseURL, requests } = await relay(t)
  await cfg({ provider: 'openai-compat', openaiCompatModel: 'mock', openaiCompatBaseURL: baseURL }, ['DSH_IMAGE_GEN_OPENAI_COMPAT_KEY'])
  const { workspaceId } = await local('workspace')
  const state = work + 'plugins/dsh-image-gen/canvas-state'
  const snapshot = { workspaceId, clientInstance: 'reauth', connected: true, updatedAt: Date.now(), nodeCount: 1 }
  assert.ok((await local('events', canvas)).allowed)
  await post(state, { ...snapshot, selection: { count: 1, kinds: ['image'] }, selectionStatus: 'ready',
    selectionImage: 'data:image/png;base64,' + png })
  await local('access', { allowed: false })
  await local('access', { allowed: true })
  assert.equal((await (await fetch(origin + state + '?clientInstance=reauth')).json()).known, false)
  assert.ok((await tool('canvas_state')).isError)
  assert.ok((await tool('edit_image', { source: 'canvas_selection', prompt: 'avoid stale selection' })).isError)
  assert.equal(requests.length, 0)
  await post(state, { ...snapshot, updatedAt: Date.now(), selection: { count: 0, kinds: [] } })
  assert.equal(JSON.parse((await tool('canvas_state')).content[0].text).selectionCount, 0)
})

test('a completed video stays in history when its original canvas has been replaced', { timeout: 20000 }, async t => {
  const { local, tool, cfg, attach, post } = await panelEnv(t)
  const { baseURL } = await relay(t)
  const keyRef = 'DSH_VIDEO_GEN_OPENAI_COMPAT_KEY'
  await cfg({ videoChannels: { 'openai-compat:default': { label: 'clip', model: 'vid', baseURL, keyRef } } }, [keyRef])
  const before = await local('events', { ...canvas, gallery: true })
  const submitted = await tool('generate_video', { prompt: 'clouds' })
  assert.ok(!submitted.isError, submitted.content[0].text)
  const next = await attach(await tool('open_workbench'))
  const events = () => post(next + 'api/local/events', { ...canvas, foreground: true, gallery: true })
  assert.ok((await events()).allowed)
  for (let i = 0; i < 40; i++) {
    const clip = await tool('video_result', { taskId: submitted.structuredContent.taskId })
    if (clip.structuredContent?.view) {
      const now = await events()
      assert.notEqual(now.videoRevision, before.videoRevision)
      assert.deepEqual(now.items, [])
      return
    }
    await new Promise(resolve => setTimeout(resolve, 130))
  }
  assert.fail('Expected a playable clip')
})

test('a stopped MCP process cannot permanently block saving a project', async t => {
  const { home, local } = await panelEnv(t)
  const { workspaceId } = await local('workspace')
  const lock = join(home, '.dsh-image-gen-agent', workspaceId + '-favorites.lock')
  const { stdout } = await run(process.execPath, ['-p', 'process.pid'])
  await writeFile(lock, stdout.trim() + '-0123456789abcdef')
  assert.deepEqual(await local('favorites'), { revision: 0, value: null })
  assert.equal((await local('favorites', { revision: 0, value: { videos: [] } })).revision, 1)
  assert.equal(existsSync(lock), false)
})

test('64 previews cannot evict the active workbench or its authorization', async t => {
  const { local, origin, attach, tool, configure } = await panelEnv(t)
  const { baseURL } = await relay(t)
  await configure({ id: 'still', kind: 'image', provider: 'openai-compat', model: 'img', baseURL }, '--apply')
  assert.ok((await local('events', canvas)).allowed)
  const first = await tool('generate_image', { prompt: 'preview' })
  for (let i = 0; i < 64; i++) {
    const path = await attach(first)
    assert.equal((await fetch(origin + path + 'result')).status, 200)
    assert.ok((await local('events', canvas)).allowed)
  }
  assert.ok((await local('canvas', { revision: 0, value: { nodes: [] } })).revision)
  await tool('generate_image', { prompt: 'after previews' })
  assert.equal((await local('events', canvas)).items[0].prompt, 'after previews')
  assert.equal((await local('access', { allowed: false })).allowed, false)
})

test('gallery keeps targets, long prompts, edit lineage and provider-specific sizes', async t => {
  const { local, origin, post, work, tool, cfg } = await panelEnv(t)
  const a = await relay(t), b = await relay(t)
  await cfg({
    provider: 'openai-compat', openaiCompatBaseURL: a.baseURL, openaiCompatModel: 'mock',
    openaiCompatChannels: [{ id: 'b', label: 'B', keyRef: 'DSH_IMAGE_GEN_OPENAI_COMPAT_KEY_B', baseURL: b.baseURL, model: 'mock' }],
    seedreamBaseURL: a.baseURL, saveToWorkspace: false,
  }, ['DSH_IMAGE_GEN_OPENAI_COMPAT_KEY', 'DSH_IMAGE_GEN_OPENAI_COMPAT_KEY_B', 'ARK_API_KEY'])
  const gallery = work + 'plugins/dsh-image-gen/gallery'
  const readGallery = async () => (await (await fetch(origin + gallery)).json()).records
  const events = () => local('events', { ...canvas, gallery: true })
  const initial = await events()
  const prompt = 'a'.repeat(8001)
  const first = await tool('generate_image', { channel: 'openai-compat:b', prompt, size: '1536x1024' })
  assert.ok(!first.isError, first.content[0].text.slice(0, 160))
  assert.notEqual((await events()).galleryRevision, initial.galleryRevision)
  const [record] = await readGallery()
  assert.equal(record.channel, 'b')
  assert.equal(record.prompt, prompt)
  assert.match(record.output, /1536x1024/)
  assert.equal(record.savedTo, undefined)
  assert.equal(record.channelRevision, (await local('image-targets')).find(c => c.channel === 'b').channelRevision)
  assert.ok((await post(gallery, { records: [{ ...record, isFavorite: true }] })).ok)
  assert.deepEqual((await readGallery())[0], { ...record, isFavorite: true })
  assert.equal(a.requests.length, 0)
  assert.equal(b.requests.length, 1)
  const edit = await tool('edit_image', { channel: 'seedream', size: '4K', prompt: 'edit', references: ['gallery:' + record.id] })
  assert.ok(!edit.isError, edit.content[0].text)
  const ids = [record.attachment.attachmentId]
  assert.deepEqual((await events()).items[0].sourceAttachmentIds, ids)
  assert.deepEqual((await readGallery()).find(item => item.id === edit.structuredContent.galleryId).sourceAttachmentIds, ids)
  await tool('generate_image', { channel: 'seedream', size: '4K', prompt: 'still' })
  await tool('generate_images', { channel: 'seedream', size: '4K', prompts: ['one', 'two'] })
  assert.deepEqual(a.requests.map(request => JSON.parse(request.body).size), ['4K', '4K', '4K', '4K'])
})

test('browser deliveries are private to the owning page and conversation', async t => {
  const { root, env, configure } = await sandbox(t)
  const { baseURL } = await relay(t)
  await configure({ id: 'still', kind: 'image', provider: 'openai-compat', model: 'img', baseURL }, '--apply')
  const { client, browser } = await browserClient(t, root, env)
  const a = await browser('A'), b = await browser('B'), c = await browser('A')
  assert.notEqual(a.base, c.base)
  assert.ok((await a.post('events', canvas)).allowed)
  const res = await client.callTool({ name: 'generate_image', arguments: { prompt: 'A' }, _meta: { 'com.qoder/turnContext': { sessionId: 'A' } } })
  assert.ok(!res.isError, res.content[0].text)
  for (const other of [b, c]) {
    assert.deepEqual(await other.post('events', canvas), { allowed: false, items: [] })
    await other.post('release')
  }
  assert.equal((await a.post('events', canvas)).items.length, 1)
  const peer = await (await browserClient(t, root, env)).browser()
  assert.equal((await peer.post('events', canvas)).allowed, false)
  assert.ok((await peer.post('access', { allowed: true })).allowed)
  assert.ok((await peer.post('events', canvas)).allowed)
  await a.post('access', { allowed: false })
  assert.equal((await peer.post('events', canvas)).allowed, false)
})

test('logout during a subscription refresh invalidates the pending commit', async t => {
  const { home, call, tool, work, post } = await panelEnv(t, async ({ home }) => {
    const mock = join(home, 'sub-fixture.mjs')
    const dir = join(home, '.dsh-image-gen-agent', 'subscriptions')
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'CODEX_OAUTH_1.json'), json({
      accessToken: 'expired-test', refreshToken: 'test-only', expiresAt: 1, accountId: 'test-only',
    }))
    await writeFile(mock, `
      import { writeFileSync, existsSync } from 'node:fs'
      globalThis.fetch = async url => {
        if (String(url).endsWith('/oauth/token')) {
          writeFileSync(${json(join(home, 'mock-start'))}, 'fixture')
          for (let i = 0; i < 300 && !existsSync(${json(join(home, 'mock-finish'))}); i++)
            await new Promise(r => setTimeout(r, 30))
          return Response.json({ access_token: 'fixture-next', refresh_token: 'fixture-next', expires_in: 3600 })
        }
        throw Error('unexpected generation after logout')
      }
    `)
    return ['--import', pathToFileURL(mock).href]
  })
  const profile = join(home, '.dsh-image-gen-agent', 'subscriptions', 'CODEX_OAUTH_1.json')
  const ready = async () => (await call('status')).channels.some(ch => ch.id === 'chatgpt-sub' && ch.ready)
  assert.ok(await ready())
  const running = tool('generate_image', { prompt: 'QA mock request', channel: 'chatgpt-sub' })
  const marker = join(home, 'mock-start')
  for (let k = 0; k < 120 && !existsSync(marker); k++) await new Promise(r => setTimeout(r, 30))
  assert.ok(existsSync(marker))
  const response = await post(work + 'plugins/dsh-image-gen/subscription-login', { provider: 'chatgpt-sub', action: 'logout' })
  assert.ok(response.ok && !existsSync(profile) && !await ready())
  await writeFile(join(home, 'mock-finish'), 'ok')
  const end = await running
  assert.ok(end.isError && !existsSync(profile) && !await ready())
})

test('workbench protects project data, remembers canvas access and submits images and video directly', { timeout: 30000 }, async t => {
  const { home, root, env } = await sandbox(t)
  const { requests, baseURL } = await relay(t)
  const { client, call, browser } = await browserClient(t, root, env)
  const { post, base, headers } = await browser()
  assert.equal((await fetch(base + 'workbench.js')).status, 403)
  assert.equal((await fetch(base + 'workbench.js', { headers })).status, 200)
  await post('settings', { action: 'read' }, 403, { origin: 'https://example.org' })
  await post('workspace', {}, 403, { cookie: '' })
  await post('canvas', { revision: 0, value: { nodes: ['draft'] } })
  await post('canvas', { revision: 0, value: {} }, 400)
  const openCanvas = { visible: true, canvas: true }
  assert.equal((await post('events', { visible: true, canvas: false })).allowed, false)
  assert.equal((await post('events', openCanvas)).allowed, false)
  await post('access', { allowed: true })
  assert.equal((await post('events', openCanvas)).allowed, true)
  assert.equal((await call('canvas_state')).connected, false)
  await post('release')
  assert.ok((await client.callTool({ name: 'canvas_state', arguments: {} })).isError)
  assert.equal((await post('events', openCanvas)).allowed, false)
  await post('access', { allowed: true })
  assert.equal((await post('events', openCanvas)).allowed, true)
  await post('access', { allowed: false })
  assert.equal((await post('events', openCanvas)).allowed, false)
  assert.ok((await client.callTool({ name: 'canvas_state', arguments: {} })).isError)
  await post('handoff', { prompt: 'sunrise', images: [] }, 400)
  await post('handoff', { prompt: 'sunrise', images: [], shareWithConnection: true })
  assert.equal((await call('workbench_draft')).prompt, 'sunrise')
  assert.ok((await client.callTool({ name: 'workbench_draft', arguments: {} })).isError)
  let { revision } = await post('settings', { action: 'read' })
  for (const [key, value] of Object.entries({ provider: 'openai-compat', openaiCompatModel: 'mock', openaiCompatBaseURL: baseURL })) {
    revision = (await post('settings', { revision, action: 'write', key, value })).revision
  }
  const ref = 'DSH_IMAGE_GEN_OPENAI_COMPAT_KEY'
  await post('settings', { action: 'set', ref: 'CODEX_OAUTH_1', revision, value: secret }, 400)
  await post('settings', { action: 'set', ref, revision, value: secret })
  await post('settings', { action: 'write', key: 'openaiCompatBaseURL', value: 'https://example.org/v1', revision }, 400)
  await post('settings', { action: 'write', key: 'workspaceFolder', value: '../outside', revision }, 400)
  await post('settings', { action: 'write', key: 'vaultDir', value: '../outside', revision }, 400)
  const encrypted = await readFile(join(home, '.dsh-image-gen-agent', 'vault', ref + '.enc'), 'utf8')
  assert.ok(encrypted.startsWith('image-gen:v1:') && !encrypted.includes(secret))
  const status = await call('status')
  assert.ok(!json(status).includes(secret))
  assert.equal(status.channels[0].model, 'mock')
  assert.equal(status.channels[0].ready, true)
  const denied = await client.callTool({ name: 'edit_image', arguments: { prompt: 'mist', source: 'canvas_selection' } })
  assert.ok(denied.isError)
  assert.match(denied.content[0].text, /授权/)
  assert.equal(requests.length, 0)
  const original = await call('generate_image', { prompt: 'sky' })
  assert.deepEqual(await readFile(original.path), image)
  assert.equal(dirname(original.path), join(root, 'image-gen', 'images'))
  assert.equal(requests[0].headers.authorization, 'Bearer ' + secret)
  const edit = await call('edit_image', { prompt: 'mist', references: [original.assetId] })
  assert.ok(requests[1].body.includes(image))
  assert.ok(edit.path.startsWith(root))
  const storage = await post('storage', { action: 'read' })
  const directory = join(home, '我的成品 1')
  const updated = await post('storage', { action: 'write', revision: storage.revision, value: { mode: 'custom', directory } })
  const batch = await call('generate_images', { prompts: ['bright', 'fail-me'] })
  assert.equal(batch.images.length, 1)
  assert.equal(dirname(batch.images[0].path), join(directory, 'images'))
  assert.match(batch.images[0].assetId, /^gallery:/)
  assert.equal(batch.images[0].relativePath, undefined)
  const edited = await call('edit_image', { prompt: 'sun', references: [batch.images[0].assetId] })
  assert.equal(dirname(edited.path), join(directory, 'images'))
  const canvasSave = await fetch(base + 'plugins/dsh-image-gen/save-workspace', { method: 'POST', headers,
    body: json({ attachment: edited.attachment, workspaceRoot: root }) })
  assert.equal(canvasSave.status, 200)
  assert.equal(dirname((await canvasSave.json()).savedTo), join(directory, 'images'))
  assert.deepEqual(await readFile(original.path), image)
  assert.equal(batch.failures.length, 1)
  assert.ok(!json(batch).includes(secret))
  const videoRef = 'DSH_VIDEO_GEN_OPENAI_COMPAT_KEY'
  const video = { 'openai-compat:default': { label: 'clip', model: 'vid', baseURL, keyRef: videoRef } }
  revision = (await post('settings', { revision, action: 'write', key: 'videoChannels', value: video })).revision
  await post('settings', { action: 'set', ref: videoRef, revision, value: 'video-' + secret })
  assert.equal((await call('status')).defaults.video, 'video:openai-compat:default')
  assert.equal(requests.filter(r => r.url === '/v1/videos').length, 0)
  const submit = await call('generate_video', { prompt: 'clouds' })
  assert.ok(submit.taskId)
  await post('storage', { action: 'write', revision: updated.revision, value: { mode: 'custom', directory: '' } })
  let poll
  for (let attempt = 0; attempt < 30; attempt++) {
    poll = await call('video_result', { taskId: submit.taskId })
    assert.equal(poll.taskId, submit.taskId)
    assert.doesNotMatch(poll.message, /task_ids|wait_seconds|chat player/)
    if (['failed', 'completed'].includes(poll.status)) break
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  assert.equal(poll.status, 'completed', poll.error ?? poll.message)
  assert.ok(poll.path, json(poll))
  assert.equal(dirname(poll.path), join(directory, 'videos'))
  assert.deepEqual(await readFile(poll.path), mp4())
  const videos = requests.filter(r => r.url === '/v1/videos')
  assert.equal(videos.length, 1)
  assert.equal(videos[0].headers.authorization, 'Bearer video-' + secret)
  const studioURL = base + 'plugins/dsh-image-gen/video-studio'
  const studioOutput = join(home, 'studio')
  await post('storage', { action: 'write', revision: storage.revision, value: { mode: 'custom', directory: studioOutput } })
  const workspace = await post('workspace')
  const studio = await fetch(studioURL, { method: 'POST', headers, body: json({
    requestId: randomUUID(), prompt: 'water', provider: 'openai-compat', channel: 'default',
    size: '16:9', workspaceId: workspace.workspaceId,
  }) })
  const job = await studio.json()
  assert.equal(studio.status, 202, json(job))
  let rendered
  for (let attempt = 0; attempt < 30; attempt++) {
    const { tasks } = await (await fetch(studioURL + '?poll', { headers })).json()
    rendered = tasks.find(item => item.task_id === job.task_id)
    if (rendered && ['failed', 'completed'].includes(rendered.status)) break
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  assert.equal(rendered?.status, 'completed', json(rendered))
  assert.equal(dirname(rendered.saved_to), join(studioOutput, 'videos'))
  assert.deepEqual(await readFile(rendered.saved_to), mp4())
  const upload = new FormData()
  upload.set('images', new Blob([image], { type: 'image/png' }), 'example.png')
  const imported = await fetch(base + 'plugins/dsh-image-gen/import', { method: 'POST',
    headers: { cookie: headers.cookie, origin: headers.origin }, body: upload })
  assert.equal(imported.status, 200)
  const attachment = (await imported.json()).images[0].attachment
  await post('handoff', { prompt: 'edit', images: [attachment], shareWithConnection: true })
  assert.deepEqual(await readFile(join(root, (await call('workbench_draft')).references[0])), image)
  await client.close()
  const again = await browserClient(t, root, env)
  const reopened = await again.browser()
  assert.deepEqual((await reopened.post('canvas')).value, { nodes: ['draft'] })
  assert.equal((await reopened.post('events', openCanvas)).allowed, false)
  assert.equal((await reopened.post('access', { allowed: true })).allowed, true)
  assert.equal((await reopened.post('events', openCanvas)).allowed, true)
  const other = join(home, 'other')
  await mkdir(other)
  const second = await browserClient(t, other, env)
  const otherProject = await second.browser()
  assert.equal((await otherProject.post('canvas')).value, null)
  assert.equal((await otherProject.post('events', openCanvas)).allowed, false)
  assert.ok(!existsSync(join(home, '.dsh')))
})

test('storage is private, preview is inert and writing a directory does not grant read access', async t => {
  const { home, root, env, configure, invoke } = await sandbox(t)
  const { baseURL } = await relay(t)
  await configure({ id: 'still', kind: 'image', provider: 'openai-compat', model: 'img', baseURL }, '--apply')
  const { call, browser } = await browserClient(t, root, env)
  const { post } = await browser()
  await post('storage', { action: 'read' }, 403, { cookie: '' })
  await post('storage', { action: 'choose' }, 403, { origin: 'https://example.org' })
  const { revision, images } = await post('storage', { action: 'read' })
  assert.equal(images, join(root, 'image-gen', 'images'))
  const directory = join(home, '测试 成品')
  const link = join(home, 'alias')
  await symlink(root, link, 'junction')
  for (const path of ['../abc', home, join(home, '.ssh', 'x'), join(link, 'bad')])
    await post('storage', { action: 'write', revision, value: { mode: 'custom', directory: path } }, 400)
  const value = { mode: 'custom', directory }
  const preview = await post('storage', { action: 'preview', value })
  assert.equal(preview.images, join(directory, 'images'))
  assert.ok(!existsSync(directory))
  await post('storage', { action: 'write', revision, value })
  await post('storage', { action: 'write', revision, value: { mode: 'custom', directory: '' } }, 400)
  assert.equal((await invoke('status')).storage.images, preview.images)
  const saved = await call('generate_image', { prompt: 'hi' })
  assert.equal(dirname(saved.path), preview.images)
  assert.equal(saved.assetId, 'gallery:' + saved.galleryId)
  await assert.rejects(call('edit_image', { prompt: 'rain', references: [saved.path] }), /当前工作区/)
  const edit = await call('edit_image', { prompt: 'rain', references: [saved.assetId] })
  assert.deepEqual(await readFile(edit.path), image)
  const before = await post('settings', { action: 'read' })
  await post('settings', { action: 'write', key: 'saveToWorkspace', value: false, revision: before.revision })
  const hidden = await call('generate_image', { prompt: 'hi' })
  assert.equal(hidden.path, undefined)
  assert.match(hidden.assetId, /^gallery:/)
  assert.equal((await call('status')).storage.images, null)
  assert.equal((await call('status')).storage.videos, preview.videos)
})

test('workspace following refreshes standard MCP roots, avoids guessing and respects explicit startup projects', async t => {
  const { home, root, env, configure, invoke } = await sandbox(t)
  const { baseURL } = await relay(t)
  await configure({ id: 'still', kind: 'image', provider: 'openai-compat', model: 'img', baseURL }, '--apply')
  const { post } = await (await browserClient(t, root, env)).browser()
  const { revision } = await post('storage', { action: 'read' })
  const directory = join(home, 'fallback')
  await post('storage', { action: 'write', revision, value: { mode: 'follow', directory } })
  const a = join(home, 'project A'), b = join(home, '项目 B')
  await Promise.all([mkdir(a), mkdir(b)])
  const { client, call } = await connect(t, root, env, [], { roots: { listChanged: true } })
  const file = path => ({ uri: pathToFileURL(path).href })
  let roots = [file(a)]
  client.setRequestHandler(ListRootsRequestSchema, () => ({ roots }))
  const first = await call('generate_image', { prompt: 'a' })
  assert.equal(dirname(first.path), join(a, 'image-gen', 'images'))
  roots = [file(b)]
  await client.sendRootsListChanged()
  assert.equal((await call('status')).workspace, b)
  const second = await call('generate_image', { prompt: 'b' })
  assert.equal(dirname(second.path), join(b, 'image-gen', 'images'))
  await assert.rejects(call('edit_image', { prompt: 'rain', references: ['gallery:' + first.galleryId] }), /当前项目中找不到/)
  for (const ambiguous of [[file(a), file(b)], [], [file(join(home, 'missing'))], [file(home)]]) {
    roots = ambiguous
    const status = await call('status')
    assert.equal(status.workspace, root)
    assert.equal(status.storage.fallback, true)
    assert.equal(status.storage.images, join(directory, 'images'))
  }
  assert.equal(dirname((await call('generate_image', { prompt: 'fallback' })).path), join(directory, 'images'))
  assert.equal((await invoke('status')).storage.images, join(root, 'image-gen', 'images'))
  assert.equal((await (await connect(t, b, env)).call('status')).workspace, b)
  const claudeEnv = { ...env, CLAUDE_PROJECT_DIR: a }
  const claude = await connect(t, root, claudeEnv, [], {}, [], 'claude-code')
  assert.equal((await claude.call('status')).workspace, a)
  const generic = await connect(t, root, claudeEnv)
  assert.equal((await generic.call('status')).workspace, root)
  assert.ok(!existsSync(join(home, '.dsh')))
})

async function settings(t, env) {
  const proc = spawn(process.execPath, [cli, 'settings', '--no-open'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
  t.closeAgent(async () => {
    if (proc.exitCode === null && !proc.signalCode) {
      const stopped = once(proc, 'exit')
      proc.kill()
      await stopped
    }
  })
  let address
  for await (const line of createInterface({ input: proc.stdout })) {
    const url = line.match(/"url": "([^"]+)"/)?.[1]
    if (url) { address = new URL(url); break }
  }
  assert.equal(address?.hostname, '127.0.0.1')
  const origin = address.origin
  const headers = { origin, authorization: 'Bearer ' + address.hash.slice(1), 'content-type': 'application/json' }
  async function api(action, data = {}, expected = 200, overrides = {}) {
    const res = await fetch(origin + '/api/' + action, {
      method: 'POST', headers: { ...headers, ...overrides }, body: json(data),
    })
    assert.equal(res.status, expected)
    return res.status === 403 ? undefined : res.json()
  }
  return { api, origin }
}

test('open_settings sends a private link only to the browser and releases it on MCP disconnect', { timeout: 15000 }, async t => {
  const { home, env, root } = await sandbox(t)
  const mock = join(home, 'browser.mjs')
  const launch = join(home, 'browser.json')
  await writeFile(mock, [
    "import { Server } from 'node:http'",
    'const listen = Server.prototype.listen',
    'Server.prototype.listen = function(...args) {',
    '  Server.prototype.listen = listen',
    "  process.nextTick(() => this.emit('error', Object.assign(new Error(), { code: 'EADDRINUSE' })))",
    '  return this',
    '}',
    "import processApi from 'node:child_process'",
    "import { syncBuiltinESMExports } from 'node:module'",
    "import { writeFileSync } from 'node:fs'",
    'processApi.execFile = (cmd, args, options, cb) => {',
    '  writeFileSync(' + json(launch) + ', JSON.stringify({cmd, args}))',
    '  cb(null)',
    '}',
    'syncBuiltinESMExports()',
  ].join('\n'))
  const { client, call } = await connect(t, root, env, ['--import', pathToFileURL(mock).href])
  const result = await call('open_settings')
  assert.equal(result.opened, true)
  const { args } = await read(launch)
  const url = new URL(args.at(-1))
  assert.equal(url.hostname, '127.0.0.1')
  assert.ok(Number(url.port) >= 49152)
  assert.match(url.hash, /^#[\w-]{43}$/)
  assert.ok(!json(result).includes(url.hash.slice(1)))
  assert.ok(!json(result).includes('http://'))
  const response = await fetch(url.origin)
  assert.match(await response.text(), /生图[\s\S]+视频/)
  const exchange = () => fetch(url.origin + '/api/session', { method: 'POST',
    headers: { origin: url.origin, authorization: 'Bearer ' + url.hash.slice(1), 'content-type': 'application/json' }, body: '{}' })
  const first = await exchange()
  assert.equal(first.status, 200)
  assert.match(first.headers.get('set-cookie'), /HttpOnly; SameSite=Strict; Path=\/w\//)
  assert.equal((await exchange()).status, 403)
  await client.close()
  await assert.rejects(fetch(url.origin))
})

test('unified settings are private and save independent channels visible to a running MCP session', { timeout: 30000 }, async t => {
  const { env, home, root } = await sandbox(t)
  const { api, origin } = await settings(t, env)
  const { call } = await connect(t, root, env)
  assert.equal((await fetch(origin + '/')).status, 200)
  for (const name of ['settings.js', 'settings.css']) {
    const asset = await fetch(origin + '/' + name)
    assert.equal(asset.status, 200)
    assert.ok((await asset.text()).length > 500)
  }
  await api('state', {}, 403, { origin: 'https://example.com' })
  await api('state', {}, 403, { authorization: '' })
  const initial = await api('state')
  assert.deepEqual(initial.channels, [])
  const requests = []
  const upstream = createServer((req, res) => {
    requests.push({ path: req.url, method: req.method, auth: req.headers.authorization })
    res.writeHead(200, { 'content-type': 'application/json' }).end(json({ data: [{ id: 'mock' }, { id: 'mock' }] }))
  })
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve))
  t.after(() => upstream.close())
  const baseURL = 'http://127.0.0.1:' + upstream.address().port + '/v1'
  const draft = { label: '保存的生图渠道', provider: 'openai-compat', baseURL, kind: 'image' }
  const config = { channel: draft, apiKey: secret, revision: initial.revision }
  assert.deepEqual(await api('probe', config), { models: ['mock'] })
  assert.equal(requests.length, 1)
  assert.equal(requests[0].method, 'GET')
  assert.equal(requests[0].path, '/v1/models')
  assert.equal(requests[0].auth, 'Bearer ' + secret)
  assert.deepEqual((await call('status')).channels, [])
  draft.model = 'mock'
  const first = await api('save', config)
  await api('save', config, 400)
  const video = { ...draft, label: '片场', kind: 'video', model: 'vid' }
  const next = await api('save', { channel: video, apiKey: 'video-' + secret, revision: first.revision })
  const defaults = { image: first.id, video: next.id }
  const status = await call('status')
  assert.deepEqual(status.defaults, defaults)
  assert.ok(status.channels.every(c => c.ready))
  assert.ok(!json([first, next, status]).includes(secret))
  assert.ok(!(await readFile(join(home, '.dsh-image-gen-agent', 'config.json'), 'utf8')).includes(secret))
  const edit = { channel: { ...draft, id: first.id, model: 'next' }, revision: next.revision }
  const updated = await api('save', edit)
  assert.deepEqual(updated.defaults, defaults)
  await api('probe', { ...edit, revision: updated.revision, channel: { ...edit.channel, baseURL: baseURL + '/other' } }, 400)
  assert.equal(requests.length, 1)
  await api('probe', { ...edit, revision: updated.revision })
  assert.equal(requests[1].auth, 'Bearer ' + secret)
  const deleted = await api('remove', { id: first.id, revision: updated.revision })
  assert.deepEqual(deleted.defaults, { video: next.id })
  assert.ok(!existsSync(join(home, '.dsh-image-gen-agent', 'keys', first.id + '.txt')))
  assert.ok(!existsSync(join(home, '.dsh')))
})

test('subscription status, generation and logout use only the isolated account store', { timeout: 25000 }, async t => {
  const { home, env, root, invoke } = await sandbox(t)
  const { api } = await settings(t, env)
  const channel = { kind: 'image', label: 'ChatGPT 订阅', provider: 'chatgpt-sub' }
  const { revision } = await api('state')
  await api('save', { channel, revision }, 400)
  const dir = join(home, '.dsh-image-gen-agent', 'subscriptions')
  await mkdir(dir, { recursive: true })
  const profile = join(dir, 'CODEX_OAUTH_1.json')
  await writeFile(profile, json({ accessToken: secret, accountId: 'test-only', email: 'local@example.invalid' }))
  const saved = await api('save', { channel, revision })
  assert.equal(saved.subscriptions['chatgpt-sub'].state, 'logged-in')
  const upgraded = await readFile(profile, 'utf8')
  assert.ok(upgraded.startsWith('image-gen:v1:') && !upgraded.includes(secret))
  const state = await invoke('status')
  assert.equal(state.channels[0].ready, true)
  assert.ok(!json([saved, state]).includes(secret))
  const mock = join(home, 'local-fixture.mjs')
  await writeFile(mock, [
    'globalThis.fetch = async (url, init) => {',
    'if (new URL(url).hostname !== "chatgpt.com" || init.headers.authorization !== "Bearer ' + secret + '") throw new Error("wrong vendor or key")',
    'return Response.json({data:[{b64_json:"' + png + '"}]})',
    '}',
  ].join('\n'))
  const out = await run(process.execPath, ['--import', pathToFileURL(mock).href, cli, 'generate_image', json({ prompt: 'offline fixture' }), '--workspace', root], { env })
  assert.deepEqual(await readFile(JSON.parse(out.stdout).path), image)
  await api('logout', { provider: channel.provider })
  assert.ok(!existsSync(profile))
  assert.equal((await invoke('status')).channels[0].ready, false)
  assert.ok(!existsSync(join(home, '.dsh')))
})

test('unavailable or changed wrapping keys never create a plaintext fallback or overwrite a saved key', async t => {
  const { home, root, env } = await sandbox(t)
  const ref = 'GEMINI_API_KEY'
  const file = join(home, '.dsh-image-gen-agent', 'vault', ref + '.enc')
  const invalid = await browserClient(t, root, { ...env, IMGGEN_VAULT_KEY: 'invalid' })
  const store = async (client, status) => {
    const { post } = await client.browser()
    const { revision } = await post('settings', { action: 'read' })
    await post('settings', { action: 'set', revision, ref, value: secret }, status)
  }
  await store(invalid, 400)
  assert.equal(existsSync(file), false)
  const valid = await browserClient(t, root, env)
  await store(valid, 200)
  const stored = await readFile(file, 'utf8')
  const wrong = await browserClient(t, root, { ...env, IMGGEN_VAULT_KEY: randomBytes(32).toString('base64') })
  const { post } = await wrong.browser()
  await post('settings', { action: 'describe', refs: [ref] }, 400)
  await store(wrong, 400)
  assert.equal(await readFile(file, 'utf8'), stored)
})

test('MCP discovery, both inspiration sources, detail lookup and cover composition work offline', async t => {
  const { root, env, home } = await sandbox(t)
  const { client, call } = await connect(t, root, env)
  const { tools } = await client.listTools()
  assert.equal(tools.length, 18)
  assert.ok(tools.some(t => t.name === 'add_image_to_canvas'))
  assert.ok(tools.every(t => !t._meta?.ui))
  assert.deepEqual((await client.listResources()).resources, [])
  assert.deepEqual((await client.listResourceTemplates()).resourceTemplates, [])
  assert.ok((await client.callTool({ name: 'connect_workbench_view', arguments: {} })).isError)
  await assert.rejects(client.readResource({ uri: 'ui://dsh-image-gen/workbench.html' }))
  assert.ok(tools.some(tool => tool.name === 'open_settings'))
  assert.ok(tools.every(tool => tool.inputSchema.type === 'object'))
  assert.deepEqual(tools.find(tool => tool.name === 'canvas_mutate').inputSchema.required, ['operations'])
  assert.ok((await client.callTool({ name: 'canvas_state', arguments: {} })).isError)
  assert.deepEqual((await call('status')).channels, [])
  const all = await call('find_inspiration')
  assert.equal(all.hits.length, 3)
  assert.equal(all.sources.length, 2)
  assert.ok(all.total >= 976)
  for (const { id: sourceId } of all.sources) {
    const [hit] = (await call('find_inspiration', { sourceId, limit: 1 })).hits
    assert.equal(hit.prompt, undefined)
    const detail = await call('find_inspiration', { sourceId, caseId: hit.caseId })
    assert.ok(detail.prompt.startsWith(hit.preview))
    assert.equal(detail.title, hit.title)
  }
  assert.match((await call('compose_cover', { title: '冬夜', palette: 'cool' })).prompt, /冬夜/)
  assert.ok((await client.callTool({ name: 'generate_image', arguments: { prompt: 'words' } })).isError)
  assert.ok(!existsSync(join(home, '.dsh')))
})

const appCapabilities = { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } }

test('unsupported App capabilities and explicit browser mode keep the base MCP tools', async t => {
  const { root, env, configure } = await sandbox(t)
  const { baseURL } = await relay(t)
  await configure({ id: 'still', kind: 'image', provider: 'openai-compat', model: 'img', baseURL }, '--apply')
  for (const capabilities of [{}, { mimeTypes: ['text/html'] }, { mimeTypes: [] }]) {
    const { client, call } = await connect(t, root, env, [], { extensions: { 'io.modelcontextprotocol/ui': capabilities } })
    assert.equal((await client.listTools()).tools.length, 18)
    assert.deepEqual((await client.listResources()).resources, [])
    assert.equal((await call('status')).workbench.mode, 'browser')
    await client.close()
  }
  const { client, call } = await connect(t, root, env, [], appCapabilities, ['--ui', 'browser', '--no-preview'])
  assert.equal((await client.listTools()).tools.length, 18)
  assert.deepEqual((await call('status')).workbench, { mode: 'browser', canvas: 'not_open', preview: 'text' })
  const saved = await client.callTool({ name: 'generate_image', arguments: { prompt: 'forest' } })
  assert.equal(saved.content.length, 1)
  assert.ok(JSON.parse(saved.content[0].text).path)
  assert.equal(saved.structuredContent, undefined)
})

test('MCP Apps accepts WorkBuddy same-origin fetch without Origin only inside a verified panel', async t => {
  const { root, env } = await sandbox(t)
  const { client } = await connect(t, root, env, [], appCapabilities)
  const uri = (await client.listTools()).tools.find(t => t.name === 'open_workbench')._meta.ui.resourceUri
  const [origin] = (await client.readResource({ uri })).contents[0]._meta.ui.csp.frameDomains
  const same = { 'sec-fetch-site': 'same-origin' }
  const post = async (path, body, headers = same, code = 200) => {
    const res = await fetch(origin + path, { method: 'POST', body: json(body),
      headers: { 'content-type': 'application/json', ...headers } })
    assert.equal(res.status, code, path.split('/').at(-1))
    if (code === 200) return res.json()
  }
  const rejected = [{}, { 'sec-fetch-site': 'same-site' }, { 'sec-fetch-site': 'cross-site' },
    { ...same, origin: 'null' }, { ...same, origin: 'https://untrusted.example' },
    { origin, 'sec-fetch-site': 'cross-site' }]
  const start = '/api/panel/start'
  const claim = '/api/panel/claim'
  const opened = await client.callTool({ name: 'open_workbench', arguments: { tab: 'canvas' } })
  const pair = await post(start, {})
  await post(claim, pair, same, 400)
  const linked = await client.callTool({ name: 'connect_workbench_view',
    arguments: { view: opened.structuredContent.view.id, challenge: pair.challenge } })
  assert.ok(!linked.isError)
  for (const headers of rejected) {
    await post(start, {}, headers, 403)
    await post(claim, pair, headers, 403)
  }
  await post(claim, { ...pair, proof: 'x'.repeat(43) }, same, 400)
  const { base } = await post(claim, pair)
  await post(claim, pair, same, 400)
  const events = base + 'api/local/events'
  for (const headers of rejected) await post(events, {}, headers, 403)
  assert.equal((await post(events, canvas)).allowed, false)
  await post(base + 'api/local/access', { allowed: true })
  assert.ok((await post(events, { visible: true, canvas: true })).allowed)
  assert.ok(!(await client.callTool({ name: 'canvas_state', arguments: {} })).isError)
  const unsupported = await client.callTool({ name: 'edit_image', arguments: {
    channel: 'legacy', prompt: 'mist', source: 'canvas_selection',
  } })
  assert.ok(unsupported.isError)
  assert.match(unsupported.content[0].text, /references.*assetId/)
})

test('MCP Apps uses a private one-time handshake, scoped canvas access and read-only result cards', { timeout: 30000 }, async t => {
  const { root, env, home } = await sandbox(t)
  const { requests, baseURL } = await relay(t)
  const mock = join(home, 'no-browser.mjs')
  const attempted = join(home, 'browser-attempt')
  await writeFile(mock, `
    import cp from 'node:child_process'
    import { syncBuiltinESMExports } from 'node:module'
    import { writeFileSync } from 'node:fs'
    cp.execFile = (_cmd, _args, _opt, done) => { writeFileSync(${json(attempted)}, 'unexpected'); done(new Error()) }
    syncBuiltinESMExports()
  `)
  const { client } = await connect(t, root, env, ['--import', pathToFileURL(mock).href], appCapabilities)
  const { tools } = await client.listTools()
  const find = name => tools.find(t => t.name === name)
  assert.deepEqual(find('workbench_panel')._meta['qoder/ui'].entrypoints, [{ type: 'thread' }])
  for (const name of ['open_workbench', 'open_settings', 'workbench_panel'])
    assert.equal(find(name)._meta.workbuddy?.ui.launchSurface, 'panel', name)
  for (const name of ['generate_image', 'edit_image', 'generate_images', 'generate_video', 'video_result'])
    assert.equal(find(name)._meta.workbuddy?.ui.launchSurface, 'inline', name)
  assert.deepEqual(find('connect_workbench_view')._meta.ui.visibility, ['app'])
  assert.ok(find('open_workbench_browser'))
  const ui = find('open_workbench')._meta.ui.resourceUri
  const inline = find('generate_image')._meta.ui.resourceUri
  assert.notEqual(inline, ui)
  assert.equal((await client.listResources()).resources.length, 2)
  assert.deepEqual((await client.listResourceTemplates()).resourceTemplates, [])
  await assert.rejects(client.readResource({ uri: 'ui://dsh-image-gen/../settings.js' }))
  const resource = (await client.readResource({ uri: ui })).contents[0]
  assert.equal(resource.mimeType, 'text/html;profile=mcp-app')
  assert.equal(resource._meta['qoder/ui'].preferredDisplayMode, 'fullscreen')
  assert.equal((await client.readResource({ uri: inline })).contents[0]._meta['qoder/ui'].preferredDisplayMode, 'inline')
  const [origin] = resource._meta.ui.csp.frameDomains
  assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/)
  assert.ok(!resource.text.includes('/w/') && !resource.text.includes('/p/') && !resource.text.includes(secret))
  const tool = (name, args = {}, sessionId = 'thread-A') =>
    client.callTool({ name, arguments: args, _meta: { 'com.qoder/turnContext': { sessionId } } })
  const post = async (path, value = {}, code = 200, from = origin) => {
    const res = await fetch(origin + path, { method: 'POST', headers: { origin: from, 'Content-Type': 'application/json' }, body: json(value) })
    assert.equal(res.status, code, path.split('/').at(-1))
    return code === 200 ? res.json() : undefined
  }
  const attach = async (result, thread = 'thread-A', openedWithThread = true) => {
    assert.ok(!result.isError, result.content[0]?.text)
    const pair = await post('/api/panel/start')
    const args = { challenge: pair.challenge, view: result.structuredContent.view.id }
    await post('/api/panel/claim', pair, 400)
    if (thread && openedWithThread) assert.ok((await tool('connect_workbench_view', args, 'other-thread')).isError)
    const linked = thread ? await tool('connect_workbench_view', args, thread)
      : await client.callTool({ name: 'connect_workbench_view', arguments: args })
    assert.ok(!linked.isError)
    assert.ok(!json(linked).includes(pair.proof))
    assert.ok((await tool('connect_workbench_view', args, 'other-thread')).isError)
    await post('/api/panel/claim', { ...pair, proof: 'x'.repeat(43) }, 400)
    const data = await post('/api/panel/claim', pair)
    await post('/api/panel/claim', pair, 400)
    assert.ok(!json(result).includes(pair.proof) && !json(result).includes(data.base))
    return data
  }
  await post('/api/panel/start', {}, 403, 'https://untrusted.example')
  assert.match((await fetch(origin + '/')).headers.get('content-security-policy'), /frame-ancestors 'none'/)
  const work = await attach(await tool('open_workbench', { tab: 'canvas' }))
  const other = await attach(await tool('open_settings', {}, 'thread-B'), 'thread-B')
  assert.equal(work.tab, 'canvas')
  assert.equal(other.tab, 'settings')
  const api = work.base + 'api/local/'
  const local = (name, value, code) => post(api + name, value, code)
  await post(api + 'access', { allowed: true }, 403, 'https://untrusted.example')
  assert.ok((await tool('canvas_state')).isError)
  const activeCanvas = { visible: true, canvas: true }
  const status = async sessionId => JSON.parse((await tool('status', {}, sessionId)).content[0].text).workbench
  assert.deepEqual(await status(), { mode: 'mcp-apps', canvas: 'not_open', preview: 'app' })
  await post(api + 'events', activeCanvas, 403, 'https://untrusted.example')
  assert.equal((await local('events', { ...activeCanvas, visible: false })).allowed, false)
  assert.equal((await post(other.base + 'api/local/events', { visible: true, canvas: false })).allowed, false)
  assert.equal((await local('events', activeCanvas)).allowed, true)
  assert.deepEqual(await status(), { mode: 'mcp-apps', canvas: 'connected', preview: 'app', scope: 'conversation' })
  assert.equal((await status('thread-B')).canvas, 'other_session')
  assert.equal((await post(other.base + 'api/local/events', activeCanvas)).allowed, false)
  assert.ok(!(await tool('canvas_state')).isError)
  assert.ok((await tool('canvas_state', {}, 'thread-B')).isError)
  await post(other.base + 'api/local/access', { allowed: true }, 400)
  await local('handoff', { prompt: 'Only in A', images: [] })
  assert.ok((await tool('workbench_draft', {}, 'thread-B')).isError)
  await post(other.base + 'api/local/handoff', { prompt: 'Only in B', images: [] })
  assert.equal(JSON.parse((await tool('workbench_draft', {}, 'thread-B')).content[0].text).prompt, 'Only in B')
  const draft = await tool('workbench_draft')
  assert.deepEqual(JSON.parse(draft.content[0].text), { prompt: 'Only in A', references: [] })
  let { revision } = await local('settings', { action: 'read' })
  for (const [key, value] of Object.entries({ provider: 'openai-compat', openaiCompatModel: 'mock', openaiCompatBaseURL: baseURL })) {
    revision = (await local('settings', { revision, action: 'write', key, value })).revision
  }
  await local('settings', { action: 'set', ref: 'DSH_IMAGE_GEN_OPENAI_COMPAT_KEY', revision, value: secret })
  const selectionEdit = { prompt: 'one travel poster', source: 'canvas_selection', aspectRatio: '16:9' }
  const wrongThread = await tool('edit_image', selectionEdit, 'thread-B')
  assert.ok(wrongThread.isError)
  assert.match(wrongThread.content[0].text, /授权/)
  assert.equal(requests.length, 0)
  const result = await tool('generate_image', { prompt: 'sky' })
  assert.equal(requests.length, 1)
  const { assetId, galleryId, path } = JSON.parse(result.content[0].text)
  assert.ok(assetId && path)
  assert.equal(result.structuredContent.assetId, assetId)
  assert.equal(result.structuredContent.path, path)
  assert.equal(result.structuredContent.canvas, 'connected')
  assert.ok(!json(result).includes(secret))
  const media = await attach(result)
  assert.deepEqual(await (await fetch(origin + media.base + 'result')).json(), ['image'])
  assert.deepEqual(Buffer.from(await (await fetch(origin + media.base + 'media/0')).arrayBuffer()), image)
  await post(media.base + 'api/local/settings', { action: 'read' }, 403)
  // A fast client asks for the canvas before the panel's events poll and
  // before the debounced canvas-state POST. It must not see the old mirror.
  const { workspaceId } = await local('workspace')
  const latest = tool('canvas_state')
  await new Promise(resolve => setTimeout(resolve, 90))
  const delivered = await local('events', { canvas: true })
  assert.equal(delivered.items.length, 1)
  assert.equal(delivered.items[0].prompt, 'sky')
  await new Promise(resolve => setTimeout(resolve, 90))
  await post(work.base + 'plugins/dsh-image-gen/canvas-state', {
    workspaceId, clientInstance: 'poster-test', connected: true, updatedAt: Date.now(),
    nodeCount: 1, selection: { count: 0, kinds: [] },
  })
  assert.equal(JSON.parse((await latest).content[0].text).nodeCount, 1)
  assert.equal((await local('events', { canvas: true })).items.length, 0)
  assert.ok((await tool('add_image_to_canvas', { assetId }, 'thread-B')).isError)
  assert.ok((await tool('add_image_to_canvas', { assetId: '../outside.png' })).isError)
  assert.ok(!(await tool('add_image_to_canvas', { assetId })).isError)
  assert.equal((await local('events', activeCanvas)).items[0].galleryId, galleryId)
  assert.equal(requests.length, 1)
  await post(work.base + 'plugins/dsh-image-gen/canvas-state', {
    workspaceId, clientInstance: 'poster-test', connected: true, updatedAt: Date.now(),
    nodeCount: 1, selection: { count: 1, kinds: ['image'] }, selectionStatus: 'ready',
    selectionImage: 'data:image/png;base64,' + png,
  })
  const edited = await tool('edit_image', selectionEdit)
  assert.ok(!edited.isError, edited.content[0].text)
  assert.equal(requests.length, 2)
  assert.ok(requests[1].body.includes(image))
  const afterEdit = await local('events', { canvas: true })
  assert.equal(afterEdit.approval, undefined)
  assert.equal(afterEdit.items.length, 1)
  assert.equal(afterEdit.items[0].prompt, selectionEdit.prompt)
  const video = { 'openai-compat:default': { label: 'clip', model: 'vid', baseURL, keyRef: 'DSH_VIDEO_GEN_OPENAI_COMPAT_KEY' } }
  revision = (await local('settings', { action: 'write', key: 'videoChannels', value: video, revision })).revision
  await local('settings', { action: 'set', ref: video['openai-compat:default'].keyRef, revision, value: secret })
  await local('approval', {}, 404)
  const submitted = await tool('generate_video', { prompt: 'clouds' })
  assert.ok(!submitted.isError, submitted.content[0].text)
  assert.equal((await local('events', activeCanvas)).approval, undefined)
  const { taskId } = JSON.parse(submitted.content[0].text)
  assert.equal(submitted.structuredContent.taskId, taskId)
  assert.equal(submitted.structuredContent.canRefresh, true)
  assert.equal(find('generate_video')._meta.ui.resourceUri, inline)
  let clip
  for (let i=0; i<40; i++) {
    const res = await tool('video_result', { taskId })
    if (res.structuredContent?.view) { clip = await attach(res); break }
    await new Promise(r => setTimeout(r, 130))
  }
  assert.ok(clip)
  // A task id is returned before the background job has necessarily posted to the provider.
  assert.equal(requests.filter(r => r.url === '/v1/videos').length, 1)
  const stream = await fetch(origin + clip.base + 'media/0', { headers: { Range: 'bytes=0-9' } })
  assert.equal(stream.status, 206)
  assert.equal((await stream.arrayBuffer()).byteLength, 10)
  // Hiding a panel before its next poll must not lose the finished video.
  await local('events', { ...activeCanvas, visible: false })
  assert.deepEqual((await local('events', activeCanvas)).items, [])
  await tool('video_result', { taskId })
  await tool('video_result', { taskId })
  const clips = (await local('events', activeCanvas)).items
  assert.equal(clips.length, 1)
  assert.equal(clips[0].video.id, taskId)
  const again = await tool('video_result', { taskId })
  assert.equal(JSON.parse(again.content[0].text).taskId, taskId)
  assert.ok(again.structuredContent.view)
  assert.deepEqual((await local('events', activeCanvas)).items, [])
  const batch = await tool('generate_images', { prompts: ['lake', 'fail-me', 'dusk'] })
  assert.ok(!batch.isError, batch.content[0].text)
  assert.deepEqual((await local('events', activeCanvas)).items.map(row => row.prompt), ['lake', 'dusk'])
  // Qoder retains the old conversation and keeps sending heartbeats while a
  // new foreground panel has already mounted on the same MCP connection.
  const next = await attach(await tool('workbench_panel', {}, 'thread-B'), 'thread-B')
  const foreground = { ...activeCanvas, foreground: true }
  const nextEvents = next.base + 'api/local/events'
  assert.ok(!(await tool('add_image_to_canvas', { assetId: 'gallery:' + galleryId })).isError)
  const beforeSwitch = tool('canvas_state')
  await new Promise(resolve => setTimeout(resolve, 90))
  const switched = await post(nextEvents, foreground)
  assert.ok((await beforeSwitch).isError)
  assert.equal(switched.allowed, true)
  assert.deepEqual(switched.items, [])
  assert.equal((await local('events', activeCanvas)).allowed, false)
  // A delayed visibility event from an older retained page cannot reclaim it.
  assert.equal((await local('events', foreground)).allowed, false)
  assert.equal((await status()).canvas, 'other_session')
  assert.equal((await status('thread-B')).canvas, 'connected')
  assert.ok((await tool('canvas_state')).isError)
  assert.ok((await tool('canvas_state', {}, 'thread-B')).isError)
  await post(next.base + 'plugins/dsh-image-gen/canvas-state', {
    workspaceId, clientInstance: 'second-foreground', connected: true, updatedAt: Date.now(),
    nodeCount: 2, selection: { count: 0, kinds: [] },
  })
  const current = JSON.parse((await tool('canvas_state', {}, 'thread-B')).content[0].text)
  assert.equal(current.nodeCount, 2)
  assert.equal(current.selectionCount, 0)
  assert.equal((await post(nextEvents, { ...activeCanvas, visible: false })).allowed, false)
  assert.equal((await local('events', foreground)).allowed, true)
  await local('access', { allowed: false })
  assert.equal((await status()).canvas, 'disabled')
  assert.equal((await post(nextEvents, foreground)).allowed, false)
  assert.equal((await local('events', activeCanvas)).allowed, false)
  assert.ok((await tool('canvas_state')).isError)
  await local('access', { allowed: true })
  await local('release')
  assert.ok((await tool('canvas_state')).isError)
  await local('workspace', {}, 404)
  assert.ok((await tool('workbench_draft')).isError)
  const menu = await attach(await client.callTool({ name: 'workbench_panel', arguments: {} }), null)
  const menuEvents = menu.base + 'api/local/events'
  assert.equal((await post(menuEvents, activeCanvas)).allowed, false)
  await post(menu.base + 'api/local/access', { allowed: true })
  assert.equal((await status('thread-A')).canvas, 'other_session')
  assert.ok((await tool('canvas_state')).isError)
  assert.equal((await post(menuEvents, activeCanvas)).allowed, true)
  await post(menuEvents, { visible: false })
  assert.ok((await tool('canvas_state')).isError)
  assert.equal((await post(menuEvents, activeCanvas)).allowed, true)
  await post(menu.base + 'api/local/access', { allowed: false })
  assert.equal((await post(menuEvents, activeCanvas)).allowed, false)
  const scoped = (sessionId, cwd, kind = 'workspace') => client.callTool({ name: 'status', arguments: {},
    _meta: { 'com.qoder/turnContext': { sessionId }, 'com.qoder/chatResourceScope': { kind, workspaceId: sessionId },
      'com.qoder/request-context-v1': { cwd, additionalDirectories: [home] } } })
    .then(result => JSON.parse(result.content[0].text))
  const alpha = join(home, 'A'), beta = join(home, 'B')
  await Promise.all([mkdir(alpha), mkdir(beta)])
  assert.equal((await scoped('thread-A', alpha)).workspace, root)
  const locationPage = (await attach(await tool('open_settings'))).base + 'api/local/'
  const before = await post(locationPage + 'storage', { action: 'read' })
  const value = { mode: 'follow', directory: join(home, 'fallback') }
  assert.equal((await post(locationPage + 'storage', { action: 'preview', value })).workspace, alpha)
  await post(locationPage + 'storage', { action: 'write', revision: before.revision, value })
  const scopedProjects = await Promise.all([scoped('thread-A', alpha), scoped('thread-B', beta)])
  assert.deepEqual(scopedProjects.map(r => r.workspace), [alpha, beta])
  assert.equal((await scoped('thread-A', undefined)).workspace, alpha)
  assert.equal((await post(locationPage + 'events', activeCanvas)).reopen, true)
  // The menu does not have a thread until the host supplies it at pairing.
  const unbound = await client.callTool({ name: 'workbench_panel', arguments: {} })
  const racing = await post('/api/panel/start')
  const view = unbound.structuredContent.view.id
  assert.ok(!(await tool('connect_workbench_view', { view, challenge: racing.challenge }, 'thread-A')).isError)
  const lateBinding = await attach(unbound, 'thread-B', false)
  await post('/api/panel/claim', racing, 400)
  const another = await post('/api/panel/start')
  assert.ok((await tool('connect_workbench_view', { view, challenge: another.challenge }, 'thread-A')).isError)
  assert.equal((await post(lateBinding.base + 'api/local/workspace')).path, beta)
  const pageA = await attach(await tool('open_workbench'))
  const pageB = await attach(await tool('open_workbench', {}, 'thread-B'), 'thread-B')
  const apiA = pageA.base + 'api/local/', apiB = pageB.base + 'api/local/'
  assert.equal((await post(apiA + 'workspace')).path, alpha)
  assert.equal((await post(apiB + 'workspace')).path, beta)
  await post(apiA + 'canvas', { revision: 0, value: { nodes: ['a'] } })
  assert.equal((await post(apiB + 'canvas')).value, null)
  assert.equal((await post(apiA + 'events', activeCanvas)).allowed, true)
  assert.equal((await post(apiB + 'events', activeCanvas)).allowed, true)
  const results = await Promise.all(['thread-A', 'thread-B'].map(id => tool('generate_image', { prompt: 'blue' }, id)))
  assert.deepEqual(results.map(r => dirname(JSON.parse(r.content[0].text).path)),
    [join(alpha, 'image-gen', 'images'), join(beta, 'image-gen', 'images')])
  for (const [i, page] of [apiA, apiB].entries()) {
    const deliveries = (await post(page + 'events', activeCanvas)).items
    assert.deepEqual(deliveries.map(item => item.galleryId), [results[i].structuredContent.galleryId])
  }
  assert.equal((await scoped('thread-A', beta, 'user')).storage.images, join(value.directory, 'images'))
  assert.equal((await post(apiA + 'events', activeCanvas)).reopen, true)
  assert.equal((await post(apiA + 'canvas')).value.nodes[0], 'a')
  assert.equal((await post(apiB + 'events', activeCanvas)).allowed, true)
  assert.ok(!existsSync(attempted))
})

test('WorkBuddy desktop registers in the user profile without binding the installer cwd', async t => {
  const { root, home, env, command } = await sandbox(t)
  const setup = (...args) => command('setup', '--host', 'workbuddy-desktop', ...args)
  const path = join(home, '.workbuddy-ai', 'mcp.json')
  const plan = await setup()
  assert.equal(plan.path, path)
  assert.equal(plan.scope, 'user')
  assert.equal(plan.changed, false)
  assert.deepEqual(plan.entry.args.slice(1), ['mcp'])
  assert.equal(existsSync(dirname(path)), false)
  assert.equal(existsSync(join(home, 'dsh-image-gen-agent')), false)
  await assert.rejects(setup('--workspace', '.', '--apply'), /absolute/)
  await assert.rejects(setup('--workspace', home, '--apply'), /project/)
  env.DSH_SESSION_ID = 'sample-session'
  await assert.rejects(setup('--apply'), /DSH terminal/)
  delete env.DSH_SESSION_ID
  assert.equal(existsSync(path), false)
  const registered = await setup('--apply')
  assert.equal(registered.changed, true)
  assert.match(registered.next, /信任/)
  assert.equal(existsSync(join(root, '.workbuddy-ai')), false)
  assert.equal(existsSync(join(root, '.workbuddy')), false)
  const entry = (await read(path)).mcpServers['dsh-image-gen-agent']
  assert.deepEqual(entry, plan.entry)
  assert.equal((await setup('--apply')).changed, false)
  const client = new Client({ name: 'test-desktop', version: '1' }, { capabilities: appCapabilities })
  await client.connect(new StdioClientTransport({ ...entry, env, cwd: root }))
  t.closeAgent(() => client.close())
  const status = JSON.parse((await client.callTool({ name: 'status', arguments: {} })).content[0].text)
  assert.equal(status.workspace, join(home, 'dsh-image-gen-agent'))
  assert.equal(status.workbench.mode, 'mcp-apps')
  assert.ok((await client.listTools()).tools.some(tool => tool.name === 'open_workbench'))
  await writeFile(path, json({ mcpServers: { 'dsh-image-gen-agent': { ...entry, disabled: true } } }))
  const disabled = await setup('--apply')
  assert.equal(disabled.changed, false)
  assert.equal(disabled.disabled, true)
  assert.equal((await read(path)).mcpServers['dsh-image-gen-agent'].disabled, true)
  await setup('--remove', '--apply')
  assert.deepEqual((await read(path)).mcpServers, {})
})

test('WorkBuddy desktop refuses to write through a linked profile directory', async t => {
  const { home, root, command } = await sandbox(t)
  await symlink(root, join(home, '.workbuddy-ai'), 'junction')
  await assert.rejects(command('setup', '--host', 'workbuddy-desktop', '--apply'), /linked configuration/)
  assert.equal(existsSync(join(root, 'mcp.json')), false)
})

test('setup previews, confines, backs up and preserves unrelated MCP servers', async t => {
  const { root, home, env, command } = await sandbox(t)
  const setup = (host, ...args) => command('setup', '--workspace', root, '--host', host, ...args)
  await assert.rejects(command('setup', '--apply'), /Specify --host/)
  await assert.rejects(setup('dsh', '--apply'), /original/)
  env.DSH_SESSION_ID = 'sample-session'
  await assert.rejects(setup('pi', '--apply'), /DSH terminal/)
  delete env.DSH_SESSION_ID
  const generic = await setup('generic')
  assert.deepEqual(generic.mcpServers['dsh-image-gen-agent'].args.slice(1), ['mcp', '--workspace', root])
  for (const [host, subpath] of [['pi', '.pi/mcp.json'], ['workbuddy', '.workbuddy/mcp.json'], ['qoder', '.qoder/settings.local.json'], ['workbuddy-desktop', '.workbuddy-ai/mcp.json']]) {
    const path = join(host === 'workbuddy-desktop' ? home : root, subpath)
    assert.equal((await setup(host)).path, path)
    assert.ok(!existsSync(path))
    await mkdir(dirname(path))
    const initial = { mcpServers: { other: { command: 'keep' } }, untouched: true }
    await writeFile(path, json(initial))
    const installed = await setup(host, '--apply')
    assert.equal(installed.changed, true)
    assert.deepEqual(installed.entry.args.slice(1), ['mcp', '--workspace', root])
    assert.match(await readFile(installed.backup, 'utf8'), /^image-gen:v1:/)
    assert.equal((await read(path)).mcpServers.other.command, 'keep')
    assert.equal((await setup(host, '--apply')).changed, false)
    assert.equal((await setup(host, '--restore', installed.backup, '--apply')).changed, true)
    assert.deepEqual(await read(path), initial)
    await setup(host, '--apply')
    await setup(host, '--remove', '--apply')
    assert.deepEqual(await read(path), initial)
    await writeFile(path, json({ mcpServers: { 'dsh-image-gen-agent': { command: 'another' } } }))
    await assert.rejects(setup(host, '--apply'), /different MCP entry/)
    await writeFile(path, 'broken')
    await assert.rejects(setup(host, '--apply'), /Invalid JSON/)
    assert.equal(await readFile(path, 'utf8'), 'broken')
  }
  assert.ok(!existsSync(join(home, '.dsh')))
})

test('channel proposals never bind an existing key to a new endpoint or save on preview', async t => {
  const { home, invoke, configure } = await sandbox(t)
  const channel = { id: 'still', kind: 'image', baseURL: 'https://first.example/v1', model: 'first' }
  const draft = await invoke('propose_custom_channel', { ...channel, protocol: { generatePath: 'paint' } })
  assert.equal(draft.saved, false)
  assert.ok(!existsSync(draft.file))
  await configure(draft.next, '--apply')
  await assert.rejects(configure({ ...draft.next, baseURL: 'https://second.example' }, '--apply'), /new channel ID/)
  await assert.rejects(invoke('propose_custom_channel', { ...channel, baseURL: 'http://public.example' }), /HTTPS/)
  await assert.rejects(invoke('propose_custom_channel', { ...channel, protocol: { generatePath: '../other' } }))
  await assert.rejects(configure({ ...draft.next, key: secret }, '--apply'))
  await assert.rejects(invoke('propose_custom_channel', { ...channel, protocol: { generateBody: { token: secret } } }))
  assert.ok(!(await readFile(draft.file, 'utf8')).includes(secret))
  assert.ok(!existsSync(join(home, '.dsh')))
})

test('concurrent CLI channel saves retain every acknowledged entry and the existing default', async t => {
  const { configure, command, home, invoke } = await sandbox(t)
  const channel = { kind: 'image', provider: 'openai-compat', baseURL: 'https://relay.example/v1', model: 'mock' }
  await configure({ ...channel, id: 'still' }, '--apply')
  const ids = Array.from({ length: 6 }, (_, i) => 'worker' + i)
  await Promise.all(ids.map(async id => {
    const path = join(home, id + '.json')
    await writeFile(path, json({ ...channel, id }))
    assert.equal((await command('configure', path, '--apply')).saved, true)
  }))
  const status = await invoke('status')
  assert.equal(status.defaults.image, 'still')
  for (const id of ids) assert.ok(status.channels.some(c => c.id === id), id)
})

test('card preflight distinguishes unavailable channels and invalid output directories before submitting', async t => {
  const { cfg, root, tool } = await panelEnv(t)
  for (const name of ['generate_image', 'generate_video']) {
    const missing = await tool(name, { prompt: 'no channel' })
    assert.equal(missing.isError, true)
    assert.equal(missing.structuredContent.errorCode, 'channel')
    assert.match(missing.structuredContent.message, /未提交/)
  }
  const { requests, baseURL } = await relay(t)
  await cfg({ provider: 'openai-compat', openaiCompatBaseURL: baseURL, openaiCompatModel: 'mock',
    saveToWorkspace: true, workspaceFolder: 'blocked' }, ['DSH_IMAGE_GEN_OPENAI_COMPAT_KEY'])
  await writeFile(join(root, 'blocked'), 'file')
  const failed = await tool('generate_image', { prompt: 'blocked output' })
  assert.equal(failed.isError, true)
  assert.equal(failed.structuredContent.errorCode, 'storage')
  assert.match(failed.structuredContent.message, /未提交/)
  assert.equal(requests.length, 0)
  assert.equal((await tool('image_result')).structuredContent.tasks.length, 0)
})

for (const source of ['workbench', 'legacy']) {
  test('batch replay protects missing receipts and keeps completed items for ' + source, async t => {
    const { cfg, configure, tool } = await panelEnv(t)
    const { baseURL, requests } = await relay(t)
    if (source === 'workbench')
      await cfg({ provider: 'openai-compat', openaiCompatBaseURL: baseURL, openaiCompatModel: 'mock' }, ['DSH_IMAGE_GEN_OPENAI_COMPAT_KEY'])
    else await configure({ kind: 'image', provider: 'openai-compat', model: 'mock', id: 'still', baseURL }, '--apply')
    for (const prompts of [['drop-receipt'], ['one', 'drop-receipt']]) {
      const result = await tool('generate_images', { prompts })
      const { taskId } = JSON.parse(result.content[0].text)
      const row = (await tool('image_result', { taskId })).structuredContent
      assert.equal(row.status, prompts.length === 1 ? 'unknown' : 'partial')
      assert.equal(row.assets.length, prompts.length - 1)
      assert.equal(row.failures, 1)
      const posted = requests.length
      const retry = await tool('generate_images', { prompts })
      assert.equal(requests.length, posted)
      assert.equal(retry.isError, true)
      assert.ok(retry.content[0].text.includes(taskId))
      await tool('generate_images', { prompts, requestId: randomUUID() })
      assert.equal(requests.length, posted + prompts.length)
    }
  })
}

async function cardRegeneration(env, result) {
  const card = await env.claim(result)
  const manifest = await (await fetch(env.origin + card.base + 'manifest')).json()
  const [target] = manifest.targets
  return { target, async submit(edit) {
    const payload = { kind: 'regenerate', requestId: randomUUID(), target: target.id, edit,
      id: manifest.results[0].attachment.attachmentId, prompt: 'another version' }
    const response = await fetch(env.origin + '/api/panel/media', { method: 'POST', headers: {
      origin: env.origin, authorization: 'Bearer ' + card.action, 'content-type': 'application/json',
    }, body: json({ base: card.base, payload }) })
    await response.text()
    return response.status
  } }
}

test('restored Google cards honor ratio and resolution independently on redraw', async t => {
  const env = await panelEnv(t)
  const { baseURL, requests } = await relay(t)
  await env.cfg({ provider: 'google', googleEndpoint: baseURL, googleNative: true,
    googleModel: 'gemini-2.5-flash-image' }, ['GEMINI_API_KEY'])
  for (const options of [{ aspectRatio: '16:9' }, { size: '4K' }, { aspectRatio: '4:3', size: '2K' }]) {
    const first = await env.tool('generate_image', { prompt: 'wide', ...options })
    const taskId = first.structuredContent.taskId
    const restored = await cardRegeneration(env, await env.tool('image_result', { taskId }))
    assert.equal(await restored.submit(false), 200)
    const config = JSON.parse(requests.at(-1).body).generationConfig.imageConfig
    assert.equal(config.aspectRatio, options.aspectRatio ?? '1:1')
    assert.equal(config.imageSize, options.size ?? '1K')
  }
})

test('regeneration confirms distinct edit and creation models and rejects stale edit settings', async t => {
  const env = await panelEnv(t)
  const { baseURL, requests } = await relay(t)
  await env.cfg({ provider: 'openai-compat', openaiCompatBaseURL: baseURL, openaiCompatModel: 'create-A',
    openaiCompatEditModel: 'edit-B' }, ['DSH_IMAGE_GEN_OPENAI_COMPAT_KEY'])
  const card = await cardRegeneration(env, await env.tool('generate_image', { prompt: 'first' }))
  assert.equal(card.target.model, 'create-A')
  assert.equal(card.target.editModel, 'edit-B')
  assert.equal(await card.submit(true), 200)
  assert.match(requests.at(-1).body.toString(), /name="model"\r?\n\r?\nedit-B\r?\n/)
  assert.equal(await card.submit(false), 200)
  assert.equal(JSON.parse(requests.at(-1).body).model, 'create-A')
  await env.cfg({ openaiCompatEditModel: 'edit-C' })
  assert.equal(await card.submit(true), 400)
  assert.equal(requests.length, 3)
})

test('SVG tasks recover original markup and card after restart with workspace export on or off', async t => {
  const env = await panelEnv(t)
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>'
  const { baseURL, requests } = await relay(t, Buffer.from(svg).toString('base64'))
  await env.cfg({ provider: 'openai-compat', openaiCompatBaseURL: baseURL, openaiCompatModel: 'mock',
    openaiCompatExtraBody: { output_format: 'svg' } }, ['DSH_IMAGE_GEN_OPENAI_COMPAT_KEY'])
  const originals = []
  for (const saveToWorkspace of [true, false]) {
    await env.cfg({ saveToWorkspace })
    const result = (await env.tool('generate_image', { prompt: 'circle' })).structuredContent
    assert.equal(result.svg, svg)
    assert.equal(!!result.savedTo, saveToWorkspace)
    originals.push(result)
  }
  await env.client.close()
  const { client } = await connect(t, env.root, env.env, [], appCapabilities)
  const lookup = (args, sessionId = 'A') => client.callTool({ name: 'image_result', arguments: args,
    _meta: { 'com.qoder/turnContext': { sessionId } } })
  assert.ok(!json(await lookup({})).includes('<svg'))
  for (const { taskId, savedTo } of originals) {
    assert.equal((await lookup({ taskId }, 'B')).isError, true)
    const restored = (await lookup({ taskId })).structuredContent
    assert.equal(restored.status, 'completed')
    assert.equal(restored.assets[0].svg, svg)
    assert.equal(restored.assets[0].path, savedTo)
    assert.ok(restored.view.id)
  }
  assert.equal(requests.length, 2)
})

function box(type, ...parts) {
  const content = Buffer.concat(parts)
  const header = Buffer.alloc(8)
  header.writeUInt32BE(content.length + 8)
  header.write(type, 4)
  return Buffer.concat([header, content])
}

// Structural MP4 fixture for the shared header reader, not a playable sample.
function mp4() {
  const mvhd = Buffer.alloc(32), tkhd = Buffer.alloc(84), hdlr = Buffer.alloc(12)
  mvhd.writeUInt32BE(1000, 12)
  mvhd.writeUInt32BE(5000, 16)
  tkhd.writeUInt32BE(65536, 40)
  tkhd.writeUInt16BE(1280, 76)
  tkhd.writeUInt16BE(720, 80)
  hdlr.write('vide', 8)
  return Buffer.concat([box('ftyp', Buffer.from('isom0000')),
    box('moov', box('mvhd', mvhd), box('trak', box('tkhd', tkhd), box('mdia', box('hdlr', hdlr)))),
    box('mdat', Buffer.from('frames'))])
}

async function relay(t, imageFixture = png, beforeReply, videoFixture = mp4()) {
  const requests = []
  const server = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = Buffer.concat(chunks)
    requests.push({ url: req.url, method: req.method, body, headers: req.headers })
    if (beforeReply) await beforeReply()
    const reply = value => res.writeHead(200, { 'content-type': 'application/json' }).end(json(value))
    if (req.url === '/v1/videos' || req.url === '/v1/contents/generations/tasks') return reply({ id: 'task-1', status: 'queued' })
    if (req.url === '/v1/videos/task-1') return reply({ status: 'completed' })
    if (req.url === '/v1/videos/task-1/content') return res.writeHead(200, { 'content-type': 'video/mp4' }).end(videoFixture)
    if (req.url === '/v1/images/generations' && body.includes('drop-receipt')) return res.destroy()
    if (req.url === '/v1/images/generations' && body.includes('fail-me')) return res.writeHead(401).end(secret)
    if (req.url === '/v1/images/generations' && body.includes('limit-me')) return res.writeHead(429).end(secret)
    if (req.url === '/v1/paint') return reply({ picture: png })
    if (req.url.includes('generateContent')) return reply({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: png } }] } }] })
    if (req.url === '/prompt') return reply({ prompt_id: 'test' })
    if (req.url === '/history/test') return reply({ test: { outputs: { '3': { images: [{ filename: 'test.png', type: 'output' }] } } } })
    if (req.url.startsWith('/view?')) return res.writeHead(200, { 'content-type': 'image/png' }).end(image)
    if (['/v1/images/generations', '/v1/images/edits'].includes(req.url)) return reply({ data: [{ b64_json: imageFixture }] })
    res.writeHead(404).end()
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  return { requests, baseURL: 'http://127.0.0.1:' + server.address().port + '/v1' }
}

test('card diagnostics distinguish empty history, missing media, quota and credentials without disclosing the relay body', async t => {
  const { cfg, tool, client } = await panelEnv(t)
  const { baseURL } = await relay(t)
  await cfg({ provider: 'openai-compat', openaiCompatBaseURL: baseURL, openaiCompatModel: 'mock' }, ['DSH_IMAGE_GEN_OPENAI_COMPAT_KEY'])
  assert.match((await tool('image_result')).structuredContent.message, /暂无图片任务/)
  for (const name of ['image_result', 'video_result']) {
    const taskId = randomUUID()
    const result = await tool(name, { taskId })
    assert.equal(result.isError, true)
    assert.equal(result.structuredContent.taskId, taskId)
    assert.equal(result.structuredContent.errorCode, 'not_found')
    assert.match(result.structuredContent.message, /原项目/)
  }
  for (const [prompt, errorCode] of [['limit-me', 'rate_limit'], ['fail-me', 'credentials']]) {
    const r = await tool('generate_image', { prompt })
    assert.equal(r.isError, true)
    assert.equal(r.structuredContent.errorCode, errorCode)
    assert.ok(r.structuredContent.taskId)
    assert.equal(r.structuredContent.canRefresh, false)
    assert.ok(!json(r.structuredContent).includes(secret))
  }
  const completed = await tool('generate_image', { prompt: 'picture' })
  const { recoveryScope, taskId } = completed.structuredContent
  assert.ok(recoveryScope)
  const wrong = await client.callTool({ name: 'image_result', arguments: { taskId }, _meta: {
    'com.qoder/turnContext': { sessionId: 'A' }, 'dsh-image-gen/recovery': 'different',
  } })
  assert.equal(wrong.isError, true)
  assert.equal(wrong.structuredContent.view, undefined)
  const replay = await tool('image_result', { taskId })
  assert.equal(replay.structuredContent.recoveryScope, recoveryScope)
  assert.equal(replay.structuredContent.mediaKind, 'image')
})

test('card grants isolate assets, reject stale channels and recover versions without replay', async t => {
  const { cfg, tool, origin, claim, local, work, client, home } = await panelEnv(t)
  const { requests, baseURL } = await relay(t)
  await cfg({ provider: 'openai-compat', openaiCompatBaseURL: baseURL, openaiCompatModel: 'mock' }, ['DSH_IMAGE_GEN_OPENAI_COMPAT_KEY'])
  const batch = await tool('generate_images', { prompts: ['a', 'fail-me', 'c'] })
  const card = await claim(batch)
  const other = await claim(await tool('generate_image', { prompt: 'unrelated' }, 'B'), 'B')
  const manifest = async grant => (await fetch(origin + grant.base + 'manifest')).json()
  const data = await manifest(card)
  const foreign = (await manifest(other)).results[0].attachment
  assert.ok(!json(batch).includes(card.action) && !json(data).includes(secret))
  assert.deepEqual(data.failures, [{ index: 1, prompt: 'fail-me' }])
  const ids = data.results.map(r => r.attachment.attachmentId)
  assert.deepEqual(ids, batch.structuredContent.images.map(r => 'gallery:' + r.galleryId))
  assert.notEqual(ids[0], ids[1])
  const api = origin + card.base + 'plugins/dsh-image-gen/'
  const blocked = ['image?ref=' + Buffer.from(json(foreign)).toString('base64url'),
    'video?id=' + randomUUID(), 'video-studio?channels&history', 'gallery', 'vault?key=x']
  for (const path of blocked) assert.equal((await fetch(api + path)).status, 404)
  const act = async (payload, status = 200, token = card.action, from = origin) => {
    const res = await fetch(origin + '/api/panel/media', { method: 'POST', headers: {
      origin: from, authorization: 'Bearer ' + token, 'content-type': 'application/json',
    }, body: json({ base: card.base, payload }) })
    const body = await res.text()
    assert.equal(res.status, status, body)
    return body && JSON.parse(body)
  }
  const place = { kind: 'canvas', id: ids[1] }
  await act({ kind: 'draft', ids }, 200)
  await act({ kind: 'draft', ids: [foreign.attachmentId] }, 400)
  await act({ kind: 'gallery', preview: randomUUID() }, 400)
  await act({ kind: 'gallery', preview: '../file' }, 400)
  await act({ kind: 'video-settings', path: '../file' }, 400)
  await act(place, 403, other.action)
  await act(place, 403, card.action, 'https://other.invalid')
  await act({ ...place, id: foreign.attachmentId }, 400)
  await act({ ...place, path: '../unknown' }, 400)
  await act(place, 400)
  await local('events', canvas)
  await act(place)
  assert.equal((await local('events', canvas)).items[0].galleryId, ids[1].slice(8))
  const args = { kind: 'regenerate', id: ids[1], requestId: randomUUID(), edit: false, prompt: 'changed', target: data.targets[0].id }
  const count = requests.length
  const changed = await act(args)
  assert.equal(changed.id, ids[1])
  assert.equal(changed.revisions.length, 1)
  assert.equal(requests.at(-1).url, '/v1/images/generations')
  await act(args, 400)
  await act({ ...args, requestId: randomUUID(), id: foreign.attachmentId }, 400)
  const restored = await claim(await tool('image_result', { taskId: batch.structuredContent.taskId }))
  const replay = await manifest(restored)
  assert.deepEqual(replay.versions.map(v => v.revisions.length), [0, 1])
  assert.equal(replay.failures[0].index, 1)
  assert.equal(replay.versions[1].revisions[0].prompt, 'changed')
  assert.deepEqual((await local('events', canvas)).items, [])
  assert.equal((await (await fetch(origin + work + 'plugins/dsh-image-gen/gallery')).json()).records.length, 4)
  await cfg({ openaiCompatModel: 'other' })
  await act({ ...args, requestId: randomUUID() }, 400)
  const pref = await local('storage', { action: 'read' })
  await local('storage', { action: 'write', revision: pref.revision, value: { mode: 'follow', directory: '' } })
  const moved = join(home, 'second project')
  await mkdir(moved)
  const current = await client.callTool({ name: 'status', arguments: {}, _meta: {
    'com.qoder/turnContext': { sessionId: 'A' }, 'com.qoder/chatResourceScope': { kind: 'workspace', workspaceId: 'new' },
    'com.qoder/request-context-v1': { cwd: moved },
  } })
  assert.equal(JSON.parse(current.content[0].text).workspace, moved)
  await act({ kind: 'draft', ids }, 400)
  await act(place, 400)
  await act({ kind: 'gallery' }, 400)
  await act({ ...args, requestId: randomUUID() }, 400)
  assert.equal(requests.length, count + 1)
})

test('gallery-only images remain editable after reconnecting, only in their project', async t => {
  const { home, root, env } = await sandbox(t)
  const { requests, baseURL } = await relay(t)
  const { client, call, browser } = await browserClient(t, root, env)
  const { post } = await browser()
  let { revision } = await post('settings', { action: 'read' })
  const settings = { provider: 'openai-compat', openaiCompatModel: 'mock', openaiCompatBaseURL: baseURL, saveToWorkspace: false }
  for (const [key, value] of Object.entries(settings))
    revision = (await post('settings', { revision, action: 'write', key, value })).revision
  await post('settings', { action: 'set', ref: 'DSH_IMAGE_GEN_OPENAI_COMPAT_KEY', revision, value: secret })
  const first = await call('generate_image', { prompt: 'sky' })
  assert.match(first.assetId, /^gallery:/)
  assert.equal(first.path, undefined)
  await client.close()
  const { call: again } = await connect(t, root, env)
  const edit = { prompt: 'rain', references: [first.assetId] }
  const next = await again('edit_image', edit)
  assert.ok(requests[1].body.includes(image))
  assert.equal(next.path, undefined)
  assert.notEqual(next.assetId, first.assetId)
  const other = join(home, 'other project')
  await mkdir(other)
  const different = await connect(t, other, env)
  await assert.rejects(different.call('edit_image', edit), /当前项目中找不到/)
  assert.equal(requests.length, 2)
})

test('ModelScope edits preserve explicit sizes and report real pixels via MCP and legacy CLI (#271)', async t => {
  const baseURL = 'https://api-inference.modelscope.cn/v1'
  const model = 'Qwen/Qwen-Image-2.1'
  const fixture = async ({ home }) => {
    const mock = join(home, 'modelscope-fixture.mjs')
    await writeFile(mock, `
      import assert from 'node:assert/strict'
      globalThis.fetch = async (url, init) => {
        if (String(url) === '${baseURL}/tasks/local') {
          return Response.json({ task_status: 'SUCCEED', output_images: ['data:image/png;base64,${png}'] })
        }
        assert.equal(String(url), '${baseURL}/images/generations')
        assert.equal(init.headers['X-ModelScope-Async-Mode'], 'true')
        const body = JSON.parse(init.body)
        assert.equal(body.model, '${model}')
        assert.equal(body.size, body.prompt === 'explicit' ? '1024x768' : undefined)
        assert.equal(body.quality, undefined)
        assert.equal(body.image_size, undefined)
        assert.equal(body.image_url.length, 1)
        return Response.json({ task_id: 'local' })
      }`)
    return ['--import', pathToFileURL(mock).href]
  }
  const { root, home, env, cfg, call, configure } = await panelEnv(t, fixture)
  await writeFile(join(root, 'source.png'), image)
  await cfg({ provider: 'openai-compat', openaiCompatBaseURL: baseURL, openaiCompatModel: 'create',
    openaiCompatEditModel: model }, ['DSH_IMAGE_GEN_OPENAI_COMPAT_KEY'])
  const edit = { references: ['source.png'], prompt: 'explicit', size: '1024x768' }
  const result = await call('edit_image', edit)
  assert.equal(result.output, '1x1')
  assert.ok(result.galleryId)
  await configure({ id: 'still', kind: 'image', provider: 'openai-compat', model, baseURL }, '--apply')
  for (const options of [edit, { ...edit, size: 'auto', prompt: 'automatic' }]) {
    const { stdout } = await run(process.execPath, ['--import', pathToFileURL(join(home, 'modelscope-fixture.mjs')).href,
      cli, 'edit_image', json({ ...options, channel: 'legacy:still' }), '--workspace', root], { env })
    assert.equal(JSON.parse(stdout).output, '1x1')
  }
})

test('ordinary MCP clients get a bounded preview and the saved original stays intact', async t => {
  const sharp = await import('sharp').then(m => m.default).catch(() => null)
  if (!sharp) return t.skip('Optional preview codec unavailable')
  const raw = await sharp({ create: { width: 1500, height: 1000, channels: 3, background: 'teal' } }).png().toBuffer()
  const { root, env, configure } = await sandbox(t)
  const { baseURL } = await relay(t, raw.toString('base64'))
  await configure({ id: 'still', kind: 'image', provider: 'openai-compat', model: 'img', baseURL }, '--apply')
  const { client } = await connect(t, root, env)
  const { content } = await client.callTool({ name: 'generate_image', arguments: { prompt: 'lake' } })
  assert.deepEqual(await readFile(JSON.parse(content[0].text).path), raw)
  const preview = Buffer.from(content[1].data, 'base64')
  assert.equal(content[1].mimeType, 'image/jpeg')
  assert.ok(preview.length <= 384 * 1024)
  assert.equal((await sharp(preview).metadata()).width, 1024)
})

test('MCP creates, edits by asset ID and reports ordered partial failures without leaking keys', async t => {
  const { home, root, env, configure } = await sandbox(t)
  const { requests, baseURL } = await relay(t)
  const { client, call, browser } = await browserClient(t, root, env)
  await configure({ id: 'still', kind: 'image', provider: 'openai-compat', model: 'img', baseURL }, '--apply')
  const state = await call('status')
  assert.ok(!json(state).includes(secret))
  assert.ok(state.channels[0].ready)
  const progress = []
  const message = await client.callTool({ name: 'generate_image', arguments: { prompt: 'mountains', size: '1024x1024' } },
    undefined, { onprogress: event => progress.push(event) })
  assert.equal(progress[0].progress, 0)
  assert.doesNotMatch(json(progress), /mountains|only-in-test-credentials/)
  assert.equal(message.content[0].type, 'text')
  assert.equal(message.content[1].type, 'image')
  assert.equal(message.content[1].data, png)
  assert.deepEqual(message.content[1].annotations.audience, ['user'])
  const original = JSON.parse(message.content[0].text)
  assert.ok(original.galleryId)
  const { post } = await browser()
  const canvas = { visible: true, canvas: true }
  assert.equal((await post('events', canvas)).allowed, false)
  await post('access', { allowed: true })
  assert.equal((await post('events', canvas)).allowed, true)
  assert.equal((await call('add_image_to_canvas', { assetId: original.assetId })).queued, true)
  assert.equal((await post('events', canvas)).items[0].galleryId, original.galleryId)
  assert.equal(requests.length, 1)
  const edit = await call('edit_image', { prompt: 'at sunset', references: [original.assetId] })
  assert.notEqual(original.path, edit.path)
  assert.deepEqual(await readFile(original.path), image)
  assert.equal(edit.path, join(root, edit.relativePath))
  assert.equal(requests[0].headers.authorization, 'Bearer ' + secret)
  assert.match(requests[1].headers['content-type'], /multipart/)
  assert.ok(requests[1].body.includes(image))
  await writeFile(join(home, 'outside.png'), image)
  const blocked = await client.callTool({ name: 'edit_image', arguments: { prompt: 'x', references: ['../outside.png'] } })
  assert.equal(blocked.isError, true)
  assert.equal(requests.length, 2)
  const batch = await call('generate_images', { prompts: ['fail-me', 'another'] })
  assert.deepEqual(batch.results.map(r => r.ok), [false, true])
  assert.ok(!json(batch).includes(secret))
  assert.equal(requests.length, 4)
  assert.equal((await call('image_result', { taskId: batch.taskId })).status, 'partial')
  const rejected = await client.callTool({ name: 'generate_images', arguments: { prompts: ['fail-me-a', 'fail-me-b'] } })
  assert.equal(rejected.isError, true)
  assert.ok(!json(rejected).includes(secret))
  assert.equal(requests.length, 6)
  assert.ok(!existsSync(join(home, '.dsh')))
})

test('custom image templates, Google native and local ComfyUI use their own contracts', async t => {
  const { root, configure, invoke } = await sandbox(t)
  const { requests, baseURL } = await relay(t)
  const common = { kind: 'image', model: 'example', baseURL }
  await configure({ ...common, id: 'custom', provider: 'openai-compat', protocol: {
    generatePath: 'paint', generateBody: { words: '{{prompt}}' }, responseB64Path: 'picture',
  } }, '--apply')
  await invoke('generate_image', { prompt: 'forest' })
  assert.equal(JSON.parse(requests[0].body).words, 'forest')
  await configure({ ...common, id: 'google', provider: 'google', native: true }, '--apply')
  await invoke('generate_image', { channel: 'google', prompt: 'mountain', aspectRatio: '16:9' })
  assert.equal(JSON.parse(requests[1].body).generationConfig.imageConfig.aspectRatio, '16:9')
  const workflow = join(root, 'workflow.json')
  await writeFile(workflow, json({
    1: { class_type: 'CLIPTextEncode', inputs: { text: '{{prompt}}' } },
    3: { class_type: 'SaveImage', inputs: {} },
  }))
  await configure({ ...common, baseURL: new URL(baseURL).origin, id: 'local', provider: 'comfyui', workflow }, '--apply')
  await invoke('generate_image', { channel: 'local', prompt: 'island' })
  assert.equal(JSON.parse(requests[2].body).prompt['1'].inputs.text, 'island')
  assert.equal(requests[2].headers.authorization, undefined)
})

test('Seedance checks duration and frame order before sending a paid request', async t => {
  const { root, configure, invoke } = await sandbox(t)
  const { requests, baseURL } = await relay(t)
  await configure({ id: 'film', kind: 'video', provider: 'seedream', baseURL, model: 'seedance-2-0' }, '--apply')
  const frame = { prompt: 'slow push in', firstFrame: 'a.png', lastFrame: 'b.png' }
  await writeFile(join(root, 'a.png'), image)
  await writeFile(join(root, 'b.png'), image)
  await assert.rejects(invoke('generate_video', { ...frame, seconds: 3 }), /duration/)
  await assert.rejects(invoke('generate_video', { prompt: frame.prompt, lastFrame: 'b.png' }), /first frame/)
  assert.equal(requests.length, 0)
  const submitted = await invoke('generate_video', { ...frame, seconds: 5 })
  assert.equal(submitted.status, 'queued')
  assert.equal(requests.length, 1)
  const { content } = JSON.parse(requests[0].body)
  assert.deepEqual(content.slice(1).map(item => item.role), ['first_frame', 'last_frame'])
  assert.equal(content[1].image_url.url, 'data:image/png;base64,' + png)
})

test('video submits once, resumes in a fresh process and reuses the verified file', async t => {
  const { home, root, env, configure, invoke } = await sandbox(t)
  const { requests, baseURL } = await relay(t)
  const channel = { id: 'film', kind: 'video', provider: 'openai-compat', baseURL, model: 'vid' }
  await configure(channel, '--apply')
  await assert.rejects(invoke('generate_video', { prompt: 'ocean', firstFrame: 'example.jpg' }), /does not support/)
  assert.equal(requests.length, 0)
  const { post } = await (await browserClient(t, root, env)).browser()
  const { revision } = await post('storage', { action: 'read' })
  const directory = join(home, 'rivers')
  const changed = await post('storage', { action: 'write', revision, value: { mode: 'custom', directory } })
  const { taskId, status } = await invoke('generate_video', { prompt: 'ocean', seconds: 5 })
  await post('storage', { action: 'write', revision: changed.revision, value: { mode: 'custom', directory: '' } })
  assert.equal(status, 'queued')
  await configure({ ...channel, model: 'changed' }, '--apply')
  await assert.rejects(invoke('video_result', { taskId }), /Restore/)
  await configure(channel, '--apply')
  const saved = await invoke('video_result', { taskId })
  assert.equal(saved.status, 'completed')
  assert.equal(saved.asset.id, taskId)
  assert.equal(saved.asset.prompt, 'ocean')
  assert.equal(dirname(saved.path), join(directory, 'videos'))
  assert.equal(saved.info.seconds, 5)
  assert.deepEqual(await readFile(saved.path), mp4())
  const repeat = await invoke('video_result', { taskId })
  assert.equal(repeat.path, saved.path)
  assert.equal(repeat.asset.id, taskId)
  assert.equal(repeat.asset.prompt, 'ocean')
  assert.deepEqual(requests.map(r => r.method), ['POST', 'GET', 'GET'])
  assert.ok(!existsSync(join(home, '.dsh')))
})

test('image tasks recover after a deadline, never auto-retry and isolate conversation records', { timeout: 45000 }, async t => {
  const { cfg, tool, client, home, env, root, origin, work } = await panelEnv(t)
  let finish
  const gate = new Promise(resolve => { finish = resolve })
  const { requests, baseURL } = await relay(t, png, () => gate)
  await cfg({ provider: 'openai-compat', openaiCompatBaseURL: baseURL, openaiCompatModel: 'mock' }, ['DSH_IMAGE_GEN_OPENAI_COMPAT_KEY'])
  const query = async args => {
    const response = await tool('image_result', args)
    assert.ok(!response.isError, response.content[0].text)
    return JSON.parse(response.content[0].text)
  }
  const prompt = 'private deadline fixture'
  const meta = { 'com.qoder/turnContext': { sessionId: 'A' } }
  const input = { name: 'generate_image', arguments: { prompt }, _meta: meta }
  const sleep = () => new Promise(r => setTimeout(r, 50))
  try {
    await assert.rejects(client.callTool(input, undefined, { timeout: 2000 }), /timed out/i)
    assert.equal(requests.length, 1)
    const [running] = (await query({})).tasks
    assert.equal(running.status, 'running')
    assert.ok((await tool('generate_image', { prompt })).isError)
    assert.ok((await tool('image_result', { taskId: running.taskId }, 'B')).isError)
    finish()
    let result
    for (let i = 0; i < 100; i++) {
      result = await query({ taskId: running.taskId })
      if (result.status !== 'running') break
      await sleep()
    }
    assert.equal(result.status, 'completed')
    assert.equal(result.assets.length, 1)
    const saved = result.assets[0]
    assert.deepEqual(await readFile(saved.path), image)
    const gallery = await (await fetch(origin + work + 'plugins/dsh-image-gen/gallery')).json()
    assert.equal(gallery.records[0].id, saved.galleryId)
    assert.ok((await tool('generate_image', { prompt })).isError)
    const second = await connect(t, root, env)
    const restored = await second.client.callTool({ name: 'image_result', arguments: { taskId: running.taskId }, _meta: meta })
    assert.deepEqual(JSON.parse(restored.content[0].text), result)
    assert.equal(requests.length, 1)
    const requestId = randomUUID()
    assert.ok(!(await tool('generate_image', { prompt, requestId })).isError)
    assert.ok((await tool('generate_image', { prompt, requestId })).isError)
    assert.equal(requests.length, 2)
    const projects = join(home, '.dsh-image-gen-agent', 'projects')
    const { readdir } = await import('node:fs/promises')
    const journal = await readFile(join(projects, (await readdir(projects))[0], 'image-tasks.json'), 'utf8')
    assert.doesNotMatch(journal, /private deadline fixture|only-in-test-credentials/)
  } finally { finish() }
})

test('explicit cancellation stops local work and preserves an uncertain receipt', { timeout: 25000 }, async t => {
  const { cfg, tool, client } = await panelEnv(t)
  let finish
  const gate = new Promise(resolve => { finish = resolve })
  const { requests, baseURL } = await relay(t, png, () => gate)
  await cfg({ provider: 'openai-compat', openaiCompatBaseURL: baseURL, openaiCompatModel: 'mock' }, ['DSH_IMAGE_GEN_OPENAI_COMPAT_KEY'])
  const abort = new AbortController()
  const args = { prompt: 'explicit stop' }
  const call = client.callTool({ name: 'generate_image', arguments: args }, undefined, { signal: abort.signal })
  const wait = () => new Promise(resolve => setTimeout(resolve, 50))
  try {
    for (let i = 0; i < 100 && !requests.length; i++) await wait()
    assert.equal(requests.length, 1)
    abort.abort()
    await assert.rejects(call, /abort/i)
    let row
    for (let i = 0; i < 80; i++) {
      const status = await client.callTool({ name: 'image_result', arguments: {} })
      row = JSON.parse(status.content[0].text).tasks[0]
      if (row.status !== 'running') break
      await wait()
    }
    assert.equal(row.status, 'cancelled')
    assert.equal(row.assets.length, 0)
    assert.ok((await client.callTool({ name: 'generate_image', arguments: args })).isError)
    assert.equal(requests.length, 1)
    assert.deepEqual(JSON.parse((await tool('image_result')).content[0].text).tasks, [])
  } finally { finish() }
})

test('workbench settings exclude DSH composer controls and preserve existing values on disk', async t => {
  const { home, local, post, work } = await panelEnv(t)
  const file = join(home, '.dsh-image-gen-agent', 'workbench.json')
  const settings = () => local('settings', { action: 'read' })
  const initial = await settings()
  const composer = { showChatLauncher: false, showProviderPill: true }
  for (const [key, value] of Object.entries(composer)) {
    await post(work + 'api/local/settings', { action: 'write', key, value, revision: initial.revision }, 400)
  }
  assert.deepEqual(await settings(), initial)

  await writeFile(file, json(composer))
  const current = await settings()
  assert.notEqual(current.revision, initial.revision)
  assert.deepEqual(current.value, initial.value)
  const saved = await local('settings', { action: 'write', key: 'saveToWorkspace', value: false, revision: current.revision })
  assert.deepEqual(saved.value, { ...initial.value, saveToWorkspace: false })
  assert.deepEqual(await read(file), { ...composer, saveToWorkspace: false })
})

test('future preferences survive writes but are not exposed and all-failed batches report MCP errors', async t => {
  const { cfg, tool, local, home } = await panelEnv(t)
  const { baseURL } = await relay(t)
  await cfg({ provider: 'openai-compat', openaiCompatBaseURL: baseURL, openaiCompatModel: 'mock' }, ['DSH_IMAGE_GEN_OPENAI_COMPAT_KEY'])
  const file = join(home, '.dsh-image-gen-agent', 'workbench.json')
  const old = await local('settings', { action: 'read' })
  const future = { extra: 'private-future-data' }
  await writeFile(file, json({ ...await read(file), future }))
  const current = await local('settings', { action: 'read' })
  assert.notEqual(old.revision, current.revision)
  assert.ok(!json(current).includes('private-future-data'))
  await cfg({ saveToWorkspace: false })
  assert.deepEqual((await read(file)).future, future)
  assert.ok(!(await tool('status')).isError)
  assert.ok(!(await tool('generate_image', { prompt: 'future' })).isError)
  const response = await tool('generate_images', { prompts: ['fail-me-1', 'fail-me-2'] })
  assert.equal(response.isError, true)
  const failed = JSON.parse(response.content[0].text)
  assert.equal(failed.failures.length, 2)
  assert.equal(failed.images.length, 0)
  assert.ok(!json(failed).includes(secret))
  const result = await tool('image_result', { taskId: failed.taskId })
  assert.equal(JSON.parse(result.content[0].text).status, 'failed')
  await writeFile(file, json({ ...await read(file), strictImageDownloads: false }))
  assert.equal((await tool('status')).isError, true)
})

test('JSONC setup migrates only matching launchers, preserves disabled and backs up exact text', async t => {
  const { home, command, env } = await sandbox(t)
  const setup = (...args) => command('setup', '--host', 'workbuddy-desktop', ...args)
  const plan = await setup()
  const entry = { ...plan.entry, args: [join(home, 'old', 'dist', 'cli.mjs'), 'mcp'], disabled: true }
  const original = '\uFEFF{\r\n// existing services\r\n"mcpServers":{"other":{"command":"keep"},"dsh-image-gen-agent":' + json(entry) + ',},\r\n}'
  await mkdir(dirname(plan.path))
  await writeFile(plan.path, original)
  await assert.rejects(setup('--apply'), /--upgrade/)
  assert.equal((await setup('--upgrade')).change, 'upgrade')
  const previous = env.IMGGEN_VAULT_KEY
  env.IMGGEN_VAULT_KEY = 'invalid'
  await assert.rejects(setup('--upgrade', '--apply'), /加密备份/)
  assert.equal(await readFile(plan.path, 'utf8'), original)
  env.IMGGEN_VAULT_KEY = previous
  const upgraded = await setup('--upgrade', '--apply')
  const updated = await readFile(plan.path, 'utf8')
  assert.ok(updated.startsWith('\uFEFF'))
  assert.match(updated, /existing services/)
  assert.match(updated, /keep/)
  assert.equal((await setup()).disabled, true)
  assert.equal((await setup()).change, 'none')
  await setup('--restore', upgraded.backup, '--apply')
  assert.equal(await readFile(plan.path, 'utf8'), original)
  await setup('--upgrade', '--remove', '--apply')
  assert.doesNotMatch(await readFile(plan.path, 'utf8'), /dsh-image-gen-agent/)
  await writeFile(plan.path, original.replace('"mcpServers"', '"mcpServers": {}, "mcpServers"'))
  await assert.rejects(setup('--upgrade', '--apply'), /重复字段/)
  await writeFile(plan.path, original.replace('"disabled"', '"customFlag":true,"disabled"'))
  await assert.rejects(setup('--upgrade', '--apply'), /different MCP entry/)
})
