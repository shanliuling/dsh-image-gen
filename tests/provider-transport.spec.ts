import { createServer, request } from 'node:http'
import { connect, createServer as createSocketServer, type AddressInfo, type Server as SocketServer, type Socket } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Config } from '../src/config.js'
import { generateOpenAICompatibleImage } from '../src/openai-compatible.js'
import { assertStrictDownloadTransport, providerTransport } from '../src/provider-transport.js'
import { editSeedreamImage } from '../src/seedream.js'
import { parseProxyEndpoint } from '../src/proxy-settings.js'
import { fetchOpenAIImageModels } from '../src/test-route.js'

const cleanup: Array<() => Promise<void>> = []
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg=='

async function listen(server: SocketServer): Promise<string> {
  const sockets = new Set<Socket>()
  server.on('connection', socket => {
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  cleanup.push(() => new Promise<void>(resolve => {
    server.close(() => resolve())
    for (const socket of sockets) socket.destroy()
  }))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

afterEach(async () => {
  vi.unstubAllGlobals()
  await Promise.all(cleanup.splice(0).map(close => close()))
})

describe('per-provider proxy routing', () => {
  it('validates proxy endpoints without echoing credentials and preserves old configs', () => {
    const read = (value: unknown) => value && typeof value === 'object' && 'get' in value && typeof value.get === 'function' ? value.get() : value
    expect(read(Config({}).providerProxies)).toEqual({})
    expect(read(Config({ providerProxies: { google: { mode: 'direct' } } }).providerProxies)).toMatchObject({ google: { mode: 'direct' } })
    expect(parseProxyEndpoint(' socks5://127.0.0.1 ').port).toBe('1080')
    for (const value of ['https://[::1]:444/', 'socks5://[::1]:1080', 'http://[2001:db8::1]:8080']) {
      expect(() => parseProxyEndpoint(value)).toThrow(/IPv6 literal/)
    }
    for (const value of ['http://user:unique-password@localhost', 'http://localhost/path', 'http://localhost?', 'http://localhost/#', 'ftp://localhost', 'http://localhost:0', 'http://localhost:65536']) {
      expect(() => parseProxyEndpoint(value)).toThrow(/^Proxy URL must/)
      expect(() => parseProxyEndpoint(value)).not.toThrow(/unique-password/)
    }
    expect(() => providerTransport({ google: { mode: 'proxy' } }, 'google')).toThrow(/^Proxy URL must/)
  })

  it('routes generation, URL results and model pulls through a local HTTP proxy for only the selected provider', async () => {
    const forwarded: string[] = []
    const target = await listen(createServer((req, res) => {
      req.resume()
      if (req.url === '/pic') {
        res.setHeader('content-type', 'image/png')
        res.end(Buffer.from(png, 'base64'))
      } else {
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify(req.url === '/v1/models' ? { data: [{ id: 'gpt-image-1' }] } : { data: [{ url: '/pic' }] }))
      }
    }))
    const proxy = createServer((req, res) => {
      const destination = new URL(req.url ?? '/', target)
      if (destination.origin !== target) { res.writeHead(403).end(); return }
      forwarded.push(destination.pathname)
      const upstream = request(destination, { method: req.method, headers: req.headers }, reply => {
        res.writeHead(reply.statusCode ?? 502, reply.headers)
        reply.pipe(res)
      })
      upstream.once('error', () => res.destroy())
      req.pipe(upstream)
    })
    const proxyURL = await listen(proxy)
    const config: Config = { openaiCompatBaseURL: `${target}/v1`, providerProxies: { 'openai-compat': { mode: 'proxy', url: proxyURL }, openai: { mode: 'direct' } } }
    const common = { apiKey: 'test', baseURL: `${target}/v1`, model: 'gpt-image-1', prompt: 'local test', maxBytes: 65536, signal: AbortSignal.timeout(4000) }
    const realFetch = globalThis.fetch
    const observed = vi.fn(realFetch)
    vi.stubGlobal('fetch', observed)
    const proxied = providerTransport(config.providerProxies, 'openai-compat')
    const generated = await generateOpenAICompatibleImage({ ...common, provider: 'openai-compat', transport: proxied })
    expect(generated.mediaType).toBe('image/png')
    expect(await fetchOpenAIImageModels('openai-compat', config, 'test')).toEqual({ ok: true, models: ['gpt-image-1'] })
    const dispatchers = observed.mock.calls.map(([, init]) => (init as { dispatcher?: unknown }).dispatcher)
    expect(dispatchers).toHaveLength(3)
    expect(new Set(dispatchers).size).toBe(1)
    expect(dispatchers[0]).toBeDefined()
    expect(forwarded).toEqual(['/v1/images/generations', '/pic', '/v1/models'])
    const forwardedCount = forwarded.length
    observed.mockClear()
    await generateOpenAICompatibleImage({ ...common, provider: 'openai', transport: providerTransport(config.providerProxies, 'openai') })
    expect(forwarded).toHaveLength(forwardedCount)
    expect((observed.mock.calls[0]?.[1] as { dispatcher?: unknown }).dispatcher).not.toBe(dispatchers[0])
    expect(providerTransport(config.providerProxies, 'google')).toBeUndefined()
    expect(() => assertStrictDownloadTransport(proxied)).toThrow(/Strict image downloads cannot use/)
    expect(() => assertStrictDownloadTransport(providerTransport(config.providerProxies, 'openai'))).not.toThrow()
  })

  it('uses a SOCKS5 tunnel instead of connecting directly', async () => {
    const target = new URL(await listen(createServer((_req, res) => { res.end('via SOCKS5') })))
    const seen: number[] = []
    const proxy = createSocketServer(client => {
      client.once('data', greeting => {
        if (greeting[0] !== 5 || !greeting.subarray(2).includes(0)) { client.destroy(); return }
        client.write(Buffer.from([5, 0]))
        client.once('data', command => {
          const port = command.readUInt16BE(command.length - 2)
          if (command[0] !== 5 || command[1] !== 1 || port !== Number(target.port)) { client.destroy(); return }
          seen.push(port)
          const upstream = connect(port, '127.0.0.1', () => {
            client.write(Buffer.from([5, 0, 0, 1, 127, 0, 0, 1, 0, 0]))
            client.pipe(upstream).pipe(client)
          })
          client.once('close', () => upstream.destroy())
          upstream.once('error', () => client.destroy())
          upstream.once('close', () => client.destroy())
        })
      })
    })
    const proxyURL = (await listen(proxy)).replace('http:', 'socks5:')
    const transport = providerTransport({ comfyui: { mode: 'proxy', url: proxyURL } }, 'comfyui')!
    const response = await transport.fetch(target, { signal: AbortSignal.timeout(4000) })
    expect(await response.text()).toBe('via SOCKS5')
    expect(seen).toEqual([Number(target.port)])
  })

  it('preserves host global dispatchers when the undici classes load', async () => {
    const globals = globalThis as unknown as Record<symbol, unknown>
    const legacy = Symbol.for('undici.globalDispatcher.1')
    const current = Symbol.for('undici.globalDispatcher.2')
    const previousLegacy = globals[legacy]
    const previousCurrent = globals[current]
    globals[legacy] = { host: 'dispatcher' }
    vi.resetModules()
    try {
      const { providerTransport: fresh } = await import('../src/provider-transport.js')
      expect(globals[legacy]).toEqual({ host: 'dispatcher' })
      expect(globals[current]).toBe(previousCurrent)
      // The deep-imported classes still build working transports.
      expect(fresh({ google: { mode: 'direct' } }, 'google')).toBeDefined()
      expect(fresh(undefined, 'google')).toBeUndefined()
    } finally {
      if (previousLegacy === undefined) delete globals[legacy]; else globals[legacy] = previousLegacy
      vi.resetModules()
    }
  })

  it('lets strict proxied Seedream edits return inline b64 and still refuses URL downloads', async () => {
    const transport = providerTransport({ seedream: { mode: 'proxy', url: 'http://127.0.0.1:9' } }, 'seedream')!
    const source = { data: new Uint8Array([137, 80, 78, 71]), mediaType: 'image/png' as const }
    const edit = () => editSeedreamImage({
      transport, strictImageDownloads: true, apiKey: 'k', baseURL: 'https://ark.example/v1',
      model: 'seedream-5-0-pro', prompt: 'p', sourceImages: [source], maxBytes: 65536, signal: AbortSignal.timeout(4000),
    })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: [{ b64_json: png, mime_type: 'image/png' }] }), { status: 200, headers: { 'content-type': 'application/json' } })))
    expect((await edit()).mediaType).toBe('image/png')
    // A channel that answers with a URL anyway falls back to the pinned
    // downloader, which refuses a proxied transport instead of bypassing it.
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: [{ url: 'https://cdn.example/pic.png' }] }), { status: 200, headers: { 'content-type': 'application/json' } })))
    await expect(edit()).rejects.toThrow(/Strict image downloads cannot use a provider proxy/)
  })
})
