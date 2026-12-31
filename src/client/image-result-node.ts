/** Modern DSH conversation node that keeps image artifacts outside Tool process folding. */
import type { ImageAttachmentRef, ImageMediaType } from '@deepseek-ai/dsh-attachment'
import { FALLBACK_IMAGE_TOOL, VAULT_KEY_PATTERN } from '../shared.js'

export const IMAGE_RESULT_NODE_KIND = 'dsh-image-result'

export interface ImageResultPresentation {
  /** Time of the original tool result, even when an old chat is replayed. */
  readonly createdAt?: number
  /**
   * The stored raster attachment. Absent for an SVG result, which the
   * attachment layer cannot store and which travels as `svg` markup instead.
   */
  readonly attachment?: ImageAttachmentRef
  /** SVG markup for a vector result; the card renders it from a data URL. */
  readonly svg?: string
  readonly prompt: string
  readonly provider: string
  readonly channel?: string
  readonly model: string
  readonly output: string
  readonly savedTo?: string
  /** Workflow seed reported by the ComfyUI provider, when available. */
  readonly seed?: number
  /** Attachment ids of the edit sources when this image came from edit_image; used to rebuild canvas edit chains. */
  readonly sourceAttachmentIds?: readonly string[]
  /** Raw bytes in the vault when the attachment is a normalized copy; today only an animated GIF. */
  readonly original?: { readonly key: string; readonly bytes: number; readonly mediaType: ImageMediaType }
}

/** A result the attachment layer stored; the raster card renders and reuses it. */
export type RasterImageResult = ImageResultPresentation & { readonly attachment: ImageAttachmentRef }

/** True for a stored raster result, narrowing away the SVG-only shape. */
export function isRasterResult(result: ImageResultPresentation): result is RasterImageResult {
  return result.attachment !== undefined
}

export interface BatchFailure { index: number; prompt: string }

/** Accept only complete, unambiguous positions from an ordered batch. */
export function batchFailures(meta: unknown): BatchFailure[] {
  const batch = record(meta)
  if (batch?.kind !== 'dsh-image-gen-batch' || !Array.isArray(batch.images) || !Array.isArray(batch.failures)) return []
  const total = batch.images.length + batch.failures.length
  if (total > 10 || batch.images.some(item => !imageResultFromMeta(item))) return []
  const items: BatchFailure[] = []
  for (const item of batch.failures) {
    const f = record(item)
    if (typeof f?.index !== 'number' || !Number.isInteger(f.index) || f.index < 0 || f.index >= total
      || items.some(prev => prev.index === f.index) || typeof f.prompt !== 'string' || !f.prompt.trim()) return []
    items.push({ index: f.index, prompt: f.prompt })
  }
  return items.sort((a, b) => a.index - b.index)
}

function failuresForEvent(event: EventLike, images: readonly ImageResultPresentation[]): BatchFailure[] {
  if (event.type === 'tool/result') return batchFailures(event.data.meta)
  if (event.type !== 'tool/ptc-dispatch' || event.data.name !== 'generate_images') return []
  // PTC drops metadata. Infer gaps only when each successful prompt has one exact match.
  const prompts = record(event.data.arguments)?.prompts
  if (!Array.isArray(prompts) || prompts.length > 10 || prompts.length <= images.length
    || prompts.some(p => typeof p !== 'string' || !p.trim()) || new Set(prompts).size !== prompts.length) return []
  let next = 0
  const failures: BatchFailure[] = []
  prompts.forEach((prompt, index) => {
    if (images[next]?.prompt === prompt) next++
    else failures.push({ index, prompt })
  })
  return next === images.length ? failures : []
}

interface ImageResultState {
  readonly failures: readonly BatchFailure[]
  /** Owning conversation turn; PTC (run_code) sub-call results carry no turn. */
  readonly turn?: number
  readonly results: readonly (ImageResultPresentation & { readonly seq: number })[]
}

interface EventLike {
  readonly time?: number
  readonly type: string
  readonly seq: number
  readonly data: Record<string, unknown>
}

interface MatchLike {
  readonly event: EventLike
  readonly location: unknown
}

interface ContextLike<State> {
  readonly key: string
  readonly id: string
  readonly matches: readonly MatchLike[]
  readonly start?: MatchLike
  readonly state?: State
}

export interface ConversationNodeDefinitionLike<State> {
  readonly kind: string
  readonly target: 'chat'
  match(event: EventLike): { id: string; role: 'start' | 'update' } | null
  start(context: ContextLike<State>, match: MatchLike, reader: unknown): State
  update(context: ContextLike<State> & { readonly state: State }, match: MatchLike): State
  buildViewNode(context: ContextLike<State>): Record<string, unknown> | null
}

function timedResult(result: ImageResultPresentation, { time, seq }: EventLike) {
  return { ...result, seq, ...(time && time > 0 && Number.isFinite(time) ? { createdAt: time } : {}) }
}

/** Default definition for successful images produced in one conversation turn. */
export const imageResultDefinition: ConversationNodeDefinitionLike<ImageResultState> =
  createImageResultDefinition()

/** Group image results from one turn so repeated single-image calls still form one collection. */
export function createImageResultDefinition(): ConversationNodeDefinitionLike<ImageResultState> {
  return {
    kind: IMAGE_RESULT_NODE_KIND,
    target: 'chat',
    match: (event) => {
      if (imageResultsForEvent(event).length === 0) return null
      const turn = eventTurn(event)
      let id = `result:${event.seq}`
      if (event.type === 'tool/ptc-dispatch') {
        const { rootCallId, parentCallId, subCallId } = event.data
        if (typeof subCallId !== 'string' || !subCallId.trim()) return null
        // Turn-less run_code events share a root, even for nested sub-calls.
        // Old logs may provide only a parent or a single dispatch identity.
        if (typeof rootCallId === 'string' && rootCallId.trim()) id = `ptc:root:${rootCallId}`
        else if (typeof parentCallId === 'string' && parentCallId.trim()) id = `ptc:parent:${parentCallId}`
        else id = `ptc:${subCallId}`
      }
      return { id: turn === undefined ? id : `turn:${turn}`, role: 'start' }
    },
    start: (_context, match) => {
      const results = imageResultsForEvent(match.event)
      const turn = eventTurn(match.event)
      if (results.length === 0) {
        throw new Error('dsh-image-result start requires an image Tool result')
      }
      return { ...(turn === undefined ? {} : { turn }), results: results.map(result => timedResult(result, match.event)),
        failures: failuresForEvent(match.event, results) }
    },
    update: (context, match) => {
      const results = imageResultsForEvent(match.event)
      const failures = failuresForEvent(match.event, results)
      if (failures.length && !context.state.results.some(r => r.seq === match.event.seq)) {
        const previous = context.state.failures ?? []
        const offset = context.state.results.length + previous.length
        return { ...context.state, results: [...context.state.results, ...results.map(r => timedResult(r, match.event))],
          failures: [...previous, ...failures.map(f => ({ ...f, index: f.index + offset }))] }
      }
      return results.reduce(
        (state, result) => appendResult(state, result, match.event), context.state,
      )
    },
    buildViewNode: (context) => {
      const state = context.state
      const first = state?.results[0]
      if (state === undefined || first === undefined) return null
      return {
        key: context.key,
        kind: IMAGE_RESULT_NODE_KIND,
        id: context.id,
        target: 'chat',
        // Keep the result at the event that produced it, even after the Turn
        // ends or later images arrive in that same Turn.
        anchorSeq: first.seq,
        // Chat groups every turn-located custom node into Tool process, even
        // when its anchor is beside the answer. A session-located result is a
        // direct Chat row and remains visible when that process folds (#65).
        location: { kind: 'session' },
        visibility: 'visible',
        data: {
          ...(state.turn !== undefined ? { turn: state.turn } : {}),
          ...(state.failures?.length ? { failures: state.failures } : {}),
          results: state.results.map(({ seq: _seq, ...result }) => result),
        },
      }
    },
  }
}

function imageResultsForEvent(event: EventLike): readonly ImageResultPresentation[] {
  if (event.type === 'tool/ptc-dispatch') return imageResultsFromPtcDispatch(event)
  if (event.type === 'tool/result') return imageResultsFromMeta(event.data.meta)
  return []
}

/**
 * Identity of one result inside a card. A stored image is its attachment; an
 * SVG has no attachment, so its markup stands in for one.
 */
export function resultIdentity(result: ImageResultPresentation): string {
  if (result.attachment !== undefined) return String(result.attachment.attachmentId)
  return `svg:${result.svg ?? ''}`
}

/** Append a parsed result unless its attachment is already collected. */
function appendResult(
  state: ImageResultState,
  result: ImageResultPresentation,
  event: EventLike,
): ImageResultState {
  const identity = resultIdentity(result)
  if (state.results.some(candidate => resultIdentity(candidate) === identity)) {
    return state
  }
  return { ...state, results: [...state.results, timedResult(result, event)] }
}

/** Parse the plugin-owned durable presentation metadata from a Tool result event. */
export function imageResultFromMeta(value: unknown): ImageResultPresentation | undefined {
  const meta = record(value)
  if (meta?.kind !== 'dsh-image-gen' && meta?.kind !== 'dsh-image-gen-svg') return undefined
  const attachment = imageAttachment(meta.attachment)
  const svg = typeof meta.svg === 'string' && meta.svg.trimStart().startsWith('<') ? meta.svg : undefined
  // A result carries exactly one artifact: the stored raster, or the vector markup.
  if (attachment === undefined && svg === undefined) return undefined
  const original = originalFromMeta(meta.original)
  return {
    ...(attachment === undefined ? {} : { attachment }),
    ...(svg === undefined ? {} : { svg }),
    prompt: stringValue(meta.prompt, 'Generated Image'),
    provider: stringValue(meta.provider, 'google'),
    ...(typeof meta.channel === 'string' ? { channel: meta.channel } : {}),
    model: stringValue(meta.model, ''),
    output: stringValue(meta.output, ''),
    ...(typeof meta.savedTo === 'string' ? { savedTo: meta.savedTo } : {}),
    ...(typeof meta.seed === 'number' ? { seed: meta.seed } : {}),
    ...(original === undefined ? {} : { original }),
  }
}

/** Parse all successful images from either a single or batch Tool result. */
export function imageResultsFromMeta(value: unknown): readonly ImageResultPresentation[] {
  const meta = record(value)
  if (meta?.kind === 'dsh-image-gen-batch' && Array.isArray(meta.images)) {
    return meta.images.flatMap(image => {
      const result = imageResultFromMeta(image)
      return result === undefined ? [] : [result]
    })
  }
  const result = imageResultFromMeta(value)
  return result === undefined ? [] : [result]
}

function eventTurn(event: EventLike): number | undefined {
  const turn = event.data.turn
  return typeof turn === 'number' && Number.isSafeInteger(turn) && turn >= 0 ? turn : undefined
}

/** Plugin tools whose PTC (run_code) dispatch results are image results. */
const PTC_IMAGE_TOOL_NAMES: ReadonlySet<string> = new Set(['generate_image', FALLBACK_IMAGE_TOOL, 'generate_images', 'edit_image'])

/**
 * Fixed summary text rendered by the tools' imageOutput(). PTC dispatch events
 * carry no presentationMeta, so provider/model/output are recovered from this
 * template rather than parsed out of natural language.
 */
const PTC_SUMMARY_PATTERN = /^(?:Generated|Edited) one image with ([^/\s]+)\/(\S+) \((.+)\)\. Attachment ID: /
/** The vector summary the tools render for output_format=svg (index.ts svgRender). */
const PTC_SVG_SUMMARY_PATTERN = /^(?:Generated|Edited) one SVG document with ([^/\s]+)\/(\S+) \(([^)]+)\)\.?/
/** The vault reference the tools append for an animated result (index.ts originalNote). */
const ORIGINAL_NOTE_PATTERN = / Original animation \(for the result card only\): vault ([a-f0-9]{64}), (\d+) bytes, (image\/[a-z]+)\./
const PTC_SAVED_TO_PATTERN = / It was also saved to the workspace as (.+)\. (?:(?:Saving it to the workspace failed)|(?:It has no local file path)|(?:Respond to the user))/
/** The saved .svg path a vector summary names (index.ts svgRender). */
const PTC_SVG_SAVED_TO_PATTERN = / The \.svg file is saved at (.+?)\. An SVG is a vector document/

/**
 * Parse a plugin image result from a tool/ptc-dispatch event (#38). PTC
 * run_code sub-calls carry neither a turn nor presentationMeta, so the result
 * is rebuilt from the dispatch payload itself: the image content block for the
 * attachment, arguments for the prompt (and edit source ids), and the tool's
 * fixed-format summary text for provider/model/output. Returns undefined for
 * anything that is not a successful image result from our own image tools.
 */
export function imageResultFromPtcDispatch(event: EventLike): ImageResultPresentation | undefined {
  return imageResultsFromPtcDispatch(event)[0]
}

/** Pair each rendered image with its own summary, including batches with failed items. */
export function imageResultsFromPtcDispatch(event: EventLike): readonly ImageResultPresentation[] {
  if (event.type !== 'tool/ptc-dispatch') return []
  const data = event.data
  if (data.isError === true) return []
  if (typeof data.name !== 'string' || !PTC_IMAGE_TOOL_NAMES.has(data.name)) return []
  const content = Array.isArray(data.content) ? data.content : []
  const results: ImageResultPresentation[] = []
  let summaryText = ''
  const args = record(data.arguments)
  const sourceIds = sourceAttachmentIds(args)
  for (const block of content) {
    const candidate = record(block)
    if (candidate === undefined) continue
    if (candidate.type === 'text' && typeof candidate.text === 'string') {
      // A vector result has no image block: the SVG markup follows its own
      // summary as a second text block, so it pairs with that summary instead
      // of being mistaken for the next one. Every other text is a summary.
      if (!candidate.text.trimStart().startsWith('<')) {
        summaryText = candidate.text
        continue
      }
      const svgSummary = PTC_SVG_SUMMARY_PATTERN.exec(summaryText)
      if (svgSummary === null) continue
      const savedTo = PTC_SVG_SAVED_TO_PATTERN.exec(summaryText)?.[1]
      const promptMarker = '\nImage prompt: '
      const promptAt = data.name === 'generate_images' ? summaryText.indexOf(promptMarker) : -1
      results.push({
        svg: candidate.text,
        prompt: promptAt < 0 ? stringValue(args?.prompt, 'Generated Image') : summaryText.slice(promptAt + promptMarker.length),
        provider: svgSummary[1] ?? '',
        model: svgSummary[2] ?? '',
        output: svgSummary[3] ?? '',
        ...(savedTo === undefined ? {} : { savedTo }),
      })
      continue
    }
    if (candidate.type !== 'image') continue
    const attachment = imageAttachment(candidate.attachment)
    if (attachment === undefined) continue
    const summary = PTC_SUMMARY_PATTERN.exec(summaryText)
    const savedTo = PTC_SAVED_TO_PATTERN.exec(summaryText)?.[1]
    const originalMatch = ORIGINAL_NOTE_PATTERN.exec(summaryText)
    const original = originalMatch === null ? undefined : originalFromMeta({ key: originalMatch[1], bytes: Number(originalMatch[2]), mediaType: originalMatch[3] })
    const promptMarker = '\nImage prompt: '
    const promptAt = data.name === 'generate_images' ? summaryText.indexOf(promptMarker) : -1
    results.push({
      attachment,
      prompt: promptAt < 0 ? stringValue(args?.prompt, 'Generated Image') : summaryText.slice(promptAt + promptMarker.length),
      provider: summary?.[1] ?? '',
      model: summary?.[2] ?? '',
      output: summary?.[3] ?? '',
      ...(savedTo !== undefined ? { savedTo } : {}),
      ...(sourceIds !== undefined ? { sourceAttachmentIds: sourceIds } : {}),
      ...(original === undefined ? {} : { original }),
    })
  }
  return results
}

/** Collect edit_image source attachment ids (single or list form) from dispatch arguments. */
function sourceAttachmentIds(args: Record<string, unknown> | undefined): readonly string[] | undefined {
  if (args === undefined) return undefined
  const single = typeof args.source_attachment_id === 'string' ? [args.source_attachment_id] : undefined
  const list = Array.isArray(args.source_attachment_ids)
    ? args.source_attachment_ids.filter((id): id is string => typeof id === 'string')
    : undefined
  const ids = single ?? list
  return ids !== undefined && ids.length > 0 ? ids : undefined
}

function imageAttachment(value: unknown): ImageAttachmentRef | undefined {
  const candidate = record(value)
  if (candidate === undefined
    || typeof candidate.attachmentId !== 'string'
    || !isImageMediaType(candidate.mediaType)
    || !positiveInteger(candidate.bytes)
    || !positiveInteger(candidate.width)
    || !positiveInteger(candidate.height)) return undefined
  const original = record(candidate.originalDimensions)
  if (candidate.originalDimensions !== undefined
    && (original === undefined || !positiveInteger(original.width) || !positiveInteger(original.height))) return undefined
  return {
    attachmentId: candidate.attachmentId as ImageAttachmentRef['attachmentId'],
    mediaType: candidate.mediaType,
    bytes: candidate.bytes,
    width: candidate.width,
    height: candidate.height,
    ...(typeof candidate.name === 'string' ? { name: candidate.name } : {}),
    ...(original === undefined ? {} : { originalDimensions: { width: original.width as number, height: original.height as number } }),
  }
}

function isImageMediaType(value: unknown): value is ImageMediaType {
  return value === 'image/png' || value === 'image/jpeg' || value === 'image/webp' || value === 'image/gif'
}

function positiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function stringValue(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback
}

/**
 * The identity of one image version. A still is its attachment; an animated
 * result is also its vault original, because the host normalizes a GIF to a
 * still of its first frame and two animations that differ only after that
 * frame share one attachment. Keying versions, gallery records and frame notes
 * by the attachment alone would merge such animations into one.
 */
export function imageVersionKey(attachmentId: string, original: { readonly key: string } | undefined): string {
  return original === undefined ? attachmentId : `${attachmentId}#gif:${original.key}`
}

/** Parse a vault reference; anything malformed drops the reference, never the image that carries it. */
export function originalFromMeta(value: unknown): ImageResultPresentation['original'] {
  const candidate = record(value)
  if (candidate === undefined
    || typeof candidate.key !== 'string' || !VAULT_KEY_PATTERN.test(candidate.key)
    || !positiveInteger(candidate.bytes)
    || !isImageMediaType(candidate.mediaType)) return undefined
  return { key: candidate.key, bytes: candidate.bytes, mediaType: candidate.mediaType }
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}
