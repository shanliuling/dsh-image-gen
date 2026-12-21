import { GALLERY_ROUTE } from '../shared.js'
import type { GalleryItem } from './gallery-store.js'

/** Best-effort process-side mirror for browser gallery metadata. */
export async function pushGalleryMirror(records: readonly GalleryItem[], deletedIds: readonly string[] = []): Promise<void> {
  if (records.length === 0 && deletedIds.length === 0) return
  const response = await fetch(GALLERY_ROUTE, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ records, deletedIds }),
  })
  if (!response.ok) throw new Error('Gallery mirror unavailable (HTTP ' + String(response.status) + ')')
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
