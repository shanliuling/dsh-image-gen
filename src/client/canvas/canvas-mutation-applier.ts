/**
 * Pure client-side applier for host-to-browser `CanvasMutationBatch` commands.
 *
 * Zero React or DOM dependencies so every invariant can be verified in Vitest:
 * - Zero auto-billing: new video nodes are ALWAYS `status: 'idle'`, new image
 *   nodes never carry `generating`, and upstream edits only mark completed
 *   downstream videos `stale: true`.
 * - Graph integrity: `connect` enforces `isValidWorkflowConnection`.
 * - Destructive guard: `remove_nodes` skips generated images / completed
 *   videos unless `allowDeleteMedia === true`.
 */
import type { Edge } from '@xyflow/react'
import type {
  CanvasEdgeRole,
  CanvasMutationBatch,
  CanvasMutationOp,
  CanvasMutationSkippedOp,
  VideoProvider,
} from '../../shared.js'
import { pickLocaleText, type UiLanguage } from '../locale-language.js'
import { autoLayoutCanvas, findFreePosition } from './canvas-layout.js'
import { createDerivationEdge } from './canvas-lineage.js'
import {
  fitAllOccupiedSections,
  nextSectionColor,
  orderSectionsFirst,
  pruneOrphanSectionRefs,
  SECTION_MIN_HEIGHT,
  SECTION_MIN_WIDTH,
  SECTION_Z_INDEX,
  withNodeSectionId,
} from './canvas-sections.js'
import type {
  CanvasImageNode,
  CanvasNode,
  CanvasNoteNode,
  CanvasPromptNode,
  CanvasSectionNode,
  CanvasVideoNode,
} from './canvas-types.js'
import {
  edgeRoleLabel,
  getEdgeRole,
  inferVideoRatio,
  isValidWorkflowConnection,
  markDownstreamVideosStale,
  videoNodeDisplaySize,
} from './canvas-video-workflow.js'

export interface DefaultVideoChannelHint {
  provider: VideoProvider
  channel?: string | undefined
  model?: string | undefined
}

export interface ApplyMutationOptions {
  lang: UiLanguage
  defaultVideoChannel?: DefaultVideoChannelHint | undefined
  /** Initial anchor used for `findFreePosition` when no `auto_layout` runs. */
  anchor?: { x: number; y: number } | undefined
}

export interface ApplyMutationResult {
  nodes: CanvasNode[]
  edges: Edge[]
  appliedNodeIds: string[]
  appliedEdgeIds: string[]
  removedNodeIds: string[]
  /** Generatable image/video node IDs whose prompt/ratio/seconds were rewritten by update_node. */
  revisedNodeIds: string[]
  skippedOps: CanvasMutationSkippedOp[]
  focusNodeIds: string[]
  selectNodeIds: string[]
  /** IDs of newly added nodes carrying an attachment whose preview URL needs rehydration. */
  rehydrateNodeIds: string[]
  changed: boolean
}

function draftImageBox(ratio: string): { w: number; h: number } {
  switch (ratio) {
    case '16:9': return { w: 320, h: 180 }
    case '9:16': return { w: 196, h: 348 }
    case '4:3': return { w: 288, h: 216 }
    case '3:4': return { w: 216, h: 288 }
    default: return { w: 256, h: 256 }
  }
}

function isProtectedMediaNode(node: CanvasNode): boolean {
  if (node.type === 'video') {
    return node.data.status === 'completed' || node.data.asset !== undefined
  }
  if (node.type === 'image') {
    return node.data.attachment !== undefined || node.data.src.length > 0
  }
  return false
}

function validateExplicitRole(
  source: CanvasNode,
  target: CanvasNode,
  role: 'first' | 'last' | 'reference' | 'style',
  existingEdges: readonly Edge[],
): { ok: true; role: CanvasEdgeRole } | { ok: false; reason: string } {
  if (role === 'style') {
    if (source.type === 'prompt' && (target.type === 'image' || target.type === 'video')) {
      return { ok: true, role: 'style' }
    }
    return { ok: false, reason: 'invalid-style-pair' }
  }
  if (role === 'reference') {
    if (source.type === 'image' && target.type === 'image') {
      return { ok: true, role: 'reference' }
    }
    return { ok: false, reason: 'invalid-reference-pair' }
  }
  if (source.type !== 'image' || target.type !== 'video') {
    return { ok: false, reason: 'invalid-frame-pair' }
  }
  const taken = existingEdges.some(edge => edge.target === target.id && getEdgeRole(edge) === role)
  if (taken) return { ok: false, reason: `video-${role}-frame-occupied` }
  return { ok: true, role }
}

function applyAddNode(
  op: Extract<CanvasMutationOp, { op: 'add_node' }>,
  nodes: CanvasNode[],
  options: ApplyMutationOptions,
): { node?: CanvasNode; skipReason?: string; needsRehydrate?: boolean } {
  if (nodes.some(node => node.id === op.id)) {
    return { skipReason: 'duplicate-node-id' }
  }
  const anchor = options.anchor ?? { x: 0, y: 0 }

  if (op.nodeType === 'section') {
    const size = { w: SECTION_MIN_WIDTH, h: SECTION_MIN_HEIGHT }
    const position = findFreePosition(anchor, size, nodes, { gapX: 100, gapY: 100 })
    const section: CanvasSectionNode = {
      id: op.id,
      type: 'section',
      position,
      width: size.w,
      height: size.h,
      style: { width: size.w, height: size.h },
      zIndex: SECTION_Z_INDEX,
      data: {
        kind: 'section',
        title: op.title || pickLocaleText(options.lang, { zh: '工作区', en: 'Workspace' }),
        color: op.color ?? nextSectionColor(nodes),
      },
    }
    return { node: section }
  }

  const sectionId = op.sectionId && nodes.some(n => n.type === 'section' && n.id === op.sectionId)
    ? op.sectionId
    : undefined
  const findPosOpts = sectionId === undefined ? undefined : { ignoreSectionId: sectionId }

  if (op.nodeType === 'prompt') {
    const size = { w: 248, h: 210 }
    const position = findFreePosition(anchor, size, nodes, findPosOpts)
    const node: CanvasPromptNode = {
      id: op.id,
      type: 'prompt',
      position,
      width: size.w,
      height: size.h,
      style: { width: size.w, height: size.h },
      data: {
        kind: 'prompt',
        ...(sectionId === undefined ? {} : { sectionId }),
        title: op.title || pickLocaleText(options.lang, { zh: '角色 / 风格卡', en: 'Character / Style' }),
        prompt: op.prompt ?? '',
        ...(op.attachment === undefined ? {} : {
          attachment: op.attachment,
          attachmentId: String(op.attachment.attachmentId),
          naturalWidth: op.attachment.width,
          naturalHeight: op.attachment.height,
        }),
      },
    }
    return { node, needsRehydrate: op.attachment !== undefined }
  }

  if (op.nodeType === 'image') {
    const ratio = op.ratio || (op.attachment ? inferVideoRatio(op.attachment.width, op.attachment.height) : '16:9')
    const size = draftImageBox(ratio)
    const position = findFreePosition(anchor, size, nodes, findPosOpts)
    const node: CanvasImageNode = {
      id: op.id,
      type: 'image',
      position,
      width: size.w,
      height: size.h,
      style: { width: size.w, height: size.h },
      data: {
        kind: 'image',
        ...(sectionId === undefined ? {} : { sectionId }),
        src: '',
        ...(op.title ? { title: op.title } : {}),
        ratio,
        naturalWidth: op.attachment?.width ?? size.w,
        naturalHeight: op.attachment?.height ?? size.h,
        prompt: op.prompt ?? '',
        ...(op.attachment === undefined ? {} : {
          attachment: op.attachment,
          attachmentId: String(op.attachment.attachmentId),
        }),
      },
    }
    return { node, needsRehydrate: op.attachment !== undefined }
  }

  if (op.nodeType === 'video') {
    const ratio = op.ratio || '16:9'
    const size = videoNodeDisplaySize(ratio)
    const position = findFreePosition(anchor, size, nodes, findPosOpts)
    const chan = options.defaultVideoChannel
    const node: CanvasVideoNode = {
      id: op.id,
      type: 'video',
      position,
      width: size.w,
      height: size.h,
      style: { width: size.w, height: size.h },
      data: {
        kind: 'video',
        ...(sectionId === undefined ? {} : { sectionId }),
        title: op.title || pickLocaleText(options.lang, { zh: '视频镜头', en: 'Video shot' }),
        prompt: op.prompt ?? '',
        size: ratio,
        seconds: op.seconds || '5',
        // Cost-safety invariant: Agent-created video nodes always start as idle drafts.
        status: 'idle',
        ...(chan === undefined ? {} : {
          provider: chan.provider,
          ...(chan.provider === 'openai-compat' && chan.channel ? { channel: chan.channel } : {}),
          ...(chan.model ? { model: chan.model } : {}),
        }),
      },
    }
    return { node }
  }

  const size = { w: 220, h: 140 }
  const position = findFreePosition(anchor, size, nodes, findPosOpts)
  const note: CanvasNoteNode = {
    id: op.id,
    type: 'note',
    position,
    width: size.w,
    height: size.h,
    style: { width: size.w, height: size.h },
    data: {
      kind: 'note',
      ...(sectionId === undefined ? {} : { sectionId }),
      text: op.text ?? op.prompt ?? op.title ?? '',
      bgColor: op.bgColor || '#fef3c7',
    },
  }
  return { node: note }
}

/** Apply one validated mutation batch purely and deterministically. */
export function applyCanvasMutationBatch(
  state: { nodes: readonly CanvasNode[]; edges: readonly Edge[] },
  batch: CanvasMutationBatch,
  options: ApplyMutationOptions,
): ApplyMutationResult {
  let nodes: CanvasNode[] = [...state.nodes]
  let edges: Edge[] = [...state.edges]
  const appliedNodeIds: string[] = []
  const appliedEdgeIds: string[] = []
  const removedNodeIds: string[] = []
  const revisedNodeIds: string[] = []
  const skippedOps: CanvasMutationSkippedOp[] = []
  const focusNodeIds: string[] = []
  const selectNodeIds: string[] = []
  const rehydrateNodeIds: string[] = []
  let changed = false

  const skip = (index: number, op: CanvasMutationOp['op'], reason: string): void => {
    skippedOps.push({ index, op, reason })
  }

  for (const [index, op] of batch.ops.entries()) {
    switch (op.op) {
      case 'add_node': {
        const res = applyAddNode(op, nodes, options)
        if (res.node === undefined) {
          skip(index, op.op, res.skipReason ?? 'skipped')
          break
        }
        nodes = [...nodes, res.node]
        appliedNodeIds.push(res.node.id)
        if (res.needsRehydrate === true) rehydrateNodeIds.push(res.node.id)
        changed = true
        break
      }

      case 'update_node': {
        const target = nodes.find(n => n.id === op.nodeId)
        if (target === undefined) {
          skip(index, op.op, 'node-not-found')
          break
        }
        let upstreamChanged = false
        let nodeRevised = false
        const targetSectionId = op.sectionId === undefined
          ? undefined
          : op.sectionId === null
            ? null
            : nodes.some(n => n.type === 'section' && n.id === op.sectionId)
              ? op.sectionId
              : undefined
        nodes = nodes.map(node => {
          if (node.id !== op.nodeId) return node
          if (node.type === 'section') {
            return {
              ...node,
              data: {
                ...node.data,
                ...(op.title === undefined ? {} : { title: op.title }),
                ...(op.color === undefined ? {} : { color: op.color }),
              },
            }
          }
          let updated: CanvasNode = node
          if (node.type === 'prompt') {
            if (op.prompt !== undefined && op.prompt !== node.data.prompt) upstreamChanged = true
            updated = {
              ...node,
              data: {
                ...node.data,
                ...(op.title === undefined ? {} : { title: op.title }),
                ...(op.prompt === undefined ? {} : { prompt: op.prompt }),
              },
            }
          } else if (node.type === 'image') {
            const promptChanged = op.prompt !== undefined && op.prompt !== (node.data.prompt ?? '')
            const ratioChanged = op.ratio !== undefined && op.ratio !== node.data.ratio
            if (promptChanged) upstreamChanged = true
            if (promptChanged || ratioChanged) nodeRevised = true
            const nextRatio = op.ratio ?? node.data.ratio
            const nextBox = op.ratio !== undefined && node.data.src.length === 0 && node.data.attachment === undefined
              ? draftImageBox(op.ratio)
              : undefined
            updated = {
              ...node,
              ...(nextBox === undefined ? {} : { width: nextBox.w, height: nextBox.h, style: { width: nextBox.w, height: nextBox.h } }),
              data: {
                ...node.data,
                ...(op.title === undefined ? {} : { title: op.title }),
                ...(op.prompt === undefined ? {} : { prompt: op.prompt }),
                ...(nextRatio === undefined ? {} : { ratio: nextRatio }),
                ...(promptChanged || ratioChanged
                  ? {
                      agentRevision: {
                        updatedAt: Date.now(),
                        ...(node.data.prompt ? { previousPrompt: node.data.prompt } : {}),
                        ...(op.reviewNote ? { note: op.reviewNote } : {}),
                      },
                    }
                  : {}),
              },
            }
          } else if (node.type === 'video') {
            const promptChanged = op.prompt !== undefined && op.prompt !== node.data.prompt
            const ratioChanged = op.ratio !== undefined && op.ratio !== node.data.size
            const secondsChanged = op.seconds !== undefined && op.seconds !== node.data.seconds
            const specChanged = promptChanged || ratioChanged || secondsChanged
            if (specChanged) nodeRevised = true
            const nextSize = op.ratio ?? node.data.size
            const nextDim = ratioChanged
              ? videoNodeDisplaySize(op.ratio!)
              : undefined
            updated = {
              ...node,
              ...(nextDim === undefined ? {} : { width: nextDim.w, height: nextDim.h, style: { width: nextDim.w, height: nextDim.h } }),
              data: {
                ...node.data,
                ...(op.title === undefined ? {} : { title: op.title }),
                ...(op.prompt === undefined ? {} : { prompt: op.prompt }),
                size: nextSize,
                ...(op.seconds === undefined ? {} : { seconds: op.seconds }),
                ...(specChanged && node.data.status === 'completed' ? { stale: true } : {}),
                ...(specChanged
                  ? {
                      agentRevision: {
                        updatedAt: Date.now(),
                        ...(node.data.prompt ? { previousPrompt: node.data.prompt } : {}),
                        ...(op.reviewNote ? { note: op.reviewNote } : {}),
                      },
                    }
                  : {}),
              },
            }
          } else if (node.type === 'note') {
            updated = {
              ...node,
              data: {
                ...node.data,
                ...(op.text !== undefined ? { text: op.text } : op.prompt !== undefined ? { text: op.prompt } : {}),
              },
            }
          }
          if (targetSectionId !== undefined) {
            updated = withNodeSectionId(updated, targetSectionId === null ? undefined : targetSectionId)
          }
          return updated
        })
        if (
          target.type !== 'prompt'
          && target.type !== 'image'
          && target.type !== 'video'
          && target.type !== 'note'
          && target.type !== 'section'
          && targetSectionId === undefined
        ) {
          skip(index, op.op, 'unsupported-node-type')
          break
        }
        if (upstreamChanged) {
          nodes = markDownstreamVideosStale(op.nodeId, nodes, edges)
        }
        if (nodeRevised && !revisedNodeIds.includes(op.nodeId)) {
          revisedNodeIds.push(op.nodeId)
        }
        appliedNodeIds.push(op.nodeId)
        changed = true
        break
      }

      case 'connect': {
        const source = nodes.find(n => n.id === op.sourceId)
        const target = nodes.find(n => n.id === op.targetId)
        const baseCheck = isValidWorkflowConnection(source, target, edges)
        if (!baseCheck.ok) {
          skip(index, op.op, baseCheck.reason)
          break
        }
        let role: CanvasEdgeRole = baseCheck.role
        if (op.role !== undefined && source !== undefined && target !== undefined) {
          const explicitCheck = validateExplicitRole(source, target, op.role, edges)
          if (!explicitCheck.ok) {
            skip(index, op.op, explicitCheck.reason)
            break
          }
          role = explicitCheck.role
        }
        const edge = createDerivationEdge(op.sourceId, op.targetId, edgeRoleLabel(role, options.lang), { role })
        edges = [...edges, edge]
        if (target?.type === 'video' && target.data.status === 'completed') {
          nodes = nodes.map(n =>
            n.id === target.id && n.type === 'video'
              ? { ...n, data: { ...n.data, stale: true } }
              : n,
          )
        }
        appliedEdgeIds.push(edge.id)
        changed = true
        break
      }

      case 'disconnect': {
        const matched = edges.filter(edge => {
          if (op.edgeId !== undefined && edge.id === op.edgeId) return true
          if (op.sourceId !== undefined && op.targetId !== undefined) {
            return edge.source === op.sourceId && edge.target === op.targetId
          }
          return false
        })
        if (matched.length === 0) {
          skip(index, op.op, 'edge-not-found')
          break
        }
        const removedIds = new Set(matched.map(e => e.id))
        const affectedTargets = new Set(matched.map(e => e.target))
        edges = edges.filter(edge => !removedIds.has(edge.id))
        nodes = nodes.map(node =>
          affectedTargets.has(node.id) && node.type === 'video' && node.data.status === 'completed'
            ? { ...node, data: { ...node.data, stale: true } }
            : node,
        )
        changed = true
        break
      }

      case 'remove_nodes': {
        const removeSet = new Set<string>()
        for (const id of op.nodeIds) {
          const target = nodes.find(n => n.id === id)
          if (target === undefined) {
            skip(index, op.op, `node-not-found:${id}`)
            continue
          }
          if (op.allowDeleteMedia !== true && isProtectedMediaNode(target)) {
            skip(index, op.op, `media-protected:${id}`)
            continue
          }
          removeSet.add(id)
        }
        if (removeSet.size > 0) {
          nodes = pruneOrphanSectionRefs(nodes.filter(node => !removeSet.has(node.id)))
          edges = edges.filter(edge => !removeSet.has(edge.source) && !removeSet.has(edge.target))
          removedNodeIds.push(...removeSet)
          changed = true
        }
        break
      }

      case 'auto_layout': {
        if (nodes.length >= 2) {
          nodes = autoLayoutCanvas(
            nodes,
            edges,
            op.sectionId === undefined ? undefined : { onlySectionId: op.sectionId },
          )
          changed = true
        }
        break
      }

      case 'focus_nodes': {
        const liveIds = new Set(nodes.map(n => n.id))
        if (op.nodeIds !== undefined) {
          for (const id of op.nodeIds) {
            if (liveIds.has(id) && !focusNodeIds.includes(id)) focusNodeIds.push(id)
          }
        }
        if (op.selectIds !== undefined) {
          for (const id of op.selectIds) {
            if (liveIds.has(id) && !selectNodeIds.includes(id)) selectNodeIds.push(id)
          }
        }
        break
      }
    }
  }

  if (changed && nodes.some(n => n.type === 'section')) {
    const ranAutoLayout = batch.ops.some(op => op.op === 'auto_layout')
    nodes = ranAutoLayout ? orderSectionsFirst(nodes) : fitAllOccupiedSections(nodes, { shrink: false })
  }

  if (selectNodeIds.length > 0) {
    const selectSet = new Set(selectNodeIds)
    nodes = nodes.map(node => ({ ...node, selected: selectSet.has(node.id) }))
    changed = true
  }

  return {
    nodes,
    edges,
    appliedNodeIds,
    appliedEdgeIds,
    removedNodeIds,
    revisedNodeIds,
    skippedOps,
    focusNodeIds,
    selectNodeIds,
    rehydrateNodeIds,
    changed,
  }
}
