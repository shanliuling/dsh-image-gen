import { randomUUID } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { Context } from '@deepseek-ai/cordis'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { parseVideoStudioRequest, videoStudioHandler } from '../src/video-studio-route.js'
import { storeVideo, videoGalleryHistory, videoHistory, type StoredVideo } from '../src/video-store.js'
import { running } from '../src/client/video-studio-state.js'
import type { VideoStudioTask } from '../src/shared.js'

describe('video studio', () => {
  const requestId = randomUUID()
  const input = { channel: 'video', size: '9:16', seconds: '8', prompt: '  dancing kitten  ' }
  it('accepts only channel-scoped text-to-video parameters', () => {
    expect(parseVideoStudioRequest({ requestId, ...input })).toEqual({ requestId, input: { ...input, prompt: 'dancing kitten' } })
    for (const invalid of [
      { channel: '' }, { prompt: ' ' }, { prompt: 'x'.repeat(8001) }, { requestId: '../bad' },
      { seconds: 8 }, { seconds: '0' }, { seconds: '1.2' }, { size: 'auto' },
      { model: 'override' }, { path: 'file.mp4' }, { baseURL: 'https://example.com' }, { reference: 'ignored' },
    ]) {
      expect(() => parseVideoStudioRequest({ requestId, ...input, ...invalid })).toThrow()
    }
  })

  it('names a native provider instead of a channel and lets the duration follow the model', () => {
    const base = { requestId, prompt: 'cat', size: '16:9' }
    expect(parseVideoStudioRequest({ ...base, provider: 'seedream' }).input).toEqual({ prompt: 'cat', size: '16:9', provider: 'seedream' })
    expect(parseVideoStudioRequest({ ...base, provider: 'openai-compat', channel: 'muse', seconds: '5' }).input)
      .toEqual({ prompt: 'cat', size: '16:9', provider: 'openai-compat', channel: 'muse', seconds: '5' })
    for (const invalid of [{ provider: 'seedream', channel: 'muse' }, { provider: 'openai-compat' }, { provider: 'sora' }, {}]) {
      expect(() => parseVideoStudioRequest({ ...base, ...invalid })).toThrow()
    }
  })

  it('stops refreshing every terminal state', () => {
    const statuses = ['submitting', 'processing', 'downloading', 'completed', 'timeout', 'failed'] as const
    expect(statuses.map(status => running({ status } as VideoStudioTask))).toEqual([true, true, true, false, false, false])
  })

  it('serves read-only progress and rejects cross-site or unsupported submissions before credential lookup', async () => {
    const ctx = new Context()
    const server = createServer()
    const fiber = ctx.plugin((owner: Context) => {
      server.on('request', videoStudioHandler(owner, () => { throw new Error('unexpected configuration access') }))
    })
    await fiber.await()
    server.listen(0, '127.0.0.1')
    try {
      await once(server, 'listening')
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('Missing test server address')
      const url = 'http://127.0.0.1:' + address.port
      for (let i = 0; i < 2; i++) {
        const poll = await fetch(url + '/?poll')
        expect(poll.headers.get('cache-control')).toBe('no-store')
        expect(await poll.json()).toEqual({ tasks: [] })
      }
      const method = 'POST'
      const headers = { 'content-type': 'application/json' }
      const body = JSON.stringify({ ...input, requestId, model: 'untrusted' })
      expect((await fetch(url, { method, headers: { ...headers, origin: 'https://other.example' }, body })).status).toBe(403)
      expect((await fetch(url, { method, body })).status).toBe(415)
      expect((await fetch(url, { method, headers, body })).status).toBe(400)
    } finally {
      server.close()
      await fiber.dispose()
    }
  })

  it('recovers completed workbench assets without disclosing chat or local file references', async () => {
    const home = await mkdtemp(join(tmpdir(), 'video-studio-'))
    vi.stubEnv('DSH_HOME', home)
    try {
      expect(await videoHistory('video-studio')).toEqual([])
      const asset = { id: randomUUID(), createdAt: 10, prompt: 'test' }
      const chatAsset = { ...asset, id: randomUUID() }
      await storeVideo({ owner: 'video-studio', asset, savedTo: 'private.mp4' } as StoredVideo)
      await storeVideo({ owner: 'session', asset: chatAsset } as StoredVideo)
      await writeFile(join(home, 'image-gen', 'videos', randomUUID() + '.json'), '{')
      expect(await videoHistory('video-studio')).toEqual([asset])
      const clipIds = [randomUUID(), randomUUID()]
      const storyboard = { prompt: 'Full prompt', shots: ['Wide', 'Close'], shotSeconds: [7, 5] }
      await storeVideo({ owner: 'video-studio', asset, clipIds, storyboard, savedTo: 'private.mp4' } as StoredVideo)
      expect(await videoHistory('video-studio')).toEqual([{ ...asset, clipIds, storyboard }])
      const galleryIds = (await videoGalleryHistory()).map(item => item.id)
      expect(galleryIds).toHaveLength(2)
      expect(galleryIds).toEqual(expect.arrayContaining([asset.id, chatAsset.id]))
    } finally {
      vi.unstubAllEnvs()
      await rm(home, { recursive: true, force: true })
    }
  })
})
