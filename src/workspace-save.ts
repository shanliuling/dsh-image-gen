/** Persist one generated image as a file under the session workspace. */
import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, realpath, rename, unlink, writeFile } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { StudioWorkspaceInfo } from './shared.js'
import { resolveDshHome } from './dsh-home.js'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'

/**
 * Media types that can be written to the workspace. SVG is a vector document
 * the attachment layer does not store, but the generated file is still an
 * image artifact worth saving next to the rasters.
 */
export type SavedMediaType = ImageAttachmentRef['mediaType'] | 'image/svg+xml'

/** File extension for each supported image media type. */
const EXTENSION: Record<SavedMediaType, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
}

/**
 * Build the deterministic file name for a generated image:
 * `image-<digest-prefix>.<ext>`. The digest prefix comes from the
 * attachment id or original GIF digest, so the same image bytes map to the
 * same file name regardless of when they were generated, and re-saving simply
 * overwrites the previous copy in place.
 * @param attachmentId - attachment id or original GIF content digest (`sha256:<hex>`).
 * @param mediaType - verified image media type.
 * @returns the file name (no directory).
 */
export function workspaceImageName(
  attachmentId: string,
  mediaType: SavedMediaType,
): string {
  const digest = attachmentId.startsWith('sha256:') ? attachmentId.slice('sha256:'.length) : attachmentId
  const prefix = digest.slice(0, 8).padEnd(8, '0')
  return `image-${prefix}.${EXTENSION[mediaType]}`
}

/**
 * Resolve the configured image folder inside the session workspace. The
 * folder may nest, but must stay inside the workspace: absolute paths and
 * parent-traversal segments are rejected for both separator styles.
 *
 * This lexical pass is necessary but not sufficient: `saveImageToWorkspace`
 * additionally verifies the on-disk resolution so symlinked folders cannot
 * escape the workspace.
 * @param workspaceRoot - the session workspace directory.
 * @param folder - configured subfolder; empty/blank means the workspace root.
 * @returns the absolute image directory.
 * @throws when the folder would escape the workspace root.
 */
export function workspaceImageDir(workspaceRoot: string, folder: string | undefined): string {
  const trimmed = (folder ?? '').trim()
  const root = resolve(workspaceRoot)
  // An absolute folder resolves to itself and is rejected by the containment check below.
  const dir = trimmed === '' ? root : resolve(root, trimmed)
  if (!containsPath(root, dir)) {
    throw new Error(`image workspace folder '${folder}' must stay inside the session workspace`)
  }
  return dir
}

/** True when `child` equals `parent` or lives underneath it (lexically). */
function containsPath(parent: string, child: string): boolean {
  const rel = relative(parent, child)
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))
}

/**
 * Real path of the closest existing ancestor of `dir` (inclusive). Walking up
 * lets us validate symlinked folder segments before creating anything under
 * them.
 */
async function nearestExistingRealPath(dir: string): Promise<string> {
  let probe = dir
  for (;;) {
    try {
      return await realpath(probe)
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') throw error
      const parent = dirname(probe)
      if (parent === probe) throw error // reached the filesystem root
      probe = parent
    }
  }
}

/** Reject a directory whose on-disk resolution lands outside the workspace. */
function assertInsideWorkspace(realRoot: string, candidate: string, folder: string | undefined): void {
  if (containsPath(realRoot, candidate)) return
  throw new Error(`image workspace folder '${folder ?? ''}' must stay inside the session workspace (${candidate} resolves outside ${realRoot})`)
}

/** Create an output directory after validating both its existing ancestor and final real path. */
export async function prepareWorkspaceImageDir(workspaceRoot: string, folder?: string): Promise<string> {
  const dir = workspaceImageDir(workspaceRoot, folder)
  const root = await realpath(resolve(workspaceRoot))
  assertInsideWorkspace(root, await nearestExistingRealPath(dir), folder)
  await mkdir(dir, { recursive: true })
  const actual = await realpath(dir)
  assertInsideWorkspace(root, actual, folder)
  return actual
}

/**
 * Write one generated image durably under the session workspace.
 *
 * Containment is enforced twice: lexically by `workspaceImageDir`, then
 * against real paths, so a configured folder (or any intermediate segment)
 * that is a symlink pointing outside the workspace is rejected before and
 * after anything is created.
 *
 * The bytes are written to a same-directory staging file and renamed onto the
 * target, so a crash never leaves a half-written image under its final name.
 * Re-saving identical bytes rewrites the same file (the name is content-
 * addressed), which keeps repeated generations idempotent. A cancellation is
 * honoured up to and including the final rename: an aborted save never
 * resolves successfully and never leaves the image behind under its final
 * name.
 * @param options - workspace root, configured folder, attachment identity, and image bytes.
 * @returns the absolute path of the written file.
 */
export async function saveImageToWorkspace(options: {
  workspaceRoot: string
  folder?: string | undefined
  attachmentId: string
  mediaType: SavedMediaType
  data: Uint8Array
  signal?: AbortSignal
}): Promise<string> {
  options.signal?.throwIfAborted()
  const dir = await prepareWorkspaceImageDir(options.workspaceRoot, options.folder)
  // DSH can assign the same still-frame attachment to different animations.
  // Both auto-save and manual export must identify the GIF by its original bytes.
  const contentId = options.mediaType === 'image/gif'
    ? createHash('sha256').update(options.data).digest('hex')
    : options.attachmentId
  const name = workspaceImageName(contentId, options.mediaType)
  const target = join(dir, name)
  const staging = join(dir, `.${name}.${process.pid}-${randomUUID()}.tmp`)
  try {
    await writeFile(staging, options.data, { flag: 'wx', signal: options.signal })
    options.signal?.throwIfAborted()
    await rename(staging, target)
  } catch (error) {
    await unlink(staging).catch(() => {})
    throw error
  }
  // Final gate: a cancellation landing during the last write/rename step must
  // not be reported as a successful save, and the already-renamed file is
  // removed so no orphan image outlives the cancelled call.
  try {
    options.signal?.throwIfAborted()
  } catch (error) {
    await unlink(target).catch(() => {})
    throw error
  }
  return join(workspaceImageDir(options.workspaceRoot, options.folder), name)
}

/** Regex pattern strictly matching generated image file names (e.g. image-01234567.png). */
const GENERATED_IMAGE_NAME_REGEX = /^image-[0-9a-f]{8,}\.(png|jpg|jpeg|webp|gif|svg)$/i

/** Runtime subset shared by the legacy and DSH 0.4 workspace services. */
interface WorkspaceRecord {
  path?: string
  defaultEnvironmentId?: string
  title?: string
  sessionIds?: readonly string[]
}

interface WorkspaceRegistry {
  list(): (WorkspaceRecord & { id: string })[]
  environments?: { mainDirectory(id: string): string }
}

interface WorkspaceContext {
  get?(name: 'workspaceRegistry'): unknown
}

function workspaceInfo(id: string, ws: WorkspaceRecord, directory: unknown): StudioWorkspaceInfo[] {
  if (typeof directory !== 'string') return []
  const path = directory.trim()
  if (!isAbsolute(path)) return []
  const title = typeof ws.title === 'string' && ws.title.trim() ? ws.title.trim() : basename(path)
  const sessionIds = Array.isArray(ws.sessionIds) ? ws.sessionIds.filter((value): value is string => typeof value === 'string') : []
  return [{ workspaceId: id, path, title, sessionIds }]
}

/** Prefer the live registry, including an empty list. File-only hosts use v2 paths or v3 main directories. */
export async function getDshWorkspacesFull(ctx?: WorkspaceContext): Promise<StudioWorkspaceInfo[]> {
  try {
    const registry = ctx?.get?.('workspaceRegistry') as WorkspaceRegistry | undefined
    if (registry?.list) {
      return registry.list().flatMap(ws => {
        try {
          const directory = ws.defaultEnvironmentId
            ? registry.environments?.mainDirectory(ws.defaultEnvironmentId)
            : ws.path
          return workspaceInfo(ws.id, ws, directory)
        } catch {
          // One unavailable environment should not hide the other workspaces.
          return []
        }
      })
    }
  } catch {
    // The registry can still be starting when the first Studio request arrives.
  }

  try {
    const content = await readFile(join(resolveDshHome(), 'storages', 'workspace.json'), 'utf8')
    const tables = JSON.parse(content)?.tables
    const workspaces: Record<string, WorkspaceRecord> = tables?.workspaces ?? {}
    return Object.entries(workspaces).flatMap(([id, ws]) => {
      if (!ws || typeof ws !== 'object') return []
      if (typeof ws.defaultEnvironmentId !== 'string') return workspaceInfo(id, ws, ws.path)
      const resources = tables.environments?.[ws.defaultEnvironmentId]?.resources
      // DSH treats only the first resource of the default environment as the main directory.
      const main = Array.isArray(resources) ? resources[0] : undefined
      return main?.kind === 'dir' ? workspaceInfo(id, ws, main.path) : []
    })
  } catch {
    return []
  }
}

export async function getDshWorkspaceRoots(ctx?: WorkspaceContext): Promise<string[]> {
  return (await getDshWorkspacesFull(ctx)).map(ws => ws.path)
}

/** A session belongs to one workspace even when several share a main directory. */
export function canvasWorkspaceId(workspaces: StudioWorkspaceInfo[], cwd?: string, sessionId?: string): string | undefined {
  const owner = sessionId && workspaces.find(ws => ws.sessionIds.includes(sessionId))
  if (owner) return owner.workspaceId
  if (!cwd) return undefined
  return workspaces.find(ws => relative(ws.path, cwd) === '')?.workspaceId
}

/**
 * Verify whether a candidate path lives within an allowed DSH workspace root.
 * Resolves symlinks via `realpath` to prevent symlink traversal attacks.
 * @returns the canonical realpath of the candidate root.
 * @throws when candidateRoot does not exist or falls outside the allowed roots.
 */
export async function assertWorkspaceAllowed(
  candidateRoot: string,
  allowedRoots: Iterable<string>,
): Promise<string> {
  const realCandidate = await realpath(resolve(candidateRoot))
  const rootsToCheck = new Set<string>()
  for (const r of allowedRoots) {
    if (typeof r === 'string' && r.trim()) {
      try {
        rootsToCheck.add(await realpath(resolve(r)))
      } catch {
        // ignore unresolvable workspace root
      }
    }
  }
  for (const allowed of rootsToCheck) {
    if (containsPath(allowed, realCandidate)) {
      return realCandidate
    }
  }
  throw new Error(`Directory '${candidateRoot}' is not within an allowed DSH workspace`)
}

/**
 * Safely delete a generated image file from workspace disk by its path.
 * Enforces strict safety gates:
 * 1. Base name must match generated image pattern (`image-<hex>.<ext>`) to avoid touching user files.
 * 2. Path must be a regular file and NOT a symbolic link.
 * 3. Real canonical path's basename must also match the pattern.
 * 4. Real canonical path must reside within an allowed workspace root (or process.cwd()).
 */
export async function deleteImageFromWorkspace(
  filePath: string,
  allowedWorkspaceRoots?: Iterable<string>,
): Promise<boolean> {
  const resolved = resolve(filePath)
  const base = resolved.split(/[/\\]/).pop() ?? ''
  if (!GENERATED_IMAGE_NAME_REGEX.test(base)) {
    return false
  }

  // Defend against symlink: must NOT be a symbolic link and must be a regular file
  try {
    const fileLstat = await lstat(resolved)
    if (fileLstat.isSymbolicLink() || !fileLstat.isFile()) {
      return false
    }
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return true // already gone
    }
    throw err
  }

  try {
    const realFile = await realpath(resolved)
    const realBase = realFile.split(/[/\\]/).pop() ?? ''
    if (!GENERATED_IMAGE_NAME_REGEX.test(realBase)) {
      return false
    }

    const rootsToCheck = new Set<string>()
    if (allowedWorkspaceRoots) {
      for (const r of allowedWorkspaceRoots) {
        if (typeof r === 'string' && r.trim()) rootsToCheck.add(resolve(r))
      }
    }
    rootsToCheck.add(resolve(process.cwd()))

    let withinAllowed = false
    for (const root of rootsToCheck) {
      try {
        const realRoot = await realpath(root)
        if (containsPath(realRoot, realFile)) {
          withinAllowed = true
          break
        }
      } catch {
        // ignore unresolvable workspace root
      }
    }
    if (!withinAllowed) {
      return false
    }

    await unlink(realFile)
    return true
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return true // already deleted
    }
    throw err
  }
}

/**
 * Safely find and delete a generated image file by its attachment ID within a single workspace root.
 * Strictly checks sha256:64hex format and avoids scanning unrelated workspaces.
 * Only used as fallback for historical images where savedTo was not persisted.
 */
export async function deleteImageByAttachmentIdFromWorkspace(
  attachmentId: string,
  options: {
    workspaceRoot?: string | undefined
    folder?: string | undefined
    allowedWorkspaceRoots?: Iterable<string> | undefined
  } = {},
): Promise<boolean> {
  const match = attachmentId.match(/^sha256:([0-9a-f]{64})$/i)
  if (!match || !match[1]) {
    return false
  }
  const prefix = match[1].slice(0, 8)

  const rootsToCheck = new Set<string>()
  if (options.workspaceRoot && options.workspaceRoot.trim()) {
    rootsToCheck.add(resolve(options.workspaceRoot.trim()))
  } else if (options.allowedWorkspaceRoots) {
    for (const r of options.allowedWorkspaceRoots) {
      if (typeof r === 'string' && r.trim()) rootsToCheck.add(resolve(r))
    }
  }
  rootsToCheck.add(resolve(process.cwd()))

  const candidateDirs = new Set<string>()
  if (options.folder && options.folder.trim()) {
    candidateDirs.add(options.folder.trim())
  }
  candidateDirs.add('dsh-image-gen')
  candidateDirs.add('image')
  candidateDirs.add('images')
  candidateDirs.add('')

  const candidateExtensions = ['png', 'jpg', 'jpeg', 'webp', 'gif']
  let deleted = false

  for (const root of rootsToCheck) {
    for (const dir of candidateDirs) {
      for (const ext of candidateExtensions) {
        const targetPath = join(root, dir, `image-${prefix}.${ext}`)
        try {
          const fileLstat = await lstat(targetPath)
          if (fileLstat.isFile() && !fileLstat.isSymbolicLink()) {
            const ok = await deleteImageFromWorkspace(targetPath, rootsToCheck)
            if (ok) deleted = true
          }
        } catch {
          // ignore not found
        }
      }
    }
  }

  return deleted
}
