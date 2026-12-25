/**
 * Pure helpers for image derivation lineage edges, branch layout, and z-order
 * layering on the React Flow canvas.
 */
import { MarkerType, type Edge } from '@xyflow/react'
import type { TlLandingItem } from '../tl/tl-canvas-bridge.js'
import type { CanvasImageNode, CanvasNode } from './canvas-types.js'

const DERIVED_GAP_X = 96
const DERIVED_GAP_Y = 36
const DEFAULT_SOURCE_WIDTH = 320
const DEFAULT_MAX_LABEL_CHARS = 18
const LINEAGE_EDGE_COLOR = '#4f6ef7'

/** Normalize and truncate an edge label so lineage pills stay compact. */
export function formatEdgeLabel(label: string | undefined, maxChars = DEFAULT_MAX_LABEL_CHARS): string | undefined {
  if (typeof label !== 'string') return undefined
  const collapsed = label.replace(/\s+/g, ' ').trim()
  if (collapsed.length === 0) return undefined
  if (collapsed.length <= maxChars) return collapsed
  return `${collapsed.slice(0, Math.max(1, maxChars - 1))}…`
}

/** Build a styled smoothstep arrow edge representing an image derivation/reference. */
export function createDerivationEdge(sourceId: string, targetId: string, label?: string): Edge {
  const formatted = formatEdgeLabel(label)
  return {
    id: `edge-${sourceId}->${targetId}`,
    source: sourceId,
    target: targetId,
    type: 'smoothstep',
    className: 'dsh-ig-rf-lineage-edge',
    markerEnd: {
      type: MarkerType.ArrowClosed,
      width: 16,
      height: 16,
      color: LINEAGE_EDGE_COLOR,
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
  if (branchCount === 0) {
    return { x, y: Math.round(source.position.y) }
  }
  const sameColumnBottom = existingNodes
    .filter(node => existingTargets.has(node.id))
    .reduce((maxBottom, node) => {
      const h = node.measured?.height ?? node.height ?? childSize.h
      return Math.max(maxBottom, node.position.y + h)
    }, source.position.y - DERIVED_GAP_Y)
  const y = Math.round(
    sameColumnBottom >= source.position.y
      ? sameColumnBottom + DERIVED_GAP_Y
      : source.position.y + branchCount * (childSize.h + DERIVED_GAP_Y),
  )
  return { x, y }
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

/** Compute a zIndex strictly above or below every other node on the canvas. */
export function computeNodeLayerZIndex(
  nodes: readonly CanvasNode[],
  targetId: string,
  direction: 'front' | 'back',
): number {
  const others = nodes.filter(node => node.id !== targetId)
  if (others.length === 0) return direction === 'front' ? 1 : -1
  if (direction === 'front') {
    const maxZ = others.reduce((max, node) => Math.max(max, node.zIndex ?? 0), 0)
    return maxZ + 1
  }
  const minZ = others.reduce((min, node) => Math.min(min, node.zIndex ?? 0), 0)
  return minZ - 1
}
