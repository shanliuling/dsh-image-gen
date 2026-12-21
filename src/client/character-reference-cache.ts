import { INSPIRATION_ROUTE } from '../shared.js'
import type { CharacterReferenceImageVariant, CharacterReferenceKind } from '../character-reference-contract.js'

const DB_NAME = 'dsh-image-gen-character-reference'
const STORE = 'images'
const MAX_ENTRIES = 160
const MAX_BYTES = 180 * 1024 * 1024

interface CachedImage {
  key: string
  blob: Blob
  bytes: number
  accessedAt: number
}

const pending = new Map<string, Promise<Blob>>()

function keyOf(kind: CharacterReferenceKind, id: string, variant: CharacterReferenceImageVariant, revision: string): string {
  return `${revision}:${kind}:${id}:${variant}`
}

export function characterReferenceImageUrl(kind: CharacterReferenceKind, id: string, variant: CharacterReferenceImageVariant): string {
  return `${INSPIRATION_ROUTE}/character/${encodeURIComponent(kind)}/${encodeURIComponent(id)}/${encodeURIComponent(variant)}`
}

export function fetchCharacterReferenceImage(kind: CharacterReferenceKind, id: string, variant: CharacterReferenceImageVariant, revision: string): Promise<Blob> {
  const key = keyOf(kind, id, variant, revision)
  const existing = pending.get(key)
  if (existing !== undefined) return existing
  const task = getCached(key).then(async cached => {
    if (cached !== undefined) return cached
    const response = await fetch(characterReferenceImageUrl(kind, id, variant), {
      credentials: 'same-origin',
      headers: { accept: 'image/avif,image/webp,image/png,image/jpeg' },
    })
    if (!response.ok) throw new Error(`角色参考图读取失败 (${String(response.status)})`)
    const blob = await response.blob()
    if (blob.size < 64 || !['image/jpeg', 'image/png', 'image/webp'].includes(blob.type)) throw new Error('角色参考图格式不受支持')
    void putCached(key, blob)
    return blob
  }).finally(() => pending.delete(key))
  pending.set(key, task)
  return task
}

function openDatabase(): Promise<IDBDatabase | undefined> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(undefined)
  return new Promise(resolve => {
    try {
      const request = indexedDB.open(DB_NAME, 1)
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: 'key' })
          store.createIndex('accessedAt', 'accessedAt')
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(undefined)
    } catch {
      resolve(undefined)
    }
  })
}

async function getCached(key: string): Promise<Blob | undefined> {
  const db = await openDatabase()
  if (db === undefined) return undefined
  try {
    return await new Promise(resolve => {
      const tx = db.transaction(STORE, 'readwrite')
      const store = tx.objectStore(STORE)
      const request = store.get(key)
      request.onsuccess = () => {
        const entry = request.result as CachedImage | undefined
        if (entry === undefined || !(entry.blob instanceof Blob) || entry.blob.size < 64) return resolve(undefined)
        entry.accessedAt = Date.now()
        try { store.put(entry) } catch { /* disposable cache */ }
        resolve(entry.blob)
      }
      request.onerror = () => resolve(undefined)
    })
  } finally {
    db.close()
  }
}

async function putCached(key: string, blob: Blob): Promise<void> {
  const db = await openDatabase()
  if (db === undefined) return
  try {
    await new Promise<void>(resolve => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put({ key, blob, bytes: blob.size, accessedAt: Date.now() } satisfies CachedImage)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.onabort = () => resolve()
    })
    await trimCache(db)
  } finally {
    db.close()
  }
}

async function trimCache(db: IDBDatabase): Promise<void> {
  try {
    const entries = await new Promise<CachedImage[]>(resolve => {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).getAll()
      request.onsuccess = () => resolve((request.result as CachedImage[]) ?? [])
      request.onerror = () => resolve([])
    })
    let total = entries.reduce((sum, entry) => sum + (Number.isFinite(entry.bytes) ? entry.bytes : entry.blob.size), 0)
    if (entries.length <= MAX_ENTRIES && total <= MAX_BYTES) return
    entries.sort((a, b) => a.accessedAt - b.accessedAt)
    const tx = db.transaction(STORE, 'readwrite')
    const store = tx.objectStore(STORE)
    let removed = 0
    for (const entry of entries) {
      if (entries.length <= MAX_ENTRIES && total <= MAX_BYTES) break
      store.delete(entry.key)
      total -= entry.bytes
      removed += 1
      if (entries.length - removed <= MAX_ENTRIES && total <= MAX_BYTES) break
    }
  } catch { /* disposable cache */ }
}
