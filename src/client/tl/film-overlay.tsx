import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Film, Link2 } from 'lucide-react'
import { useValue, type Editor, type TLImageShape, type TLVideoShape } from 'tldraw'
import { VideoThumbnail } from '../video-view.js'
import type { GalleryVideo } from '../gallery-store.js'
import type { CanvasShotRow } from './canvas-media-actions.js'

interface Props {
  editor: Editor
  video: TLVideoShape
  film: GalleryVideo
  rows: CanvasShotRow[]
  active: number
  links: { image: TLImageShape; index: number }[]
  zh: boolean
  onSelect(index: number): void
  onLink(image: TLImageShape, index: number): void
}

function rect(editor: Editor, shape: TLImageShape | TLVideoShape) {
  const box = editor.getShapePageBounds(shape.id)
  if (!box) return
  const { x, y } = editor.pageToViewport(box)
  const z = editor.getZoomLevel()
  return { x, y, w: box.w * z, h: box.h * z }
}

/** A selection overlay keeps the native tldraw video playable, resizable and movable. */
export function FilmOverlay({ editor, video, film, rows, active, links, zh, onSelect, onLink }: Props) {
  const layout = useValue('film and source ports', () => {
    const viewport = editor.getViewportScreenBounds()
    const canvas = editor.getContainer()
    const filmBox = rect(editor, video)
    const images = editor.getCurrentPageRenderingShapesSorted().flatMap(shape => {
      if (shape.type !== 'image' || !shape.props.assetId) return []
      const b = rect(editor, shape)
      return b && b.w > 38 && b.h > 32 ? [{ shape, ...b }] : []
    })
    return { top: canvas.offsetTop, left: canvas.offsetLeft, width: viewport.w, height: viewport.h, filmBox, images }
  }, [editor, video.id])
  const [wire, setWire] = useState<{ x: number; y: number; endX: number; endY: number; hit: boolean; index: number }>()
  const layer = useRef<HTMLElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const list = strip.current, button = list?.children[active] as HTMLElement | undefined
    if (list && button) list.scrollLeft = button.offsetLeft - (list.clientWidth - button.offsetWidth) / 2
  }, [active, layout.filmBox?.w])
  const { filmBox: box, images, ...style } = layout
  if (!box) return null
  function point(event: PointerEvent) {
    const bounds = layer.current!.getBoundingClientRect()
    const x = event.clientX - bounds.left, y = event.clientY - bounds.top
    const thumb = layer.current!.ownerDocument.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-ig-shot-index]')
    const index = thumb && strip.current?.contains(thumb) ? Number(thumb.dataset.igShotIndex) : undefined
    const hit = index !== undefined || x >= box!.x - 12 && x <= box!.x + box!.w + 12 && y >= box!.y - 10 && y <= box!.y + box!.h + 10
    return { endX: x, endY: y, hit, index: index ?? active }
  }
  const text = zh ? '拖到视频，或点击连接第 ' + (active + 1) + ' 镜' : 'Drag to the video or click to link shot ' + (active + 1)
  const compact = box.w < 115 || box.h < 60
  return <section ref={layer} className="ig-film-layer" style={style} data-linking={wire ? wire.hit ? 'hit' : 'drag' : undefined}>
    <section className="ig-film-outline" style={{ left: box.x, top: box.y, width: box.w, height: box.h }}>
      {!compact && <>
        <header><Film size={13} /><strong>{zh ? '视频作品' : 'Film'}</strong><span>{rows.length}{zh ? ' 镜' : ' shots'} · {Number(film.seconds.toFixed(2))}s</span></header>
        <div ref={strip} className="ig-film-strip">
          {rows.map(row => <button key={row.index} type="button" aria-pressed={row.index === active}
            data-ig-shot-drop="" data-ig-shot-index={row.index}
            data-connected={links.some(link => link.index === row.index)}
            title={row.prompt} aria-label={(zh ? '定位第 ' : 'Seek to shot ') + (row.index + 1) + (zh ? ' 镜' : '')}
            onClick={() => onSelect(row.index)}>
            {row.asset && <VideoThumbnail asset={row.asset} pixels={200} />}
            <span>{String(row.index + 1).padStart(2, '0')} · {Number(row.seconds.toFixed(2))}s</span>
          </button>)}
        </div>
      </>}
      <i className="ig-film-inlet" />
      <span className="ig-film-target">{wire ? zh ? '松开连接第 ' + (wire.index + 1) + ' 镜' : 'Drop on shot ' + (wire.index + 1) : zh ? '松开连接参考图' : 'Drop to link'}</span>
    </section>
    {images.map(({ shape, x, y, w, h }) => {
      const right = x + w / 2 > box.x + box.w / 2
      const cx = right ? x : x + w, cy = y + h / 2
      const uses = links.filter(link => link.image.id === shape.id).map(link => link.index + 1).sort((a, b) => a - b)
      const isLinked = uses.includes(active + 1)
      return <section key={shape.id} className="ig-film-source" data-linked={isLinked} style={{ left: x, top: y, width: w, height: h }}>
        <button type="button" className="ig-film-port" aria-label={text} title={text}
          style={{ left: right ? 0 : '100%' }}
          onPointerDown={event => {
            if (event.button !== 0 || !event.isPrimary) return
            event.currentTarget.setPointerCapture(event.pointerId)
            setWire({ x: cx, y: cy, ...point(event) })
          }}
          onPointerMove={event => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) setWire({ x: cx, y: cy, ...point(event) })
          }}
          onLostPointerCapture={() => setWire(undefined)}
          onPointerUp={event => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
            const p = point(event)
            setWire(undefined)
            if (p.hit || Math.hypot(p.endX - cx, p.endY - cy) < 14) onLink(shape, p.index)
          }}
          onClick={event => { if (event.detail === 0) onLink(shape, active) }}><Link2 size={13} /></button>
        {w >= 88 && <span>{uses.length ? zh ? '第 ' + uses.join('、') + ' 镜参考' : 'Shot ' + uses.join(', ') :
          zh ? '拖动圆点连接' : 'Drag to link'}</span>}
      </section>
    })}
    {wire && <svg className="ig-film-wire" width={style.width} height={style.height}>
      <path d={`M${wire.x} ${wire.y} C${(wire.x + wire.endX) / 2} ${wire.y},${(wire.x + wire.endX) / 2} ${wire.endY},${wire.endX} ${wire.endY}`} />
      <circle cx={wire.endX} cy={wire.endY} r={5} />
    </svg>}
  </section>
}
