// Keep the original canvas's data model and transient-field filtering.
import type { CanvasDocumentV1 } from '../../src/client/canvas/canvas-types.js'
import { sanitizeNodesForStorage } from '../../src/client/canvas/canvas-storage.js'
import { storage, notifyError } from './api.js'
export * from '../../src/client/canvas/canvas-storage.js'
const documentStore = storage<CanvasDocumentV1>('canvas')
export async function loadCanvasDocument() {
  try { return await documentStore.load() }
  catch (e) { notifyError(e); return null }
}
export function saveCanvasDocument(doc: CanvasDocumentV1) {
  return documentStore.save({ ...doc, nodes: sanitizeNodesForStorage(doc.nodes) })
}
export function clearCanvasDocument() { return documentStore.save(null) }
// A different tab is a separate editor. Reject stale revisions instead of silently overwriting work.
export function openCanvasBroadcast() { return null }
