import { createServer } from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { videoCredentialCopyHandler } from '../src/video-credential-route.js'
import { listen } from './fixtures/listen.js'

const servers: Array<{ close(): void }> = []
afterEach(() => { for (const server of servers.splice(0)) server.close() })

async function copy(target: string) {
  const resolve = vi.fn(async () => ({ value: 'source-secret' }))
  const set = vi.fn(async () => undefined)
  const ctx = { credentials: { resolve, set } } as unknown as Context
  const server = createServer((req, res) => void videoCredentialCopyHandler(ctx)(req, res))
  servers.push(server)
  const base = await listen(server)
  const response = await fetch(base, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ from: 'GEMINI_API_KEY', to: target }),
  })
  return { response, resolve, set }
}

describe('video credential copy route', () => {
  it.each([
    'DSH_VIDEO_GEN_GOOGLE_KEY',
    'DSH_VIDEO_GEN_SEEDREAM_KEY',
    'DSH_VIDEO_GEN_DASHSCOPE_KEY',
    'DSH_VIDEO_GEN_KLING_KEY',
    'DSH_VIDEO_GEN_OPENAI_COMPAT_KEY',
    'DSH_VIDEO_GEN_OPENAI_COMPAT_KEY_RELAY_B',
    'DSH_VIDEO_GEN_GOOGLE_KEY_REPLACEMENT',
  ])('accepts the independent target %s', async target => {
    const result = await copy(target)
    expect(result.response.status).toBe(200)
    await expect(result.response.json()).resolves.toEqual({ ok: true })
    expect(result.resolve).toHaveBeenCalledOnce()
    expect(result.set).toHaveBeenCalledOnce()
  })

  it('rejects a target that is outside the video credential namespace', async () => {
    const result = await copy('DSH_VIDEO_GEN_GOOGLE')
    expect(result.response.status).toBe(400)
    await expect(result.response.json()).resolves.toEqual({ ok: false, error: 'invalid-credential-reference' })
    expect(result.resolve).not.toHaveBeenCalled()
    expect(result.set).not.toHaveBeenCalled()
  })
})
