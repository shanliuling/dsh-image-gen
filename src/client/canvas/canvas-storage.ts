/**
 * IndexedDB persistence and cross-tab sync for the React Flow canvas document.
 * Volatile `blob:` URLs on image nodes with durable attachments are stripped
 * before persistence and rehydrated on load via `fetchAttachmentBlob`.
 */
import type { CanvasDocumentV1, CanvasNode } from './canvas-types.js'

const DB_NAME = 'dsh_image_gen_rf_canvas_v1'
const DB_VERSION = 1
const STORE_NAME = 'documents'
const DOC_KEY = 'workbench'
const CHANNEL_NAME = 'dsh-image-gen-canvas-v1'

export type CanvasBroadcastMessage =
  | { type: 'updated'; sender: string; document: CanvasDocumentV1 }
  | { type: 'cleared'; sender: string }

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

export async function loadCanvasDocument(): Promise<CanvasDocumentV1 | null> {
  try {
    const db = await openDb()
    try {
      return await new Promise<CanvasDocumentV1 | null>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly')
        const store = tx.objectStore(STORE_NAME)
        const request = store.get(DOC_KEY)
        request.onsuccess = () => {
          const result: unknown = request.result
          if (typeof result === 'object' && result !== null && (result as { version?: unknown }).version === 1) {
            resolve(result as CanvasDocumentV1)
          } else {
            resolve(null)
          }
        }
        request.onerror = () => reject(request.error ?? new Error('canvas-load-failed'))
      })
    } finally {
      db.close()
    }
  } catch {
    return null
  }
}

export async function saveCanvasDocument(doc: CanvasDocumentV1): Promise<boolean> {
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
        const request = store.put(payload, DOC_KEY)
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

export async function clearCanvasDocument(): Promise<boolean> {
  try {
    const db = await openDb()
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        const store = tx.objectStore(STORE_NAME)
        const request = store.delete(DOC_KEY)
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
