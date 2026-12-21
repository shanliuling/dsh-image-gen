import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { resolveDshHome } from './dsh-home.js'
import type { GalleryItem } from './client/gallery-store.js'

function galleryDir(): string {
  return join(resolveDshHome(), 'image-gen', 'gallery')
}

function tombstoneDir(): string {
  return join(resolveDshHome(), 'image-gen', 'gallery-tombstones')
}

function keyFor(id: string): string {
  return createHash('sha256').update(id).digest('hex')
}

function recordPath(id: string): string {
  return join(galleryDir(), keyFor(id) + '.json')
}

function tombstonePath(id: string): string {
  return join(tombstoneDir(), keyFor(id) + '.json')
}

async function exists(path: string): Promise<boolean> {
  try {
    await readFile(path)
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

async function atomicWrite(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  const staging = path + '.' + randomUUID() + '.tmp'
  try {
    await writeFile(staging, JSON.stringify(value), { mode: 0o600, flag: 'wx' })
    await rename(staging, path)
  } finally {
    await unlink(staging).catch(() => {})
  }
}

/** Store image metadata only. Attachments and vault bytes remain host-managed. */
export async function storeGalleryRecords(records: readonly GalleryItem[]): Promise<void> {
  for (const record of records) {
    if (await exists(tombstonePath(record.id))) continue
    await atomicWrite(recordPath(record.id), record)
  }
}

export async function readGalleryRecords(): Promise<GalleryItem[]> {
  const names = await readdir(galleryDir()).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  const records: GalleryItem[] = []
  for (const name of names) {
    if (!name.endsWith('.json')) continue
    try {
      const record = JSON.parse(await readFile(join(galleryDir(), name), 'utf8')) as GalleryItem
      if (typeof record.id !== 'string' || !record.attachment || typeof record.createdAt !== 'number') continue
      if (await exists(tombstonePath(record.id))) continue
      records.push(record)
    } catch {
      // A partial or manually edited record must not hide the rest of the gallery.
    }
  }
  return records.sort((a, b) => b.createdAt - a.createdAt)
}

/** Read deleted IDs so another browser can apply the same gallery tombstones. */
export async function readGalleryTombstones(): Promise<string[]> {
  const names = await readdir(tombstoneDir()).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  const ids: string[] = []
  for (const name of names) {
    if (!name.endsWith('.json')) continue
    try {
      const value = JSON.parse(await readFile(join(tombstoneDir(), name), 'utf8')) as { id?: unknown }
      if (typeof value.id === 'string' && value.id.length > 0) ids.push(value.id)
    } catch {
      // Ignore a partial tombstone and keep the remaining deletion history readable.
    }
  }
  return ids
}

export async function deleteGalleryRecords(ids: readonly string[]): Promise<void> {
  for (const id of ids) {
    if (typeof id !== 'string' || id.length === 0) continue
    await atomicWrite(tombstonePath(id), { id, deletedAt: Date.now() })
    await unlink(recordPath(id)).catch(() => {})
  }
}
