import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { deleteGalleryRecords, readGalleryRecords, readGalleryTombstones, storeGalleryRecords } from '../src/gallery-store.js'
import type { GalleryItem } from '../src/client/gallery-store.js'

const item = (id: string, createdAt: number): GalleryItem => ({
  id,
  attachment: { attachmentId: 'sha256:' + id.padEnd(64, 'a').slice(0, 64), mediaType: 'image/png', bytes: 3, width: 1, height: 1 },
  prompt: id,
  provider: 'google',
  model: 'image-model',
  createdAt,
})

describe('process gallery store', () => {
  it('persists metadata below DSH_HOME and keeps deleted IDs tombstoned', async () => {
    const home = await mkdtemp(join(tmpdir(), 'dsh-gallery-store-'))
    vi.stubEnv('DSH_HOME', home)
    try {
      const special = item('sha256:abc#gif:' + 'b'.repeat(64), 10)
      await storeGalleryRecords([special, item('import-1', 20)])
      expect((await readGalleryRecords()).map(entry => entry.id)).toEqual(['import-1', special.id])
      expect((await readdir(join(home, 'image-gen', 'gallery'))).every(name => /^[a-f0-9]{64}\.json$/.test(name))).toBe(true)

      await deleteGalleryRecords([special.id])
      await storeGalleryRecords([special])
      expect((await readGalleryRecords()).map(entry => entry.id)).toEqual(['import-1'])
      expect(await readGalleryTombstones()).toEqual([special.id])
      expect(await readdir(join(home, 'image-gen', 'gallery-tombstones'))).toHaveLength(1)
    } finally {
      vi.unstubAllEnvs()
      await rm(home, { recursive: true, force: true })
    }
  })
})
