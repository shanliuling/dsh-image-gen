import { createServer, type AddressInfo } from 'node:http'
import { connect } from 'node:net'
import { describe, expect, it, vi } from 'vitest'

import { startLoopback } from '../src/subscription/loopback.js'
import { SubscriptionManager } from '../src/subscription/manager.js'

/** Port the mocked Codex redirect URI listens on (per-test, from freePort()). */
const codexRedirect = vi.hoisted(() => ({ port: 0 }))

// The lifecycle tests must own their listener: the real Codex redirect URI is
// the fixed port 1455, which a stale server from another checkout can already
// hold. Point it at a fresh free port per test instead; production is
// untouched — the authorize URL, the listener and the token exchange all read
// the same mocked value. (#192)
vi.mock('../src/subscription/vendors/codex.js', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/subscription/vendors/codex.js')>()
  const redirectUri = (): string => `http://localhost:${codexRedirect.port}/auth/callback`
  return {
    ...actual,
    get CODEX_REDIRECT_URI() { return redirectUri() },
    codexConfig: () => ({ clientId: actual.CODEX_CLIENT_ID, redirectUri: redirectUri() }),
  }
})

/** A port nothing is listening on right now. */
async function freePort(): Promise<number> {
  const probe = createServer()
  await new Promise<void>(resolve => probe.listen(0, '127.0.0.1', resolve))
  const port = (probe.address() as AddressInfo).port
  await new Promise<void>(resolve => probe.close(() => resolve()))
  return port
}

async function portListening(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const socket = connect(port, '127.0.0.1')
    socket.once('connect', () => { socket.destroy(); resolve(true) })
    socket.once('error', () => resolve(false))
  })
}

async function waitFor(check: () => Promise<boolean>, label: string): Promise<void> {
  const deadline = Date.now() + 5_000
  while (Date.now() < deadline) {
    if (await check()) return
    await new Promise(resolve => setTimeout(resolve, 25))
  }
  throw new Error(`timed out waiting for ${label}`)
}

/** A promise whose settlement the test controls. */
function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (reason?: unknown) => void } {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

/** The PKCE state a beginLogin authorize URL carries. */
function loginState(url: string): string {
  const state = new URL(url).searchParams.get('state')
  if (state === null) throw new Error('authorize URL carried no state')
  return state
}

/** Canned token-endpoint reply: a bare access/refresh pair, no id_token. */
function tokenResponse(): Response {
  return { ok: true, json: async () => ({ access_token: 'access-token', refresh_token: 'refresh-token', expires_in: 3600 }) } as unknown as Response
}

/** A manager whose credential writes are recorded instead of stored. */
function recordingManager(fetchImpl: typeof fetch): { manager: SubscriptionManager; sets: Array<{ ref: unknown; value: string }> } {
  const sets: Array<{ ref: unknown; value: string }> = []
  const manager = new SubscriptionManager({
    credentials: {
      resolve: async () => undefined,
      set: async (ref: unknown, value: string) => { sets.push({ ref, value }) },
      unset: async () => undefined,
    },
  } as never, () => fetchImpl)
  return { manager, sets }
}

describe('startLoopback abort (#191)', () => {
  it('closes the server and rejects when the signal aborts', async () => {
    const port = await freePort()
    const controller = new AbortController()
    const waited = startLoopback({
      redirectUri: `http://localhost:${port}/auth/callback`,
      timeoutMs: 60_000,
      signal: controller.signal,
      onCode: async () => '<p>ok</p>',
    })
    await waitFor(() => portListening(port), `loopback on ${port} to listen`)
    controller.abort()
    await expect(waited).rejects.toThrow('loopback aborted')
    await waitFor(async () => !(await portListening(port)), `loopback on ${port} to release the port`)
  })

  it('rejects the wait and frees the port when abort lands mid-callback (#192)', async () => {
    const port = await freePort()
    const controller = new AbortController()
    const codeStarted = deferred<void>()
    const releaseCode = deferred<string>()
    const waited = startLoopback({
      redirectUri: `http://localhost:${port}/auth/callback`,
      timeoutMs: 60_000,
      signal: controller.signal,
      onCode: async () => { codeStarted.resolve(); return await releaseCode.promise },
    })
    await waitFor(() => portListening(port), `loopback on ${port} to listen`)
    const response = fetch(`http://127.0.0.1:${port}/auth/callback?code=abc&state=xyz`)
    await codeStarted.promise
    controller.abort()
    await expect(waited).rejects.toThrow('loopback aborted')
    // The port is released while the exchange is still in flight, not when
    // it eventually settles.
    await waitFor(async () => !(await portListening(port)), `loopback on ${port} to release the port`)
    releaseCode.resolve('<p>late</p>')
    await expect(response).resolves.toMatchObject({ status: 200 })
    await expect(waited).rejects.toThrow('loopback aborted')
  })

  it('rejects immediately on an already-aborted signal without listening', async () => {
    const port = await freePort()
    const controller = new AbortController()
    controller.abort()
    await expect(startLoopback({
      redirectUri: `http://localhost:${port}/auth/callback`,
      timeoutMs: 60_000,
      signal: controller.signal,
      onCode: async () => '<p>ok</p>',
    })).rejects.toThrow('loopback aborted')
    expect(await portListening(port)).toBe(false)
  })

  it('still resolves on a callback when no signal is given', async () => {
    const port = await freePort()
    const seen = new URLSearchParams()
    const waited = startLoopback({
      redirectUri: `http://localhost:${port}/auth/callback`,
      timeoutMs: 60_000,
      onCode: async params => { for (const [key, value] of params) seen.set(key, value); return '<p>done</p>' },
    })
    await waitFor(() => portListening(port), `loopback on ${port} to listen`)
    const response = await fetch(`http://127.0.0.1:${port}/auth/callback?code=abc&state=xyz`)
    expect(response.status).toBe(200)
    expect(await response.text()).toContain('done')
    await expect(waited).resolves.toEqual({ ok: true })
    expect(seen.get('code')).toBe('abc')
    expect(seen.get('state')).toBe('xyz')
  })
})

describe('SubscriptionManager login lifecycle (#191)', () => {
  // Codex logs in on the mocked redirect port (a free port per test, #192).
  const manager = () => new SubscriptionManager({
    credentials: { resolve: async () => undefined, set: async () => undefined, unset: async () => undefined },
  } as never)

  it('dispose() closes a login still waiting for its callback', async () => {
    const port = await freePort()
    codexRedirect.port = port
    const m = manager()
    try {
      const { url } = await m.beginLogin('codex')
      expect(decodeURIComponent(url)).toContain(`localhost:${port}`)
      await waitFor(() => portListening(port), `codex loopback on ${port} to listen`)
    } finally {
      m.dispose()
    }
    await waitFor(async () => !(await portListening(port)), `codex loopback on ${port} to release the port`)
  })

  it('a re-login supersedes the previous waiting login instead of colliding', async () => {
    const port = await freePort()
    codexRedirect.port = port
    const m = manager()
    try {
      await m.beginLogin('codex')
      await waitFor(() => portListening(port), `first codex loopback on ${port} to listen`)
      // The second login must not hit EADDRINUSE on the stale server: the
      // first server is aborted before the second one listens.
      await m.beginLogin('codex')
      await waitFor(() => portListening(port), `second codex loopback on ${port} to listen`)
    } finally {
      m.dispose()
    }
    await waitFor(async () => !(await portListening(port)), `codex loopback on ${port} to release the port`)
  })

  it('dispose() during the token exchange does not save credentials (#192)', async () => {
    const port = await freePort()
    codexRedirect.port = port
    const exchangeStarted = deferred<void>()
    const exchangeGate = deferred<Response>()
    const fetchImpl = (async () => { exchangeStarted.resolve(); return await exchangeGate.promise }) as unknown as typeof fetch
    const { manager: m, sets } = recordingManager(fetchImpl)
    try {
      const { url } = await m.beginLogin('codex')
      expect(decodeURIComponent(url)).toContain(`localhost:${port}`)
      const state = loginState(url)
      await waitFor(() => portListening(port), `codex loopback on ${port} to listen`)
      const callback = fetch(`http://127.0.0.1:${port}/auth/callback?code=abc&state=${state}`)
      await exchangeStarted.promise
      m.dispose()
      // The port is released while the exchange is still in flight.
      await waitFor(async () => !(await portListening(port)), `codex loopback on ${port} to release the port`)
      exchangeGate.resolve(tokenResponse())
      const response = await callback
      expect(response.status).toBe(200)
      expect(await response.text()).toContain('Sign-in failed')
      expect(sets).toHaveLength(0)
    } finally {
      m.dispose()
    }
  })

  it('a stale callback does not consume the replacement login (#192)', async () => {
    const port = await freePort()
    codexRedirect.port = port
    const fetchImpl = (async () => tokenResponse()) as unknown as typeof fetch
    const { manager: m, sets } = recordingManager(fetchImpl)
    try {
      const first = await m.beginLogin('codex')
      const firstState = loginState(first.url)
      await waitFor(() => portListening(port), `first codex loopback on ${port} to listen`)
      const second = await m.beginLogin('codex')
      const secondState = loginState(second.url)
      expect(secondState).not.toBe(firstState)
      await waitFor(() => portListening(port), `second codex loopback on ${port} to listen`)
      // The superseded login's late redirect is refused, and the replacement
      // login keeps waiting.
      const stale = await fetch(`http://127.0.0.1:${port}/auth/callback?code=stale&state=${firstState}`)
      expect(stale.status).toBe(410)
      expect(await stale.text()).toContain('Sign-in failed')
      expect(sets).toHaveLength(0)
      expect(await portListening(port)).toBe(true)
      // The replacement login's own callback still completes it.
      const valid = await fetch(`http://127.0.0.1:${port}/auth/callback?code=good&state=${secondState}`)
      expect(valid.status).toBe(200)
      expect(await valid.text()).toContain('sign-in successful')
      expect(sets).toHaveLength(1)
      await waitFor(async () => !(await portListening(port)), `codex loopback on ${port} to release the port`)
    } finally {
      m.dispose()
    }
  })
})
