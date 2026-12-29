/**
 * Model-facing tools over the mirrored workbench canvas state and mutation queue.
 *
 * Read tools:
 * - `canvas_state`: returns compact digest plus structured DAG nodes/edges
 * - `view_canvas`: materializes the selection screenshot into the conversation
 *
 * Orchestration tools (strictly draft-only, zero auto-billing):
 * - `layout_canvas_storyboard`: lays out characters + keyframes + video shots + edges + auto-layout
 * - `canvas_mutate`: incremental node/edge/layout adjustments
 */
import { randomUUID } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import type { ImageAttachmentRef, StoredImageAttachment } from '@deepseek-ai/dsh-attachment'
import { defineTool } from '@deepseek-ai/dsh-tools'
import {
  CANVAS_MAX_MUTATION_OPS,
  CANVAS_MAX_MUTATION_PROMPT_CHARS,
  CANVAS_MAX_NODE_ID_CHARS,
  CANVAS_MAX_REVIEW_NOTE_CHARS,
  CANVAS_SECTION_COLORS,
  type CanvasEdgeSummary,
  type CanvasMutationOp,
  type CanvasNodeSummary,
  type CanvasSectionColor,
} from './shared.js'
import type { CanvasMutationQueue } from './canvas-mutations.js'
import type { CanvasMirror, CanvasMirrorEntry, CanvasSelectionImage } from './canvas-state.js'
import {
  compileStoryboardToMutations,
  SUPPORTED_STORYBOARD_RATIOS,
  type StoryboardPlanInput,
} from './canvas-storyboard.js'
import { findReferenceImages } from './reference-image.js'
import type { ReferenceImageAgent, ResolvedReferenceImage } from './reference-image.js'

/** The small attachment surface the canvas-selection resolver needs. */
export type CanvasSelectionImageStore = {
  readImage(ref: ImageAttachmentRef, signal?: AbortSignal): Promise<StoredImageAttachment>
}

/** Dependencies of the canvas tools beyond the mirror itself. */
export interface CanvasToolsDeps {
  /**
   * Materializes an in-memory selection screenshot as a durable attachment.
   * Called by view_canvas only, at the moment the image actually enters the
   * conversation — the durable store is content-addressed, so repeated views
   * of the same bytes reuse one object and dead screenshots never persist.
   */
  persistSelectionImage(image: CanvasSelectionImage): Promise<ImageAttachmentRef>
  /** Host-to-browser mutation queue used by orchestration tools. */
  mutations?: CanvasMutationQueue
  /** Resolve session ownership first, then fall back to the legacy working directory. */
  resolveWorkspaceId?: (cwd: string | undefined, sessionId?: string) => Promise<string | undefined>
}

const NOT_CONNECTED_ERROR = 'Infinite Canvas is not open right now. Ask the user to open the Infinite Canvas tab (in the right sidebar or Visual Studio tab) first, then retry.'

/** Register the canvas tools on a context that owns a canvas mirror. */
export function registerCanvasTools(ctx: Context, mirror: CanvasMirror, deps: CanvasToolsDeps): void {
  const resolveAllowedAttachment = (
    attachmentId: string,
    entry: CanvasMirrorEntry,
    agent?: ReferenceImageAgent,
  ): ImageAttachmentRef | undefined => {
    const clean = attachmentId.trim()
    if (clean.length === 0) return undefined
    const fromCanvas = entry.nodes.find(n => n.attachment?.attachmentId === clean)?.attachment
      ?? entry.selectionItems.find(n => n.attachment?.attachmentId === clean)?.attachment
    if (fromCanvas !== undefined) return fromCanvas
    if (agent !== undefined) {
      const fromConv = findReferenceImages(agent.session.deriveMessages(), [clean])
      if (fromConv.length > 0) return fromConv[0]
    }
    return undefined
  }

  const skippedOpSchema = {
    type: 'object',
    additionalProperties: false,
    properties: {
      index: { type: 'integer', required: true },
      op: { type: 'string', required: true },
      reason: { type: 'string', required: true },
    },
  } as const

  const canvasNodeSummarySchema = {
    type: 'object',
    additionalProperties: false,
    properties: {
      id: { type: 'string' },
      kind: { type: 'string', required: true },
      galleryId: { type: 'string' },
      attachmentId: { type: 'string' },
      name: { type: 'string' },
      width: { type: 'integer' },
      height: { type: 'integer' },
      text: { type: 'string' },
      prompt: { type: 'string' },
      provider: { type: 'string' },
      model: { type: 'string' },
      status: { type: 'string' },
      stale: { type: 'boolean' },
      ratio: { type: 'string' },
      seconds: { type: 'string' },
      hasImage: { type: 'boolean' },
      sectionId: { type: 'string' },
    },
  } as const

  const canvasEdgeSummarySchema = {
    type: 'object',
    additionalProperties: false,
    properties: {
      id: { type: 'string', required: true },
      source: { type: 'string', required: true },
      target: { type: 'string', required: true },
      role: { type: 'string' },
    },
  } as const

  ctx.tools.register(defineTool({
    name: 'canvas_state',
    description: 'Inspect the current state of the image-gen workbench infinite canvas: structured node inventory (with IDs, kinds, workflow status, stale flags), DAG workflow edges, and what is currently selected. Use whenever the user refers to "the canvas", something they drew or placed there, or before view_canvas, edit_image(source=canvas_selection), layout_canvas_storyboard, or canvas_mutate.',
    parameters: {},
    output: {
      schema: {
        type: 'object', additionalProperties: false, properties: {
          digest: { type: 'string', required: true },
          connected: { type: 'boolean', required: true },
          workspaceId: { type: 'string' },
          nodeCount: { type: 'integer', required: true },
          edgeCount: { type: 'integer', required: true },
          selectionCount: { type: 'integer', required: true },
          hasSelectionImage: { type: 'boolean', required: true },
          nodes: { type: 'array', items: canvasNodeSummarySchema, required: true },
          edges: { type: 'array', items: canvasEdgeSummarySchema, required: true },
        },
      },
      render: (_args: unknown, value: { digest: string }) => [{ type: 'text' as const, text: value.digest }],
    },
    async execute(_args, exec): Promise<CanvasStateValue> {
      const cwd = exec.agent?.session.header.cwd
      const workspaceId = await deps.resolveWorkspaceId?.(cwd, exec.agent?.session.header.id)
      const entry = mirror.latest(workspaceId)
      return {
        digest: mirror.digest(),
        connected: entry !== undefined,
        ...(entry?.workspaceId === undefined ? {} : { workspaceId: entry.workspaceId }),
        nodeCount: entry?.nodeCount ?? 0,
        edgeCount: entry?.edgeCount ?? 0,
        selectionCount: entry?.selectionCount ?? 0,
        hasSelectionImage: entry?.selectionImage !== undefined,
        nodes: entry !== undefined ? entry.nodes.map(toSchemaNodeSummary) : [],
        edges: entry !== undefined ? entry.edges.map(toSchemaEdgeSummary) : [],
      }
    },
  }))

  const attachmentOutputSchema = {
    type: 'object',
    additionalProperties: false,
    properties: {
      attachmentId: { type: 'string', required: true },
      mediaType: { type: 'string', required: true },
      bytes: { type: 'integer', required: true },
      width: { type: 'integer', required: true },
      height: { type: 'integer', required: true },
      name: { type: 'string' },
    },
  } as const

  ctx.tools.register(defineTool({
    name: 'view_canvas',
    description: 'View the current selection on the image-gen workbench infinite canvas as an image (a screenshot the canvas pushed for its selection: selected section members, keyframes, video frames, hand-drawn sketches, or annotated images). Call it after canvas_state confirms a selection exists. Optionally pass node_ids (up to 4 existing image node IDs) to also attach their full-resolution originals for close visual review of faces/details. The image(s) enter the conversation so you can inspect consistency, framing, and composition directly.',
    parameters: {
      node_ids: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional: up to 4 existing image node IDs from canvas_state whose full-resolution original attachments should be attached alongside the selection preview for detailed review.',
      },
    },
    output: {
      schema: {
        type: 'object', additionalProperties: false, properties: {
          digest: { type: 'string', required: true },
          attachment: attachmentOutputSchema,
          nodeAttachments: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                nodeId: { type: 'string', required: true },
                label: { type: 'string' },
                attachment: { ...attachmentOutputSchema, required: true },
              },
            },
          },
        },
      },
      render: (_args: unknown, value: ViewCanvasValue) => {
        const blocks: Array<{ type: 'text'; text: string } | { type: 'image'; attachment: ImageAttachmentRef }> = []
        if (value.attachment === undefined && (value.nodeAttachments === undefined || value.nodeAttachments.length === 0)) {
          return [{ type: 'text' as const, text: value.digest }]
        }
        if (value.attachment !== undefined) {
          blocks.push({ type: 'text' as const, text: `${value.digest}\nThe screenshot of the current canvas selection is attached below. Respond to the user without calling read or other tools to locate it.` })
          blocks.push({ type: 'image' as const, attachment: value.attachment })
        } else {
          blocks.push({ type: 'text' as const, text: value.digest })
        }
        if (value.nodeAttachments !== undefined && value.nodeAttachments.length > 0) {
          for (const item of value.nodeAttachments) {
            blocks.push({ type: 'text' as const, text: `Original image for node [${item.nodeId}]${item.label ? ` (${item.label})` : ''}:` })
            blocks.push({ type: 'image' as const, attachment: item.attachment })
          }
        }
        return blocks
      },
    },
    async execute(rawArgs, exec): Promise<ViewCanvasValue> {
      const cwd = exec.agent?.session.header.cwd
      const workspaceId = await deps.resolveWorkspaceId?.(cwd, exec.agent?.session.header.id)
      const entry = mirror.latest(workspaceId)
      const image = entry?.selectionImage ?? mirror.latestSelectionImage()
      const attachment = image === undefined ? undefined : await deps.persistSelectionImage(image)
      const args = (rawArgs ?? {}) as { node_ids?: readonly string[] }
      const requestedIds = Array.isArray(args.node_ids)
        ? [...new Set(args.node_ids.filter((id): id is string => typeof id === 'string' && id.trim().length > 0).map(id => id.trim()))].slice(0, 4)
        : []
      const nodeAttachments: Array<{ nodeId: string; label?: string; attachment: ImageAttachmentRef }> = []
      if (entry !== undefined && requestedIds.length > 0) {
        const allItems = [...entry.selectionItems, ...entry.nodes]
        for (const nodeId of requestedIds) {
          const found = allItems.find(n => n.id === nodeId && n.attachment !== undefined)
          if (found?.attachment !== undefined) {
            nodeAttachments.push({
              nodeId,
              ...(found.name === undefined ? {} : { label: found.name }),
              attachment: attachmentMeta(found.attachment),
            })
          }
        }
      }
      return {
        digest: mirror.digest(),
        ...(attachment === undefined ? {} : { attachment: attachmentMeta(attachment) }),
        ...(nodeAttachments.length === 0 ? {} : { nodeAttachments }),
      }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'layout_canvas_storyboard',
    description: 'Lay out a complete DRAFT storyboard directly on the open image-gen workbench infinite canvas: character/style prompt cards, keyframe image drafts (with optional end frames), video shot drafts, semantic workflow edges (style/reference/first/last), and automatic topological layout. STRICTLY DRAFT-ONLY: never triggers paid image or video generation. After laying out, summarize the shots and invite the user to review/edit prompts on the canvas and click generate manually. Requires the Infinite Canvas tab to be open (fails fast if disconnected).',
    parameters: {
      title: { type: 'string', description: 'Optional storyboard title (also used as the workspace section header).' },
      ratio: { type: 'string', enum: [...SUPPORTED_STORYBOARD_RATIOS], description: 'Default aspect ratio for draft image and video nodes (default 16:9).' },
      auto_layout: { type: 'boolean', description: 'Run topological auto-layout after inserting nodes and edges (default true).' },
      wrap_in_section: { type: 'boolean', description: 'Wrap the newly created storyboard in a dedicated workspace section so multiple video workflows stay separated on the same canvas (default true).' },
      section_color: { type: 'string', enum: [...CANVAS_SECTION_COLORS], description: 'Optional visual accent color for the storyboard section.' },
      characters: {
        type: 'array',
        description: 'Optional reusable character/style reference cards (max 8).',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            ref_id: { type: 'string', required: true, description: 'Short local ID referenced by shots.character_refs.' },
            title: { type: 'string', required: true, description: 'Display title for the character/style card.' },
            prompt: { type: 'string', required: true, description: 'Consistent visual identity or style prompt.' },
            source_attachment_id: { type: 'string', description: 'Optional existing conversation or canvas attachment ID to bind as reference image.' },
          },
        },
      },
      shots: {
        type: 'array',
        required: true,
        description: 'Ordered storyboard shots (1-12).',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            ref_id: { type: 'string', required: true, description: 'Short local ID referenced by reference_shot_refs.' },
            title: { type: 'string', required: true, description: 'Short shot title (e.g. "Shot 1 · Rooftop Rain").' },
            image_prompt: { type: 'string', description: 'Draft prompt for the opening keyframe image.' },
            existing_image_node_id: { type: 'string', description: 'Reuse an existing canvas image node ID as the shot first frame instead of creating a new draft image.' },
            end_image_prompt: { type: 'string', description: 'Optional draft prompt for an ending keyframe image bound as last frame.' },
            video_prompt: { type: 'string', description: 'Draft motion/camera prompt for the video shot.' },
            seconds: { type: 'integer', description: 'Planned clip duration in seconds (1-30, default 5).' },
            ratio: { type: 'string', enum: [...SUPPORTED_STORYBOARD_RATIOS], description: 'Optional per-shot aspect ratio override.' },
            character_refs: { type: 'array', items: { type: 'string' }, description: 'ref_ids of characters/style cards linked to this shot.' },
            reference_shot_refs: { type: 'array', items: { type: 'string' }, description: 'ref_ids of earlier shots whose keyframe informs this shot composition.' },
            include_video: { type: 'boolean', description: 'Create a draft video node for this shot (default true).' },
          },
        },
      },
    },
    output: {
      schema: {
        type: 'object', additionalProperties: false, properties: {
          applied: { type: 'boolean', required: true },
          connected: { type: 'boolean', required: true },
          timedOut: { type: 'boolean', required: true },
          mutationId: { type: 'string' },
          createdNodeCount: { type: 'integer', required: true },
          createdEdgeCount: { type: 'integer', required: true },
          appliedNodeIds: { type: 'array', items: { type: 'string' }, required: true },
          appliedEdgeIds: { type: 'array', items: { type: 'string' }, required: true },
          skippedOps: { type: 'array', items: skippedOpSchema, required: true },
          message: { type: 'string', required: true },
        },
      },
      render: (_args: unknown, value: { message: string }) => [{ type: 'text' as const, text: value.message }],
    },
    async execute(rawArgs, exec): Promise<CanvasMutationToolValue> {
      const queue = deps.mutations
      if (queue === undefined) {
        return {
          applied: false,
          connected: false,
          timedOut: false,
          createdNodeCount: 0,
          createdEdgeCount: 0,
          appliedNodeIds: [],
          appliedEdgeIds: [],
          skippedOps: [],
          message: 'Canvas mutation channel is not available in this host configuration.',
        }
      }
      const cwd = exec.agent?.session.header.cwd
      const workspaceId = await deps.resolveWorkspaceId?.(cwd, exec.agent?.session.header.id)
      const entry = mirror.latest(workspaceId)
      if (entry === undefined) {
        return {
          applied: false,
          connected: false,
          timedOut: false,
          createdNodeCount: 0,
          createdEdgeCount: 0,
          appliedNodeIds: [],
          appliedEdgeIds: [],
          skippedOps: [],
          message: NOT_CONNECTED_ERROR,
        }
      }

      const compiled = compileStoryboardToMutations(rawArgs as StoryboardPlanInput, {
        resolveAttachment: id => resolveAllowedAttachment(id, entry, exec.agent),
      })

      const result = await queue.enqueueAndWait(entry.clientInstance, compiled.ops, {
        summary: compiled.summary,
        signal: exec.signal,
      })
      if (result.timedOut || result.ack === undefined) {
        return {
          applied: false,
          connected: true,
          timedOut: true,
          mutationId: result.batch.mutationId,
          createdNodeCount: compiled.createdNodeCount,
          createdEdgeCount: compiled.createdEdgeCount,
          appliedNodeIds: [],
          appliedEdgeIds: [],
          skippedOps: [],
          message: `Storyboard mutation queued (${result.batch.mutationId}) but the browser canvas did not acknowledge within 5s. Ensure the Infinite Canvas tab is visible and active; undo with Ctrl+Z if needed.`,
        }
      }
      const skipped = result.ack.skippedOps ?? []
      const skipNote = skipped.length > 0
        ? ` (${skipped.length} op${skipped.length === 1 ? '' : 's'} skipped: ${skipped.map(s => `${s.op}:${s.reason}`).join(', ')})`
        : ''
      return {
        applied: result.ack.ok,
        connected: true,
        timedOut: false,
        mutationId: result.batch.mutationId,
        createdNodeCount: compiled.createdNodeCount,
        createdEdgeCount: compiled.createdEdgeCount,
        appliedNodeIds: [...result.ack.appliedNodeIds],
        appliedEdgeIds: [...result.ack.appliedEdgeIds],
        skippedOps: [...skipped],
        message: result.ack.ok
          ? `${compiled.summary}. Applied ${result.ack.appliedNodeIds.length} node(s) and ${result.ack.appliedEdgeIds.length} edge(s) as drafts (no paid generation triggered; user can undo with Ctrl+Z).${skipNote}`
          : `Canvas rejected storyboard mutation: ${result.ack.error ?? 'unknown error'}.${skipNote}`,
      }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'canvas_mutate',
    description: 'Apply targeted incremental graph mutations to the open image-gen workbench infinite canvas (add draft node, update prompt/title/ratio/seconds, connect/disconnect workflow edges, remove draft nodes, auto_layout, focus_nodes). Ideal for visual review & targeted rework: after inspecting selected sections/keyframes/videos with view_canvas, use update_node with review_note to rewrite ONLY the problematic nodes so the canvas surfaces a one-click "Rerun N modified nodes" confirmation bar. STRICTLY DRAFT-ONLY: never triggers paid image or video generation. Existing generated image/video nodes are protected against deletion unless allow_delete_media=true is explicitly requested by the user. Fails fast if the Infinite Canvas tab is not open.',
    parameters: {
      summary: { type: 'string', description: 'Optional short human-readable description of this edit batch.' },
      operations: {
        type: 'array',
        required: true,
        description: `Ordered list of graph operations (1-${CANVAS_MAX_MUTATION_OPS}).`,
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            op: { type: 'string', required: true, enum: ['add_node', 'update_node', 'connect', 'disconnect', 'remove_nodes', 'auto_layout', 'focus_nodes'] },
            temp_id: { type: 'string', description: 'add_node only: local ID usable by later connect/focus/section_id ops in the same call.' },
            node_type: { type: 'string', enum: ['prompt', 'image', 'video', 'note', 'section'], description: 'add_node only.' },
            node_id: { type: 'string', description: 'update_node only: existing node ID from canvas_state.' },
            title: { type: 'string', description: 'add_node / update_node: short node title.' },
            prompt: { type: 'string', description: 'add_node / update_node: prompt text for prompt/image/video nodes.' },
            text: { type: 'string', description: 'add_node / update_node: text body for note nodes.' },
            ratio: { type: 'string', enum: [...SUPPORTED_STORYBOARD_RATIOS], description: 'add_node / update_node: aspect ratio for image/video nodes.' },
            seconds: { type: 'integer', description: 'add_node / update_node: planned duration (1-30) for video nodes.' },
            review_note: { type: 'string', description: 'update_node only: brief reason for rewriting this node during visual review (shown as a badge on the canvas card and rework bar).' },
            bg_color: { type: 'string', description: 'add_node (note only): hex background color.' },
            section_id: { type: 'string', description: 'add_node / update_node / auto_layout: enclosing workspace section ID (or temp_id). Pass empty string on update_node to detach from section.' },
            color: { type: 'string', enum: [...CANVAS_SECTION_COLORS], description: 'add_node / update_node (section only): section accent color.' },
            source_attachment_id: { type: 'string', description: 'add_node only: bind an existing conversation or canvas image attachment.' },
            source_id: { type: 'string', description: 'connect / disconnect: source node ID (or temp_id).' },
            target_id: { type: 'string', description: 'connect / disconnect: target node ID (or temp_id).' },
            edge_id: { type: 'string', description: 'disconnect only: exact edge ID from canvas_state.' },
            role: { type: 'string', enum: ['first', 'last', 'reference', 'style'], description: 'connect only: semantic edge role.' },
            node_ids: { type: 'array', items: { type: 'string' }, description: 'remove_nodes / focus_nodes: node IDs.' },
            select_ids: { type: 'array', items: { type: 'string' }, description: 'focus_nodes only: node IDs to select.' },
            allow_delete_media: { type: 'boolean', description: 'remove_nodes only: must be true ONLY when the user explicitly asked to delete generated images/videos.' },
          },
        },
      },
    },
    output: {
      schema: {
        type: 'object', additionalProperties: false, properties: {
          applied: { type: 'boolean', required: true },
          connected: { type: 'boolean', required: true },
          timedOut: { type: 'boolean', required: true },
          mutationId: { type: 'string' },
          createdNodeCount: { type: 'integer', required: true },
          createdEdgeCount: { type: 'integer', required: true },
          appliedNodeIds: { type: 'array', items: { type: 'string' }, required: true },
          appliedEdgeIds: { type: 'array', items: { type: 'string' }, required: true },
          skippedOps: { type: 'array', items: skippedOpSchema, required: true },
          message: { type: 'string', required: true },
        },
      },
      render: (_args: unknown, value: { message: string }) => [{ type: 'text' as const, text: value.message }],
    },
    async execute(rawArgs, exec): Promise<CanvasMutationToolValue> {
      const queue = deps.mutations
      if (queue === undefined) {
        return {
          applied: false,
          connected: false,
          timedOut: false,
          createdNodeCount: 0,
          createdEdgeCount: 0,
          appliedNodeIds: [],
          appliedEdgeIds: [],
          skippedOps: [],
          message: 'Canvas mutation channel is not available in this host configuration.',
        }
      }
      const cwd = exec.agent?.session.header.cwd
      const workspaceId = await deps.resolveWorkspaceId?.(cwd, exec.agent?.session.header.id)
      const entry = mirror.latest(workspaceId)
      if (entry === undefined) {
        return {
          applied: false,
          connected: false,
          timedOut: false,
          createdNodeCount: 0,
          createdEdgeCount: 0,
          appliedNodeIds: [],
          appliedEdgeIds: [],
          skippedOps: [],
          message: NOT_CONNECTED_ERROR,
        }
      }

      const args = rawArgs as CanvasMutateToolArgs
      const { ops, createdNodeCount, createdEdgeCount } = compileIncrementalOps(
        args.operations,
        id => resolveAllowedAttachment(id, entry, exec.agent),
      )

      const summary = typeof args.summary === 'string' && args.summary.trim().length > 0
        ? args.summary.trim().slice(0, 120)
        : `Updated canvas (${ops.length} op${ops.length === 1 ? '' : 's'})`

      const result = await queue.enqueueAndWait(entry.clientInstance, ops, {
        summary,
        signal: exec.signal,
      })
      if (result.timedOut || result.ack === undefined) {
        return {
          applied: false,
          connected: true,
          timedOut: true,
          mutationId: result.batch.mutationId,
          createdNodeCount,
          createdEdgeCount,
          appliedNodeIds: [],
          appliedEdgeIds: [],
          skippedOps: [],
          message: `Canvas mutation queued (${result.batch.mutationId}) but browser did not acknowledge within 5s.`,
        }
      }
      const skipped = result.ack.skippedOps ?? []
      const skipNote = skipped.length > 0
        ? ` (skipped: ${skipped.map(s => `${s.op}:${s.reason}`).join(', ')})`
        : ''
      return {
        applied: result.ack.ok,
        connected: true,
        timedOut: false,
        mutationId: result.batch.mutationId,
        createdNodeCount,
        createdEdgeCount,
        appliedNodeIds: [...result.ack.appliedNodeIds],
        appliedEdgeIds: [...result.ack.appliedEdgeIds],
        skippedOps: [...skipped],
        message: result.ack.ok
          ? `${summary}. Applied ${result.ack.appliedNodeIds.length} node(s), ${result.ack.appliedEdgeIds.length} edge(s).${skipNote}`
          : `Canvas mutation failed: ${result.ack.error ?? 'unknown error'}.${skipNote}`,
      }
    },
  }))
}

interface CanvasMutateOpArg {
  op: CanvasMutationOp['op']
  temp_id?: string
  node_type?: 'prompt' | 'image' | 'video' | 'note' | 'section'
  node_id?: string
  title?: string
  prompt?: string
  text?: string
  ratio?: string
  seconds?: number
  review_note?: string
  bg_color?: string
  section_id?: string
  color?: string
  source_attachment_id?: string
  source_id?: string
  target_id?: string
  edge_id?: string
  role?: 'first' | 'last' | 'reference' | 'style'
  node_ids?: readonly string[]
  select_ids?: readonly string[]
  allow_delete_media?: boolean
}

interface CanvasMutateToolArgs {
  summary?: string
  operations: readonly CanvasMutateOpArg[]
}

/** Validate and translate snake_case tool ops into strict `CanvasMutationOp[]`. */
export function compileIncrementalOps(
  rawOps: readonly CanvasMutateOpArg[],
  resolveAttachment: (attachmentId: string) => ImageAttachmentRef | undefined,
): { ops: CanvasMutationOp[]; createdNodeCount: number; createdEdgeCount: number } {
  if (!Array.isArray(rawOps) || rawOps.length === 0) {
    throw new Error('canvas_mutate requires at least 1 operation.')
  }
  if (rawOps.length > CANVAS_MAX_MUTATION_OPS) {
    throw new Error(`canvas_mutate accepts at most ${CANVAS_MAX_MUTATION_OPS} operations per call (got ${rawOps.length}).`)
  }
  const tag = randomUUID().replace(/-/g, '').slice(0, 6)
  const tempToReal = new Map<string, string>()
  const mapId = (id: string): string => tempToReal.get(id) ?? id
  const ops: CanvasMutationOp[] = []
  let createdNodeCount = 0
  let createdEdgeCount = 0

  for (const [idx, raw] of rawOps.entries()) {
    switch (raw.op) {
      case 'add_node': {
        if (
          raw.node_type !== 'prompt'
          && raw.node_type !== 'image'
          && raw.node_type !== 'video'
          && raw.node_type !== 'note'
          && raw.node_type !== 'section'
        ) {
          throw new Error(`Operation ${idx}: add_node requires node_type in prompt|image|video|note|section.`)
        }
        const prompt = boundedOptional(raw.prompt, CANVAS_MAX_MUTATION_PROMPT_CHARS, `op[${idx}].prompt`)
        const text = boundedOptional(raw.text, CANVAS_MAX_MUTATION_PROMPT_CHARS, `op[${idx}].text`)
        const title = boundedOptional(raw.title, 120, `op[${idx}].title`)
        const ratio = boundedRatio(raw.ratio, `op[${idx}].ratio`)
        const seconds = raw.seconds === undefined ? undefined : normalizeSecondsInt(raw.seconds, `op[${idx}].seconds`)
        const bgColor = boundedOptional(raw.bg_color, 32, `op[${idx}].bg_color`)
        const rawSecId = boundedOptional(raw.section_id, CANVAS_MAX_NODE_ID_CHARS, `op[${idx}].section_id`)
        const sectionId = rawSecId === undefined || raw.node_type === 'section' ? undefined : mapId(rawSecId)
        const color = boundedSectionColor(raw.color, `op[${idx}].color`)
        let attachment: ImageAttachmentRef | undefined
        if (typeof raw.source_attachment_id === 'string' && raw.source_attachment_id.trim().length > 0) {
          attachment = resolveAttachment(raw.source_attachment_id)
          if (attachment === undefined) {
            throw new Error(`Operation ${idx}: source_attachment_id "${raw.source_attachment_id}" not found in conversation or canvas.`)
          }
        }
        const id = `agent-${raw.node_type}-${tag}-${idx + 1}`.slice(0, CANVAS_MAX_NODE_ID_CHARS)
        if (typeof raw.temp_id === 'string' && raw.temp_id.trim().length > 0) {
          tempToReal.set(raw.temp_id.trim(), id)
        }
        createdNodeCount += 1
        ops.push({
          op: 'add_node',
          id,
          nodeType: raw.node_type,
          ...(title === undefined ? {} : { title }),
          ...(prompt === undefined ? {} : { prompt }),
          ...(text === undefined ? {} : { text }),
          ...(ratio === undefined ? {} : { ratio }),
          ...(seconds === undefined ? {} : { seconds }),
          ...(attachment === undefined ? {} : { attachment }),
          ...(bgColor === undefined ? {} : { bgColor }),
          ...(sectionId === undefined ? {} : { sectionId }),
          ...(color === undefined ? {} : { color }),
        })
        break
      }
      case 'update_node': {
        const nodeId = raw.node_id?.trim()
        if (!nodeId || nodeId.length > CANVAS_MAX_NODE_ID_CHARS) {
          throw new Error(`Operation ${idx}: update_node requires a valid node_id.`)
        }
        const prompt = boundedOptional(raw.prompt, CANVAS_MAX_MUTATION_PROMPT_CHARS, `op[${idx}].prompt`)
        const text = boundedOptional(raw.text, CANVAS_MAX_MUTATION_PROMPT_CHARS, `op[${idx}].text`)
        const title = boundedOptional(raw.title, 120, `op[${idx}].title`)
        const ratio = boundedRatio(raw.ratio, `op[${idx}].ratio`)
        const seconds = raw.seconds === undefined ? undefined : normalizeSecondsInt(raw.seconds, `op[${idx}].seconds`)
        const color = boundedSectionColor(raw.color, `op[${idx}].color`)
        const reviewNote = boundedOptional(raw.review_note, CANVAS_MAX_REVIEW_NOTE_CHARS, `op[${idx}].review_note`)
        let sectionId: string | null | undefined
        if (raw.section_id !== undefined) {
          const trimmedSec = raw.section_id.trim()
          if (trimmedSec.length > CANVAS_MAX_NODE_ID_CHARS) {
            throw new Error(`op[${idx}].section_id exceeds ${CANVAS_MAX_NODE_ID_CHARS} characters.`)
          }
          sectionId = trimmedSec.length === 0 ? null : mapId(trimmedSec)
        }
        ops.push({
          op: 'update_node',
          nodeId: mapId(nodeId),
          ...(title === undefined ? {} : { title }),
          ...(prompt === undefined ? {} : { prompt }),
          ...(text === undefined ? {} : { text }),
          ...(ratio === undefined ? {} : { ratio }),
          ...(seconds === undefined ? {} : { seconds }),
          ...(sectionId === undefined ? {} : { sectionId }),
          ...(color === undefined ? {} : { color }),
          ...(reviewNote === undefined ? {} : { reviewNote }),
        })
        break
      }
      case 'connect': {
        const src = raw.source_id?.trim()
        const tgt = raw.target_id?.trim()
        if (!src || !tgt || src.length > CANVAS_MAX_NODE_ID_CHARS || tgt.length > CANVAS_MAX_NODE_ID_CHARS) {
          throw new Error(`Operation ${idx}: connect requires valid source_id and target_id.`)
        }
        createdEdgeCount += 1
        ops.push({
          op: 'connect',
          sourceId: mapId(src),
          targetId: mapId(tgt),
          ...(raw.role === undefined ? {} : { role: raw.role }),
        })
        break
      }
      case 'disconnect': {
        const edgeId = raw.edge_id?.trim()
        const src = raw.source_id?.trim()
        const tgt = raw.target_id?.trim()
        if (!edgeId && !(src && tgt)) {
          throw new Error(`Operation ${idx}: disconnect requires edge_id or both source_id and target_id.`)
        }
        ops.push({
          op: 'disconnect',
          ...(edgeId ? { edgeId } : {}),
          ...(src ? { sourceId: mapId(src) } : {}),
          ...(tgt ? { targetId: mapId(tgt) } : {}),
        })
        break
      }
      case 'remove_nodes': {
        const ids = (raw.node_ids ?? []).map((id: string) => mapId(id.trim())).filter(Boolean)
        if (ids.length === 0) {
          throw new Error(`Operation ${idx}: remove_nodes requires non-empty node_ids.`)
        }
        ops.push({
          op: 'remove_nodes',
          nodeIds: ids,
          ...(raw.allow_delete_media === true ? { allowDeleteMedia: true } : {}),
        })
        break
      }
      case 'auto_layout': {
        const secId = boundedOptional(raw.section_id, CANVAS_MAX_NODE_ID_CHARS, `op[${idx}].section_id`)
        ops.push({
          op: 'auto_layout',
          ...(secId === undefined ? {} : { sectionId: mapId(secId) }),
        })
        break
      }
      case 'focus_nodes': {
        const nodeIds = (raw.node_ids ?? []).map((id: string) => mapId(id.trim())).filter(Boolean)
        const selectIds = (raw.select_ids ?? []).map((id: string) => mapId(id.trim())).filter(Boolean)
        ops.push({
          op: 'focus_nodes',
          ...(nodeIds.length > 0 ? { nodeIds } : {}),
          ...(selectIds.length > 0 ? { selectIds } : {}),
        })
        break
      }
      default:
        throw new Error(`Operation ${idx}: unsupported op "${String((raw as { op?: unknown }).op)}".`)
    }
  }
  return { ops, createdNodeCount, createdEdgeCount }
}

function boundedOptional(value: string | undefined, max: number, label: string): string | undefined {
  if (value === undefined) return undefined
  const trimmed = value.trim()
  if (trimmed.length === 0) return undefined
  if (trimmed.length > max) throw new Error(`${label} exceeds ${max} characters.`)
  return trimmed
}

function boundedRatio(value: string | undefined, label: string): string | undefined {
  if (value === undefined) return undefined
  const trimmed = value.trim()
  if (trimmed.length === 0) return undefined
  if (!(SUPPORTED_STORYBOARD_RATIOS as readonly string[]).includes(trimmed)) {
    throw new Error(`${label}: unsupported ratio "${trimmed}".`)
  }
  return trimmed
}

function boundedSectionColor(value: string | undefined, label: string): CanvasSectionColor | undefined {
  if (value === undefined) return undefined
  const trimmed = value.trim()
  if (trimmed.length === 0) return undefined
  if (!(CANVAS_SECTION_COLORS as readonly string[]).includes(trimmed)) {
    throw new Error(`${label}: unsupported section color "${trimmed}".`)
  }
  return trimmed as CanvasSectionColor
}

function normalizeSecondsInt(value: number, label: string): string {
  if (!Number.isFinite(value) || value < 1 || value > 30) {
    throw new Error(`${label}: expected duration between 1 and 30 seconds.`)
  }
  return String(Math.round(value))
}

interface CanvasSchemaNodeSummary {
  id?: string
  kind: string
  galleryId?: string
  attachmentId?: string
  name?: string
  width?: number
  height?: number
  text?: string
  prompt?: string
  provider?: string
  model?: string
  status?: string
  stale?: boolean
  ratio?: string
  seconds?: string
  hasImage?: boolean
  sectionId?: string
}

interface CanvasSchemaEdgeSummary {
  id: string
  source: string
  target: string
  role?: string
}

function toSchemaNodeSummary(node: CanvasNodeSummary): CanvasSchemaNodeSummary {
  return {
    ...(node.id === undefined ? {} : { id: node.id }),
    kind: node.kind,
    ...(node.galleryId === undefined ? {} : { galleryId: node.galleryId }),
    ...(node.attachmentId === undefined ? {} : { attachmentId: node.attachmentId }),
    ...(node.name === undefined ? {} : { name: node.name }),
    ...(node.width === undefined ? {} : { width: node.width }),
    ...(node.height === undefined ? {} : { height: node.height }),
    ...(node.text === undefined ? {} : { text: node.text }),
    ...(node.prompt === undefined ? {} : { prompt: node.prompt }),
    ...(node.provider === undefined ? {} : { provider: node.provider }),
    ...(node.model === undefined ? {} : { model: node.model }),
    ...(node.status === undefined ? {} : { status: node.status }),
    ...(node.stale === undefined ? {} : { stale: node.stale }),
    ...(node.ratio === undefined ? {} : { ratio: node.ratio }),
    ...(node.seconds === undefined ? {} : { seconds: node.seconds }),
    ...(node.hasImage === undefined ? {} : { hasImage: node.hasImage }),
    ...(node.sectionId === undefined ? {} : { sectionId: node.sectionId }),
  }
}

function toSchemaEdgeSummary(edge: CanvasEdgeSummary): CanvasSchemaEdgeSummary {
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    ...(edge.role === undefined ? {} : { role: edge.role }),
  }
}

interface CanvasStateValue {
  digest: string
  connected: boolean
  workspaceId?: string
  nodeCount: number
  edgeCount: number
  selectionCount: number
  hasSelectionImage: boolean
  nodes: CanvasSchemaNodeSummary[]
  edges: CanvasSchemaEdgeSummary[]
}

interface ViewCanvasValue {
  digest: string
  attachment?: ImageAttachmentRef
  nodeAttachments?: Array<{ nodeId: string; label?: string; attachment: ImageAttachmentRef }>
}

interface CanvasMutationToolValue {
  applied: boolean
  connected: boolean
  timedOut: boolean
  mutationId?: string
  createdNodeCount: number
  createdEdgeCount: number
  appliedNodeIds: string[]
  appliedEdgeIds: string[]
  skippedOps: { index: number; op: string; reason: string }[]
  message: string
}

function attachmentMeta(ref: ImageAttachmentRef): ImageAttachmentRef {
  return {
    attachmentId: ref.attachmentId,
    mediaType: ref.mediaType,
    bytes: ref.bytes,
    width: ref.width,
    height: ref.height,
    ...(ref.name === undefined ? {} : { name: ref.name }),
  }
}

/**
 * Resolve the mirrored canvas selection as an edit reference image for
 * edit_image's `canvas_selection` source. The screenshot comes straight from
 * the mirror's in-memory bytes — identical to what view_canvas shows the
 * model — and is never persisted here: reference images go to the image
 * provider, not the conversation.
 */
export async function resolveCanvasSelectionReferences(input: {
  mirror: CanvasMirror
  attachments: CanvasSelectionImageStore
  agent?: ReferenceImageAgent
  maxBytes?: number
  signal: AbortSignal
}): Promise<ResolvedReferenceImage[]> {
  const entry = input.mirror.latest()
  if (entry === undefined) {
    throw new Error('The image-gen workbench canvas is not connected. Ask the user to open the image-gen workbench (gallery tab or right-sidebar studio tab), switch to the infinite canvas view, and select the shapes to edit.')
  }
  if (entry.selectionCount === 0) {
    throw new Error('The image-gen workbench canvas has no selection to use as a reference image. Ask the user to select the shapes (for example their sketch) on the infinite canvas, then retry.')
  }

  if (entry.selectionStatus === 'preparing') throw new Error('Canvas selection is still preparing. Wait for the canvas status bar to report ready, then retry.')

  // Ordered attachment ids of conversation-generated images in the selection.
  const attachmentIds: string[] = []
  for (const item of entry.selectionItems) {
    if (item.kind !== 'image' || typeof item.attachmentId !== 'string' || item.attachmentId.length === 0) continue
    attachmentIds.push(item.attachmentId)
  }
  const fullCoverage = entry.selectionItems.length === entry.selectionCount

  // Prefer complete refs synchronized from canvas assets. Older clients still
  // resolve attachment ids through conversation history.
  const originals: ResolvedReferenceImage[] = []
  const conversationRefs = input.agent === undefined || attachmentIds.length === 0
    ? [] : findReferenceImages(input.agent.session.deriveMessages(), attachmentIds)
  for (const item of entry.selectionItems) {
    if (item.kind !== 'image') continue
    const ref = item.attachment ?? conversationRefs.find(candidate => candidate.attachmentId === item.attachmentId)
    if (ref !== undefined) {
      const stored = await input.attachments.readImage(ref, input.signal)
      if (input.maxBytes !== undefined && stored.data.byteLength > input.maxBytes) {
        throw new Error(`edit_image canvas selection image is too large (${stored.data.byteLength} bytes; maximum ${input.maxBytes})`)
      }
      originals.push({ data: stored.data, mediaType: stored.ref.mediaType })
    }
  }

  // Every selected shape is a conversation image we resolved: originals only,
  // so nothing gets downscaled through the screenshot composite.
  if (
    originals.length > 0
    && fullCoverage
    && entry.selectionItems.every(item => item.kind === 'image')
    && originals.length === entry.selectionCount
  ) {
    return originals
  }

  if (entry.selectionError !== undefined) throw new Error(`Canvas selection synchronization failed: ${entry.selectionError}. Retry from the canvas status bar; no selected references were omitted.`)

  const screenshot = readSelectionScreenshot(entry, input)
  if (screenshot !== undefined) return [...originals, screenshot]
  throw new Error('The image-gen workbench canvas selection has no usable reference image yet. Ask the user to keep the shapes selected for a moment longer (the canvas pushes a screenshot about a second after the selection settles), then retry.')
}

/** The mirrored selection screenshot bytes, or undefined when none was pushed. */
function readSelectionScreenshot(entry: CanvasMirrorEntry, input: {
  maxBytes?: number
}): ResolvedReferenceImage | undefined {
  const image = entry.selectionImage
  if (image === undefined) return undefined
  if (input.maxBytes !== undefined && image.data.byteLength > input.maxBytes) {
    throw new Error(`edit_image canvas selection screenshot is too large (${image.data.byteLength} bytes; maximum ${input.maxBytes})`)
  }
  return { data: image.data, mediaType: image.mediaType }
}
