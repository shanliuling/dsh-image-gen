/**
 * Pure helpers for image derivation lineage edges, branch layout, and z-order
 * layering on the React Flow canvas.
 */
import { MarkerType, type Edge } from '@xyflow/react'
import type { TlLandingItem } from '../tl/tl-canvas-bridge.js'
import { avoidColumnCollision } from './canvas-layout.js'
import type { CanvasEdgeData, CanvasEdgeRole, CanvasImageNode, CanvasNode } from './canvas-types.js'

const DERIVED_GAP_X = 148
const DERIVED_GAP_Y = 36
const DEFAULT_SOURCE_WIDTH = 320
const DEFAULT_MAX_LABEL_CHARS = 18
const LINEAGE_EDGE_COLOR = '#4f6ef7'
const STYLE_EDGE_COLOR = '#d97706'
const TAIL_EDGE_COLOR = '#10b981'
const LAST_FRAME_EDGE_COLOR = '#7c3aed'

function edgeStyleForRole(role: CanvasEdgeRole | undefined, pending: boolean): { className: string; color: string } {
  const pendingCls = pending ? ' is-pending' : ''
  switch (role) {
    case 'style':
      return { className: `dsh-ig-rf-lineage-edge is-style${pendingCls}`, color: STYLE_EDGE_COLOR }
    case 'tail':
      return { className: `dsh-ig-rf-lineage-edge is-tail${pendingCls}`, color: TAIL_EDGE_COLOR }
    case 'last':
      return { className: `dsh-ig-rf-lineage-edge is-video-link is-last${pendingCls}`, color: LAST_FRAME_EDGE_COLOR }
    case 'first':
    case 'reference':
      return { className: `dsh-ig-rf-lineage-edge is-video-link${pendingCls}`, color: LINEAGE_EDGE_COLOR }
    default:
      return { className: `dsh-ig-rf-lineage-edge${pendingCls}`, color: LINEAGE_EDGE_COLOR }
  }
}

/** Normalize and truncate an edge label so lineage pills stay compact. */
export function formatEdgeLabel(label: string | undefined, maxChars = DEFAULT_MAX_LABEL_CHARS): string | undefined {
  if (typeof label !== 'string') return undefined
  const collapsed = label.replace(/\s+/g, ' ').trim()
  if (collapsed.length === 0) return undefined
  if (collapsed.length <= maxChars) return collapsed
  return `${collapsed.slice(0, Math.max(1, maxChars - 1))}…`
}

/** Build a styled edge representing an image derivation/reference or workflow link. */
export function createDerivationEdge(
  sourceId: string,
  targetId: string,
  label?: string,
  options?: { pending?: boolean; role?: CanvasEdgeRole | undefined },
): Edge<CanvasEdgeData> {
  const pending = options?.pending === true
  const role = options?.role
  if (role !== undefined) {
    // Workflow edges use clean cubic Bezier curves with no flowchart label boxes or arrowheads.
    return {
      id: `edge-${sourceId}->${targetId}`,
      source: sourceId,
      target: targetId,
      type: 'default',
      animated: pending,
      className: `dsh-ig-rf-lineage-edge is-workflow is-${role}${pending ? ' is-pending' : ''}`,
      data: { role },
    }
  }
  const formatted = formatEdgeLabel(label)
  const { className, color } = edgeStyleForRole(role, pending)
  return {
    id: `edge-${sourceId}->${targetId}`,
    source: sourceId,
    target: targetId,
    type: 'smoothstep',
    animated: pending,
    className,
    markerEnd: {
      type: MarkerType.ArrowClosed,
      width: 16,
      height: 16,
      color,
    },
    ...(formatted === undefined
      ? {}
      : {
          label: formatted,
          labelShowBg: true,
          labelBgPadding: [6, 3] as [number, number],
          labelBgBorderRadius: 6,
        }),
  }
}

/**
 * Place a newly derived image to the right of its source node, offsetting each
 * sibling branch vertically so repeated edits never stack on top of each other.
 */
export function nextDerivedPosition(
  source: CanvasNode,
  childSize: { w: number; h: number },
  existingEdges: readonly Edge[],
  existingNodes: readonly CanvasNode[],
): { x: number; y: number } {
  const sourceW = source.measured?.width ?? source.width ?? DEFAULT_SOURCE_WIDTH
  const x = Math.round(source.position.x + sourceW + DERIVED_GAP_X)
  const existingTargets = new Set(
    existingEdges.filter(edge => edge.source === source.id).map(edge => edge.target),
  )
  const branchCount = existingTargets.size
  let y = Math.round(source.position.y)
  if (branchCount > 0) {
    const sameColumnBottom = existingNodes
      .filter(node => existingTargets.has(node.id))
      .reduce((maxBottom, node) => {
        const h = node.measured?.height ?? node.height ?? childSize.h
        return Math.max(maxBottom, node.position.y + h)
      }, source.position.y - DERIVED_GAP_Y)
    y = Math.round(
      sameColumnBottom >= source.position.y
        ? sameColumnBottom + DERIVED_GAP_Y
        : source.position.y + branchCount * (childSize.h + DERIVED_GAP_Y),
    )
  }
  return avoidColumnCollision({ x, y }, childSize, existingNodes, {
    excludeId: source.id,
    ignoreSectionId: source.type !== 'section' ? source.data.sectionId : undefined,
    gapX: 24,
    gapY: DERIVED_GAP_Y,
  })
}

/** Build missing lineage edges for landed images whose source attachment is already on canvas. */
export function buildLineageEdgesForLandedNodes(
  existingNodes: readonly CanvasNode[],
  addedNodes: readonly CanvasImageNode[],
  itemsByGalleryId: ReadonlyMap<string, TlLandingItem>,
  existingEdges: readonly Edge[],
): Edge[] {
  const byAttachmentId = new Map<string, CanvasImageNode>()
  for (const node of [...existingNodes, ...addedNodes]) {
    if (node.type !== 'image') continue
    const attId = node.data.attachmentId ?? node.data.attachment?.attachmentId
    if (attId && !byAttachmentId.has(attId)) {
      byAttachmentId.set(attId, node)
    }
  }
  const edgeIds = new Set(existingEdges.map(edge => edge.id))
  const created: Edge[] = []

  for (const node of addedNodes) {
    const galleryId = node.data.galleryId
    if (!galleryId) continue
    const item = itemsByGalleryId.get(galleryId)
    const sourceIds = item?.sourceAttachmentIds
    if (!sourceIds || sourceIds.length === 0) continue
    for (const sourceAttId of sourceIds) {
      const sourceNode = byAttachmentId.get(sourceAttId)
      if (!sourceNode || sourceNode.id === node.id) continue
      const edge = createDerivationEdge(sourceNode.id, node.id, item?.prompt)
      if (edgeIds.has(edge.id)) continue
      edgeIds.add(edge.id)
      created.push(edge)
    }
  }
  return created
}
