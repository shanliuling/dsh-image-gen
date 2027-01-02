import { afterEach, describe, expect, it, vi } from 'vitest'
import { pushGalleryMirror, readGalleryMirror, type GalleryMirrorSnapshot } from '../src/client/gallery-sync.js'
import type { GalleryItem } from '../src/client/gallery-store.js'

const limit = 8 * 1024 * 1024

function rows(count: number, prompt = 'cat'): GalleryItem[] {
  return Array.from({ length: count }, (_, i) => ({
    id: 'item-' + String(i), createdAt: i, provider: 'google', model: 'test', prompt,
    attachment: { attachmentId: `sha256:${'a'.repeat(64)}` as const, mediaType: 'image/png', bytes: 3, width: 1, height: 1 },
    isFavorite: i % 2 === 0, tags: ['相册', String(i)],
  }))
}

function mirror(failAt?: number) {
  const stored = new Map<string, GalleryItem>()
  const deleted = new Set<string>()
  const writes: Array<GalleryMirrorSnapshot & { bytes: number }> = []
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
    if (!init.method) return Response.json({ records: [...stored.values()], deletedIds: [...deleted] })
    const body = String(init.body)
    const { records, deletedIds } = JSON.parse(body) as GalleryMirrorSnapshot
    const bytes = Buffer.byteLength(body)
    writes.push({ records, deletedIds, bytes })
    if (bytes > limit || records.length > 2000 || deletedIds.length > 2000) return new Response('', { status: 400 })
    for (const id of deletedIds) { deleted.add(id); stored.delete(id) }
    for (const row of records) if (!deleted.has(row.id)) stored.set(row.id, row)
    if (writes.length === failAt) throw new Error('lost response')
    return Response.json({ ok: true })
  }))
  return { stored, deleted, writes }
}

afterEach(() => { vi.unstubAllGlobals() })

describe('gallery mirror writes', () => {
  it.each([1, 1999, 2000, 2001, 5000])('round trips %i rows including favorites and tags', async count => {
    const { writes } = mirror()
    const records = rows(count)
    await pushGalleryMirror(records)
    expect(writes).toHaveLength(Math.ceil(count / 500))
    expect(writes.every(batch => batch.records.length <= 500)).toBe(true)
    expect((await readGalleryMirror()).records).toEqual(records)
  })

  it('counts the UTF-8 JSON bytes including escaping, separators and the envelope', async () => {
    const { writes } = mirror()
    const records = rows(500, '图"\n\u0000'.repeat(2000))
    await pushGalleryMirror(records)
    expect(writes.length).toBeGreaterThan(1)
    expect(writes.every(batch => batch.bytes <= limit)).toBe(true)
    expect(writes.flatMap(batch => batch.records.map(row => row.id))).toEqual(records.map(row => row.id))
  })

  it('commits deletions first and retries safely after losing a mid-batch response', async () => {
    const { writes, stored, deleted } = mirror(7)
    const records = rows(1501)
    const deletedIds = Array.from({ length: 2001 }, (_, i) => 'old-' + String(i))
    deletedIds.push(records[0]!.id)
    stored.set('unrelated', { ...records[0]!, id: 'unrelated' })
    await expect(pushGalleryMirror(records, deletedIds)).rejects.toThrow('lost response')
    expect(writes).toHaveLength(7)
    expect(writes.slice(0, 5).every(b => b.records.length === 0 && b.deletedIds.length <= 500)).toBe(true)
    expect([...deleted]).toEqual(deletedIds)
    await pushGalleryMirror(records, deletedIds)
    expect(stored.has('unrelated')).toBe(true)
    expect(stored.size).toBe(records.length)
    expect(stored.has(records[0]!.id)).toBe(false)
    expect([...stored.values()].slice(1)).toEqual(records.slice(1))
    expect(deleted.size).toBe(deletedIds.length)
  })

  it('does not send empty or individually oversized payloads', async () => {
    const { writes } = mirror()
    await pushGalleryMirror([])
    await expect(pushGalleryMirror(rows(1, '图'.repeat(Math.ceil(limit / 3))))).rejects.toThrow(/8 MiB/)
    expect(writes).toHaveLength(0)
  })

  it('allows exactly 8 MiB and splits before the next record', async () => {
    const { writes } = mirror()
    const records = rows(2, '')
    const empty = Buffer.byteLength(JSON.stringify({ records, deletedIds: [] }))
    records[0]!.prompt = 'x'.repeat(limit - empty)
    await pushGalleryMirror([...records, { ...records[1]!, id: 'extra' }])
    expect(writes.map(b => b.records.length)).toEqual([2, 1])
    expect(writes[0]!.bytes).toBe(limit)
  })
})
