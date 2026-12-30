import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createServer, type AddressInfo, type Server } from 'node:http'

import {
  fetchDashScopeImageModels,
  fetchGoogleImageModels,
  fetchOpenAIImageModels,
  filterImageModelIds,
  filterOpenAIImageModelIds,
  filterRelayImageModelIds,
  filterSeedreamImageModelIds,
  filterZhipuImageModelIds,
  parseDashScopeImageModelIds,
  parseGoogleModelIds,
  parseOpenAIModelIds,
  probeProviderConnection,
  probeTarget,
  serveTestConnection,
  type ProbeResult,
  type TestRouteDeps,
} from '../src/test-route.js'

describe('probe targets', () => {
  it('probes the sibling models list for Google with its header scheme', () => {
    const target = probeTarget('google', { googleEndpoint: 'https://generativelanguage.googleapis.com/v1beta/interactions' }, 'gem-key')
    expect(target.url).toBe('https://generativelanguage.googleapis.com/v1beta/models')
    expect(target.headers).toEqual({ 'x-goog-api-key': 'gem-key' })
  })

  it('falls back to the official Google models URL without a configured endpoint', () => {
    const target = probeTarget('google', {}, undefined)
    expect(target.url).toBe('https://generativelanguage.googleapis.com/v1beta/models')
  })

  it.each(['https://relay.example/proxy/v1beta', 'https://relay.example/proxy/v1beta/models/gemini:generateContent'])('pulls models from a native Google base at %s', googleEndpoint => {
    expect(probeTarget('google', { googleEndpoint, googleNative: true }, 'gem-key').url).toBe('https://relay.example/proxy/v1beta/models')
  })

  it('joins OpenAI relays and official endpoints on /models with Bearer auth', () => {
    expect(probeTarget('openai', {}, 'sk-openai')).toEqual({
      url: 'https://api.openai.com/v1/models',
      headers: { authorization: 'Bearer sk-openai' },
    })
    expect(probeTarget('openai', { openaiBaseURL: 'https://relay.example.com/v1/' }, 'sk-relay')).toEqual({
      url: 'https://relay.example.com/v1/models',
      headers: { authorization: 'Bearer sk-relay' },
    })
  })

  it('probes the dedicated compat row against its relay address only', () => {
    expect(probeTarget('openai-compat', { openaiCompatBaseURL: 'https://relay.example.com/v1' }, 'sk-relay')).toEqual({
      url: 'https://relay.example.com/v1/models',
      headers: { authorization: 'Bearer sk-relay' },
    })
    // Never falls back to api.openai.com: a relay key would look "invalid" there.
    expect(() => probeTarget('openai-compat', {}, 'sk-relay')).toThrow('not configured')
  })

  it('probes the Ark models endpoint for Seedream and the DashScope models endpoint', () => {
    expect(probeTarget('seedream', {}, 'ark-key').url).toBe('https://ark.cn-beijing.volces.com/api/v3/models')
    expect(probeTarget('dashscope', {}, 'dash-key').url).toBe('https://dashscope.aliyuncs.com/api/v1/models')
    expect(probeTarget('dashscope', { dashscopeEndpoint: 'https://dashscope.example.com/api/v1' }, 'dash-key').url)
      .toBe('https://dashscope.example.com/api/v1/models')
  })

  it('probes the xAI and Zhipu models endpoints with Bearer auth', () => {
    expect(probeTarget('xai', {}, 'xai-key')).toEqual({
      url: 'https://api.x.ai/v1/models',
      headers: { authorization: 'Bearer xai-key' },
    })
    expect(probeTarget('zhipu', {}, 'zhipu-key')).toEqual({
      url: 'https://open.bigmodel.cn/api/paas/v4/models',
      headers: { authorization: 'Bearer zhipu-key' },
    })
    expect(probeTarget('xai', { xaiBaseURL: 'https://proxy.example.com/v1' }, 'xai-key').url)
      .toBe('https://proxy.example.com/v1/models')
  })

  it('probes the ComfyUI health endpoint without credentials', () => {
    expect(probeTarget('comfyui', {})).toEqual({ url: 'http://127.0.0.1:8188/system_stats', headers: {} })
    expect(probeTarget('comfyui', { comfyuiBaseURL: 'http://192.168.1.5:8188/' })).toEqual({
      url: 'http://192.168.1.5:8188/system_stats',
      headers: {},
    })
  })
})

describe('probe classification', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('reports missing keys before any request', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(probeProviderConnection('openai', {}, undefined)).resolves.toEqual({ ok: false, reason: 'missing-key' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('fails the compat probe with a clear error when the relay address is empty', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(probeProviderConnection('openai-compat', {}, 'sk-relay')).resolves.toMatchObject({
      ok: false,
      reason: 'error',
      message: 'Base URL is not configured',
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('treats any 2xx as connected', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"data":[]}', { status: 200 })))
    await expect(probeProviderConnection('openai', {}, 'sk-key')).resolves.toEqual({ ok: true })
  })

  it('maps 401 and 403 to the unauthorized reason', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('denied', { status: 403 })))
    await expect(probeProviderConnection('google', {}, 'bad-key')).resolves.toEqual({ ok: false, reason: 'unauthorized' })
  })

  it('redacts the API key from error bodies', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('invalid token "sk-abcdef1234567890"', { status: 500 })))
    const result = await probeProviderConnection('openai', {}, 'sk-abcdef1234567890') as { ok: false; message: string }
    expect(result.ok).toBe(false)
    expect(result.message).toContain('HTTP 500')
    expect(result.message).not.toContain('sk-abcdef1234567890')
  })
})

describe('test connection route', () => {
  let server: Server | undefined
  let serverUrl: string
  let probeCalls: Array<{ provider: string; key: string | undefined; channel?: string }>

  const deps = (options: { key?: string; config?: TestRouteDeps['config'] }): TestRouteDeps => ({
    resolveVideoKey: async ref => {
      probeCalls.push({ provider: 'video', key: ref })
      return options.key
    },
    resolveKey: async (provider, channel) => {
      probeCalls.push({ provider, key: options.key, ...(channel === undefined ? {} : { channel }) })
      return options.key
    },
    config: options.config ?? (() => ({})),
  })

  /** Stub provider probes while the test's own requests to the local server keep working. */
  function stubProbeFetch(handler: () => Promise<Response>): ReturnType<typeof vi.fn> {
    const realFetch = globalThis.fetch
    const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === serverUrl) return realFetch(input as RequestInfo, init)
      return handler()
    })
    vi.stubGlobal('fetch', mock)
    return mock
  }

  beforeEach(() => {
    probeCalls = []
  })

  async function startServer(options: { key?: string; config?: TestRouteDeps['config'] }): Promise<void> {
    const started = createServer((req, res) => {
      void serveTestConnection(req, res, deps(options)).catch(() => { res.statusCode = 500; res.end() })
    })
    server = started
    await new Promise<void>(resolve => {
      started.listen(0, '127.0.0.1', () => {
        serverUrl = `http://127.0.0.1:${(started.address() as AddressInfo).port}`
        resolve()
      })
    })
  }

  // Direct probe cases never start the route server.
  afterEach(async () => {
    vi.unstubAllGlobals()
    const running = server
    server = undefined
    if (running) await new Promise<void>(resolve => running.close(() => resolve()))
  })

  const draftRequest = (body: unknown) => fetch(serverUrl, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  })

  it('uses only the supplied trial credential for an unsaved image or video channel', async () => {
    const request = stubProbeFetch(async () => Response.json({ data: [{ id: 'gpt-image-1' }] }))
    await startServer({ key: 'saved-secret' })
    const draft = { address: 'https://trial.example/v1', key: 'trial-secret' }
    for (const fields of [{ provider: 'openai-compat', action: 'models', channel: 'new' }, { action: 'video', sourceId: 'openai-compat:new' }]) {
      const result = await draftRequest({ ...fields, draft })
      expect(await result.json()).toMatchObject({ ok: true })
      expect(request.mock.calls.at(-1)?.[0]).toBe('https://trial.example/v1/models')
      expect(JSON.stringify(request.mock.calls.at(-1)?.[1])).toContain('trial-secret')
    }
    expect(probeCalls).toEqual([])
  })

  it('rejects HTTP 200 error envelopes as failed model discovery', async () => {
    stubProbeFetch(async () => Response.json({ error: 'invalid key', data: [] }))
    await startServer({ key: 'stored' })
    const result = await draftRequest({ provider: 'openai', action: 'models' })
    expect(await result.json()).toEqual({ ok: false, reason: 'invalid-response' })
  })

  it('rejects partial drafts, URL secrets and remote plaintext before any provider call', async () => {
    const request = stubProbeFetch(async () => Response.json({ data: [] }))
    await startServer({ key: 'saved-secret' })
    for (const address of ['https://demo.example?key=secret', 'http://demo.example', 'https://user:pass@demo.example']) {
      expect((await draftRequest({ provider: 'openai', draft: { address, key: 'draft' } })).status).toBe(400)
    }
    expect((await draftRequest({ provider: 'openai', draft: { address: 'https://example.org' } })).status).toBe(400)
    expect(probeCalls).toEqual([])
    expect(request).toHaveBeenCalledTimes(4)
  })

  const checkVideo = async (sourceId: string) => fetch(serverUrl, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'video', sourceId }),
  })

  it('probes only the saved named video relay with a read-only request', async () => {
    const request = stubProbeFetch(async () => Response.json({ data: [] }))
    await startServer({ key: 'video-test', config: () => ({
      openaiCompatBaseURL: 'https://image.example/v1',
      videoChannels: { 'openai-compat:studio': { baseURL: 'https://video.example/v1', model: '', keyRef: 'DSH_VIDEO_GEN_OPENAI_COMPAT_KEY_STUDIO' } },
    }) })
    await expect((await checkVideo('openai-compat:studio')).json()).resolves.toEqual({ ok: true })
    expect(request).toHaveBeenCalledWith('https://video.example/v1/models', expect.objectContaining({
      method: 'GET', redirect: 'error', headers: { authorization: 'Bearer video-test' },
    }))
    expect((await checkVideo('openai-compat:missing')).status).toBe(400)
    expect(probeCalls).toEqual([{ provider: 'video', key: 'DSH_VIDEO_GEN_OPENAI_COMPAT_KEY_STUDIO' }])
  })

  it('uses video system_stats for ComfyUI without an image address or credential', async () => {
    const request = stubProbeFetch(async () => Response.json({ system: {} }))
    await startServer({ config: () => ({ comfyuiBaseURL: 'http://image.example', videoChannels: {
      comfyui: { model: '', baseURL: 'http://video.example/comfy', keyRef: 'ignored' },
    } }) })
    await expect((await checkVideo('comfyui')).json()).resolves.toEqual({ ok: true })
    expect(request).toHaveBeenCalledWith('http://video.example/comfy/system_stats', expect.objectContaining({ method: 'GET', headers: {} }))
    expect(probeCalls).toHaveLength(0)
  })

  it('requires a ComfyUI health response on both tabs even for HTTP 200', async () => {
    stubProbeFetch(async () => Response.json({ data: [] }))
    await startServer({})
    const image = await fetch(serverUrl, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider: 'comfyui' }),
    })
    const expected = { ok: false, reason: 'invalid-response' }
    await expect(image.json()).resolves.toEqual(expected)
    await expect((await checkVideo('comfyui')).json()).resolves.toEqual(expected)
  })

  it('distinguishes a rejected video key from a host that has no model listing', async () => {
    let status = 401
    const request = stubProbeFetch(async () => new Response(null, { status }))
    await startServer({ key: 'video-test' })
    await expect((await checkVideo('google')).json()).resolves.toEqual({ ok: false, reason: 'unauthorized' })
    expect(request).toHaveBeenCalledWith('https://generativelanguage.googleapis.com/v1beta/models', expect.objectContaining({
      method: 'GET', headers: { 'x-goog-api-key': 'video-test' },
    }))
    status = 405
    await expect((await checkVideo('kling')).json()).resolves.toEqual({ ok: true, reachableOnly: true })
    expect(request).toHaveBeenCalledWith(expect.stringContaining('/tasks'), expect.objectContaining({ method: 'HEAD' }))
  })

  it('names a plaintext endpoint or a shared credential slot before reading the key', async () => {
    const request = stubProbeFetch(async () => Response.json({ data: [] }))
    await startServer({ key: 'video-test', config: () => ({ videoChannels: {
      'openai-compat:plain': { baseURL: 'http://video.example/v1', model: 'v', keyRef: 'DSH_VIDEO_GEN_OPENAI_COMPAT_KEY_PLAIN' },
      'openai-compat:a': { baseURL: 'https://a.example/v1', model: 'v', keyRef: 'DSH_VIDEO_GEN_OPENAI_COMPAT_KEY_SHARED' },
      'openai-compat:b': { baseURL: 'https://b.example/v1', model: 'v', keyRef: 'DSH_VIDEO_GEN_OPENAI_COMPAT_KEY_SHARED' },
      'openai-compat:solo': { baseURL: 'https://solo.example/v1', model: 'v', keyRef: 'DSH_VIDEO_GEN_OPENAI_COMPAT_KEY_SOLO' },
    } }) })
    await expect((await checkVideo('openai-compat:plain')).json()).resolves.toMatchObject({ ok: false, reason: 'error', message: expect.stringMatching(/HTTPS/) })
    await expect((await checkVideo('openai-compat:b')).json()).resolves.toMatchObject({ ok: false, reason: 'error', message: expect.stringMatching(/shares credential slot/) })
    expect(probeCalls).toEqual([])
    expect(request).toHaveBeenCalledTimes(2)
    await expect((await checkVideo('openai-compat:solo')).json()).resolves.toEqual({ ok: true })
  })

  it('keeps video draft probes independent of saved and inherited credential conflicts', async () => {
    const request = stubProbeFetch(async () => Response.json({ data: [] }))
    const keyRef = 'DSH_VIDEO_GEN_OPENAI_COMPAT_KEY_SHARED'
    await startServer({ key: 'saved-secret', config: () => ({ videoChannels: {
      'openai-compat:default': { baseURL: 'https://a.example/v1', model: 'v', keyRef },
      'openai-compat:other': { baseURL: 'https://b.example/v1', model: 'v', keyRef },
    } }) })
    const draft = { address: 'https://trial.example/v1', key: 'trial-secret' }
    for (const sourceId of ['openai-compat:default', 'openai-compat:new']) {
      const result = await draftRequest({ action: 'video', sourceId, draft })
      expect(await result.json()).toEqual({ ok: true })
      expect(request.mock.calls.at(-1)).toMatchObject(['https://trial.example/v1/models', {
        headers: { authorization: 'Bearer trial-secret' },
      }])
    }
    expect(await (await checkVideo('openai-compat:default')).json()).toMatchObject({
      ok: false, message: expect.stringMatching(/shares credential slot/),
    })
    expect(probeCalls).toEqual([])
  })

  it('does not attempt an upstream video request without a stored key', async () => {
    const request = stubProbeFetch(async () => Response.json({ data: [] }))
    await startServer({})
    await expect((await checkVideo('seedream')).json()).resolves.toEqual({ ok: false, reason: 'missing-key' })
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('does not report a successful video catalog check for HTML or forward server error bodies', async () => {
    let status = 200
    stubProbeFetch(async () => new Response('<html>internal details</html>', { status }))
    await startServer({ key: 'video-test' })
    await expect((await checkVideo('dashscope')).json()).resolves.toEqual({ ok: false, reason: 'invalid-response' })
    status = 404
    await expect((await checkVideo('seedream')).json()).resolves.toEqual({ ok: false, reason: 'error', message: 'HTTP 404' })
    status = 503
    await expect((await checkVideo('seedream')).json()).resolves.toEqual({ ok: false, reason: 'error', message: 'HTTP 503' })
  })

  it.each(['<html>Welcome</html>', '{}', '{"data":[],"error":"bad key"}'])('rejects invalid image probe replies: %s', async body => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(body)))
    await expect(probeProviderConnection('openai-compat', { openaiCompatBaseURL: 'https://relay.example' }, 'fake'))
      .resolves.toEqual({ ok: false, reason: 'invalid-response' })
  })

  it('probes the requested provider with its stored key', async () => {
    const fetchMock = stubProbeFetch(async () => Response.json({ data: [] }))
    await startServer({ key: 'sk-live' })
    const response = await fetch(serverUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider: 'openai' }),
    })
    await expect(response.json()).resolves.toEqual({ ok: true })
    expect(probeCalls).toEqual([{ provider: 'openai', key: 'sk-live' }])
    const probedUrl = fetchMock.mock.calls.map(([input]) => String(input)).find(url => url !== serverUrl)
    expect(probedUrl).toBe('https://api.openai.com/v1/models')
  })

  it('probes a named compat channel against its own relay and credential slot', async () => {
    const fetchMock = stubProbeFetch(async () => Response.json({ data: [] }))
    await startServer({
      key: 'sk-relay-b',
      config: () => ({
        openaiCompatBaseURL: 'https://legacy.example/v1', openaiCompatModel: 'legacy-model',
        openaiCompatChannels: [{ id: 'relay-b', label: 'Relay B', keyRef: '', baseURL: 'https://relay-b.example/v1', model: 'relay-b-model' }],
      }),
    })
    const response = await fetch(serverUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider: 'openai-compat', channel: 'relay-b' }),
    })
    await expect(response.json()).resolves.toEqual({ ok: true })
    expect(probeCalls).toEqual([{ provider: 'openai-compat', key: 'sk-relay-b', channel: 'relay-b' }])
    const probedUrl = fetchMock.mock.calls.map(([input]) => String(input)).find(url => url !== serverUrl)
    expect(probedUrl).toBe('https://relay-b.example/v1/models')
  })

  it('reports a missing key without probing the network', async () => {
    const fetchMock = stubProbeFetch(async () => new Response('ok', { status: 200 }))
    await startServer({ key: undefined })
    const response = await fetch(serverUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider: 'seedream' }),
    })
    await expect(response.json()).resolves.toEqual({ ok: false, reason: 'missing-key' })
    expect(fetchMock.mock.calls.filter(([input]) => String(input) !== serverUrl)).toHaveLength(0)
  })

  it('probes ComfyUI without resolving any credential', async () => {
    const fetchMock = stubProbeFetch(async () => new Response('{"system":{}}', { status: 200 }))
    await startServer({})
    const response = await fetch(serverUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider: 'comfyui' }),
    })
    await expect(response.json()).resolves.toEqual({ ok: true })
    expect(probeCalls).toEqual([])
    const probedUrl = fetchMock.mock.calls.map(([input]) => String(input)).find(url => url !== serverUrl)
    expect(probedUrl).toBe('http://127.0.0.1:8188/system_stats')
  })

  it('surfaces probe failures as a structured error, never a 5xx', async () => {
    stubProbeFetch(async () => { throw new Error('fetch failed: ECONNREFUSED') })
    await startServer({ key: 'sk-live' })
    const response = await fetch(serverUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider: 'dashscope' }),
    })
    expect(response.status).toBe(200)
    const payload = await response.json() as ProbeResult
    expect(payload).toMatchObject({ ok: false, reason: 'error' })
    if (!payload.ok && payload.message !== undefined) expect(payload.message).toContain('ECONNREFUSED')
  })

  it('rejects unknown providers, wrong methods, and cross-origin calls', async () => {
    stubProbeFetch(async () => new Response('ok', { status: 200 }))
    await startServer({ key: 'sk-live' })
    const invalidProvider = await fetch(serverUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider: 'midjourney' }),
    })
    expect(invalidProvider.status).toBe(400)

    const wrongMethod = await fetch(serverUrl, { method: 'GET' })
    expect(wrongMethod.status).toBe(405)

    const crossOrigin = await fetch(serverUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://evil.example.com' },
      body: JSON.stringify({ provider: 'openai' }),
    })
    expect(crossOrigin.status).toBe(403)
  })
})

describe('google model pull', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('extracts bare ids and filters image-capable models from a list response', () => {
    const ids = parseGoogleModelIds({
      models: [
        { name: 'models/gemini-3.1-flash-image' },
        { name: 'models/imagen-4.0-generate-001' },
        { name: 'models/gemini-2.5-pro' },
        { name: 'models/gemini-2.5-flash' },
        { name: 'models/text-embedding-004' },
        { name: '' },
      ],
    })
    expect(ids).toEqual([
      'gemini-3.1-flash-image',
      'imagen-4.0-generate-001',
      'gemini-2.5-pro',
      'gemini-2.5-flash',
      'text-embedding-004',
    ])
    expect(filterImageModelIds(ids)).toEqual(['gemini-3.1-flash-image', 'imagen-4.0-generate-001'])
  })

  it('tolerates malformed payloads and non-model responses', () => {
    expect(parseGoogleModelIds(null)).toEqual([])
    expect(parseGoogleModelIds({})).toEqual([])
    expect(parseGoogleModelIds({ models: 'nope' })).toEqual([])
    expect(parseGoogleModelIds({ models: [{ name: 42 }, null, { name: 'models/gemini-3.1-flash-image' }] }))
      .toEqual(['gemini-3.1-flash-image'])
    expect(filterImageModelIds([])).toEqual([])
  })

  it('requests a full page with the stored key and returns the filtered ids', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input))
      expect(url.searchParams.get('pageSize')).toBe('1000')
      return new Response(JSON.stringify({
        models: [
          { name: 'models/gemini-3.1-flash-image' },
          { name: 'models/imagen-4.0-generate-001' },
          { name: 'models/gemini-2.5-flash' },
        ],
      }), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const result = await fetchGoogleImageModels({}, 'gem-key')
    expect(result).toEqual({ ok: true, models: ['gemini-3.1-flash-image', 'imagen-4.0-generate-001'] })
    const calledUrl = String(fetchMock.mock.calls[0][0])
    expect(calledUrl).toContain('generativelanguage.googleapis.com/v1beta/models')
    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>
    expect(headers['x-goog-api-key']).toBe('gem-key')
  })

  it('does not forward the Google API key to a redirect target', async () => {
    let redirectedRequests = 0
    const target = createServer((req, res) => {
      redirectedRequests += 1
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end('{"models":[{"name":"models/gemini-3.1-flash-image"}]}')
    })
    await new Promise<void>(resolve => target.listen(0, '127.0.0.1', resolve))
    const targetUrl = `http://127.0.0.1:${(target.address() as AddressInfo).port}/models`
    const source = createServer((req, res) => {
      res.writeHead(302, { location: targetUrl })
      res.end()
    })
    await new Promise<void>(resolve => source.listen(0, '127.0.0.1', resolve))
    const sourceUrl = `http://127.0.0.1:${(source.address() as AddressInfo).port}/v1beta`
    try {
      await expect(fetchGoogleImageModels({ googleNative: true, googleEndpoint: sourceUrl }, 'gem-secret')).rejects.toThrow()
      expect(redirectedRequests).toBe(0)
    } finally {
      await new Promise<void>(resolve => source.close(() => resolve()))
      await new Promise<void>(resolve => target.close(() => resolve()))
    }
  })

  it('classifies missing keys and auth failures like the probe does', async () => {
    await expect(fetchGoogleImageModels({}, undefined)).resolves.toEqual({ ok: false, reason: 'missing-key' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('denied', { status: 403 })))
    await expect(fetchGoogleImageModels({}, 'bad-key')).resolves.toEqual({ ok: false, reason: 'unauthorized' })
  })

  it('returns an empty success when nothing image-capable is listed', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"models":[{"name":"models/gemini-2.5-pro"}]}', { status: 200 })))
    await expect(fetchGoogleImageModels({}, 'gem-key')).resolves.toEqual({ ok: true, models: [] })
  })

  it('rejects model pulls for ComfyUI, which has no model catalog', async () => {
    const server = createServer((req, res) => {
      void serveTestConnection(req, res, {
        resolveKey: async () => 'sk-live',
        config: () => ({}),
      }).catch(() => { res.statusCode = 500; res.end() })
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ provider: 'comfyui', action: 'models' }),
      })
      expect(response.status).toBe(400)
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  })

  it('serves the Seedream model list through the route', async () => {
    const realFetch = globalThis.fetch
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const target = String(input)
      if (target.includes('ark.cn-beijing.volces.com')) {
        return new Response(JSON.stringify({
          data: [{ id: 'doubao-seedream-4-5-251128' }, { id: 'doubao-seededit-3-0-i2i-250628' }, { id: 'doubao-seed-2-1-pro-260628' }],
        }), { status: 200 })
      }
      return realFetch(input as RequestInfo, init)
    }))
    const server = createServer((req, res) => {
      void serveTestConnection(req, res, {
        resolveKey: async () => 'ark-key',
        config: () => ({}),
      }).catch(() => { res.statusCode = 500; res.end() })
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ provider: 'seedream', action: 'models' }),
      })
      await expect(response.json()).resolves.toEqual({
        ok: true,
        models: ['doubao-seedream-4-5-251128', 'doubao-seededit-3-0-i2i-250628'],
      })
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  })

  it('serves the filtered model list through the route', async () => {
    const realFetch = globalThis.fetch
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const target = String(input)
      if (target.includes('generativelanguage.googleapis.com')) {
        return new Response(JSON.stringify({
          models: [{ name: 'models/gemini-3.1-flash-image' }, { name: 'models/gemini-2.5-pro' }],
        }), { status: 200 })
      }
      return realFetch(input as RequestInfo, init)
    }))
    const server = createServer((req, res) => {
      void serveTestConnection(req, res, {
        resolveKey: async () => 'gem-key',
        config: () => ({}),
      }).catch(() => { res.statusCode = 500; res.end() })
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ provider: 'google', action: 'models' }),
      })
      await expect(response.json()).resolves.toEqual({ ok: true, models: ['gemini-3.1-flash-image'] })
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  })
})

describe('openai model pull', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('extracts ids from an OpenAI-style payload and drops malformed entries', () => {
    const ids = parseOpenAIModelIds({
      data: [
        { id: 'gpt-image-2' },
        { id: 'dall-e-3' },
        { id: 'gpt-4o' },
        { id: '' },
        { id: 42 },
        null,
        {},
      ],
    })
    expect(ids).toEqual(['gpt-image-2', 'dall-e-3', 'gpt-4o'])
    expect(parseOpenAIModelIds(null)).toEqual([])
    expect(parseOpenAIModelIds({})).toEqual([])
    expect(parseOpenAIModelIds({ data: 'nope' })).toEqual([])
  })

  it('narrows the official catalog down to gpt-image and DALL·E families', () => {
    expect(filterOpenAIImageModelIds(['gpt-image-2', 'dall-e-3', 'gpt-4o', 'text-embedding-3-small'])).toEqual(['gpt-image-2', 'dall-e-3'])
  })

  it('keeps common relay image models with the broad filter', () => {
    const ids = ['gpt-image-2', 'dall-e-3', 'gpt-4o', 'flux-pro-1.1', 'seedream-4.0', 'sd3.5', 'sdxl', 'cogview-4', 'qwen-image', 'wan2.2-t2i', 'deepseek-chat']
    expect(filterRelayImageModelIds(ids)).toEqual(['gpt-image-2', 'dall-e-3', 'flux-pro-1.1', 'seedream-4.0', 'sd3.5', 'sdxl', 'cogview-4', 'qwen-image', 'wan2.2-t2i'])
  })

  it('pulls official models with the stored key and applies the narrow filter', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      data: [{ id: 'gpt-image-2' }, { id: 'gpt-4o' }, { id: 'dall-e-3' }],
    }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const result = await fetchOpenAIImageModels('openai', {}, 'sk-official')
    expect(result).toEqual({ ok: true, models: ['gpt-image-2', 'dall-e-3'] })
    expect(String(fetchMock.mock.calls[0][0])).toBe('https://api.openai.com/v1/models')
    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>
    expect(headers.authorization).toBe('Bearer sk-official')
  })

  it('pulls relay models from the compat row with the broad filter', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      data: [{ id: 'flux-pro-1.1' }, { id: 'deepseek-chat' }, { id: 'qwen-image' }],
    }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const result = await fetchOpenAIImageModels('openai-compat', { openaiCompatBaseURL: 'https://relay.example.com/v1/' }, 'sk-relay')
    expect(result).toEqual({ ok: true, models: ['flux-pro-1.1', 'qwen-image'], otherModels: ['deepseek-chat'] })
    expect(String(fetchMock.mock.calls[0][0])).toBe('https://relay.example.com/v1/models')
  })

  it('recognizes image families after a relay namespace and keeps the exact model IDs', async () => {
    const models = ['opendesign/nano-banana-3', 'opendesign/seedream-5.0', 'opendesign/seedream-5.5', 'nano-banana-3', 'vendor/dall-e-3']
    const otherModels = ['opendesign/chat', 'image-hub/text', 'vendor/nano-bananagram']
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ data: [...models, ...otherModels].map(id => ({ id })) })))
    await expect(fetchOpenAIImageModels('openai-compat', { openaiCompatBaseURL: 'http://relay.example:3425' }, 'sk-relay'))
      .resolves.toEqual({ ok: true, models, otherModels })
  })

  it('lists custom relay model ids for explicit selection even when their names do not mention images', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      data: [{ id: 'vision-prod-2026' }, { id: 'text-prod-2026' }],
    }), { status: 200 })))
    await expect(fetchOpenAIImageModels('openai-compat', { openaiCompatBaseURL: 'https://relay.example.com/v1' }, 'sk-relay'))
      .resolves.toEqual({ ok: true, models: [], otherModels: ['vision-prod-2026', 'text-prod-2026'] })
  })

  it('classifies missing keys, unconfigured relay addresses, and auth failures', async () => {
    await expect(fetchOpenAIImageModels('openai-compat', { openaiCompatBaseURL: 'https://relay.example.com/v1' }, undefined))
      .resolves.toEqual({ ok: false, reason: 'missing-key' })
    await expect(fetchOpenAIImageModels('openai-compat', {}, 'sk-relay'))
      .resolves.toEqual({ ok: false, reason: 'error', message: 'Base URL is not configured' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('denied', { status: 401 })))
    await expect(fetchOpenAIImageModels('openai', {}, 'bad-key')).resolves.toEqual({ ok: false, reason: 'unauthorized' })
  })
})

describe('seedream, xai, and zhipu model pulls', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('narrows the Ark catalog down to Seedream and SeedEdit families', () => {
    expect(filterSeedreamImageModelIds([
      'doubao-seedream-4-5-251128',
      'doubao-seededit-3-0-i2i-250628',
      'doubao-seed-2-1-pro-260628',
      'doubao-embedding-vision-250615',
    ])).toEqual(['doubao-seedream-4-5-251128', 'doubao-seededit-3-0-i2i-250628'])
  })

  it('narrows the Zhipu catalog down to GLM-Image and CogView families', () => {
    expect(filterZhipuImageModelIds([
      'glm-image',
      'cogview-4',
      'glm-4.6',
      'embedding-3',
    ])).toEqual(['glm-image', 'cogview-4'])
  })

  it('accepts the xAI-style {models:[{id}]} payload shape', () => {
    expect(parseOpenAIModelIds({
      models: [{ id: 'grok-imagine-image' }, { id: 'grok-imagine-image-2.0' }, { id: '' }],
    })).toEqual(['grok-imagine-image', 'grok-imagine-image-2.0'])
  })

  it('pulls the Ark model list and applies the Seedream filter', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      data: [{ id: 'doubao-seedream-4-5-251128' }, { id: 'doubao-seed-2-1-pro-260628' }],
    }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const result = await fetchOpenAIImageModels('seedream', {}, 'ark-key')
    expect(result).toEqual({ ok: true, models: ['doubao-seedream-4-5-251128'] })
    expect(String(fetchMock.mock.calls[0][0])).toBe('https://ark.cn-beijing.volces.com/api/v3/models')
  })

  it('pulls the dedicated xAI image-generation model list without filtering', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      models: [{ id: 'grok-imagine-image' }, { id: 'grok-imagine-image-2.0' }],
    }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const result = await fetchOpenAIImageModels('xai', {}, 'xai-key')
    expect(result).toEqual({ ok: true, models: ['grok-imagine-image', 'grok-imagine-image-2.0'] })
    expect(String(fetchMock.mock.calls[0][0])).toBe('https://api.x.ai/v1/image-generation-models')
    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>
    expect(headers.authorization).toBe('Bearer xai-key')
  })

  it('pulls the Zhipu model list with the GLM-Image filter', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      data: [{ id: 'glm-image' }, { id: 'glm-4.6' }, { id: 'cogview-4' }],
    }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const result = await fetchOpenAIImageModels('zhipu', {}, 'zhipu-key')
    expect(result).toEqual({ ok: true, models: ['glm-image', 'cogview-4'] })
    expect(String(fetchMock.mock.calls[0][0])).toBe('https://open.bigmodel.cn/api/paas/v4/models')
  })
})

describe('dashscope model pull', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('extracts IG-capable models and falls back to name matching without the field', () => {
    expect(parseDashScopeImageModelIds({
      output: {
        models: [
          { model: 'qwen-image-3.0', capabilities: ['IG'] },
          { model: 'wan2.2-t2i', capabilities: ['IG'] },
          { model: 'qwen-plus', capabilities: ['TG'] },
          { model: 'wanx2.1-t2i' },
          { model: '' },
          { model: 42 },
        ],
      },
    })).toEqual(['qwen-image-3.0', 'wan2.2-t2i', 'wanx2.1-t2i'])
    expect(parseDashScopeImageModelIds(null)).toEqual([])
    expect(parseDashScopeImageModelIds({ output: {} })).toEqual([])
    expect(parseDashScopeImageModelIds({ data: [{ id: 'x' }] })).toEqual([])
  })

  it('requests the IG capability filter and parses the native payload', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input))
      expect(url.searchParams.get('capabilities')).toBe('IG')
      expect(url.searchParams.get('page_size')).toBe('100')
      return new Response(JSON.stringify({
        output: {
          models: [
            { model: 'qwen-image-3.0', capabilities: ['IG'] },
            { model: 'qwen3-max', capabilities: ['TG'] },
          ],
        },
      }), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const result = await fetchDashScopeImageModels({}, 'dash-key')
    expect(result).toEqual({ ok: true, models: ['qwen-image-3.0'] })
    const calledUrl = String(fetchMock.mock.calls[0][0])
    expect(calledUrl).toContain('https://dashscope.aliyuncs.com/api/v1/models')
    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>
    expect(headers.authorization).toBe('Bearer dash-key')
  })

  it('honours a configured endpoint and classifies missing keys and auth failures', async () => {
    const fetchMock = vi.fn(async () => new Response('{"output":{"models":[]}}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await fetchDashScopeImageModels({ dashscopeEndpoint: 'https://dashscope.example.com/api/v1' }, 'dash-key')
    expect(String(fetchMock.mock.calls[0][0])).toBe('https://dashscope.example.com/api/v1/models?capabilities=IG&page_no=1&page_size=100')

    await expect(fetchDashScopeImageModels({}, undefined)).resolves.toEqual({ ok: false, reason: 'missing-key' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('denied', { status: 401 })))
    await expect(fetchDashScopeImageModels({}, 'bad-key')).resolves.toEqual({ ok: false, reason: 'unauthorized' })
  })
})
