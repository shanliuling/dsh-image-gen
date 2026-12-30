import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { NodeToolbar, Position, useViewport, useInternalNode } from '@xyflow/react'
import { axisShift, canvasArea, NODE_TOOLBAR_OFFSET } from './canvas-placement.js'

/** Keep the controls in screen space. Only the selected node subscribes to viewport changes. */
export function CanvasNodeToolbar({ id, children }: { id: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const viewport = useViewport()
  const node = useInternalNode(id)
  const place = () => {
    const bar = ref.current
    const anchor = bar?.parentElement
    const canvas = bar?.closest<HTMLElement>('.dsh-ig-rf-canvas')
    if (!bar || !anchor || !canvas) return
    const bounds = canvas.getBoundingClientRect()
    const pos = anchor.getBoundingClientRect()
    const area = canvasArea(canvas)
    const x = axisShift(pos.left, pos.width, bounds.left + area.left, bounds.left + area.right)
    const y = axisShift(pos.top, pos.height, bounds.top + area.top, bounds.top + area.bottom)
    bar.style.translate = x + 'px ' + y + 'px'
  }
  useLayoutEffect(place, [node, viewport])
  useLayoutEffect(() => {
    const bar = ref.current
    const canvas = bar?.closest<HTMLElement>('.dsh-ig-rf-canvas')
    if (!bar || !canvas || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(place)
    observer.observe(canvas)
    observer.observe(bar)
    const capsule = canvas.querySelector('.dsh-ig-rf-capsule')
    if (capsule) observer.observe(capsule)
    return () => observer.disconnect()
  }, [])

  return (
    <NodeToolbar nodeId={id} position={Position.Top} offset={NODE_TOOLBAR_OFFSET} isVisible>
      <div ref={ref} className="dsh-ig-rf-node-actions nodrag nopan nowheel"
        onPointerDown={event => event.stopPropagation()}>
        {children}
      </div>
    </NodeToolbar>
  )
}
