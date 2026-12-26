/**
 * Pure collision-avoidance and topological auto-layout helpers for the React Flow
 * infinite canvas. Reused by manual toolbar creation, gallery landings,
 * derivation chaining, and future Agent storyboard orchestration.
 */
import type { Edge } from '@xyflow/react'
import type { CanvasNode } from './canvas-types.js'
import { sortByReadingOrder } from './canvas-video-workflow.js'

export interface LayoutRect {
  x: number
  y: number
  w: number
  h: number
}

const DEFAULT_NODE_SIZES: Record<CanvasNode['type'], { w: number; h: number }> = {
  image: { w: 320, h: 200 },
  video: { w: 340, h: 208 },
  prompt: { w: 248, h: 210 },
  note: { w: 220, h: 140 },
  draw: { w: 200, h: 120 },
  geo: { w: 200, h: 120 },
}

const COL_GAP = 120
const ROW_GAP = 64
const ISOLATED_GAP_X = 56
const ISOLATED_GAP_Y = 64
const ISOLATED_SECTION_GAP = 110
const ISOLATED_COLS = 4

/** Return the world-space bounding rectangle of a canvas node. */
export function nodeLayoutRect(node: CanvasNode): LayoutRect {
  const fallback = DEFAULT_NODE_SIZES[node.type]
  const w = Math.max(16, node.measured?.width ?? node.width ?? fallback.w)
  const h = Math.max(16, node.measured?.height ?? node.height ?? fallback.h)
  return {
    x: node.position.x,
    y: node.position.y,
    w,
    h,
  }
}

/** Check whether two rectangles overlap when expanded by horizontal/vertical breathing gaps. */
export function rectsOverlap(a: LayoutRect, b: LayoutRect, gapX = 40, gapY = 48): boolean {
  return (
    a.x < b.x + b.w + gapX
    && a.x + a.w + gapX > b.x
    && a.y < b.y + b.h + gapY
    && a.y + a.h + gapY > b.y
  )
}

/**
 * Find the nearest non-overlapping top-left position starting at `preferred`.
 * Shifts right past colliding nodes, wrapping cleanly to the next row when
 * exceeding `maxRowWidth`.
 */
export function findFreePosition(
  preferred: { x: number; y: number },
  size: { w: number; h: number },
  existingNodes: readonly CanvasNode[],
  options?: { gapX?: number | undefined; gapY?: number | undefined; maxRowWidth?: number | undefined },
): { x: number; y: number } {
  const gapX = options?.gapX ?? 40
  const gapY = options?.gapY ?? 48
  const maxRowWidth = options?.maxRowWidth ?? 1400
  const startX = Math.round(preferred.x)
  let x = startX
  let y = Math.round(preferred.y)

  if (existingNodes.length === 0) return { x, y }

  const obstacles = existingNodes.map(nodeLayoutRect)
  let rowBottom = y + size.h

  for (let step = 0; step < 200; step++) {
    const candidate: LayoutRect = { x, y, w: size.w, h: size.h }
    const hits = obstacles.filter(rect => rectsOverlap(candidate, rect, gapX, gapY))
    if (hits.length === 0) return { x, y }

    let rightmost = x
    for (const hit of hits) {
      rightmost = Math.max(rightmost, hit.x + hit.w + gapX)
      rowBottom = Math.max(rowBottom, hit.y + hit.h)
    }

    if (rightmost - startX > maxRowWidth) {
      x = startX
      y = Math.round(rowBottom + gapY)
      rowBottom = y + size.h
    } else {
      x = Math.round(rightmost)
    }
  }

  return { x, y }
}

/**
 * Preserve the left-to-right column `x` for derived nodes while pushing `y`
 * down past any unrelated node occupying the same slot.
 */
export function avoidColumnCollision(
  preferred: { x: number; y: number },
  size: { w: number; h: number },
  existingNodes: readonly CanvasNode[],
  options?: { excludeId?: string | undefined; gapX?: number | undefined; gapY?: number | undefined },
): { x: number; y: number } {
  const excludeId = options?.excludeId
  const gapX = options?.gapX ?? 24
  const gapY = options?.gapY ?? 36
  const x = Math.round(preferred.x)
  let y = Math.round(preferred.y)

  const obstacles = existingNodes
    .filter(node => node.id !== excludeId)
    .map(nodeLayoutRect)

  for (let step = 0; step < 200; step++) {
    const candidate: LayoutRect = { x, y, w: size.w, h: size.h }
    const hits = obstacles.filter(rect => rectsOverlap(candidate, rect, gapX, gapY))
    if (hits.length === 0) return { x, y }
    let nextY = y
    for (const hit of hits) {
      nextY = Math.max(nextY, hit.y + hit.h + gapY)
    }
    if (nextY <= y) break
    y = Math.round(nextY)
  }

  return { x, y }
}

/**
 * Organize the canvas into non-overlapping left-to-right DAG workflow columns
 * (style cards → images → videos → extracted frames → next shots), with any
 * isolated nodes arranged cleanly in a grid row underneath.
 */
export function autoLayoutCanvas(nodes: readonly CanvasNode[], edges: readonly Edge[]): CanvasNode[] {
  if (nodes.length <= 1) return [...nodes]

  const nodeById = new Map<string, CanvasNode>()
  for (const node of nodes) nodeById.set(node.id, node)

  const validEdges: { source: string; target: string }[] = []
  const connectedIds = new Set<string>()
  const incoming = new Map<string, string[]>()
  const outgoing = new Map<string, string[]>()
  for (const edge of edges) {
    if (edge.source === edge.target) continue
    if (!nodeById.has(edge.source) || !nodeById.has(edge.target)) continue
    validEdges.push({ source: edge.source, target: edge.target })
    connectedIds.add(edge.source)
    connectedIds.add(edge.target)
    const inc = incoming.get(edge.target)
    if (inc) inc.push(edge.source)
    else incoming.set(edge.target, [edge.source])
    const out = outgoing.get(edge.source)
    if (out) out.push(edge.target)
    else outgoing.set(edge.source, [edge.target])
  }

  const nextPositions = new Map<string, { x: number; y: number }>()
  let workflowBottom = 0
  let hasWorkflow = false

  const connectedNodes = nodes.filter(node => connectedIds.has(node.id))
  if (connectedNodes.length > 0) {
    hasWorkflow = true
    const rank = new Map<string, number>()
    for (const node of connectedNodes) rank.set(node.id, 0)

    // Longest-path layering capped at node count to stay safe even on cyclic graphs.
    const maxPasses = connectedNodes.length
    for (let pass = 0; pass < maxPasses; pass++) {
      let changed = false
      for (const edge of validEdges) {
        const srcRank = rank.get(edge.source) ?? 0
        const tgtRank = rank.get(edge.target) ?? 0
        if (tgtRank < srcRank + 1) {
          rank.set(edge.target, srcRank + 1)
          changed = true
        }
      }
      if (!changed) break
    }

    // Group connected nodes into ordered columns by rank.
    const columns = new Map<number, CanvasNode[]>()
    for (const node of connectedNodes) {
      const col = rank.get(node.id) ?? 0
      const bucket = columns.get(col)
      if (bucket) bucket.push(node)
      else columns.set(col, [node])
    }

    const sortedRanks = [...columns.keys()].sort((a, b) => a - b)
    const colWidths = new Map<number, number>()
    const colHeights = new Map<number, number>()
    const orderedCols = new Map<number, CanvasNode[]>()
    const placedCenterY = new Map<string, number>()

    // Sort nodes within each column by parent barycenter, falling back to reading order.
    let maxColHeight = 0
    for (const r of sortedRanks) {
      const bucket = columns.get(r) ?? []
      const sorted = [...bucket].sort((a, b) => {
        const avgParentY = (node: CanvasNode): number | null => {
          const parents = incoming.get(node.id) ?? []
          const ys = parents
            .map(pid => placedCenterY.get(pid))
            .filter((v): v is number => v !== undefined)
          if (ys.length === 0) return null
          return ys.reduce((sum, v) => sum + v, 0) / ys.length
        }
        const pa = avgParentY(a)
        const pb = avgParentY(b)
        if (pa !== null && pb !== null && Math.abs(pa - pb) > 1) return pa - pb
        if (pa !== null && pb === null) return -1
        if (pa === null && pb !== null) return 1
        // Keep prompt/style cards near the top of root columns.
        if (r === 0 && a.type !== b.type) {
          if (a.type === 'prompt') return -1
          if (b.type === 'prompt') return 1
        }
        if (Math.abs(a.position.y - b.position.y) > 1) return a.position.y - b.position.y
        if (Math.abs(a.position.x - b.position.x) > 1) return a.position.x - b.position.x
        return a.id.localeCompare(b.id)
      })
      orderedCols.set(r, sorted)

      let maxW = 0
      let totalH = 0
      for (let i = 0; i < sorted.length; i++) {
        const rect = nodeLayoutRect(sorted[i]!)
        maxW = Math.max(maxW, rect.w)
        totalH += rect.h + (i > 0 ? ROW_GAP : 0)
      }
      colWidths.set(r, maxW)
      colHeights.set(r, totalH)
      maxColHeight = Math.max(maxColHeight, totalH)

      let previewY = 0
      for (const node of sorted) {
        const rect = nodeLayoutRect(node)
        placedCenterY.set(node.id, previewY + rect.h / 2)
        previewY += rect.h + ROW_GAP
      }
    }

    let cursorX = 0
    for (const r of sortedRanks) {
      const colNodes = orderedCols.get(r) ?? []
      const colH = colHeights.get(r) ?? 0
      let cursorY = Math.round((maxColHeight - colH) / 2)
      for (const node of colNodes) {
        const rect = nodeLayoutRect(node)
        nextPositions.set(node.id, { x: Math.round(cursorX), y: Math.round(cursorY) })
        cursorY += rect.h + ROW_GAP
        workflowBottom = Math.max(workflowBottom, cursorY - ROW_GAP)
      }
      cursorX += (colWidths.get(r) ?? 320) + COL_GAP
    }
  }

  // Place isolated nodes in a tidy grid underneath the connected workflow.
  const isolated = sortByReadingOrder(nodes.filter(node => !connectedIds.has(node.id)))
  if (isolated.length > 0) {
    let cursorX = 0
    let cursorY = hasWorkflow ? Math.round(workflowBottom + ISOLATED_SECTION_GAP) : 0
    let rowMaxH = 0
    for (let i = 0; i < isolated.length; i++) {
      if (i > 0 && i % ISOLATED_COLS === 0) {
        cursorX = 0
        cursorY += rowMaxH + ISOLATED_GAP_Y
        rowMaxH = 0
      }
      const node = isolated[i]!
      const rect = nodeLayoutRect(node)
      nextPositions.set(node.id, { x: Math.round(cursorX), y: Math.round(cursorY) })
      cursorX += rect.w + ISOLATED_GAP_X
      rowMaxH = Math.max(rowMaxH, rect.h)
    }
  }

  return nodes.map(node => {
    const pos = nextPositions.get(node.id)
    if (pos === undefined) return node
    return { ...node, position: pos }
  })
}
