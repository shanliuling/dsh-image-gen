import { describe, expect, it } from 'vitest'
import type { Edge } from '@xyflow/react'
import { planDraftImageWaves, planDraftVideoQueue } from '../src/client/canvas/canvas-batch-runner.js'
import { autoLayoutCanvas, nodeLayoutRect, rectsOverlap } from '../src/client/canvas/canvas-layout.js'
import { applyCanvasMutationBatch } from '../src/client/canvas/canvas-mutation-applier.js'
import {
  adoptNewNodesIntoSections,
  createSectionFromSelection,
  dissolveSection,
  getNodeSectionId,
  reconcileSectionMembershipOnDrop,
  sectionMemberIdSet,
  SECTION_Z_INDEX,
  suggestSectionTitle,
  translateSectionMembers,
} from '../src/client/canvas/canvas-sections.js'
import type { CanvasImageNode, CanvasNode, CanvasPromptNode, CanvasSectionNode, CanvasVideoNode } from '../src/client/canvas/canvas-types.js'
import { compileStoryboardToMutations } from '../src/canvas-storyboard.js'
import { CanvasMirror } from '../src/canvas-state.js'
import { parseCanvasStatePush } from '../src/canvas-state-route.js'

function makePrompt(id: string, title: string, x: number, y: number, sectionId?: string): CanvasPromptNode {
  return {
    id,
    type: 'prompt',
    position: { x, y },
    width: 248,
    height: 210,
    data: { kind: 'prompt', title, prompt: `${title} style`, ...(sectionId ? { sectionId } : {}) },
  }
}

function makeDraftImage(id: string, title: string, x: number, y: number, sectionId?: string): CanvasImageNode {
  return {
    id,
    type: 'image',
    position: { x, y },
    width: 320,
    height: 180,
    data: {
      kind: 'image',
      src: '',
      title,
      ratio: '16:9',
      naturalWidth: 320,
      naturalHeight: 180,
      prompt: `${title} prompt`,
      ...(sectionId ? { sectionId } : {}),
    },
  }
}

function makeVideo(id: string, title: string, x: number, y: number, sectionId?: string): CanvasVideoNode {
  return {
    id,
    type: 'video',
    position: { x, y },
    width: 340,
    height: 208,
    data: {
      kind: 'video',
      title,
      prompt: `${title} camera`,
      size: '16:9',
      seconds: '5',
      status: 'idle',
      ...(sectionId ? { sectionId } : {}),
    },
  }
}

describe('In-Canvas Workspace Sections', () => {
  it('wraps selected nodes into a padded section at zIndex -10 and derives a smart title', () => {
    const nodes: CanvasNode[] = [
      makePrompt('p1', '东京微缩景观', 100, 120),
      makeDraftImage('i1', '镜头 1 · 首帧', 460, 120),
      makeVideo('v1', '镜头 1', 880, 120),
      makeDraftImage('outside', '外部草稿', 100, 520),
    ]
    const title = suggestSectionTitle(nodes.slice(0, 3), 0, '工作区')
    expect(title).toBe('东京微缩景观')

    const created = createSectionFromSelection(nodes, new Set(['p1', 'i1', 'v1']), { id: 'sec-tokyo', title })
    expect(created).not.toBeNull()
    const { section, nodes: nextNodes } = created!

    expect(section.type).toBe('section')
    expect(section.zIndex).toBe(SECTION_Z_INDEX)
    expect(section.selected).toBe(true)
    expect(nextNodes[0]?.id).toBe('sec-tokyo')
    expect(getNodeSectionId(nextNodes.find(n => n.id === 'p1')!)).toBe('sec-tokyo')
    expect(getNodeSectionId(nextNodes.find(n => n.id === 'i1')!)).toBe('sec-tokyo')
    expect(getNodeSectionId(nextNodes.find(n => n.id === 'v1')!)).toBe('sec-tokyo')
    expect(getNodeSectionId(nextNodes.find(n => n.id === 'outside')!)).toBeUndefined()

    // Section frame encloses all three members with header + side padding.
    const secRect = nodeLayoutRect(section)
    for (const id of ['p1', 'i1', 'v1']) {
      const r = nodeLayoutRect(nextNodes.find(n => n.id === id)!)
      expect(r.x).toBeGreaterThanOrEqual(secRect.x)
      expect(r.y).toBeGreaterThanOrEqual(secRect.y)
      expect(r.x + r.w).toBeLessThanOrEqual(secRect.x + secRect.w)
      expect(r.y + r.h).toBeLessThanOrEqual(secRect.y + secRect.h)
    }
  })

  it('translates section members by drag delta without double-moving already-dragged nodes', () => {
    const base: CanvasNode[] = [
      makePrompt('p1', 'Style', 100, 100),
      makeDraftImage('i1', 'Frame', 420, 100),
    ]
    const { nodes } = createSectionFromSelection(base, new Set(['p1', 'i1']), { id: 'sec-1', title: 'S1' })!
    const moved = translateSectionMembers(
      nodes,
      new Map([['sec-1', { dx: 150, dy: -40 }]]),
      new Set(['i1']), // simulate i1 already moved directly by React Flow multi-drag
    )
    expect(moved.find(n => n.id === 'p1')!.position).toEqual({ x: 250, y: 60 })
    expect(moved.find(n => n.id === 'i1')!.position).toEqual({ x: 420, y: 100 })
  })

  it('supports Figma-style drag-drop attach, detach, auto-adoption of derived nodes, and safe dissolve', () => {
    const base: CanvasNode[] = [
      makePrompt('p1', 'Tokyo', 100, 100),
      makeDraftImage('i1', 'Frame 1', 420, 100),
      makeDraftImage('free', 'Free Card', 1500, 100),
    ]
    const { nodes: withSec, section } = createSectionFromSelection(base, new Set(['p1', 'i1']), { id: 'sec-1', title: 'Tokyo' })!

    // Drop `free` inside sec-1 -> adopts sec-1
    const droppedInside = withSec.map(n =>
      n.id === 'free' ? { ...n, position: { x: section.position.x + 120, y: section.position.y + 100 } } : n,
    )
    const afterAttach = reconcileSectionMembershipOnDrop(droppedInside, new Set(['free']))
    expect(getNodeSectionId(afterAttach.find(n => n.id === 'free')!)).toBe('sec-1')

    // Drag `free` far outside sec-1 -> detaches sectionId
    const draggedOutside = afterAttach.map(n =>
      n.id === 'free' ? { ...n, position: { x: 2400, y: 1200 } } : n,
    )
    const afterDetach = reconcileSectionMembershipOnDrop(draggedOutside, new Set(['free']))
    expect(getNodeSectionId(afterDetach.find(n => n.id === 'free')!)).toBeUndefined()

    // Newly derived video node from member `i1` auto-adopts `sec-1` and expands the section frame
    const derivedVid = makeVideo('v-new', 'Shot 2', 950, 100)
    const afterAdopt = adoptNewNodesIntoSections(
      [...afterDetach, derivedVid],
      [{ source: 'i1', target: 'v-new' }],
      new Set(['v-new']),
    )
    expect(getNodeSectionId(afterAdopt.find(n => n.id === 'v-new')!)).toBe('sec-1')
    const expandedSec = afterAdopt.find(n => n.id === 'sec-1')!
    const vidRect = nodeLayoutRect(afterAdopt.find(n => n.id === 'v-new')!)
    expect(expandedSec.position.x + (expandedSec.width ?? 0)).toBeGreaterThanOrEqual(vidRect.x + vidRect.w)

    // Dissolve removes only the section wrapper and preserves every member node
    const dissolved = dissolveSection(afterAdopt, 'sec-1')
    expect(dissolved.some(n => n.type === 'section')).toBe(false)
    expect(dissolved.map(n => n.id)).toEqual(expect.arrayContaining(['p1', 'i1', 'free', 'v-new']))
    for (const node of dissolved) {
      expect(getNodeSectionId(node)).toBeUndefined()
    }
  })

  it('lays out two Agent storyboards into separate non-overlapping sections and isolates batch planning per section', () => {
    const sb1 = compileStoryboardToMutations(
      {
        title: '东京微缩景观',
        characters: [{ ref_id: 'c1', title: '东京风格', prompt: 'tilt-shift Tokyo' }],
        shots: [
          { ref_id: 's1', title: '涩谷路口', image_prompt: 'Shibuya golden hour', video_prompt: 'slow pan', character_refs: ['c1'] },
        ],
      },
      { idPrefix: 'tk' },
    )
    const sb2 = compileStoryboardToMutations(
      {
        title: '赛博雨夜追逐',
        characters: [{ ref_id: 'c2', title: '霓虹骑手', prompt: 'cyberpunk biker' }],
        shots: [
          { ref_id: 's1', title: '天台起跳', image_prompt: 'neon roof rain', video_prompt: 'dolly zoom', character_refs: ['c2'] },
          { ref_id: 's2', title: '巷道漂移', image_prompt: 'narrow alley drift', video_prompt: 'tracking shot', character_refs: ['c2'], reference_shot_refs: ['s1'] },
        ],
      },
      { idPrefix: 'cb' },
    )

    const step1 = applyCanvasMutationBatch(
      { nodes: [], edges: [] },
      { mutationId: 'm1', seq: 1, createdAt: Date.now(), ops: sb1.ops },
      { lang: 'zh' },
    )
    const step2 = applyCanvasMutationBatch(
      { nodes: step1.nodes, edges: step1.edges },
      { mutationId: 'm2', seq: 2, createdAt: Date.now(), ops: sb2.ops },
      { lang: 'zh' },
    )

    const sections = step2.nodes.filter((n): n is CanvasSectionNode => n.type === 'section')
    expect(sections).toHaveLength(2)
    expect(sections.map(s => s.data.title)).toEqual(['东京微缩景观', '赛博雨夜追逐'])

    // Sections MUST NOT overlap one another.
    expect(rectsOverlap(nodeLayoutRect(sections[0]!), nodeLayoutRect(sections[1]!), 24, 24)).toBe(false)

    // Non-section nodes MUST NOT overlap one another.
    const inner = step2.nodes.filter(n => n.type !== 'section')
    for (let i = 0; i < inner.length; i++) {
      for (let j = i + 1; j < inner.length; j++) {
        expect(rectsOverlap(nodeLayoutRect(inner[i]!), nodeLayoutRect(inner[j]!), 8, 8)).toBe(false)
      }
    }

    // Batch planning scoped to Section 1 vs Section 2 stays strictly isolated.
    const sec1Plan = planDraftImageWaves(step2.nodes, step2.edges, sectionMemberIdSet(step2.nodes, sections[0]!.id))
    const sec2Plan = planDraftImageWaves(step2.nodes, step2.edges, sectionMemberIdSet(step2.nodes, sections[1]!.id))
    expect(sec1Plan.ordered).toHaveLength(1)
    expect(sec2Plan.ordered).toHaveLength(2)
    expect(sec2Plan.waves).toHaveLength(2) // s1 -> s2 reference dependency

    const sec2VidPlan = planDraftVideoQueue(step2.nodes, step2.edges, sectionMemberIdSet(step2.nodes, sections[1]!.id))
    expect(sec2VidPlan.waitingOnDraftFrames).toHaveLength(2)

    // Scoped autoLayoutCanvas only moves nodes inside Section 2 and leaves Section 1's coordinates intact.
    const sec1Before = step2.nodes.find(n => n.id === sections[0]!.id)!.position
    const scrambled = step2.nodes.map(n =>
      getNodeSectionId(n) === sections[1]!.id ? { ...n, position: { x: 10, y: 10 } } : n,
    )
    const tidied = autoLayoutCanvas(scrambled, step2.edges as Edge[], { onlySectionId: sections[1]!.id })
    expect(tidied.find(n => n.id === sections[0]!.id)!.position).toEqual(sec1Before)
    const sec2Tidied = tidied.filter(n => getNodeSectionId(n) === sections[1]!.id)
    for (let i = 0; i < sec2Tidied.length; i++) {
      for (let j = i + 1; j < sec2Tidied.length; j++) {
        expect(rectsOverlap(nodeLayoutRect(sec2Tidied[i]!), nodeLayoutRect(sec2Tidied[j]!), 8, 8)).toBe(false)
      }
    }
  })

  it('validates and formats section nodes and sectionId membership in canvas-state route and mirror digest', () => {
    const push = parseCanvasStatePush({
      clientInstance: 'rf-sec-test',
      connected: true,
      nodeCount: 2,
      nodes: [
        { id: 'sec-1', kind: 'section', name: '东京微缩景观', width: 960, height: 420 },
        { id: 'vid-1', kind: 'video', name: '镜头 1', sectionId: 'sec-1', status: 'idle', ratio: '16:9', seconds: '5' },
      ],
      edgeCount: 0,
      edges: [],
      updatedAt: Date.now(),
    })
    expect(push).toBeDefined()
    expect(push?.nodes?.[1]?.sectionId).toBe('sec-1')

    const mirror = new CanvasMirror()
    mirror.apply(push!)
    const digest = mirror.digest()
    expect(digest).toContain('[sec-1] section "东京微缩景观" 960x420')
    expect(digest).toContain('in [sec-1]')
  })
})
