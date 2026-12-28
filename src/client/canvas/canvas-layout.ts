/**
 * Pure collision-avoidance and topological auto-layout helpers for the React Flow
 * infinite canvas. Reused by manual toolbar creation, gallery landings,
 * derivation chaining, and future Agent storyboard orchestration.
 */
import type { Edge } from '@xyflow/react'
import {
  computeSectionBounds,
  getNodeSectionId,
  orderSectionsFirst,
  SECTION_BOTTOM_PAD,
  SECTION_HEADER_TOP_PAD,
  SECTION_MIN_HEIGHT,
  SECTION_MIN_WIDTH,
  SECTION_SIDE_PAD,
} from './canvas-sections.js'
import type { CanvasNode, CanvasSectionNode } from './canvas-types.js'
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
  text: { w: 220, h: 52 },
  draw: { w: 200, h: 120 },
  geo: { w: 200, h: 120 },
  arrow: { w: 160, h: 80 },
  section: { w: 560, h: 360 },
}

const COL_GAP = 120
const ROW_GAP = 64
const ISOLATED_GAP_X = 56
const ISOLATED_GAP_Y = 64
const ISOLATED_SECTION_GAP = 110
const ISOLATED_COLS = 4
const SECTION_PACK_GAP_X = 120
const SECTION_PACK_GAP_Y = 110
const MAX_SECTION_ROW_WIDTH = 2600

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
  options?: {
    gapX?: number | undefined
    gapY?: number | undefined
    maxRowWidth?: number | undefined
    /** Ignore a specific section backdrop when placing one of its own member nodes. */
    ignoreSectionId?: string | undefined
  },
): { x: number; y: number } {
  const gapX = options?.gapX ?? 40
  const gapY = options?.gapY ?? 48
  const maxRowWidth = options?.maxRowWidth ?? 1400
  const ignoreSectionId = options?.ignoreSectionId
  const startX = Math.round(preferred.x)
  let x = startX
  let y = Math.round(preferred.y)

  const relevantNodes = ignoreSectionId === undefined
    ? existingNodes
    : existingNodes.filter(node => !(node.type === 'section' && node.id === ignoreSectionId))
  if (relevantNodes.length === 0) return { x, y }

  const obstacles = relevantNodes.map(nodeLayoutRect)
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
  options?: {
    excludeId?: string | undefined
    ignoreSectionId?: string | undefined
    gapX?: number | undefined
    gapY?: number | undefined
  },
): { x: number; y: number } {
  const excludeId = options?.excludeId
  const ignoreSectionId = options?.ignoreSectionId
  const gapX = options?.gapX ?? 24
  const gapY = options?.gapY ?? 36
  const x = Math.round(preferred.x)
  let y = Math.round(preferred.y)

  const obstacles = existingNodes
    .filter(node => node.id !== excludeId && !(ignoreSectionId !== undefined && node.type === 'section' && node.id === ignoreSectionId))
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

function layoutSubgraphAtOrigin(
  subNodes: readonly CanvasNode[],
  edges: readonly Edge[],
  origin: { x: number; y: number },
): Map<string, { x: number; y: number }> {
  const nextPositions = new Map<string, { x: number; y: number }>()
  if (subNodes.length === 0) return nextPositions
  if (subNodes.length === 1) {
    nextPositions.set(subNodes[0]!.id, { x: Math.round(origin.x), y: Math.round(origin.y) })
    return nextPositions
  }

  const nodeById = new Map<string, CanvasNode>()
  for (const node of subNodes) nodeById.set(node.id, node)

  const validEdges: { source: string; target: string }[] = []
  const connectedIds = new Set<string>()
  const incoming = new Map<string, string[]>()
  for (const edge of edges) {
    if (edge.source === edge.target) continue
    if (!nodeById.has(edge.source) || !nodeById.has(edge.target)) continue
    validEdges.push({ source: edge.source, target: edge.target })
    connectedIds.add(edge.source)
    connectedIds.add(edge.target)
    const inc = incoming.get(edge.target)
    if (inc) inc.push(edge.source)
    else incoming.set(edge.target, [edge.source])
  }

  let workflowBottom = 0
  let hasWorkflow = false

  const connectedNodes = subNodes.filter(node => connectedIds.has(node.id))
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
        nextPositions.set(node.id, {
          x: Math.round(origin.x + cursorX),
          y: Math.round(origin.y + cursorY),
        })
        cursorY += rect.h + ROW_GAP
        workflowBottom = Math.max(workflowBottom, cursorY - ROW_GAP)
      }
      cursorX += (colWidths.get(r) ?? 320) + COL_GAP
    }
  }

  // Place isolated nodes in a tidy grid underneath the connected workflow.
  const isolated = sortByReadingOrder(subNodes.filter(node => !connectedIds.has(node.id)))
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
      nextPositions.set(node.id, {
        x: Math.round(origin.x + cursorX),
        y: Math.round(origin.y + cursorY),
      })
      cursorX += rect.w + ISOLATED_GAP_X
      rowMaxH = Math.max(rowMaxH, rect.h)
    }
  }

  return nextPositions
}

export interface AutoLayoutOptions {
  /** When set, only tidy nodes belonging to this section in place and refit its frame. */
  onlySectionId?: string | undefined
}

/**
 * Organize the canvas into non-overlapping left-to-right DAG workflow columns
 * (style cards → images → videos → extracted frames → next shots).
 *
 * Section-aware behavior:
 * - Each `section` lays out its internal workflow DAG independently and shrinks/grows
 *   its frame tightly around its members so separate video projects never interleave.
 * - Multiple sections pack side-by-side without overlapping one another, and
 *   ungrouped nodes arrange cleanly underneath.
 * - Passing `options.onlySectionId` tidies only that section in place.
 */
export function autoLayoutCanvas(
  nodes: readonly CanvasNode[],
  edges: readonly Edge[],
  options?: AutoLayoutOptions,
): CanvasNode[] {
  if (nodes.length <= 1) return [...nodes]

  const sections = nodes.filter((n): n is CanvasSectionNode => n.type === 'section')

  // Classic path when no workspace sections exist on the canvas.
  if (sections.length === 0) {
    const positions = layoutSubgraphAtOrigin(nodes, edges, { x: 0, y: 0 })
    return nodes.map(node => {
      const pos = positions.get(node.id)
      return pos === undefined ? node : { ...node, position: pos }
    })
  }

  // Scoped single-section tidy ("整理本区"): keep other sections & outside nodes untouched.
  if (options?.onlySectionId !== undefined) {
    const targetSection = sections.find(s => s.id === options.onlySectionId)
    if (targetSection === undefined) return [...nodes]
    const members = nodes.filter(n => n.type !== 'section' && getNodeSectionId(n) === targetSection.id)
    if (members.length === 0) return [...nodes]
    const innerOrigin = {
      x: Math.round(targetSection.position.x + SECTION_SIDE_PAD),
      y: Math.round(targetSection.position.y + SECTION_HEADER_TOP_PAD),
    }
    const localPositions = layoutSubgraphAtOrigin(members, edges, innerOrigin)
    const positionedMembers = members.map(m => {
      const pos = localPositions.get(m.id)
      return pos === undefined ? m : { ...m, position: pos }
    })
    const fitted = computeSectionBounds(positionedMembers, targetSection.position)
    // Shift right/down if resizing caused this section to collide with another section or outside node.
    const otherObstacles = nodes.filter(
      n => n.id !== targetSection.id && getNodeSectionId(n) !== targetSection.id,
    )
    const freePos = findFreePosition(
      { x: fitted.x, y: fitted.y },
      { w: fitted.w, h: fitted.h },
      otherObstacles,
      { gapX: 60, gapY: 60, maxRowWidth: MAX_SECTION_ROW_WIDTH },
    )
    const shiftX = freePos.x - fitted.x
    const shiftY = freePos.y - fitted.y

    return orderSectionsFirst(nodes.map(node => {
      if (node.id === targetSection.id && node.type === 'section') {
        return {
          ...node,
          position: { x: freePos.x, y: freePos.y },
          width: fitted.w,
          height: fitted.h,
          style: { width: fitted.w, height: fitted.h },
        }
      }
      const pos = localPositions.get(node.id)
      if (pos !== undefined) {
        return {
          ...node,
          position: { x: pos.x + shiftX, y: pos.y + shiftY },
        }
      }
      return node
    }))
  }

  // Full-canvas layout with one or more sections.
  const liveSectionIds = new Set(sections.map(s => s.id))
  const orderedSections = sortByReadingOrder(sections)
  const nextPositions = new Map<string, { x: number; y: number }>()
  const nextSectionBoxes = new Map<string, LayoutRect>()

  let secCursorX = 0
  let secCursorY = 0
  let secRowMaxH = 0
  let sectionsBottom = 0

  for (let idx = 0; idx < orderedSections.length; idx++) {
    const sec = orderedSections[idx]!
    const members = nodes.filter(n => n.type !== 'section' && getNodeSectionId(n) === sec.id)
    const zeroPositions = layoutSubgraphAtOrigin(members, edges, { x: 0, y: 0 })

    let secW: number
    let secH: number
    if (members.length > 0) {
      let maxRight = 0
      let maxBottom = 0
      for (const m of members) {
        const pos = zeroPositions.get(m.id) ?? { x: 0, y: 0 }
        const r = nodeLayoutRect(m)
        maxRight = Math.max(maxRight, pos.x + r.w)
        maxBottom = Math.max(maxBottom, pos.y + r.h)
      }
      secW = Math.max(SECTION_MIN_WIDTH, Math.round(maxRight + SECTION_SIDE_PAD * 2))
      secH = Math.max(SECTION_MIN_HEIGHT, Math.round(maxBottom + SECTION_HEADER_TOP_PAD + SECTION_BOTTOM_PAD))
    } else {
      const r = nodeLayoutRect(sec)
      secW = Math.max(SECTION_MIN_WIDTH, r.w)
      secH = Math.max(SECTION_MIN_HEIGHT, r.h)
    }

    if (idx > 0 && secCursorX + secW > MAX_SECTION_ROW_WIDTH) {
      secCursorX = 0
      secCursorY = Math.round(secCursorY + secRowMaxH + SECTION_PACK_GAP_Y)
      secRowMaxH = 0
    }

    const secX = Math.round(secCursorX)
    const secY = Math.round(secCursorY)
    nextSectionBoxes.set(sec.id, { x: secX, y: secY, w: secW, h: secH })

    for (const m of members) {
      const rel = zeroPositions.get(m.id) ?? { x: 0, y: 0 }
      nextPositions.set(m.id, {
        x: Math.round(secX + SECTION_SIDE_PAD + rel.x),
        y: Math.round(secY + SECTION_HEADER_TOP_PAD + rel.y),
      })
    }

    secCursorX += secW + SECTION_PACK_GAP_X
    secRowMaxH = Math.max(secRowMaxH, secH)
    sectionsBottom = Math.max(sectionsBottom, secY + secH)
  }

  // Layout ungrouped non-section nodes cleanly below the packed workspace sections.
  const ungrouped = nodes.filter(node => {
    if (node.type === 'section') return false
    const secId = getNodeSectionId(node)
    return secId === undefined || !liveSectionIds.has(secId)
  })
  if (ungrouped.length > 0) {
    const ungroupedOrigin = { x: 0, y: Math.round(sectionsBottom + SECTION_PACK_GAP_Y) }
    const ungroupedPos = layoutSubgraphAtOrigin(ungrouped, edges, ungroupedOrigin)
    for (const [id, pos] of ungroupedPos) {
      nextPositions.set(id, pos)
    }
  }

  return orderSectionsFirst(nodes.map(node => {
    if (node.type === 'section') {
      const box = nextSectionBoxes.get(node.id)
      if (box === undefined) return node
      return {
        ...node,
        position: { x: box.x, y: box.y },
        width: box.w,
        height: box.h,
        style: { width: box.w, height: box.h },
      }
    }
    const pos = nextPositions.get(node.id)
    if (pos === undefined) return node
    return { ...node, position: pos }
  }))
}
