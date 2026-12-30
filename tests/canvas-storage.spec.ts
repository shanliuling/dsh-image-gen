import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  sanitizeNodesForStorage,
  canvasBucketKey,
  clearCanvasDocument,
  DEFAULT_BUCKET_KEY,
  LEGACY_DOC_KEY,
  loadCanvasDocument,
  saveCanvasDocument,
} from '../src/client/canvas/canvas-storage.js'
import type { CanvasDocumentV1 } from '../src/client/canvas/canvas-types.js'

it('persists a paused receipt with the original settings only on its owning node', () => {
  const generating = { startedAt: 10, unknown: 'missing', job: {
    id: 'c'.repeat(32), nodeId: 'original', prompt: 'cat', options: { ratio: '1:1', count: 4, quality: '2K' },
  } }
  const [original, clone] = sanitizeNodesForStorage(['original', 'copy'].map(id => ({
    type: 'image', id, data: { src: '', generating },
  } as never)))
  expect(original?.data.generating).toEqual(generating)
  expect(clone?.data.generating).toBeUndefined()
})

/** Minimal in-memory IndexedDB fake sufficient for single-store get/put/delete transactions. */
function installMemoryIndexedDb() {
  const storeData = new Map<string, unknown>()

  function makeRequest<T>(executor: () => T) {
    const req: { result: T | undefined; error: Error | null; onsuccess: (() => void) | null; onerror: (() => void) | null } = {
      result: undefined,
      error: null,
      onsuccess: null,
      onerror: null,
    }
    queueMicrotask(() => {
      try {
        req.result = executor()
        req.onsuccess?.()
      } catch (err) {
        req.error = err instanceof Error ? err : new Error(String(err))
        req.onerror?.()
      }
    })
    return req
  }

  function makeDb() {
    return {
      objectStoreNames: { contains: () => true },
      createObjectStore: () => ({}),
      close: () => {},
      transaction: () => {
        let pending = 0
        const tx: {
          error: Error | null
          oncomplete: (() => void) | null
          onerror: (() => void) | null
          onabort: (() => void) | null
          objectStore: () => unknown
        } = {
          error: null,
          oncomplete: null,
          onerror: null,
          onabort: null,
          objectStore: () => ({}),
        }
        const track = <T>(fn: () => T) => {
          pending += 1
          const req = makeRequest(fn)
          const origSuccess = () => req.onsuccess
          let userSuccess: (() => void) | null = null
          Object.defineProperty(req, 'onsuccess', {
            get: () => userSuccess,
            set: (cb: (() => void) | null) => {
              userSuccess = () => {
                cb?.()
                pending -= 1
                if (pending === 0) queueMicrotask(() => tx.oncomplete?.())
              }
            },
          })
          // Ensure completion fires even when caller doesn't attach onsuccess (e.g. put/delete inside migration tx).
          queueMicrotask(() => {
            if (!userSuccess) {
              pending -= 1
              if (pending === 0) queueMicrotask(() => tx.oncomplete?.())
            }
          })
          void origSuccess
          return req
        }
        tx.objectStore = () => ({
          get: (key: string) => track(() => storeData.get(key)),
          put: (value: unknown, key: string) => track(() => { storeData.set(key, value); return key }),
          delete: (key: string) => track(() => { storeData.delete(key) }),
        })
        return tx
      },
    }
  }

  vi.stubGlobal('indexedDB', {
    open: () => {
      const req: { result: unknown; error: null; onupgradeneeded: (() => void) | null; onsuccess: (() => void) | null; onerror: (() => void) | null } = {
        result: makeDb(),
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
      }
      queueMicrotask(() => { req.onsuccess?.() })
      return req
    },
  })

  return storeData
}

function docWithNote(id: string, text: string): CanvasDocumentV1 {
  return {
    version: 1,
    nodes: [{
      id,
      type: 'note',
      position: { x: 0, y: 0 },
      width: 220,
      height: 140,
      data: { kind: 'note', text },
    }],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    updatedAt: Date.now(),
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('canvas workspace-bucketed IndexedDB storage', () => {
  it('normalizes workspaceId into deterministic bucket keys', () => {
    expect(canvasBucketKey(undefined)).toBe(DEFAULT_BUCKET_KEY)
    expect(canvasBucketKey('   ')).toBe(DEFAULT_BUCKET_KEY)
    expect(canvasBucketKey('ws-alpha')).toBe('ws:ws-alpha')
    expect(canvasBucketKey(' ws-beta ')).toBe('ws:ws-beta')
  })

  it('isolates documents across workspaces and clears only the target bucket', async () => {
    const raw = installMemoryIndexedDb()
    await saveCanvasDocument(docWithNote('n-a', 'alpha'), 'ws-a')
    await saveCanvasDocument(docWithNote('n-b', 'beta'), 'ws-b')

    expect((await loadCanvasDocument('ws-a'))?.nodes[0]?.id).toBe('n-a')
    expect((await loadCanvasDocument('ws-b'))?.nodes[0]?.id).toBe('n-b')

    await clearCanvasDocument('ws-a')
    expect(await loadCanvasDocument('ws-a')).toBeNull()
    expect((await loadCanvasDocument('ws-b'))?.nodes[0]?.id).toBe('n-b')
    expect(raw.has('ws:ws-b')).toBe(true)
  })

  it('atomically migrates legacy workbench doc once into the first opened workspace', async () => {
    const raw = installMemoryIndexedDb()
    raw.set(LEGACY_DOC_KEY, docWithNote('legacy-1', 'old canvas'))

    const migrated = await loadCanvasDocument('ws-first')
    expect(migrated?.nodes[0]?.id).toBe('legacy-1')
    expect(raw.has(LEGACY_DOC_KEY)).toBe(false)
    expect(raw.has('ws:ws-first')).toBe(true)

    // Opening a second workspace must NOT duplicate the migrated legacy canvas.
    const second = await loadCanvasDocument('ws-second')
    expect(second).toBeNull()
  })

  it('skips legacy migration when migrateLegacy=false', async () => {
    const raw = installMemoryIndexedDb()
    raw.set(LEGACY_DOC_KEY, docWithNote('legacy-1', 'old canvas'))

    expect(await loadCanvasDocument('ws-bg', { migrateLegacy: false })).toBeNull()
    expect(raw.has(LEGACY_DOC_KEY)).toBe(true)
  })
})
