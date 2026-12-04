import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createServer as createProxy } from 'node:http'
import { createServer } from 'node:https'
import { registerHooks } from 'node:module'
import { connect } from 'node:net'
import Pool from 'undici/lib/dispatcher/pool.js'

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg=='
const sockets = new Set()
const servers = []

async function listen(server) {
  servers.push(server)
  server.on('connection', track)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return `127.0.0.1:${server.address().port}`
}

function track(socket) {
  sockets.add(socket)
  socket.once('close', () => sockets.delete(socket))
}

// Initialize native fetch before taking the host dispatcher snapshot.
await (await fetch('data:text/plain,ready')).text()
const legacy = Symbol.for('undici.globalDispatcher.1')
const modern = Symbol.for('undici.globalDispatcher.2')
const legacyDispatcher = globalThis[legacy]
const modernDispatcher = globalThis[modern]
assert.equal(Pool.prototype.connect, undefined)
// Resolve the TypeScript source as Node would resolve the built ESM.
const source = new URL('../../src/', import.meta.url).href
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && specifier.endsWith('.js')) {
      const url = new URL(specifier, context.parentURL)
      if (url.href.startsWith(source)) return nextResolve(url.href.replace(/\.js$/, '.ts'), context)
    }
    return nextResolve(specifier, context)
  },
})
const { providerTransport } = await import('../../src/provider-transport.ts')
const { generateOpenAICompatibleImage } = await import('../../src/openai-compatible.ts')
assert.equal(globalThis[legacy], legacyDispatcher)
assert.equal(globalThis[modern], modernDispatcher)
assert.equal(Pool.prototype.connect, undefined)

try {
  const paths = []
  const target = await listen(createServer({
    key: readFileSync(new URL('./proxy-loopback-key.pem', import.meta.url)),
    cert: readFileSync(new URL('./proxy-loopback-cert.pem', import.meta.url)),
  }, (req, res) => {
    paths.push(req.url)
    req.resume()
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ data: [{ b64_json: png }] }))
  }))
  const tunnels = []
  const proxy = createProxy()
  proxy.on('connect', (req, client, head) => {
    tunnels.push(req.url)
    if (req.url !== target) {
      client.end('HTTP/1.1 403 Forbidden\r\n\r\n')
      return
    }
    const upstream = connect(Number(target.split(':')[1]), '127.0.0.1')
    track(upstream)
    upstream.once('error', () => client.destroy())
    client.once('error', () => upstream.destroy())
    upstream.once('connect', () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      upstream.write(head)
      client.pipe(upstream).pipe(client)
    })
  })
  const proxyAddress = await listen(proxy)
  const transport = providerTransport({ 'openai-compat': { mode: 'proxy', url: `http://${proxyAddress}` } }, 'openai-compat')
  const image = await generateOpenAICompatibleImage({
    provider: 'openai-compat', apiKey: 'fixture', baseURL: `https://${target}/v1`,
    model: 'image-model', prompt: 'fixture', maxBytes: 65536,
    signal: AbortSignal.timeout(4000), transport,
  })
  assert.equal(image.mediaType, 'image/png')
  assert.deepEqual(Buffer.from(image.data), Buffer.from(png, 'base64'))
  assert.deepEqual(tunnels, [target])
  assert.deepEqual(paths, ['/v1/images/generations'])
  assert.equal(globalThis[legacy], legacyDispatcher)
  assert.equal(globalThis[modern], modernDispatcher)
} finally {
  for (const socket of sockets) socket.destroy()
  await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve))))
}
