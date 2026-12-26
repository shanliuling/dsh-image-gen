/**
 * Pure declarative storyboard compiler converting an Agent-authored storyboard
 * plan into ordered, draft-only `CanvasMutationOp[]` commands.
 *
 * Zero billing side effects by construction: emitted operations only create
 * draft character/style cards, draft keyframe image placeholders, draft video
 * shot placeholders (`status: 'idle'` enforced client-side), semantic workflow
 * edges, and topological auto-layout.
 */
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import {
  CANVAS_MAX_MUTATION_PROMPT_CHARS,
  CANVAS_MAX_NODE_ID_CHARS,
  CANVAS_SECTION_COLORS,
  type CanvasMutationOp,
  type CanvasSectionColor,
} from './shared.js'

export const STORYBOARD_MAX_CHARACTERS = 8
export const STORYBOARD_MAX_SHOTS = 12
export const SUPPORTED_STORYBOARD_RATIOS = ['16:9', '9:16', '1:1', '4:3', '3:4'] as const
export type StoryboardRatio = typeof SUPPORTED_STORYBOARD_RATIOS[number]

const REF_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/
const MAX_TITLE_CHARS = 120
const DEFAULT_VIDEO_SECONDS = '5'
const MAX_VIDEO_SECONDS = 30

export interface StoryboardCharacterInput {
  ref_id: string
  title: string
  prompt: string
  source_attachment_id?: string | undefined
}

export interface StoryboardShotInput {
  ref_id: string
  title: string
  image_prompt?: string | undefined
  existing_image_node_id?: string | undefined
  end_image_prompt?: string | undefined
  video_prompt?: string | undefined
  seconds?: string | number | undefined
  ratio?: string | undefined
  character_refs?: readonly string[] | undefined
  reference_shot_refs?: readonly string[] | undefined
  include_video?: boolean | undefined
}

export interface StoryboardPlanInput {
  title?: string | undefined
  ratio?: string | undefined
  auto_layout?: boolean | undefined
  /** Wrap all newly created storyboard nodes in a dedicated workspace section (default true). */
  wrap_in_section?: boolean | undefined
  section_color?: CanvasSectionColor | undefined
  characters?: readonly StoryboardCharacterInput[] | undefined
  shots: readonly StoryboardShotInput[]
}

export interface StoryboardRefNodeMap {
  promptNodeId?: string
  firstImageNodeId?: string
  endImageNodeId?: string
  videoNodeId?: string
}

export interface CompiledStoryboardResult {
  ops: CanvasMutationOp[]
  sectionNodeId?: string
  nodeIdsByRef: Record<string, StoryboardRefNodeMap>
  createdNodeCount: number
  createdEdgeCount: number
  summary: string
}

export interface CompileStoryboardOptions {
  resolveAttachment?: (attachmentId: string) => ImageAttachmentRef | undefined
  idPrefix?: string
}

function sanitizeTag(raw: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 16)
  return cleaned.length > 0 ? cleaned : Date.now().toString(36)
}

function normalizePrompt(value: string | undefined, label: string): string | undefined {
  if (value === undefined) return undefined
  const trimmed = value.trim()
  if (trimmed.length === 0) return undefined
  if (trimmed.length > CANVAS_MAX_MUTATION_PROMPT_CHARS) {
    throw new Error(`${label} exceeds ${CANVAS_MAX_MUTATION_PROMPT_CHARS} characters`)
  }
  return trimmed
}

function normalizeTitle(value: string, label: string): string {
  const trimmed = value.trim()
  if (trimmed.length === 0) throw new Error(`${label} cannot be empty`)
  return trimmed.slice(0, MAX_TITLE_CHARS)
}

function normalizeRatio(value: string | undefined, fallback: StoryboardRatio): StoryboardRatio {
  if (value === undefined || value.trim().length === 0) return fallback
  const trimmed = value.trim()
  if (!(SUPPORTED_STORYBOARD_RATIOS as readonly string[]).includes(trimmed)) {
    throw new Error(`Unsupported aspect ratio "${trimmed}". Supported ratios: ${SUPPORTED_STORYBOARD_RATIOS.join(', ')}`)
  }
  return trimmed as StoryboardRatio
}

function normalizeSeconds(value: string | number | undefined): string {
  if (value === undefined) return DEFAULT_VIDEO_SECONDS
  const numeric = typeof value === 'number' ? value : Number(String(value).trim())
  if (!Number.isFinite(numeric) || numeric < 1 || numeric > MAX_VIDEO_SECONDS) {
    throw new Error(`Invalid video duration "${String(value)}". Expected 1-${MAX_VIDEO_SECONDS} seconds.`)
  }
  return String(Math.round(numeric))
}

function assertValidRefId(refId: string, label: string, seen: Set<string>): string {
  const trimmed = typeof refId === 'string' ? refId.trim() : ''
  if (!REF_ID_PATTERN.test(trimmed)) {
    throw new Error(`Invalid ${label} ref_id "${String(refId)}". Use 1-48 letters, digits, "-" or "_".`)
  }
  if (seen.has(trimmed)) {
    throw new Error(`Duplicate ref_id "${trimmed}" in storyboard.`)
  }
  seen.add(trimmed)
  return trimmed
}

function assertNoReferenceCycles(shots: readonly StoryboardShotInput[]): void {
  const deps = new Map<string, readonly string[]>()
  for (const shot of shots) {
    deps.set(shot.ref_id.trim(), (shot.reference_shot_refs ?? []).map(r => r.trim()).filter(Boolean))
  }
  const state = new Map<string, 'visiting' | 'done'>()
  const visit = (id: string): void => {
    const current = state.get(id)
    if (current === 'done') return
    if (current === 'visiting') {
      throw new Error(`Cycle detected in reference_shot_refs involving shot "${id}".`)
    }
    state.set(id, 'visiting')
    for (const dep of deps.get(id) ?? []) visit(dep)
    state.set(id, 'done')
  }
  for (const id of deps.keys()) visit(id)
}

function nodeIdFor(kind: 'style' | 'img' | 'end' | 'vid', tag: string, index: number): string {
  return `agent-${kind}-${tag}-${index + 1}`.slice(0, CANVAS_MAX_NODE_ID_CHARS)
}

/**
 * Validate and compile a declarative storyboard into pure graph mutations.
 * Throws a clear Error on any invalid ref, cycle, count limit, or missing
 * `source_attachment_id`.
 */
export function compileStoryboardToMutations(
  input: StoryboardPlanInput,
  options: CompileStoryboardOptions = {},
): CompiledStoryboardResult {
  if (!Array.isArray(input.shots) || input.shots.length === 0) {
    throw new Error('Storyboard requires at least 1 shot.')
  }
  if (input.shots.length > STORYBOARD_MAX_SHOTS) {
    throw new Error(`Storyboard supports at most ${STORYBOARD_MAX_SHOTS} shots (got ${input.shots.length}).`)
  }
  const characters = input.characters ?? []
  if (characters.length > STORYBOARD_MAX_CHARACTERS) {
    throw new Error(`Storyboard supports at most ${STORYBOARD_MAX_CHARACTERS} characters/style cards (got ${characters.length}).`)
  }

  const globalRatio = normalizeRatio(input.ratio, '16:9')
  const tag = sanitizeTag(options.idPrefix ?? `${Date.now().toString(36).slice(-5)}${Math.random().toString(36).slice(2, 5)}`)
  const seenRefs = new Set<string>()
  const characterNodeIds = new Map<string, string>()
  const shotFirstFrameIds = new Map<string, string>()
  const nodeIdsByRef: Record<string, StoryboardRefNodeMap> = {}
  const ops: CanvasMutationOp[] = []
  const focusIds: string[] = []
  let createdNodeCount = 0
  let createdEdgeCount = 0

  const wrapInSection = input.wrap_in_section !== false
  const sectionColor = input.section_color !== undefined && (CANVAS_SECTION_COLORS as readonly string[]).includes(input.section_color)
    ? input.section_color
    : undefined
  const label = input.title?.trim()
  let sectionNodeId: string | undefined
  if (wrapInSection) {
    sectionNodeId = `agent-sec-${tag}`.slice(0, CANVAS_MAX_NODE_ID_CHARS)
    focusIds.push(sectionNodeId)
    createdNodeCount += 1
    ops.push({
      op: 'add_node',
      id: sectionNodeId,
      nodeType: 'section',
      title: label && label.length > 0 ? label.slice(0, MAX_TITLE_CHARS) : 'AI 分镜工作区',
      ...(sectionColor === undefined ? {} : { color: sectionColor }),
    })
  }

  // 1. Character / Style cards
  for (const [idx, char] of characters.entries()) {
    const refId = assertValidRefId(char.ref_id, 'character', seenRefs)
    const title = normalizeTitle(char.title, `character "${refId}" title`)
    const prompt = normalizePrompt(char.prompt, `character "${refId}" prompt`) ?? ''
    const attachmentId = char.source_attachment_id?.trim()
    let attachment: ImageAttachmentRef | undefined
    if (attachmentId !== undefined && attachmentId.length > 0) {
      attachment = options.resolveAttachment?.(attachmentId)
      if (attachment === undefined) {
        throw new Error(`Character "${refId}" source_attachment_id "${attachmentId}" was not found in the conversation or canvas.`)
      }
    }
    const id = nodeIdFor('style', tag, idx)
    characterNodeIds.set(refId, id)
    nodeIdsByRef[refId] = { promptNodeId: id }
    focusIds.push(id)
    createdNodeCount += 1
    ops.push({
      op: 'add_node',
      id,
      nodeType: 'prompt',
      title,
      prompt,
      ...(sectionNodeId === undefined ? {} : { sectionId: sectionNodeId }),
      ...(attachment === undefined ? {} : { attachment }),
    })
  }

  // 2. Validate shot refs first so forward/backward shot references stay clean.
  const shotRefSet = new Set<string>()
  for (const shot of input.shots) {
    const refId = assertValidRefId(shot.ref_id, 'shot', seenRefs)
    shotRefSet.add(refId)
  }
  for (const shot of input.shots) {
    const refId = shot.ref_id.trim()
    for (const charRef of shot.character_refs ?? []) {
      const trimmed = charRef.trim()
      if (trimmed.length === 0) continue
      if (!characterNodeIds.has(trimmed)) {
        throw new Error(`Shot "${refId}" references unknown character_ref "${trimmed}".`)
      }
    }
    for (const shotRef of shot.reference_shot_refs ?? []) {
      const trimmed = shotRef.trim()
      if (trimmed.length === 0) continue
      if (trimmed === refId) {
        throw new Error(`Shot "${refId}" cannot reference itself in reference_shot_refs.`)
      }
      if (!shotRefSet.has(trimmed)) {
        throw new Error(`Shot "${refId}" references unknown reference_shot_ref "${trimmed}".`)
      }
    }
  }
  assertNoReferenceCycles(input.shots)

  // 3. Emit shot image/video draft nodes first so all IDs exist before connecting.
  const shotMeta: Array<{
    shot: StoryboardShotInput
    refId: string
    firstImageId?: string
    firstImageCreated: boolean
    endImageId?: string
    videoId?: string
  }> = []

  for (const [idx, shot] of input.shots.entries()) {
    const refId = shot.ref_id.trim()
    const title = normalizeTitle(shot.title, `shot "${refId}" title`)
    const ratio = normalizeRatio(shot.ratio, globalRatio)
    const imagePrompt = normalizePrompt(shot.image_prompt, `shot "${refId}" image_prompt`)
    const endImagePrompt = normalizePrompt(shot.end_image_prompt, `shot "${refId}" end_image_prompt`)
    const videoPrompt = normalizePrompt(shot.video_prompt, `shot "${refId}" video_prompt`)
    const seconds = normalizeSeconds(shot.seconds)
    const existingImgId = shot.existing_image_node_id?.trim()
    const includeVideo = shot.include_video !== false
    const refEntry: StoryboardRefNodeMap = {}

    let firstImageId: string | undefined
    let firstImageCreated = false
    if (existingImgId !== undefined && existingImgId.length > 0) {
      if (existingImgId.length > CANVAS_MAX_NODE_ID_CHARS) {
        throw new Error(`Shot "${refId}" existing_image_node_id is too long.`)
      }
      firstImageId = existingImgId
      refEntry.firstImageNodeId = existingImgId
      focusIds.push(existingImgId)
    } else if (imagePrompt !== undefined || includeVideo || endImagePrompt !== undefined) {
      firstImageId = nodeIdFor('img', tag, idx)
      firstImageCreated = true
      refEntry.firstImageNodeId = firstImageId
      focusIds.push(firstImageId)
      createdNodeCount += 1
      ops.push({
        op: 'add_node',
        id: firstImageId,
        nodeType: 'image',
        title: `${title} · 首帧`,
        ...(imagePrompt === undefined ? {} : { prompt: imagePrompt }),
        ratio,
        ...(sectionNodeId === undefined ? {} : { sectionId: sectionNodeId }),
      })
    }

    if (firstImageId !== undefined) {
      shotFirstFrameIds.set(refId, firstImageId)
    }

    let endImageId: string | undefined
    if (endImagePrompt !== undefined) {
      endImageId = nodeIdFor('end', tag, idx)
      refEntry.endImageNodeId = endImageId
      focusIds.push(endImageId)
      createdNodeCount += 1
      ops.push({
        op: 'add_node',
        id: endImageId,
        nodeType: 'image',
        title: `${title} · 尾帧`,
        prompt: endImagePrompt,
        ratio,
        ...(sectionNodeId === undefined ? {} : { sectionId: sectionNodeId }),
      })
    }

    let videoId: string | undefined
    if (includeVideo) {
      videoId = nodeIdFor('vid', tag, idx)
      refEntry.videoNodeId = videoId
      focusIds.push(videoId)
      createdNodeCount += 1
      ops.push({
        op: 'add_node',
        id: videoId,
        nodeType: 'video',
        title,
        ...(videoPrompt === undefined ? {} : { prompt: videoPrompt }),
        ratio,
        seconds,
        ...(sectionNodeId === undefined ? {} : { sectionId: sectionNodeId }),
      })
    }

    nodeIdsByRef[refId] = refEntry
    shotMeta.push({
      shot,
      refId,
      ...(firstImageId === undefined ? {} : { firstImageId }),
      firstImageCreated,
      ...(endImageId === undefined ? {} : { endImageId }),
      ...(videoId === undefined ? {} : { videoId }),
    })
  }

  // 4. Emit semantic workflow edges.
  const emittedEdgePairs = new Set<string>()
  const addEdge = (sourceId: string, targetId: string, role: 'first' | 'last' | 'reference' | 'style'): void => {
    const key = `${sourceId}->${targetId}`
    if (sourceId === targetId || emittedEdgePairs.has(key)) return
    emittedEdgePairs.add(key)
    createdEdgeCount += 1
    ops.push({ op: 'connect', sourceId, targetId, role })
  }

  for (const meta of shotMeta) {
    // Connect character/style cards to BOTH created keyframe images and video
    // nodes because `resolveUpstreamInputs` reads direct incoming edges.
    for (const charRef of meta.shot.character_refs ?? []) {
      const charNodeId = characterNodeIds.get(charRef.trim())
      if (charNodeId === undefined) continue
      if (meta.firstImageId !== undefined && meta.firstImageCreated) {
        addEdge(charNodeId, meta.firstImageId, 'style')
      }
      if (meta.endImageId !== undefined) {
        addEdge(charNodeId, meta.endImageId, 'style')
      }
      if (meta.videoId !== undefined) {
        addEdge(charNodeId, meta.videoId, 'style')
      }
    }

    // Visual continuity links between shot keyframes.
    for (const refShot of meta.shot.reference_shot_refs ?? []) {
      const srcImgId = shotFirstFrameIds.get(refShot.trim())
      if (srcImgId !== undefined && meta.firstImageId !== undefined && meta.firstImageCreated) {
        addEdge(srcImgId, meta.firstImageId, 'reference')
      }
    }

    // Bind first/last keyframes into the video node.
    if (meta.videoId !== undefined) {
      if (meta.firstImageId !== undefined) {
        addEdge(meta.firstImageId, meta.videoId, 'first')
      }
      if (meta.endImageId !== undefined) {
        addEdge(meta.endImageId, meta.videoId, 'last')
      }
    }
  }

  if (input.auto_layout !== false) {
    ops.push({ op: 'auto_layout' })
  }
  if (focusIds.length > 0) {
    ops.push({ op: 'focus_nodes', nodeIds: focusIds })
  }

  const summary = label && label.length > 0
    ? `Laid out storyboard "${label}" (${characters.length} style card${characters.length === 1 ? '' : 's'}, ${input.shots.length} shot${input.shots.length === 1 ? '' : 's'})`
    : `Laid out storyboard (${characters.length} style card${characters.length === 1 ? '' : 's'}, ${input.shots.length} shot${input.shots.length === 1 ? '' : 's'})`

  return {
    ops,
    ...(sectionNodeId === undefined ? {} : { sectionNodeId }),
    nodeIdsByRef,
    createdNodeCount,
    createdEdgeCount,
    summary,
  }
}
