import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'

interface GridProps<T> {
  rows: readonly T[]
  children: (item: T, index: number) => ReactNode
}

const virtualThreshold = 120

/** Match the square thumbnails in the canvas recent panel, including slim mode. */
export function recentGridMetrics(width: number) {
  const gap = 6
  const columns = Math.max(1, Math.floor((width + gap) / (78 + gap)))
  return { columns, gap, estimate: Math.max(1, (width + gap) / columns - gap) }
}

export function CanvasRecentGrid<T extends { id: string }>(props: GridProps<T>) {
  if (props.rows.length <= virtualThreshold || typeof ResizeObserver === 'undefined') {
    return <div className="dsh-ig-recent-scroll">{props.rows.map(props.children)}</div>
  }
  return <VirtualRows {...props} />
}

function VirtualRows<T extends { id: string }>({ rows, children }: GridProps<T>) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const { columns, gap, estimate } = recentGridMetrics(width)
  const getItemKey = useCallback((index: number) => rows[index * columns]?.id ?? index, [rows, columns])
  const virtual = useVirtualizer({
    count: width > 0 ? Math.ceil(rows.length / columns) : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => estimate,
    getItemKey,
    gap,
    overscan: 3,
  })

  useLayoutEffect(() => {
    const grid = ref.current!
    const observer = new ResizeObserver(() => setWidth(grid.clientWidth))
    observer.observe(grid)
    setWidth(grid.clientWidth)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => { virtual.measure() }, [virtual, width])

  return (
    <div ref={scrollRef} className="dsh-ig-recent-scroll is-virtual">
      <div ref={ref} style={{ position: 'relative', height: virtual.getTotalSize(), overflowAnchor: 'none' }}>
        {virtual.getVirtualItems().map(line => {
          const start = line.index * columns
          return (
            <div key={line.key} style={{
              position: 'absolute', top: line.start, insetInline: 0, gap, display: 'grid',
              gridTemplateColumns: 'repeat(' + columns + ', minmax(0, 1fr))',
            }}>
              {rows.slice(start, start + columns).map((row, i) => children(row, start + i))}
            </div>
          )
        })}
      </div>
    </div>
  )
}
