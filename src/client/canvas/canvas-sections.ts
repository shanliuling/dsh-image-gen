/**
 * Pure geometry and membership engine for Figma-style in-canvas workspace
 * Sections (`CanvasSectionNode`).
 *
 * Architectural choice: member nodes stay in world-space coordinates and bind
 * to their enclosing section via `data.sectionId` while section frames render
 * at `zIndex: -10`. Avoiding React Flow `parentId` relative coordinate switching
 * keeps cross-section edges, freehand strokes, derivation offsets, and HTML5
 * `<canvas>` selection compositing completely uniform and bug-free.
 */
import { CANVAS_SECTION_COLORS, type CanvasSectionColor } from '../../shared.js'
import type { CanvasNode, CanvasSectionNode } from './canvas-types.js'

export const SECTION_HEADER_TOP_PAD = 78
export const SECTION_SIDE_PAD = 32
export const SECTION_BOTTOM_PAD = 32
export const SECTION_MIN_WIDTH = 440
export const SECTION_MIN_HEIGHT = 280
export const SECTION_Z_INDEX = -10

const SECTION_COLOR_CYCLE: readonly CanvasSectionColor[] = ['blue', 'violet', 'emerald', 'amber', 'slate']

const FALLBACK_NODE_SIZES: Record<CanvasNode['type'], { w: number; h: number }> = {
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

export interface SectionRect {
  x: number
  y: number
  w: number
  h: number
}

export function nodeWorldRect(node: CanvasNode): SectionRect {
  const fallback = FALLBACK_NODE_SIZES[node.type]
  const w = Math.max(16, node.measured?.width ?? node.width ?? fallback.w)
  const h = Math.max(16, node.measured?.height ?? node.height ?? fallback.h)
  return { x: node.position.x, y: node.position.y, w, h }
}

export function isValidSectionColor(value: unknown): value is CanvasSectionColor {
  return typeof value === 'string' && (CANVAS_SECTION_COLORS as readonly string[]).includes(value)
}

/** Pick a visually distinct accent color for the next newly created section. */
export function nextSectionColor(existingNodes: readonly CanvasNode[]): CanvasSectionColor {
  const sectionCount = existingNodes.filter(n => n.type === 'section').length
  return SECTION_COLOR_CYCLE[sectionCount % SECTION_COLOR_CYCLE.length] ?? 'blue'
}

/** Cycle to the next accent color when clicking a section header's color swatch. */
export function cycleSectionColor(current: CanvasSectionColor | undefined): CanvasSectionColor {
  const idx = current !== undefined ? SECTION_COLOR_CYCLE.indexOf(current) : -1
  return SECTION_COLOR_CYCLE[(idx + 1) % SECTION_COLOR_CYCLE.length] ?? 'blue'
}

/** Read `data.sectionId` from any non-section node. */
export function getNodeSectionId(node: CanvasNode): string | undefined {
  if (node.type === 'section') return undefined
  const raw = node.data.sectionId
  return typeof raw === 'string' && raw.length > 0 ? raw : undefined
}

/** Purely assign or clear `data.sectionId` on a non-section node. */
export function withNodeSectionId<T extends CanvasNode>(node: T, sectionId: string | undefined): T {
  if (node.type === 'section') return node
  const current = getNodeSectionId(node)
  if (current === sectionId) return node
  if (sectionId === undefined || sectionId.length === 0) {
    const { sectionId: _removed, ...restData } = node.data
    return { ...node, data: restData } as T
  }
  return { ...node, data: { ...node.data, sectionId } } as T
}

/**
 * Keep `section` backdrop nodes at the front of the nodes array with negative
 * `zIndex` so member cards and resize handles always sit above section frames.
 */
export function orderSectionsFirst(nodes: readonly CanvasNode[]): CanvasNode[] {
  const sections: CanvasNode[] = []
  const others: CanvasNode[] = []
  for (const node of nodes) {
    if (node.type === 'section') {
      sections.push(node.zIndex === SECTION_Z_INDEX ? node : { ...node, zIndex: SECTION_Z_INDEX })
    } else {
      others.push(node)
    }
  }
  if (sections.length === 0) return [...nodes]
  return [...sections, ...others]
}

/** Return all non-section nodes belonging to `sectionId`. */
export function sectionMemberNodes(nodes: readonly CanvasNode[], sectionId: string): CanvasNode[] {
  return nodes.filter(node => node.type !== 'section' && getNodeSectionId(node) === sectionId)
}

/** Return the ID set of all non-section nodes belonging to `sectionId`. */
export function sectionMemberIdSet(nodes: readonly CanvasNode[], sectionId: string): Set<string> {
  const ids = new Set<string>()
  for (const node of nodes) {
    if (node.type !== 'section' && getNodeSectionId(node) === sectionId) {
      ids.add(node.id)
    }
  }
  return ids
}

/** Compute a padded world-space frame rectangle enclosing `members`. */
export function computeSectionBounds(
  members: readonly CanvasNode[],
  fallbackPos: { x: number; y: number } = { x: 0, y: 0 },
): SectionRect {
  const items = members.filter(node => node.type !== 'section')
  if (items.length === 0) {
    return {
      x: Math.round(fallbackPos.x),
      y: Math.round(fallbackPos.y),
      w: SECTION_MIN_WIDTH,
      h: SECTION_MIN_HEIGHT,
    }
  }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const node of items) {
    const r = nodeWorldRect(node)
    if (r.x < minX) minX = r.x
    if (r.y < minY) minY = r.y
    if (r.x + r.w > maxX) maxX = r.x + r.w
    if (r.y + r.h > maxY) maxY = r.y + r.h
  }
  const x = Math.round(minX - SECTION_SIDE_PAD)
  const y = Math.round(minY - SECTION_HEADER_TOP_PAD)
  const rawW = Math.round(maxX - minX + SECTION_SIDE_PAD * 2)
  const rawH = Math.round(maxY - minY + SECTION_HEADER_TOP_PAD + SECTION_BOTTOM_PAD)
  return {
    x,
    y,
    w: Math.max(SECTION_MIN_WIDTH, rawW),
    h: Math.max(SECTION_MIN_HEIGHT, rawH),
  }
}

/**
 * Resize/reposition one section around its current members.
 * When `shrink === false`, only expands the section if a member protrudes outside
 * so user-enlarged frames do not unexpectedly snap smaller during minor drags.
 */
export function fitSectionBounds(
  nodes: readonly CanvasNode[],
  sectionId: string,
  options?: { shrink?: boolean | undefined },
): CanvasNode[] {
  const members = sectionMemberNodes(nodes, sectionId)
  if (members.length === 0) return [...nodes]
  const shrink = options?.shrink !== false
  const tight = computeSectionBounds(members)

  return nodes.map(node => {
    if (node.id !== sectionId || node.type !== 'section') return node
    if (shrink) {
      return {
        ...node,
        position: { x: tight.x, y: tight.y },
        width: tight.w,
        height: tight.h,
        style: { width: tight.w, height: tight.h },
      }
    }
    const cur = nodeWorldRect(node)
    const nextX = Math.min(cur.x, tight.x)
    const nextY = Math.min(cur.y, tight.y)
    const nextRight = Math.max(cur.x + cur.w, tight.x + tight.w)
    const nextBottom = Math.max(cur.y + cur.h, tight.y + tight.h)
    const nextW = Math.max(SECTION_MIN_WIDTH, Math.round(nextRight - nextX))
    const nextH = Math.max(SECTION_MIN_HEIGHT, Math.round(nextBottom - nextY))
    if (nextX === cur.x && nextY === cur.y && nextW === cur.w && nextH === cur.h) return node
    return {
      ...node,
      position: { x: Math.round(nextX), y: Math.round(nextY) },
      width: nextW,
      height: nextH,
      style: { width: nextW, height: nextH },
    }
  })
}

/** Fit every section that currently contains at least one member node. */
export function fitAllOccupiedSections(
  nodes: readonly CanvasNode[],
  options?: { shrink?: boolean | undefined },
): CanvasNode[] {
  let next = [...nodes]
  for (const node of nodes) {
    if (node.type === 'section') {
      next = fitSectionBounds(next, node.id, options)
    }
  }
  return orderSectionsFirst(next)
}

/** Derive a friendly default title from selected nodes when packing a new section. */
export function suggestSectionTitle(
  members: readonly CanvasNode[],
  existingSectionCount: number,
  fallbackPrefix: string,
): string {
  const genericPattern = /^(?:镜头|画面|角色\s*\/?\s*风格卡|视频镜头|尾帧|抽取帧|Shot|Image|Character\s*\/?\s*Style|Video shot)\s*\d*$/i
  for (const node of members) {
    if (node.type === 'prompt' || node.type === 'video' || node.type === 'image') {
      const raw = (node.type === 'image' ? (node.data.title ?? '') : node.data.title).trim()
      const cleaned = raw.replace(/\s*·\s*(?:首帧|尾帧|First|Last).*$/i, '').trim()
      if (cleaned.length >= 2 && !genericPattern.test(cleaned)) {
        return cleaned.slice(0, 48)
      }
    }
  }
  return `${fallbackPrefix} ${existingSectionCount + 1}`
}

/**
 * Wrap selected non-section nodes into a new workspace section.
 * Selects the newly created section frame so the user can immediately drag or rename it.
 */
export function createSectionFromSelection(
  nodes: readonly CanvasNode[],
  targetIds: ReadonlySet<string>,
  options: {
    id: string
    title: string
    color?: CanvasSectionColor | undefined
  },
): { nodes: CanvasNode[]; section: CanvasSectionNode } | null {
  const members = nodes.filter(node => node.type !== 'section' && targetIds.has(node.id))
  if (members.length === 0) return null

  const previousSectionIds = new Set<string>()
  for (const member of members) {
    const prevSec = getNodeSectionId(member)
    if (prevSec !== undefined) previousSectionIds.add(prevSec)
  }

  const bounds = computeSectionBounds(members)
  const color = options.color ?? nextSectionColor(nodes)
  const section: CanvasSectionNode = {
    id: options.id,
    type: 'section',
    position: { x: bounds.x, y: bounds.y },
    width: bounds.w,
    height: bounds.h,
    style: { width: bounds.w, height: bounds.h },
    zIndex: SECTION_Z_INDEX,
    selected: true,
    data: {
      kind: 'section',
      title: options.title.trim() || 'Workspace',
      color,
    },
  }

  const memberIdSet = new Set(members.map(m => m.id))
  let nextNodes: CanvasNode[] = [
    section,
    ...nodes.map(node => {
      if (memberIdSet.has(node.id)) {
        return withNodeSectionId({ ...node, selected: false }, section.id)
      }
      return node.selected === true ? { ...node, selected: false } : node
    }),
  ]

  for (const prevSecId of previousSectionIds) {
    nextNodes = fitSectionBounds(nextNodes, prevSecId, { shrink: true })
  }

  return {
    nodes: orderSectionsFirst(nextNodes),
    section,
  }
}

/**
 * Translate member nodes in real time when one or more section frames are dragged.
 * Skips any member node already present in `alreadyMovedIds` so box-selecting both
 * a section and its children never double-applies the drag delta.
 */
export function translateSectionMembers(
  nodes: readonly CanvasNode[],
  deltasBySectionId: ReadonlyMap<string, { dx: number; dy: number }>,
  alreadyMovedIds?: ReadonlySet<string>,
): CanvasNode[] {
  if (deltasBySectionId.size === 0) return [...nodes]
  let touched = false
  const mapped = nodes.map(node => {
    if (node.type === 'section') return node
    if (alreadyMovedIds?.has(node.id) === true) return node
    const secId = getNodeSectionId(node)
    if (secId === undefined) return node
    const delta = deltasBySectionId.get(secId)
    if (delta === undefined || (delta.dx === 0 && delta.dy === 0)) return node
    touched = true
    return {
      ...node,
      position: {
        x: node.position.x + delta.dx,
        y: node.position.y + delta.dy,
      },
    }
  })
  return touched ? mapped : [...nodes]
}

function pointInsideRect(px: number, py: number, rect: SectionRect): boolean {
  return px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h
}

function rectsIntersect(a: SectionRect, b: SectionRect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

/**
 * Figma-style spatial membership reconciliation on drag-stop:
 * - Dropping a non-section node so its center lands inside a section attaches `sectionId`.
 * - Dragging a member node completely outside its enclosing section detaches `sectionId`.
 * - Nudging a member node near its section's inner edge auto-expands the section frame.
 */
export function reconcileSectionMembershipOnDrop(
  nodes: readonly CanvasNode[],
  movedNodeIds: ReadonlySet<string>,
): CanvasNode[] {
  if (movedNodeIds.size === 0) return [...nodes]
  const sections = nodes
    .filter((n): n is CanvasSectionNode => n.type === 'section')
    .map(sec => ({ id: sec.id, rect: nodeWorldRect(sec) }))
  if (sections.length === 0) return [...nodes]

  const sectionsToExpand = new Set<string>()
  let changed = false

  let nextNodes = nodes.map(node => {
    if (node.type === 'section' || !movedNodeIds.has(node.id)) return node
    const rect = nodeWorldRect(node)
    const cx = rect.x + rect.w / 2
    const cy = rect.y + rect.h / 2
    const prevSecId = getNodeSectionId(node)

    // Pick the smallest-area section containing the node's center point.
    let bestHit: { id: string; area: number } | undefined
    for (const sec of sections) {
      if (pointInsideRect(cx, cy, sec.rect)) {
        const area = sec.rect.w * sec.rect.h
        if (bestHit === undefined || area < bestHit.area) {
          bestHit = { id: sec.id, area }
        }
      }
    }

    if (bestHit !== undefined) {
      sectionsToExpand.add(bestHit.id)
      if (prevSecId !== bestHit.id) {
        changed = true
        return withNodeSectionId(node, bestHit.id)
      }
      return node
    }

    if (prevSecId !== undefined) {
      const prevSec = sections.find(s => s.id === prevSecId)
      // Detach when dragged outside (center outside and less than half overlapping, or no intersection).
      if (prevSec === undefined || !rectsIntersect(rect, prevSec.rect) || !pointInsideRect(cx, cy, prevSec.rect)) {
        changed = true
        return withNodeSectionId(node, undefined)
      }
    }

    return node
  })

  for (const secId of sectionsToExpand) {
    nextNodes = fitSectionBounds(nextNodes, secId, { shrink: false })
  }

  return changed || sectionsToExpand.size > 0 ? orderSectionsFirst(nextNodes) : [...nodes]
}

/**
 * Remove a section wrapper while keeping all member nodes intact in place.
 */
export function dissolveSection(nodes: readonly CanvasNode[], sectionId: string): CanvasNode[] {
  return nodes
    .filter(node => !(node.type === 'section' && node.id === sectionId))
    .map(node => (getNodeSectionId(node) === sectionId ? withNodeSectionId(node, undefined) : node))
}

/**
 * 新增节点自动归入分区：
 * 1. 若有上游连线来自某分区成员（派生/做视频/抽尾帧），继承该分区；
 * 2. 否则若节点中心落在某分区内（工具栏在分区中央新建），归入该分区。
 * 之后只扩不缩地贴合分区边框。已带 sectionId 的节点（Agent 铺的）保持不动。
 */
export function adoptNewNodesIntoSections(
  nodes: readonly CanvasNode[],
  edges: readonly { source: string; target: string }[],
  freshIds: ReadonlySet<string>,
): CanvasNode[] {
  if (freshIds.size === 0) return [...nodes]
  const sections = nodes
    .filter((n): n is CanvasSectionNode => n.type === 'section')
    .map(sec => ({ id: sec.id, rect: nodeWorldRect(sec) }))
  if (sections.length === 0) return [...nodes]
  const sectionIdOf = new Map<string, string>()
  for (const node of nodes) {
    const secId = getNodeSectionId(node)
    if (secId !== undefined) sectionIdOf.set(node.id, secId)
  }
  const liveSectionIds = new Set(sections.map(s => s.id))
  const touched = new Set<string>()
  let next = nodes.map(node => {
    if (node.type === 'section' || !freshIds.has(node.id) || getNodeSectionId(node) !== undefined) return node
    let adopted: string | undefined
    for (const edge of edges) {
      if (edge.target !== node.id) continue
      const upstreamSec = sectionIdOf.get(edge.source)
      if (upstreamSec !== undefined && liveSectionIds.has(upstreamSec)) {
        adopted = upstreamSec
        break
      }
    }
    if (adopted === undefined) {
      const r = nodeWorldRect(node)
      const cx = r.x + r.w / 2
      const cy = r.y + r.h / 2
      let best: { id: string; area: number } | undefined
      for (const sec of sections) {
        if (!pointInsideRect(cx, cy, sec.rect)) continue
        const area = sec.rect.w * sec.rect.h
        if (best === undefined || area < best.area) best = { id: sec.id, area }
      }
      adopted = best?.id
    }
    if (adopted === undefined) return node
    touched.add(adopted)
    sectionIdOf.set(node.id, adopted)
    return withNodeSectionId(node, adopted)
  })
  if (touched.size === 0) return [...nodes]
  for (const secId of touched) next = fitSectionBounds(next, secId, { shrink: false })
  return orderSectionsFirst(next)
}

/** Clear dangling `sectionId` references whose section node no longer exists. */
export function pruneOrphanSectionRefs(nodes: readonly CanvasNode[]): CanvasNode[] {
  const liveSections = new Set<string>()
  for (const node of nodes) {
    if (node.type === 'section') liveSections.add(node.id)
  }
  return nodes.map(node => {
    const secId = getNodeSectionId(node)
    if (secId !== undefined && !liveSections.has(secId)) {
      return withNodeSectionId(node, undefined)
    }
    return node
  })
}
