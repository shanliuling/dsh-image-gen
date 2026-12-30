/**
 * IndexedDB persistence and cross-tab sync for the React Flow canvas document.
 * Volatile `blob:` URLs on image nodes with durable attachments are stripped
 * before persistence and rehydrated on load via `fetchAttachmentBlob`.
 */
import type { CanvasDocumentV1, CanvasNode } from './canvas-types.js'

const DB_NAME = 'dsh_image_gen_rf_canvas_v1'
const DB_VERSION = 1
const STORE_NAME = 'documents'
export const LEGACY_DOC_KEY = 'workbench'
export const DEFAULT_BUCKET_KEY = 'ws:__default__'
const CHANNEL_NAME = 'dsh-image-gen-canvas-v1'

/** Normalize an optional workspaceId into a deterministic IndexedDB bucket key. */
export function canvasBucketKey(workspaceId?: string): string {
  const trimmed = workspaceId?.trim()
  return trimmed !== undefined && trimmed.length > 0 ? `ws:${trimmed}` : DEFAULT_BUCKET_KEY
}

export type CanvasBroadcastMessage =
  | { type: 'updated'; sender: string; bucketKey: string; document: CanvasDocumentV1 }
  | { type: 'cleared'; sender: string; bucketKey: string }

function isValidDocument(value: unknown): value is CanvasDocumentV1 {
  return typeof value === 'object' && value !== null && (value as { version?: unknown }).version === 1
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('indexeddb-unavailable'))
      return
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('indexeddb-open-failed'))
  })
}

/** Strip transient selection state and volatile object URLs before persisting. */
export function sanitizeNodesForStorage(nodes: readonly CanvasNode[]): CanvasNode[] {
  return nodes.map(node => {
    const clean = { ...node, selected: false, dragging: false }
    if (clean.type === 'image') {
      const stripSrc = clean.data.attachment !== undefined && clean.data.src.startsWith('blob:')
      const nextVersions = clean.data.versions?.map(ver =>
        ver.attachment !== undefined && ver.src.startsWith('blob:') ? { ...ver, src: '' } : ver,
      )
      const stripGenerating = clean.data.generating !== undefined
      if (stripSrc || nextVersions !== undefined || stripGenerating) {
        const { generating: _discardedGenerating, ...restData } = clean.data
        return {
          ...clean,
          data: {
            ...restData,
            ...(clean.data.generating?.job?.nodeId === clean.id ? { generating: clean.data.generating } : {}),
            ...(stripSrc ? { src: '' } : {}),
            ...(nextVersions !== undefined ? { versions: nextVersions } : {}),
          },
        }
      }
    }
    if (clean.type === 'prompt' && clean.data.attachment !== undefined && clean.data.imageSrc?.startsWith('blob:')) {
      return {
        ...clean,
        data: {
          ...clean.data,
          imageSrc: '',
        },
      }
    }
    return clean
  })
}

/**
 * Load the canvas document for `workspaceId`. When the target bucket is empty
 * and `migrateLegacy !== false`, atomically moves the legacy single-bucket
 * `'workbench'` document into the target bucket inside one readwrite transaction
 * so subsequent workspaces never clone stale data.
 */
export async function loadCanvasDocument(
  workspaceId?: string,
  options?: { migrateLegacy?: boolean | undefined },
): Promise<CanvasDocumentV1 | null> {
  const targetKey = canvasBucketKey(workspaceId)
  const migrateLegacy = options?.migrateLegacy !== false
  try {
    const db = await openDb()
    try {
      const existing = await new Promise<CanvasDocumentV1 | null>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly')
        const store = tx.objectStore(STORE_NAME)
        const request = store.get(targetKey)
        request.onsuccess = () => resolve(isValidDocument(request.result) ? request.result : null)
        request.onerror = () => reject(request.error ?? new Error('canvas-load-failed'))
      })
      if (existing !== null || !migrateLegacy) return existing

      // Atomic migration: re-check target, copy legacy doc, and delete legacy key in one transaction.
      return await new Promise<CanvasDocumentV1 | null>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        const store = tx.objectStore(STORE_NAME)
        let resolvedDoc: CanvasDocumentV1 | null = null
        tx.oncomplete = () => resolve(resolvedDoc)
        tx.onerror = () => reject(tx.error ?? new Error('canvas-migrate-failed'))
        tx.onabort = () => reject(tx.error ?? new Error('canvas-migrate-aborted'))

        const checkTarget = store.get(targetKey)
        checkTarget.onsuccess = () => {
          if (isValidDocument(checkTarget.result)) {
            resolvedDoc = checkTarget.result
            return
          }
          const readLegacy = store.get(LEGACY_DOC_KEY)
          readLegacy.onsuccess = () => {
            if (!isValidDocument(readLegacy.result)) return
            resolvedDoc = readLegacy.result
            store.put(resolvedDoc, targetKey)
            store.delete(LEGACY_DOC_KEY)
          }
        }
      })
    } finally {
      db.close()
    }
  } catch {
    return null
  }
}

export async function saveCanvasDocument(doc: CanvasDocumentV1, workspaceId?: string): Promise<boolean> {
  const targetKey = canvasBucketKey(workspaceId)
  try {
    const payload: CanvasDocumentV1 = {
      ...doc,
      nodes: sanitizeNodesForStorage(doc.nodes),
    }
    const db = await openDb()
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        const store = tx.objectStore(STORE_NAME)
        const request = store.put(payload, targetKey)
        request.onsuccess = () => resolve()
        request.onerror = () => reject(request.error ?? new Error('canvas-save-failed'))
      })
      return true
    } finally {
      db.close()
    }
  } catch {
    return false
  }
}

export async function clearCanvasDocument(workspaceId?: string): Promise<boolean> {
  const targetKey = canvasBucketKey(workspaceId)
  try {
    const db = await openDb()
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        const store = tx.objectStore(STORE_NAME)
        const request = store.delete(targetKey)
        request.onsuccess = () => resolve()
        request.onerror = () => reject(request.error ?? new Error('canvas-clear-failed'))
      })
      return true
    } finally {
      db.close()
    }
  } catch {
    return false
  }
}

/** Open a guarded BroadcastChannel for keeping main-tab and sidebar canvases aligned. */
export function openCanvasBroadcast(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null
  try {
    return new BroadcastChannel(CHANNEL_NAME)
  } catch {
    return null
  }
}
