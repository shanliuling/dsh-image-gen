import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { galleryRoute } from '../src/gallery-route.js'

describe('gallery metadata route', () => {
  it('writes and reads records, then honors deletion tombstones', async () => {
    const home = await mkdtemp(join(tmpdir(), 'dsh-gallery-route-'))
    vi.stubEnv('DSH_HOME', home)
    const server = createServer((req, res) => { void galleryRoute()(req, res) })
    server.listen(0, '127.0.0.1')
    try {
      await once(server, 'listening')
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('Missing test port')
      const url = 'http://127.0.0.1:' + address.port
      const record = {
        id: 'sha256:record',
        attachment: { attachmentId: 'sha256:' + 'a'.repeat(64), mediaType: 'image/png', bytes: 3, width: 1, height: 1 },
        prompt: 'cat', provider: 'google', model: 'image-model', createdAt: 1,
      }
      const write = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ records: [record] }) })
      expect(write.status).toBe(200)
      expect((await (await fetch(url)).json()).records).toEqual([record])
      const remove = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ deletedIds: [record.id] }) })
      expect(remove.status).toBe(200)
      expect(await (await fetch(url)).json()).toMatchObject({ records: [], deletedIds: [record.id] })
      expect((await fetch(url, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' })).status).toBe(415)
      expect((await fetch(url, { headers: { origin: 'https://other.example' } })).status).toBe(403)
    } finally {
      server.close()
      await once(server, 'close')
      vi.unstubAllEnvs()
      await rm(home, { recursive: true, force: true })
    }
  })
})
