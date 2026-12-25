import { describe, expect, it } from 'vitest'
import {
  buildLineageEdgesForLandedNodes,
  createDerivationEdge,
  formatEdgeLabel,
  nextDerivedPosition,
} from '../src/client/canvas/canvas-lineage.js'
import type { CanvasImageNode } from '../src/client/canvas/canvas-types.js'
import type { TlLandingItem } from '../src/client/tl/tl-canvas-bridge.js'

function makeImageNode(id: string, x: number, y: number, attachmentId: string, galleryId = id, zIndex?: number): CanvasImageNode {
  return {
    id,
    type: 'image',
    position: { x, y },
    width: 300,
    height: 200,
    ...(zIndex === undefined ? {} : { zIndex }),
    data: {
      kind: 'image',
      galleryId,
      attachmentId,
      src: 'data:image/png;base64,AA==',
      naturalWidth: 600,
      naturalHeight: 400,
    },
  }
}

describe('canvas lineage helpers', () => {
  it('collapses whitespace and truncates long edge labels', () => {
    expect(formatEdgeLabel('   ')).toBeUndefined()
    expect(formatEdgeLabel('  重绘：  换成机械臂 ')).toBe('重绘： 换成机械臂')
    expect(formatEdgeLabel('12345678901234567890', 10)).toBe('123456789…')
  })

  it('places derived nodes to the right and offsets multiple branches vertically', () => {
    const parent = makeImageNode('p', 100, 50, 'att-p')
    const firstPos = nextDerivedPosition(parent, { w: 300, h: 200 }, [], [parent])
    expect(firstPos).toEqual({ x: 548, y: 50 })

    const firstChild = makeImageNode('c1', firstPos.x, firstPos.y, 'att-c1')
    const edge1 = createDerivationEdge('p', 'c1', '分支1')
    const secondPos = nextDerivedPosition(parent, { w: 300, h: 200 }, [edge1], [parent, firstChild])
    expect(secondPos).toEqual({ x: 548, y: 286 })
  })

  it('builds lineage edges for landed images and skips duplicates', () => {
    const parent = makeImageNode('img-p', 0, 0, 'att-p', 'g-p')
    const child = makeImageNode('img-c', 400, 0, 'att-c', 'g-c')
    const landing: TlLandingItem = {
      galleryId: 'g-c',
      attachment: { attachmentId: 'att-c' as any, mediaType: 'image/png', bytes: 10, width: 600, height: 400 },
      prompt: '换成赛博朋克风格',
      sourceAttachmentIds: ['att-p'],
    }
    const edges = buildLineageEdgesForLandedNodes([parent], [child], new Map([['g-c', landing]]), [])
    expect(edges).toHaveLength(1)
    expect(edges[0]).toMatchObject({ source: 'img-p', target: 'img-c', label: '换成赛博朋克风格' })

    const deduped = buildLineageEdgesForLandedNodes([parent], [child], new Map([['g-c', landing]]), edges)
    expect(deduped).toHaveLength(0)
  })

  it('marks pending derivation edges as animated dashed lines', () => {
    const edge = createDerivationEdge('a', 'b', '重绘：换成机械臂', { pending: true })
    expect(edge.animated).toBe(true)
    expect(edge.className).toBe('dsh-ig-rf-lineage-edge is-pending')
    const settled = createDerivationEdge('a', 'b', '重绘：换成机械臂')
    expect(settled.animated).toBe(false)
    expect(settled.className).toBe('dsh-ig-rf-lineage-edge')
  })
})
