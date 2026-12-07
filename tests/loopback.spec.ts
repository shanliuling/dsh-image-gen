import { createServer, type AddressInfo } from 'node:http'
import { connect } from 'node:net'
import { describe, expect, it } from 'vitest'

import { startLoopback } from '../src/subscription/loopback.js'
import { SubscriptionManager } from '../src/subscription/manager.js'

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
  // Codex logs in on the fixed redirect port 1455.
  const manager = () => new SubscriptionManager({
    credentials: { resolve: async () => undefined, set: async () => undefined, unset: async () => undefined },
  } as never)

  it('dispose() closes a login still waiting for its callback', async () => {
    const m = manager()
    try {
      const { url } = await m.beginLogin('codex')
      expect(decodeURIComponent(url)).toContain('localhost:1455')
      await waitFor(() => portListening(1455), 'codex loopback to listen')
    } finally {
      m.dispose()
    }
    await waitFor(async () => !(await portListening(1455)), 'codex loopback to release port 1455')
  })

  it('a re-login supersedes the previous waiting login instead of colliding', async () => {
    const m = manager()
    try {
      await m.beginLogin('codex')
      await waitFor(() => portListening(1455), 'first codex loopback to listen')
      // The second login must not hit EADDRINUSE on the stale server: the
      // first server is aborted before the second one listens.
      await m.beginLogin('codex')
      await waitFor(() => portListening(1455), 'second codex loopback to listen')
    } finally {
      m.dispose()
    }
    await waitFor(async () => !(await portListening(1455)), 'codex loopback to release port 1455')
  })
})
