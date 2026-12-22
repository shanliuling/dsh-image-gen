/**
 * Durable records of paid video work that the provider accepted and the plugin
 * has not stored yet. A clip record is written as soon as a submission returns
 * its upstream task ID, so a restart, a tracking timeout or a failed download
 * can poll and download that task again instead of paying for a new one.
 */
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { resolveDshHome } from './dsh-home.js'
import type { VideoProvider, VideoStudioInput } from './shared.js'

/** Providers keep finished tasks for days at most, so older records cannot be tracked any more. */
export const PENDING_VIDEO_TTL_MS = 7 * 24 * 60 * 60 * 1000

interface PendingBase {
  /** Plugin task ID. The stored video keeps this ID. */
  id: string
  owner: string
  provider: VideoProvider
  channel?: string
  model: string
  /** Destination captured at submission. Tracking never follows later settings changes. */
  endpoint: string
  keyRef?: string
  prompt: string
  size?: string
  seconds?: string
  reference?: VideoStudioInput['reference']
  firstFrame?: VideoStudioInput['firstFrame']
  lastFrame?: VideoStudioInput['lastFrame']
  workspaceId?: string
  /** Workspace export decided at submission. */
  target?: { root: string; path: string }
  /** Video plan that owns this work, when there is one. */
  planId?: string
  createdAt: number
}

/** One upstream task that is still running or was not downloaded. */
export interface PendingClip extends PendingBase {
  kind: 'clip'
  remoteId: string
  shot?: { filmId: string; shotIndex: number; shotCount: number }
}

/** A multi-shot film that is not merged yet. `done` maps a zero-based shot index to its stored clip ID. */
export interface PendingFilm extends PendingBase {
  kind: 'film'
  shots: string[]
  shotSeconds?: number[]
  done: Record<string, string>
}

export type PendingVideo = PendingClip | PendingFilm

/** The records needed to finish one task without submitting anything. */
export interface PendingWork {
  film?: PendingFilm
  clips: PendingClip[]
}

const ID = /^[a-f0-9-]{36}$/

function dir(): string {
  return join(resolveDshHome(), 'image-gen', 'video-pending')
}

function file(id: string): string {
  if (!ID.test(id)) throw new Error('Invalid video id')
  return join(dir(), id + '.json')
}

/** Write or replace one record. */
export async function savePending(record: PendingVideo): Promise<void> {
  const path = file(record.id)
  await mkdir(dir(), { recursive: true })
  const staging = path + '.' + randomUUID() + '.tmp'
  try {
    await writeFile(staging, JSON.stringify(record), { mode: 0o600 })
    await rename(staging, path)
  } finally {
    await unlink(staging).catch(() => {})
  }
}

/** Forget one record. A missing record is not an error. */
export async function removePending(id: string): Promise<void> {
  await unlink(file(id)).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
  })
}

function valid(value: unknown, id: string): value is PendingVideo {
  const record = value as Partial<PendingVideo> | null
  if (!record || typeof record !== 'object' || record.id !== id || typeof record.owner !== 'string'
    || typeof record.endpoint !== 'string' || typeof record.model !== 'string' || typeof record.createdAt !== 'number') return false
  if (record.kind === 'clip') return typeof record.remoteId === 'string' && record.remoteId.length > 0
  return record.kind === 'film' && Array.isArray(record.shots) && typeof record.done === 'object' && record.done !== null
}

/** Read one record. Expired and malformed records read as absent. */
export async function readPending(id: string): Promise<PendingVideo | undefined> {
  if (!ID.test(id)) return undefined
  let value: unknown
  try {
    value = JSON.parse(await readFile(file(id), 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT' || error instanceof SyntaxError) return undefined
    throw error
  }
  if (!valid(value, id)) return undefined
  if (Date.now() - value.createdAt > PENDING_VIDEO_TTL_MS) {
    await removePending(id).catch(() => {})
    return undefined
  }
  return value
}

/** Every live record. */
export async function listPending(): Promise<PendingVideo[]> {
  const names = await readdir(dir()).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [] as string[]
    throw error
  })
  const records: PendingVideo[] = []
  for (const name of names) {
    if (!name.endsWith('.json')) continue
    const record = await readPending(name.slice(0, -5)).catch(() => undefined)
    if (record) records.push(record)
  }
  return records
}

/**
 * What can still be finished for one task without a new paid request: a
 * single clip whose upstream task is known, or a film that has upstream tasks
 * to track or only needs its finished clips joined.
 * @returns undefined when nothing can be finished or the task belongs to another owner.
 */
export async function pendingWork(owner: string, id: string): Promise<PendingWork | undefined> {
  const record = await readPending(id)
  if (!record || record.owner !== owner) return undefined
  if (record.kind === 'clip') return record.shot ? undefined : { clips: [record] }
  const clips = (await listPending()).filter((clip): clip is PendingClip =>
    clip.kind === 'clip' && clip.owner === owner && clip.shot?.filmId === id)
  if (!clips.length && Object.keys(record.done).length < record.shots.length) return undefined
  return { film: record, clips }
}
