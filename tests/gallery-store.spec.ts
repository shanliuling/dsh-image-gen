import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GalleryItem } from '../src/client/gallery-store.js'

// A minimal in-memory IndexedDB stand-in: requests fire their success/error
// handler on the next microtask, mirroring how a real IDBRequest settles.
type FakeRequest = {
  onsuccess: ((event: unknown) => void) | null
  onerror: ((event: unknown) => void) | null
  result: unknown
  error: unknown
}

function createFakeIndexedDB() {
  const records = new Map<string, Record<string, unknown>>()
  const videoRecords = new Map<string, Record<string, unknown>>()
  const tombstoneIds = new Set<string>()
  const state = { openCalls: 0, failOpens: false, abort: false, failPut: false }

  const schedule = (request: FakeRequest, error?: unknown): void => {
    queueMicrotask(() => { (error === undefined ? request.onsuccess : request.onerror)?.({ target: request }) })
  }

  const objectStore = (name: string) => ({
    name,
    get: (id: string) => {
      const request: FakeRequest = {
        onsuccess: null, onerror: null,
        result: name === 'gallery_tombstones'
          ? (tombstoneIds.has(id) ? { id } : undefined)
          : (name === 'gallery_videos' ? videoRecords.get(id) : records.get(id)),
        error: undefined,
      }
      schedule(request)
      return request
    },
    put: (record: Record<string, unknown>) => {
      if (state.failPut) {
        const request: FakeRequest = { onsuccess: null, onerror: null, result: undefined, error: new Error('quota exceeded') }
        schedule(request, request.error)
        return request
      }
      if (name === 'gallery_tombstones') tombstoneIds.add(String(record.id))
      else if (name === 'gallery_videos') videoRecords.set(String(record.id), record)
      else records.set(String(record.id), record)
      const request: FakeRequest = { onsuccess: null, onerror: null, result: undefined, error: undefined }
      schedule(request)
      return request
    },
    delete: (id: string) => {
      if (name === 'gallery_tombstones') tombstoneIds.delete(id)
      else if (name === 'gallery_videos') videoRecords.delete(id)
      else records.delete(id)
      const request: FakeRequest = { onsuccess: null, onerror: null, result: undefined, error: undefined }
      schedule(request)
      return request
    },
    getAllKeys: () => {
      const request: FakeRequest = { onsuccess: null, onerror: null, result: [...tombstoneIds], error: undefined }
      schedule(request)
      return request
    },
  })

  const db = {
    objectStoreNames: { contains: () => true },
    transaction: (_names: string | string[]) => {
      const tx = { objectStore: (name: string) => objectStore(name), oncomplete: null as (() => void) | null, onerror: null, onabort: null as (() => void) | null }
      setTimeout(() => state.abort ? tx.onabort?.() : tx.oncomplete?.(), 0)
      return tx
    },
    onversionchange: null,
    onclose: null as (() => void) | null,
  }

  return {
    db,
    records,
    videoRecords,
    tombstoneIds,
    state,
    indexedDB: {
      open: () => {
        state.openCalls += 1
        const error = state.failOpens ? new Error('quota exceeded') : undefined
        const request: FakeRequest = { onsuccess: null, onerror: null, result: db, error }
        schedule(request, error)
        return request
      },
    },
  }
}

const loadStore = async () => import('../src/client/gallery-store.js')

const item = (id: string): GalleryItem => ({
  id,
  attachment: { attachmentId: 1, mediaType: 'image/png' } as GalleryItem['attachment'],
  prompt: 'a red panda',
  provider: 'openai',
  model: 'gpt-image-1',
  createdAt: 123,
})

beforeEach(() => { vi.resetModules() })
afterEach(() => { vi.unstubAllGlobals() })

describe('favorite transaction outcome', () => {
  it('distinguishes a committed removal from a missing record and failed writes', async () => {
    const fake = createFakeIndexedDB()
    vi.stubGlobal('indexedDB', fake.indexedDB)
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({})))
    const { toggleFavoriteGalleryItem, subscribeGallery } = await loadStore()
    const listener = vi.fn()
    subscribeGallery(listener)
    fake.records.set('cat', { ...item('cat') })
    await expect(toggleFavoriteGalleryItem('cat')).resolves.toBe(true)
    await expect(toggleFavoriteGalleryItem('cat')).resolves.toBe(false)
    await expect(toggleFavoriteGalleryItem('missing')).resolves.toBeUndefined()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      fake.state.failPut = true
      await expect(toggleFavoriteGalleryItem('cat')).resolves.toBeUndefined()
      expect(fake.records.get('cat')?.isFavorite).toBe(false)
      fake.state.failPut = false
      fake.state.abort = true
      await expect(toggleFavoriteGalleryItem('cat')).resolves.toBeUndefined()
      expect(listener).toHaveBeenCalledTimes(2)
    } finally { warn.mockRestore() }
  })

  it('does not read or toggle an image with the same id as a video', async () => {
    const fake = createFakeIndexedDB()
    vi.stubGlobal('indexedDB', fake.indexedDB)
    fake.videoRecords.set('clip', { id: 'clip', isFavorite: true })
    const { toggleFavoriteGalleryItem } = await loadStore()
    await expect(toggleFavoriteGalleryItem('clip', true)).resolves.toBe(false)
    expect(fake.videoRecords.get('clip')?.isFavorite).toBe(false)
    expect(fake.records.size).toBe(0)
  })
})

describe('native gallery reconciliation', () => {
  it('queues bulk favorites behind an older snapshot without blocking the local transaction', async () => {
    const fake = createFakeIndexedDB()
    vi.stubGlobal('indexedDB', fake.indexedDB)
    const store = await loadStore()
    const local = Array.from({ length: 501 }, (_, n) => item(String(n)))
    for (const row of local) fake.records.set(row.id, { ...row })
    const pending = Promise.withResolvers<Response>()
    const posted: GalleryItem[][] = []
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      if (init.method !== 'POST') return Response.json({ records: local })
      posted.push(JSON.parse(String(init.body)).records)
      return posted.length === 1 ? pending.promise : Response.json({ ok: true })
    }))
    const sync = store.syncNativeGallery(local)
    await vi.waitFor(() => expect(posted).toHaveLength(1))
    await store.bulkSetFavoriteGalleryItems(local.map(row => row.id), true)
    expect(fake.records.get('500')?.isFavorite).toBe(true)
    expect(posted).toHaveLength(1)
    pending.resolve(Response.json({ ok: true }))
    await sync
    await vi.waitFor(() => expect(posted.map(rows => rows.length)).toEqual([500, 1, 500, 1]))
    expect(posted.slice(2).flat().every(row => row.isFavorite)).toBe(true)
    expect(fake.records.get('500')?.isFavorite).toBe(true)
  })

  it('restores only missing rows and protects local changes made while the native mirror was in flight', async () => {
    const fake = createFakeIndexedDB()
    vi.stubGlobal('indexedDB', fake.indexedDB)
    const store = await loadStore()
    const local = [item('edited'), item('removed')]
    for (const row of local) fake.records.set(row.id, { ...row })
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      if (init.method === 'POST') return Response.json({ ok: true })
      for (const id of ['edited', 'just-created']) {
        await store.saveGalleryItem({ ...item(id), tags: ['local'], isFavorite: true }, { mirror: false })
      }
      fake.tombstoneIds.add('deleted-elsewhere')
      return Response.json({
        records: ['edited', 'just-created', 'deleted-elsewhere', 'remote'].map(id => ({ ...item(id), isFavorite: false, tags: ['server'] })),
        deletedIds: ['removed'],
      })
    }))
    await store.syncNativeGallery(local)
    for (const id of ['edited', 'just-created']) expect(fake.records.get(id)).toMatchObject({ tags: ['local'], isFavorite: true })
    expect(fake.records.get('remote')).toMatchObject({ tags: ['server'], isFavorite: false })
    expect(fake.records.has('removed')).toBe(false)
    expect(fake.records.has('deleted-elsewhere')).toBe(false)
  })

  it('never imports a stale snapshot after a failed batch and permits a full retry', async () => {
    const fake = createFakeIndexedDB()
    vi.stubGlobal('indexedDB', fake.indexedDB)
    const store = await loadStore()
    const local = Array.from({ length: 501 }, (_, n) => item(String(n)))
    fake.records.set('500', { ...local[500]!, isFavorite: true })
    let posts = 0
    let reads = 0
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      if (init.method === 'POST') return new Response('{}', { status: ++posts === 2 ? 503 : 200 })
      reads++
      return Response.json({ records: [item('remote')] })
    }))
    await expect(store.syncNativeGallery(local)).rejects.toThrow('503')
    expect(reads).toBe(0)
    expect(fake.records.get('500')?.isFavorite).toBe(true)
    await store.syncNativeGallery(local)
    expect(posts).toBe(4)
    expect(reads).toBe(1)
    expect(fake.records.has('remote')).toBe(true)
  })
})

describe('saveGalleryItem failure signalling', () => {
  it('mirrors a saved record to the process store without delaying IndexedDB', async () => {
    const fake = createFakeIndexedDB()
    vi.stubGlobal('indexedDB', fake.indexedDB)
    const fetch = vi.fn(async () => new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', fetch)
    const store = await loadStore()

    await expect(store.saveGalleryItem(item('mirror-1'))).resolves.toBe(true)
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce())
    const body = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body)) as { records?: GalleryItem[] }
    expect(body.records?.[0]).toMatchObject({ id: 'mirror-1', prompt: 'a red panda' })
  })

  it('corrects a first-view timestamp on replay without moving it forward or losing favorites', async () => {
    const fake = createFakeIndexedDB()
    vi.stubGlobal('indexedDB', fake.indexedDB)
    const { saveGalleryItem } = await loadStore()
    await saveGalleryItem({ ...item('old'), isFavorite: true, createdAt: 500 })
    await saveGalleryItem(item('old'))
    await saveGalleryItem({ ...item('old'), createdAt: 600 })
    expect(fake.records.get('old')).toMatchObject({ createdAt: 123, isFavorite: true })
  })

  it('honors a deletion written by another tab after this tab cached the tombstones', async () => {
    const fake = createFakeIndexedDB()
    vi.stubGlobal('indexedDB', fake.indexedDB)
    const store = await loadStore()
    await store.saveGalleryItem(item('first'))
    fake.tombstoneIds.add('deleted-elsewhere')
    await store.saveGalleryItem(item('deleted-elsewhere'))
    expect(fake.records.has('deleted-elsewhere')).toBe(false)
  })
  it('applies a process-side deletion tombstone to the local record store', async () => {
    const fake = createFakeIndexedDB()
    vi.stubGlobal('indexedDB', fake.indexedDB)
    const store = await loadStore()
    await store.saveGalleryItem(item('remote-delete'))

    await store.applyGalleryTombstones(['remote-delete'])

    expect(fake.records.has('remote-delete')).toBe(false)
    expect(fake.tombstoneIds.has('remote-delete')).toBe(true)
  })

  it('applies a process-side deletion tombstone to a local video record', async () => {
    const fake = createFakeIndexedDB()
    vi.stubGlobal('indexedDB', fake.indexedDB)
    const store = await loadStore()
    fake.videoRecords.set('remote-video-delete', { id: 'remote-video-delete', createdAt: 123 })

    await store.applyGalleryTombstones(['remote-video-delete'])

    expect(fake.videoRecords.has('remote-video-delete')).toBe(false)
    expect(fake.tombstoneIds.has('remote-video-delete')).toBe(true)
  })

  it('mirrors video deletion IDs so another browser can remove the same video', async () => {
    const fake = createFakeIndexedDB()
    vi.stubGlobal('indexedDB', fake.indexedDB)
    const fetch = vi.fn(async () => new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', fetch)
    const store = await loadStore()
    fake.videoRecords.set('local-video-delete', { id: 'local-video-delete', createdAt: 123 })

    await store.bulkDeleteGalleryItems([], ['local-video-delete'])
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce())

    expect(fake.videoRecords.has('local-video-delete')).toBe(false)
    const body = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body)) as { deletedIds?: string[] }
    expect(body.deletedIds).toEqual(['local-video-delete'])
  })
  it('resolves to false when IndexedDB cannot open, instead of swallowing the failure', async () => {
    const fake = createFakeIndexedDB()
    fake.state.failOpens = true
    vi.stubGlobal('indexedDB', fake.indexedDB)
    const store = await loadStore()

    await expect(store.saveGalleryItem(item('a1'))).resolves.toBe(false)
    expect(fake.records.size).toBe(0)
  })

  it('retries opening the database on the next call after an open failure', async () => {
    const fake = createFakeIndexedDB()
    fake.state.failOpens = true
    vi.stubGlobal('indexedDB', fake.indexedDB)
    const store = await loadStore()

    await expect(store.saveGalleryItem(item('a1'))).resolves.toBe(false)
    expect(fake.state.openCalls).toBe(1)

    // The failed open must not be cached: a later attempt can recover.
    fake.state.failOpens = false
    await expect(store.saveGalleryItem(item('a1'))).resolves.toBe(true)
    expect(fake.state.openCalls).toBe(2)
    expect(fake.records.size).toBe(1)
  })

  it('retries after open throws before an IDBRequest is returned', async () => {
    const fake = createFakeIndexedDB()
    const open = vi.fn(fake.indexedDB.open).mockImplementationOnce(() => {
      throw new Error('temporary denial')
    })
    vi.stubGlobal('indexedDB', { open })
    const store = await loadStore()

    await expect(store.saveGalleryItem(item('failed'))).resolves.toBe(false)
    await expect(store.saveGalleryItem(item('retry'))).resolves.toBe(true)
    expect(open).toHaveBeenCalledTimes(2)
    expect(fake.records.has('retry')).toBe(true)
  })

  it('closes a late success after a blocked open and keeps the replacement connection', async () => {
    const fake = createFakeIndexedDB()
    const blocked = {
      result: { close: vi.fn() },
      error: undefined,
      onblocked: null as (() => void) | null,
      onsuccess: null as (() => void) | null,
      onerror: null,
    }
    const open = vi.fn(fake.indexedDB.open).mockImplementationOnce(() => {
      queueMicrotask(() => blocked.onblocked?.())
      return blocked
    })
    vi.stubGlobal('indexedDB', { open })
    const store = await loadStore()

    await expect(store.saveGalleryItem(item('blocked'))).resolves.toBe(false)
    const retry = store.saveGalleryItem(item('retry'))
    blocked.onsuccess?.()
    await expect(retry).resolves.toBe(true)
    expect(blocked.result.close).toHaveBeenCalledOnce()
    await expect(store.saveGalleryItem(item('next'))).resolves.toBe(true)
    expect(open).toHaveBeenCalledTimes(2)
  })

  it('drops cached tombstones when an unexpectedly closed database is replaced', async () => {
    const previous = createFakeIndexedDB()
    const replacement = createFakeIndexedDB()
    const open = vi.fn(replacement.indexedDB.open).mockImplementationOnce(previous.indexedDB.open)
    vi.stubGlobal('indexedDB', { open })
    const store = await loadStore()

    previous.tombstoneIds.add('record')
    await expect(store.saveGalleryItem(item('record'))).resolves.toBe(true)
    expect(previous.records.size).toBe(0)
    previous.db.onclose?.()
    await expect(store.saveGalleryItem(item('record'))).resolves.toBe(true)
    expect(replacement.records.has('record')).toBe(true)
  })

  it('resolves to true without writing when the item was tombstoned', async () => {
    const fake = createFakeIndexedDB()
    vi.stubGlobal('indexedDB', fake.indexedDB)
    fake.tombstoneIds.add('deleted-1')
    const store = await loadStore()

    await expect(store.saveGalleryItem(item('deleted-1'))).resolves.toBe(true)
    expect(fake.records.has('deleted-1')).toBe(false)
  })

  it('resolves to true, persists the record, and notifies listeners on success', async () => {
    const fake = createFakeIndexedDB()
    vi.stubGlobal('indexedDB', fake.indexedDB)
    const store = await loadStore()
    const listener = vi.fn()
    store.subscribeGallery(listener)

    await expect(store.saveGalleryItem(item('a1'))).resolves.toBe(true)
    expect(fake.records.get('a1')).toMatchObject({ id: 'a1', prompt: 'a red panda' })
    expect(fake.records.get('a1')).not.toHaveProperty('isFavorite')
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('keeps preserving existing favorite and tags fields across re-saves', async () => {
    const fake = createFakeIndexedDB()
    vi.stubGlobal('indexedDB', fake.indexedDB)
    const store = await loadStore()

    await store.saveGalleryItem({ ...item('a1'), isFavorite: true, tags: ['portrait'] })
    await store.saveGalleryItem({ ...item('a1'), prompt: 'updated prompt' })

    expect(fake.records.get('a1')).toMatchObject({
      prompt: 'updated prompt',
      isFavorite: true,
      tags: ['portrait'],
    })
  })
})
