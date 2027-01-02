import { GALLERY_ROUTE } from '../shared.js'
import type { GalleryItem } from './gallery-store.js'

const BATCH_SIZE = 500
const MAX_BODY_BYTES = 8 * 1024 * 1024
const ENVELOPE_BYTES = JSON.stringify({ records: [], deletedIds: [] }).length

async function post(records: readonly GalleryItem[], deletedIds: readonly string[]): Promise<void> {
  const response = await fetch(GALLERY_ROUTE, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ records, deletedIds }),
  })
  if (!response.ok) throw new Error('Gallery mirror unavailable (HTTP ' + String(response.status) + ')')
}

// Only one array is populated per request. The envelope and comma separators
// are ASCII, but prompts can expand both when JSON-escaped and UTF-8 encoded.
async function postBatches<T>(items: readonly T[], send: (batch: T[]) => Promise<void>): Promise<void> {
  const encoder = new TextEncoder()
  let batch: T[] = []
  let bytes = ENVELOPE_BYTES
  for (const item of items) {
    const length = encoder.encode(JSON.stringify(item)).byteLength
    if (length + ENVELOPE_BYTES > MAX_BODY_BYTES) throw new Error('Gallery entry exceeds the 8 MiB request limit')
    if (batch.length === BATCH_SIZE || (batch.length && bytes + 1 + length > MAX_BODY_BYTES)) {
      await send(batch)
      batch = []
      bytes = ENVELOPE_BYTES
    }
    bytes += length + (batch.length ? 1 : 0)
    batch.push(item)
  }
  if (batch.length) await send(batch)
}

/** Sequential, idempotent writes. Never advance to uploads after a failed deletion. */
export async function pushGalleryMirror(records: readonly GalleryItem[], deletedIds: readonly string[] = []): Promise<void> {
  if (deletedIds.length) await postBatches(deletedIds, ids => post([], ids))
  if (records.length) await postBatches(records, rows => post(rows, []))
}

export interface GalleryMirrorSnapshot {
  records: GalleryItem[]
  deletedIds: string[]
}

export async function readGalleryMirror(): Promise<GalleryMirrorSnapshot> {
  const response = await fetch(GALLERY_ROUTE, { credentials: 'same-origin' })
  if (!response.ok) throw new Error('Gallery mirror unavailable (HTTP ' + String(response.status) + ')')
  const payload = await response.json() as { records?: unknown; deletedIds?: unknown }
  return {
    records: Array.isArray(payload.records) ? payload.records as GalleryItem[] : [],
    deletedIds: Array.isArray(payload.deletedIds) ? payload.deletedIds.filter((id): id is string => typeof id === 'string') : [],
  }
}
