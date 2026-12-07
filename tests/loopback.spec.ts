import http from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import net from 'node:net'
import type { Context } from '@deepseek-ai/cordis'
import type { WebRoute } from '@deepseek-ai/dsh-host-webserver'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { apply } from '../src/index.js'
import { startLoopback, type LoopbackHandle } from '../src/subscription/loopback.js'
import { SubscriptionManager } from '../src/subscription/manager.js'
import { ANTIGRAVITY_REDIRECT_URI } from '../src/subscription/vendors/antigravity.js'
import { CODEX_REDIRECT_URI } from '../src/subscription/vendors/codex.js'
import { GROK_REDIRECT_URI } from '../src/subscription/vendors/grok.js'

const codexPort = Number(new URL(CODEX_REDIRECT_URI).port)
const grokPort = Number(new URL(GROK_REDIRECT_URI).port)
const antigravityPort = Number(new URL(ANTIGRAVITY_REDIRECT_URI).port)

const cleanup: Array<() => Promise<void>> = []
afterEach(async () => {
  while (cleanup.length > 0) await cleanup.pop()!()
})

function listen(port: number): Promise<http.Server> {
  const server = http.createServer()
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, () => resolve(server))
  })
}

function close(server: http.Server): Promise<void> {
  return new Promise(resolve => {
    server.close(() => resolve())
    try { server.closeAllConnections() } catch { /* not running */ }
  })
}

async function freePort(): Promise<number> {
  const server = await listen(0)
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  await close(server)
  return port
}

/** True when nothing can bind `port` the same way the loopback server does. */
function portBusy(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = http.createServer()
    server.once('error', () => resolve(true))
    server.listen(port, () => { server.close(() => resolve(false)) })
  })
}

function trackLoop(loop: LoopbackHandle, controller = new AbortController()): AbortController {
  cleanup.push(async () => {
    controller.abort()
    await loop.done.then(() => undefined, () => undefined)
  })
  return controller
}

function redirect(port: number, path = '/auth/callback'): string {
  return `http://localhost:${String(port)}${path}`
}

async function hit(port: number, path: string, query: Record<string, string>): Promise<string> {
  const url = new URL(`http://127.0.0.1:${String(port)}${path}`)
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value)
  const response = await fetch(url)
  return response.text()
}

function oauthOk(): Response {
  return new Response(JSON.stringify({ access_token: 'access-token', refresh_token: 'refresh-token', expires_in: 3600 }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

function managerOf(fetchImpl: typeof fetch, set: (ref: unknown, value: string) => Promise<void> = async () => {}): SubscriptionManager {
  const manager = new SubscriptionManager({
    credentials: { resolve: async () => undefined, set, unset: async () => {} },
  } as never, () => fetchImpl)
  cleanup.push(() => manager.dispose())
  return manager
}

describe('OAuth loopback server', () => {
  it('answers the callback and releases the port', async () => {
    const port = await freePort()
    const loop = startLoopback({
      redirectUri: redirect(port),
      onCode: async params => `ok:${params.get('code') ?? ''}`,
    })
    trackLoop(loop)
    await loop.ready
    expect(await portBusy(port)).toBe(true)
    expect(await hit(port, '/auth/callback', { code: 'abc', state: 's' })).toBe('ok:abc')
    await expect(loop.done).resolves.toEqual({ ok: true })
    expect(await portBusy(port)).toBe(false)
  })

  it('abort frees the port so a second listen succeeds', async () => {
    const port = await freePort()
    const firstController = new AbortController()
    const first = startLoopback({
      redirectUri: redirect(port),
      signal: firstController.signal,
      onCode: async () => 'unused',
    })
    trackLoop(first, firstController)
    await first.ready
    firstController.abort()
    await expect(first.done).rejects.toThrow('loopback aborted')
    expect(await portBusy(port)).toBe(false)

    const secondController = new AbortController()
    const second = startLoopback({
      redirectUri: redirect(port),
      signal: secondController.signal,
      onCode: async () => 'second',
    })
    trackLoop(second, secondController)
    await second.ready
    expect(await hit(port, '/auth/callback', { code: 'z', state: 's' })).toBe('second')
    await second.done
    expect(await portBusy(port)).toBe(false)
  })

  it('rejects a short timeout only after the port is free', async () => {
    const port = await freePort()
    const loop = startLoopback({
      redirectUri: redirect(port),
      timeoutMs: 250,
      onCode: async () => 'unused',
    })
    trackLoop(loop)
    await loop.ready
    await expect(loop.done).rejects.toThrow('loopback timeout: no callback received')
    expect(await portBusy(port)).toBe(false)
  })

  it('rejects EADDRINUSE instead of swallowing it', async () => {
    const port = await freePort()
    const blocker = await listen(port)
    cleanup.push(() => close(blocker))
    const loop = startLoopback({
      redirectUri: redirect(port),
      onCode: async () => 'unused',
    })
    trackLoop(loop)
    await expect(loop.ready).rejects.toMatchObject({ code: 'EADDRINUSE' })
    await expect(loop.done).rejects.toMatchObject({ code: 'EADDRINUSE' })
    await close(blocker)
    expect(await portBusy(port)).toBe(false)
  })

  it('rejects a non-localhost redirect without binding', async () => {
    const loop = startLoopback({ redirectUri: 'http://example.com/cb', onCode: async () => '' })
    await expect(loop.ready).rejects.toThrow('loopback redirect requires localhost, got example.com')
    await expect(loop.done).rejects.toThrow('loopback redirect requires localhost, got example.com')
  })

  it('still finishes a callback that was already accepted when the signal aborts', async () => {
    const port = await freePort()
    const controller = new AbortController()
    let release: () => void = () => {}
    const gate = new Promise<void>(resolve => { release = resolve })
    let started = false
    const loop = startLoopback({
      redirectUri: redirect(port),
      signal: controller.signal,
      onCode: async () => {
        started = true
        await gate
        return 'WROTE'
      },
    })
    trackLoop(loop, controller)
    await loop.ready
    const body = hit(port, '/auth/callback', { code: '1', state: 's' })
    await vi.waitFor(() => expect(started).toBe(true))
    controller.abort()
    let settled = false
    void loop.done.then(() => { settled = true }, () => { settled = true })
    await new Promise(resolve => setTimeout(resolve, 30))
    expect(settled).toBe(false)
    release()
    expect(await body).toBe('WROTE')
    await expect(loop.done).resolves.toEqual({ ok: true })
    expect(await portBusy(port)).toBe(false)
  })

  it('releases the port when the browser disconnects during token exchange', async () => {
    const port = await freePort()
    let release: () => void = () => {}
    const gate = new Promise<void>(resolve => { release = resolve })
    let started = false
    const loop = startLoopback({
      redirectUri: redirect(port),
      onCode: async () => {
        started = true
        await gate
        return 'LATE'
      },
    })
    trackLoop(loop)
    await loop.ready
    const socket = net.connect(port, '127.0.0.1')
    cleanup.push(() => new Promise(resolve => {
      socket.destroy()
      resolve()
    }))
    await new Promise<void>((resolve, reject) => {
      socket.once('error', reject)
      socket.once('connect', () => resolve())
    })
    socket.write(`GET /auth/callback?code=1&state=s HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n`)
    await vi.waitFor(() => expect(started).toBe(true))
    socket.destroy()
    await new Promise<void>(resolve => socket.once('close', () => resolve()))
    release()
    await expect(loop.done).resolves.toEqual({ ok: true })
    expect(await portBusy(port)).toBe(false)
  })
})

describe('subscription login lifecycle', () => {
  it('returns the authorize URL only after the catch server is listening, then closes it on callback', async () => {
    const set = vi.fn(async () => {})
    const manager = managerOf(async () => oauthOk(), set)
    const login = await manager.beginLogin('codex')
    const state = new URL(login.url).searchParams.get('state')
    expect(state).toBeTruthy()
    expect(await portBusy(codexPort)).toBe(true)
    const page = await hit(codexPort, new URL(CODEX_REDIRECT_URI).pathname, { code: 'abc', state: state ?? '' })
    expect(page).toContain('登录成功')
    expect(set).toHaveBeenCalledTimes(1)
    expect(await portBusy(codexPort)).toBe(false)
  })

  it('surfaces EADDRINUSE from beginLogin', async () => {
    const blocker = await listen(codexPort)
    cleanup.push(() => close(blocker))
    const manager = managerOf(async () => oauthOk())
    await expect(manager.beginLogin('codex')).rejects.toMatchObject({ code: 'EADDRINUSE' })
    await close(blocker)
    const login = await manager.beginLogin('codex')
    expect(login.url).toContain('state=')
    expect(await portBusy(codexPort)).toBe(true)
  })

  it('serializes overlapping same-vendor logins so the first listener stays tracked', async () => {
    const manager = managerOf(async () => oauthOk())
    const [first, second] = await Promise.all([manager.beginLogin('codex'), manager.beginLogin('codex')])
    expect(new URL(first.url).searchParams.get('state')).not.toBe(new URL(second.url).searchParams.get('state'))
    expect(await portBusy(codexPort)).toBe(true)
    await manager.dispose()
    expect(await portBusy(codexPort)).toBe(false)
  })

  it('aborts the previous same-vendor server and drops its pending state', async () => {
    const fetchMock = vi.fn(async () => oauthOk())
    const manager = managerOf(fetchMock)
    await manager.beginLogin('grok')
    const first = await manager.beginLogin('codex')
    const second = await manager.beginLogin('codex')
    const stale = new URL(first.url).searchParams.get('state') ?? ''
    const current = new URL(second.url).searchParams.get('state') ?? ''
    expect(stale).not.toBe(current)
    expect(await portBusy(grokPort)).toBe(true)
    const page = await hit(codexPort, new URL(CODEX_REDIRECT_URI).pathname, { code: 'old', state: stale })
    expect(page).toContain('登录失败')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(await portBusy(grokPort)).toBe(true)
  })

  it('does not interrupt a token write that the callback already started', async () => {
    let release: (response: Response) => void = () => {}
    const gate = new Promise<Response>(resolve => { release = resolve })
    const fetchMock = vi.fn(() => gate)
    const set = vi.fn(async () => {})
    const manager = managerOf(fetchMock, set)
    const first = await manager.beginLogin('codex')
    const state = new URL(first.url).searchParams.get('state') ?? ''
    const page = hit(codexPort, new URL(CODEX_REDIRECT_URI).pathname, { code: 'abc', state })
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    let restarted = false
    const second = manager.beginLogin('codex').then(login => { restarted = true; return login })
    await new Promise(resolve => setTimeout(resolve, 40))
    expect(restarted).toBe(false)
    expect(set).not.toHaveBeenCalled()
    release(oauthOk())
    expect(await page).toContain('登录成功')
    expect(set).toHaveBeenCalledTimes(1)
    const next = await second
    expect(new URL(next.url).searchParams.get('state')).not.toBe(state)
    expect(await portBusy(codexPort)).toBe(true)
  })

  it('keeps a replacement wait visible so unload still releases the port', async () => {
    let release: (response: Response) => void = () => {}
    const gate = new Promise<Response>(resolve => { release = resolve })
    const fetchMock = vi.fn(() => gate)
    const set = vi.fn(async () => {})
    const manager = managerOf(fetchMock, set)
    const first = await manager.beginLogin('codex')
    const state = new URL(first.url).searchParams.get('state') ?? ''
    const page = hit(codexPort, new URL(CODEX_REDIRECT_URI).pathname, { code: 'abc', state })
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    const replacement = expect(manager.beginLogin('codex')).rejects.toThrow('loopback aborted')
    await new Promise(resolve => setTimeout(resolve, 20))
    let disposed = false
    const stopping = manager.dispose().then(() => { disposed = true })
    await new Promise(resolve => setTimeout(resolve, 40))
    expect(disposed).toBe(false)
    expect(set).not.toHaveBeenCalled()
    release(oauthOk())
    expect(await page).toContain('登录成功')
    expect(set).toHaveBeenCalledTimes(1)
    await stopping
    expect(await portBusy(codexPort)).toBe(false)
    await replacement
  })

  it('dispose releases every vendor loopback and refuses another login', async () => {
    const manager = managerOf(async () => oauthOk())
    await manager.beginLogin('codex')
    await manager.beginLogin('grok')
    await manager.beginLogin('antigravity')
    expect(await portBusy(codexPort)).toBe(true)
    expect(await portBusy(grokPort)).toBe(true)
    expect(await portBusy(antigravityPort)).toBe(true)
    await manager.dispose()
    expect(await portBusy(codexPort)).toBe(false)
    expect(await portBusy(grokPort)).toBe(false)
    expect(await portBusy(antigravityPort)).toBe(false)
    await expect(manager.beginLogin('codex')).rejects.toThrow('loopback aborted')
    expect(await portBusy(codexPort)).toBe(false)
  })
})

class FakeResponse {
  status = 0
  chunks: Buffer[] = []
  ended = false
  headersSent = false
  writableEnded = false
  destroyed = false
  writeHead(status: number, headers: Record<string, string | string[]> = {}): this {
    this.status = status
    this.headersSent = true
    void headers
    return this
  }
  end(chunk?: Buffer | string): this {
    if (chunk !== undefined) this.chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    this.ended = true
    this.writableEnded = true
    return this
  }
  body(): string { return Buffer.concat(this.chunks).toString('utf8') }
}

function request(body: string): IncomingMessage {
  return {
    method: 'POST',
    url: '/plugins/dsh-image-gen/subscription-login',
    headers: { host: '127.0.0.1:8787', 'content-type': 'application/json' },
    async *[Symbol.asyncIterator]() { yield Buffer.from(body) },
  } as unknown as IncomingMessage
}

async function waitEnded(res: FakeResponse): Promise<void> {
  const started = Date.now()
  while (!res.ended) {
    if (Date.now() - started > 2000) throw new Error('login response did not finish')
    await new Promise(resolve => setTimeout(resolve, 10))
  }
}

describe('plugin unload', () => {
  it('closes the ChatGPT loopback when the plugin effect is disposed, and reports EADDRINUSE', async () => {
    const disposers: Array<() => unknown> = []
    const routes: WebRoute[] = []
    const ctx = {
      tools: { register: () => {} },
      effect: (setup: () => unknown) => {
        const dispose = setup()
        if (typeof dispose === 'function') disposers.push(dispose as () => unknown)
      },
      webServer: { register: (route: WebRoute) => { routes.push(route); return () => {} } },
      credentials: { resolve: async () => ({ value: '' }), set: async () => {}, unset: async () => {} },
      inject: (services: readonly string[], callback: (owner: unknown) => void) => {
        if (services.includes('webServer')) {
          callback(ctx)
          return
        }
        if (services.includes('settings')) callback({ settings: { installSection: () => {} } })
      },
      attachments: {
        imageLimits: { maxImageBytes: 1024, mediaTypes: ['image/png'] },
        readImage: async () => { throw new Error('unused') },
        saveImage: async () => { throw new Error('unused') },
        readImageRequest: async () => { throw new Error('unused') },
      },
      logger: { warn: () => {}, info: () => {} },
    }
    cleanup.push(async () => { await Promise.all(disposers.map(dispose => Promise.resolve(dispose()))) })
    apply(ctx as unknown as Context, { saveToWorkspace: false })
    const route = routes.find(candidate => candidate.path === '/plugins/dsh-image-gen/subscription-login')
    expect(route).toBeDefined()

    const blocker = await listen(codexPort)
    cleanup.push(() => close(blocker))
    const conflicted = new FakeResponse()
    route!.handler(request(JSON.stringify({ provider: 'chatgpt-sub' })), conflicted as unknown as ServerResponse)
    await waitEnded(conflicted)
    expect(conflicted.status).toBe(502)
    expect(conflicted.body()).toContain('EADDRINUSE')
    await close(blocker)

    const started = new FakeResponse()
    route!.handler(request(JSON.stringify({ provider: 'chatgpt-sub' })), started as unknown as ServerResponse)
    await waitEnded(started)
    expect(started.status).toBe(200)
    expect(started.body()).toContain('"ok":true')
    expect(await portBusy(codexPort)).toBe(true)

    await Promise.all(disposers.map(dispose => Promise.resolve(dispose())))
    expect(await portBusy(codexPort)).toBe(false)
  })
})
