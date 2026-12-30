/** Latest-DSH compatibility boundary for resolving conversation image references. */
import { readFile, realpath, stat } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import type {
  ImageAttachmentRef,
  ImageMediaType,
  StoredImageAttachment,
} from '@deepseek-ai/dsh-attachment'
import type { ContentBlock, Message } from '@deepseek-ai/dsh-llm'

/** Provider-neutral image bytes passed across the DSH/provider boundary. */
export interface ResolvedReferenceImage {
  data: Uint8Array
  mediaType: ImageMediaType
}

/** The small latest-DSH session surface this Bundle depends on. */
export interface ReferenceImageAgent {
  session: {
    deriveMessages(): readonly Message[]
    header?: { cwd?: string }
  }
}

/** The small latest-DSH attachment surface this Bundle depends on. */
export interface ReferenceImageStore {
  readImage(ref: ImageAttachmentRef, signal?: AbortSignal): Promise<StoredImageAttachment>
}

/**
 * Resolve and read the image to edit from the current effective conversation.
 *
 * This is the only module allowed to know how DSH sessions expose effective
 * messages or how nested model-facing content stores durable image refs.
 */
export async function resolveReferenceImage(input: {
  agent?: ReferenceImageAgent
  attachments: ReferenceImageStore
  sourceAttachmentId?: string
  sourcePath?: string
  maxBytes?: number
  signal: AbortSignal
}): Promise<ResolvedReferenceImage> {
  const images = await resolveReferenceImages(input)
  const image = images[images.length - 1]
  if (image === undefined) throw new Error('edit_image requires a reference image')
  return image
}

/**
 * Resolve one or more edit references while keeping every DSH-specific detail
 * behind this compatibility boundary. Explicit selectors preserve caller order;
 * without selectors, all images in the newest image-bearing message are used.
 */
export async function resolveReferenceImages(input: {
  agent?: ReferenceImageAgent
  attachments: ReferenceImageStore
  sourceAttachmentId?: string
  sourceAttachmentIds?: readonly string[]
  sourcePath?: string
  sourcePaths?: readonly string[]
  maxBytes?: number
  signal: AbortSignal
}): Promise<ResolvedReferenceImage[]> {
  const sourceAttachmentIds = mergeSelectors({
    single: input.sourceAttachmentId,
    multiple: input.sourceAttachmentIds,
    singleName: 'source_attachment_id',
    multipleName: 'source_attachment_ids',
    equal: attachmentIdsEqual,
  })
  const sourcePaths = mergeSelectors({
    single: input.sourcePath,
    multiple: input.sourcePaths,
    singleName: 'source_path',
    multipleName: 'source_paths',
    equal: (left, right) => left.trim() === right.trim(),
  })
  if (sourceAttachmentIds !== undefined && sourcePaths !== undefined) {
    throw new Error('edit_image accepts only one of source_attachment_id, source_attachment_ids, source_path, or source_paths')
  }

  if (sourcePaths !== undefined) {
    return Promise.all(sourcePaths.map(sourcePath => readWorkspaceReferenceImage({
      sourcePath,
      ...(input.agent?.session.header?.cwd === undefined ? {} : { workspaceRoot: input.agent.session.header.cwd }),
      ...(input.maxBytes === undefined ? {} : { maxBytes: input.maxBytes }),
      signal: input.signal,
    })))
  }

  if (input.agent === undefined) {
    throw new Error('edit_image requires an active DSH agent session to resolve a reference image')
  }

  const refs = findReferenceImages(input.agent.session.deriveMessages(), sourceAttachmentIds)
  if (refs.length === 0) {
    if (sourceAttachmentIds !== undefined) {
      throw new Error(`edit_image could not find image attachment ${sourceAttachmentIds[0]} in the current conversation`)
    }
    throw new Error('edit_image requires an image in the current conversation; upload or generate an image first')
  }
  if (sourceAttachmentIds !== undefined && refs.length !== sourceAttachmentIds.length) {
    const missing = sourceAttachmentIds.find(id => !refs.some(ref => attachmentIdsEqual(String(ref.attachmentId), id)))
    throw new Error(`edit_image could not find image attachment ${missing ?? 'unknown'} in the current conversation`)
  }

  return Promise.all(refs.map(async ref => {
    const stored = await input.attachments.readImage(ref, input.signal)
    if (input.maxBytes !== undefined && stored.data.byteLength > input.maxBytes) {
      throw new Error(`edit_image source image is too large (${stored.data.byteLength} bytes; maximum ${input.maxBytes})`)
    }
    return { data: stored.data, mediaType: stored.ref.mediaType }
  }))
}

const missingChatImage = 'Invalid video reference image or ambiguous attachment in this chat. Ask the user to select the picture in chat. Do not inspect files or run commands.'

/** Resolve only from this session. Never repair contradictory metadata or accept a path. */
export function conversationImage(messages: readonly Message[], value: unknown): ImageAttachmentRef {
  const input = record(value)
  if (!input || typeof input.attachmentId !== 'string' || !input.attachmentId.trim()) throw new Error(missingChatImage)
  const id = input.attachmentId
  const matches = messages.flatMap(m => collectInBlocks(m.content)).filter(ref => attachmentIdsEqual(ref.attachmentId, id))
  let ref: ImageAttachmentRef | undefined
  for (const match of matches) {
    const copy = parseImageAttachmentRef(match)
    if (!copy) throw new Error(missingChatImage)
    if (ref) {
      const a = ref.originalDimensions, b = copy.originalDimensions
      if (copy.width !== ref.width || copy.height !== ref.height || copy.mediaType !== ref.mediaType ||
        copy.bytes !== ref.bytes || (copy.name !== undefined && ref.name !== undefined && copy.name !== ref.name) ||
        (a && b && (a.width !== b.width || a.height !== b.height))) throw new Error(missingChatImage)
    }
    // Parsing omits absent optional fields. Keep the first trusted id for equivalent aliases.
    ref = { ...copy, ...ref }
  }
  if (!ref) throw new Error(missingChatImage)
  for (const [key, field] of Object.entries(input)) {
    if (key === 'attachmentId') continue
    if (key === 'originalDimensions') {
      const size = parseDimensions(field)
      if (!size || size.width !== ref.originalDimensions?.width || size.height !== ref.originalDimensions.height) throw new Error(missingChatImage)
    } else if (!['width', 'height', 'bytes', 'mediaType', 'name'].includes(key) || field !== ref[key as keyof ImageAttachmentRef]) {
      throw new Error(missingChatImage)
    }
  }
  return ref
}

/** Index only images visible in the active conversation. Repeated references keep their original slot. */
export function conversationFrame(messages: readonly Message[], index: number): ImageAttachmentRef {
  const images = new Map<string, ImageAttachmentRef>()
  for (const message of messages) {
    for (const ref of collectInBlocks(message.content)) {
      const key = sha256Digest(ref.attachmentId) ?? ref.attachmentId
      if (!images.has(key)) images.set(key, ref)
    }
  }
  const frame = [...images.values()][index === -1 ? images.size - 1 : index - 1]
  if (Number.isInteger(index) && frame) return conversationImage(messages, { attachmentId: frame.attachmentId })
  throw new Error('Conversation image not found. Ask the user to select or attach the picture in chat. Do not inspect files or run commands. No video was submitted.')
}

/** Find images in caller order, or every image in the newest image-bearing message. */
export function findReferenceImages(
  messages: readonly Message[],
  sourceAttachmentIds?: readonly string[],
): ImageAttachmentRef[] {
  if (sourceAttachmentIds !== undefined) {
    return sourceAttachmentIds.flatMap(id => {
      const ref = findReferenceImage(messages, id)
      return ref === undefined ? [] : [ref]
    })
  }

  const latestHumanMessage = [...messages].reverse().find(message => message.source?.kind === 'user')
  if (latestHumanMessage !== undefined) {
    const refs = collectInBlocks(latestHumanMessage.content)
    if (refs.length > 0) return refs
  }

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const refs = collectInBlocks(messages[index]?.content ?? [])
    if (refs.length > 0) return refs
  }
  return []
}

/**
 * Read an explicitly named workspace image without exposing filesystem or DSH
 * details to provider adapters. Both lexical and real-path containment are
 * enforced so absolute paths, parent traversal, and symlink escapes fail.
 */
async function readWorkspaceReferenceImage(input: {
  sourcePath: string
  workspaceRoot?: string
  maxBytes?: number
  signal: AbortSignal
}): Promise<ResolvedReferenceImage> {
  const requested = input.sourcePath.trim()
  if (requested.length === 0) throw new Error('edit_image source_path must not be empty')
  if (input.workspaceRoot === undefined) {
    throw new Error('edit_image source_path requires an active DSH session workspace')
  }

  const root = resolve(input.workspaceRoot)
  const candidate = isAbsolute(requested) ? resolve(requested) : resolve(root, requested)
  if (!containsPath(root, candidate)) {
    throw new Error('edit_image source_path must stay inside the session workspace: ' + requested)
  }

  let realRoot: string
  let realCandidate: string
  try {
    [realRoot, realCandidate] = await Promise.all([realpath(root), realpath(candidate)])
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error('edit_image could not find workspace image: ' + requested)
    }
    throw error
  }
  if (!containsPath(realRoot, realCandidate)) {
    throw new Error('edit_image source_path resolves outside the session workspace: ' + requested)
  }

  const file = await stat(realCandidate)
  if (!file.isFile()) throw new Error('edit_image source_path is not a file: ' + requested)
  if (input.maxBytes !== undefined && file.size > input.maxBytes) {
    throw new Error('edit_image source image is too large (' + file.size + ' bytes; maximum ' + input.maxBytes + ')')
  }

  const data = await readFile(realCandidate, { signal: input.signal })
  const mediaType = detectImageMediaType(data)
  if (mediaType === undefined) {
    throw new Error('edit_image source_path is not a supported PNG, JPEG, WebP, or GIF image: ' + requested)
  }
  return { data: new Uint8Array(data), mediaType }
}

/** Find the newest matching image in the effective, replacement-aware history. */
export function findReferenceImage(
  messages: readonly Message[],
  sourceAttachmentId?: string,
): ImageAttachmentRef | undefined {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const found = findInBlocks(messages[index]?.content ?? [], sourceAttachmentId)
    if (found !== undefined) return found
  }
  return undefined
}

/** Validate an untrusted serialized image reference at an HTTP/UI boundary. */
export function parseImageAttachmentRef(value: unknown): ImageAttachmentRef | undefined {
  const ref = record(value)
  if (ref === undefined) return undefined
  if (typeof ref.attachmentId !== 'string' || !imageMediaType(ref.mediaType)) return undefined
  if (!nonNegativeInteger(ref.bytes) || !positiveInteger(ref.width) || !positiveInteger(ref.height)) return undefined
  if (ref.name !== undefined && typeof ref.name !== 'string') return undefined

  const originalDimensions = ref.originalDimensions === undefined
    ? undefined
    : parseDimensions(ref.originalDimensions)
  if (ref.originalDimensions !== undefined && originalDimensions === undefined) return undefined

  return {
    attachmentId: ref.attachmentId as ImageAttachmentRef['attachmentId'],
    mediaType: ref.mediaType,
    bytes: ref.bytes,
    width: ref.width,
    height: ref.height,
    ...(typeof ref.name === 'string' ? { name: ref.name } : {}),
    ...(originalDimensions === undefined ? {} : { originalDimensions }),
  }
}

/**
 * Newest matching image in one message's blocks. Tool results arrive in two
 * shapes: 0.1.7 promotes them to first-class `role: 'tool'` messages (walked
 * by the message-level callers below), while <=0.1.6 nests them as blocks with
 * a `content` array inside a message. The 0.1.7 `ContentBlock` union declares
 * no nested `content`, so recurse only when a block actually carries one.
 */
function findInBlocks(
  blocks: readonly ContentBlock[],
  sourceAttachmentId?: string,
): ImageAttachmentRef | undefined {
  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    const block = blocks[index]
    if (block === undefined) continue
    if (block.type === 'image') {
      if (sourceAttachmentId === undefined || attachmentIdsEqual(String(block.attachment.attachmentId), sourceAttachmentId)) {
        return block.attachment
      }
      continue
    }
    const nested = (block as { content?: unknown }).content
    if (Array.isArray(nested)) {
      const found = findInBlocks(nested as ContentBlock[], sourceAttachmentId)
      if (found !== undefined) return found
    }
  }
  return undefined
}

function parseDimensions(value: unknown): { width: number; height: number } | undefined {
  const dimensions = record(value)
  if (dimensions === undefined || !positiveInteger(dimensions.width) || !positiveInteger(dimensions.height)) return undefined
  return { width: dimensions.width, height: dimensions.height }
}

function imageMediaType(value: unknown): value is ImageMediaType {
  return value === 'image/png' || value === 'image/jpeg' || value === 'image/webp' || value === 'image/gif'
}

function collectInBlocks(blocks: readonly ContentBlock[]): ImageAttachmentRef[] {
  const refs: ImageAttachmentRef[] = []
  for (const block of blocks) {
    if (block.type === 'image') refs.push(block.attachment)
    // Legacy hosts nest tool results as blocks carrying a `content` array.
    const nested = (block as { content?: unknown }).content
    if (Array.isArray(nested)) refs.push(...collectInBlocks(nested as ContentBlock[]))
  }
  return refs
}

function attachmentIdsEqual(actual: string, requested: string): boolean {
  if (actual === requested) return true
  const actualDigest = sha256Digest(actual)
  const requestedDigest = sha256Digest(requested)
  return actualDigest !== undefined && actualDigest === requestedDigest
}

function sha256Digest(value: string): string | undefined {
  const match = /^(?:sha256:)?([0-9a-f]{64})$/i.exec(value.trim())
  return match?.[1]?.toLowerCase()
}

function mergeSelectors(input: {
  single: string | undefined
  multiple: readonly string[] | undefined
  singleName: string
  multipleName: string
  equal: (left: string, right: string) => boolean
}): readonly string[] | undefined {
  if (input.multiple === undefined) {
    return input.single === undefined ? undefined : [input.single]
  }
  if (input.multiple.length === 0) {
    if (input.single !== undefined) return [input.single]
    throw new Error(`edit_image ${input.multipleName} must not be empty`)
  }
  const single = input.single
  if (single !== undefined && !input.multiple.some(value => input.equal(single, value))) {
    throw new Error(`edit_image ${input.singleName} must also appear in ${input.multipleName} when both are provided`)
  }
  return input.multiple
}

export function detectImageMediaType(data: Uint8Array): ImageMediaType | undefined {
  if (startsWith(data, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  if (startsWith(data, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (ascii(data, 0, 6) === 'GIF87a' || ascii(data, 0, 6) === 'GIF89a') return 'image/gif'
  if (ascii(data, 0, 4) === 'RIFF' && ascii(data, 8, 4) === 'WEBP') return 'image/webp'
  return undefined
}

function startsWith(data: Uint8Array, signature: readonly number[]): boolean {
  return signature.every((byte, index) => data[index] === byte)
}

function ascii(data: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...data.subarray(offset, offset + length))
}

function containsPath(parent: string, child: string): boolean {
  const rel = relative(parent, child)
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel))
}

function positiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

function nonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}
