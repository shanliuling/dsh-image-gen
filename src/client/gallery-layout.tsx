import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { motion, AnimatePresence, MotionConfig, LayoutGroup, useReducedMotion } from 'motion/react'
import { animate } from 'motion/mini'
import {
  ArrowUpRight,
  Grid2X2,
  Grid3X3,
  Heart,
  ImagePlus,
  SlidersHorizontal,
  Upload,
  Video,
  ChevronRight,
  FolderOpen,
} from 'lucide-react'
import { thumbUrlFor } from '../shared.js'
import { toggleFavoriteGalleryItem, isVideo, type GalleryMedia, type GalleryItem } from './gallery-store.js'
import { getItemRatio } from './gallery-format.js'
import { Pill } from './studio-motion.js'
import { useViewport } from '@xyflow/react'

const ease = [0.2, 0.78, 0.18, 1] as const
const spring = { type: 'spring', stiffness: 340, damping: 27 } as const
export function Shelf({
  fav,
  empty,
  zh,
  compact,
  toggle,
  filters,
  search,
  advanced,
  actions,
  filterCount,
  reset,
  library,
}: {
  fav: boolean
  empty: boolean
  zh: boolean
  compact: boolean
  toggle: (compact: boolean) => void
  filters: ReactNode
  search: ReactNode
  advanced: ReactNode
  actions: ReactNode
  filterCount: number
  reset: () => void
  library: () => void
}) {
  const [open, setOpen] = useState(false),
    id = useId()
  const reduce = useReducedMotion()
  const label = (a: string, b: string) => (zh ? a : b)
  return (
    <MotionConfig reducedMotion="user">
      <LayoutGroup id={id}>
        <motion.section
          className="sa-shelf"
          initial={reduce ? false : { opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, ease }}
        >
          <div className="sa-top">
            <h2>
              {fav ? (
                <Heart fill="currentColor" />
              ) : (
                <span className="sa-stamp" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              )}
              {fav ? label('我的收藏', 'Favorites') : label('素材库', 'Library')}
            </h2>
            {!empty && (
              <>
                {search}
                <div className="sa-density">
                  {[Grid2X2, Grid3X3].map((Icon, k) => {
                    const active = compact === !!k,
                      name = k ? label('紧凑网格', 'Compact grid') : label('大图网格', 'Large grid')
                    return (
                      <button key={k} title={name} aria-label={name} aria-pressed={active} onClick={() => toggle(!!k)}>
                        {active && <Pill id="density" />}
                        <Icon size={16} />
                      </button>
                    )
                  })}
                </div>
              </>
            )}
            {fav && (
              <button type="button" className="sa-link" onClick={library}>
                <FolderOpen size={15} />
                {label('浏览素材库', 'Open library')}
                <ArrowUpRight size={14} />
              </button>
            )}
          </div>
          {!empty && (
            <>
              <div className="sa-row">
                {filters}
                <div className="sa-tools">
                  <button
                    type="button"
                    className="sa-filter"
                    aria-expanded={open}
                    aria-controls={id}
                    onClick={() => setOpen(!open)}
                  >
                    <SlidersHorizontal size={15} />
                    {label('筛选', 'Filters')}
                    {filterCount > 0 && <b>{filterCount}</b>}
                  </button>
                  {actions}
                </div>
              </div>
              <AnimatePresence initial={false}>
                {open && (
                  <motion.div
                    className="sa-drawer"
                    id={id}
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: reduce ? 0 : 0.23, ease }}
                  >
                    <div>
                      {advanced}
                      <button type="button" disabled={!filterCount} onClick={reset}>
                        {label('重置', 'Reset')}
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          )}
        </motion.section>
      </LayoutGroup>
    </MotionConfig>
  )
}

function ratioFor(item: GalleryMedia) {
  const { width, height } = isVideo(item) ? item : item.attachment
  const [x, y] = getItemRatio(item).split(':').map(Number)
  const ratio = width > 0 && height > 0 ? width / height : x && y ? x / y : 1
  return Math.max(0.5, Math.min(2.2, ratio))
}
// Keep DOM order identical to the lightbox and Shift selection order.
export function usePrintRows(rows: readonly { item: GalleryMedia }[], fav: boolean, compact: boolean, limit: number) {
  const ref = useRef<HTMLDivElement>(null),
    [width, setWidth] = useState(0)
  const populated = !!rows.length
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || compact) return
    const measure = () => setWidth(el.clientWidth)
    const observer = new ResizeObserver(measure)
    measure()
    observer.observe(el)
    return () => observer.disconnect()
  }, [populated, compact, fav])
  const sizes: { width: number; height: number }[] = []
  if (compact || width < 540) return { ref, sizes }
  const target = Math.min(fav ? 365 : 280, width / (fav ? 2.25 : 2.9)),
    gap = 16
  const ratios = rows.slice(0, limit).map((row) => ratioFor(row.item))
  for (let start = 0; start < ratios.length;) {
    let end = start,
      sum = 0
    while (end < ratios.length) {
      const next = ratios[end]!
      if (sum > 0 && sum * target + gap * (end - start - 1) + (next * target + gap) / 2 >= width) break
      sum += next
      end++
    }
    const full = (width - 0.5 - gap * (end - start - 1)) / sum
    const height = Math.floor(end === ratios.length ? Math.min(target * 1.1, full) : full)
    for (let k = start; k < end; k++)
      sizes.push({ width: ratios[k]! * (end === ratios.length ? Math.min(target * 1.1, full) : full), height })
    start = end
  }
  return { ref, sizes }
}
// Reuse surviving tiles in their final cells. Projecting their previous positions
// across rows makes unrelated cards intersect when a filter changes row breaks.
export function Tile({
  children,
  index,
  size,
}: {
  children: ReactNode
  index: number
  size: { width: number; height: number } | undefined
}) {
  const reduce = useReducedMotion(),
    live = !reduce && index < 28
  const style = size ? { width: size.width, '--sa-height': size.height + 'px' } : {}
  return (
    <motion.div
      className="sa-tile"
      style={style}
      initial={live ? { opacity: 0, y: 8 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.26, delay: Math.min(8, index) * 0.016, ease }}
      whileHover={reduce ? {} : { y: -4, transition: { duration: 0.18, ease } }}
    >
      {children}
    </motion.div>
  )
}

export function FirstPicks({
  items,
  zh,
  toast,
  library,
}: {
  items: GalleryItem[]
  zh: boolean
  toast: (msg: string) => void
  library: () => void
}) {
  const [start, move] = useState(0),
    [saving, setSaving] = useState(false),
    reduce = useReducedMotion()
  const label = (a: string, b: string) => (zh ? a : b)
  const picks = items.slice(start, start + 5)
  if (start > 0 && picks.length < 5) picks.push(...items.slice(0, 5 - picks.length))
  return (
    <section className="sa-picks">
      {picks.length > 0 && (
        <div className="sa-ribbon">
          {picks.map((it, i) => {
            const n = i - (picks.length - 1) / 2,
              tilt = n * 5
            return (
              <motion.button
                type="button"
                key={it.id}
                disabled={saving}
                aria-label={label('收藏素材', 'Favorite item') + ' ' + (i + 1)}
                initial={reduce ? false : { opacity: 0, x: -n * 68, y: 40, rotate: 0, scale: 0.78 }}
                animate={{
                  opacity: 1,
                  x: 0,
                  y: n * n * 7,
                  rotate: tilt,
                  scale: 1,
                  transition: { ...spring, delay: reduce ? 0 : Math.abs(n) * 0.075 },
                }}
                whileHover={reduce ? {} : { y: -18, rotate: 0, scale: 1.09, zIndex: 10, transition: spring }}
                whileTap={reduce ? {} : { scale: 0.97 }}
                onClick={async () => {
                  if (saving) return
                  setSaving(true)
                  try {
                    const saved = await toggleFavoriteGalleryItem(it.id)
                    if (saved === undefined) return toast(label('收藏失败，请重试', 'Could not save. Try again.'))
                    toast(
                      saved ? label('已加入收藏', 'Added to favorites') : label('已取消收藏', 'Removed from favorites'),
                    )
                  } catch {
                    toast(label('收藏失败，请重试', 'Could not save. Try again.'))
                  } finally {
                    setSaving(false)
                  }
                }}
              >
                <img src={thumbUrlFor(it.attachment)} alt="" />
                <span>
                  <Heart size={18} />
                </span>
              </motion.button>
            )
          })}
        </div>
      )}
      <motion.div
        className="sa-intro"
        initial={reduce ? false : { opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.44, ease, delay: 0.12 }}
      >
        <h3>{label('收藏第一件作品', 'Start your collection')}</h3>
        <p>
          {picks.length
            ? label(
                '点选上方喜欢的素材，或在素材库中点击爱心。',
                'Select an image above or use the heart in your library.',
              )
            : label(
                '在素材库中点击爱心，把喜欢的图片和视频放在这里。',
                'Use the heart in your library to keep images and videos here.',
              )}
        </p>
        {items.length > 5 ? (
          <button type="button" onClick={() => move((start + 5) % items.length)}>
            {label('换一组', 'Show more')}
            <ChevronRight size={15} />
          </button>
        ) : (
          <button type="button" onClick={library}>
            {label('去素材库', 'Open library')}
            <ArrowUpRight size={15} />
          </button>
        )}
      </motion.div>
    </section>
  )
}
export const CanvasArt = createContext<GalleryItem[]>([])
export function StartBoard({
  zh,
  image,
  video,
  upload,
}: {
  zh: boolean
  image: () => void
  video: () => void
  upload: () => void
}) {
  const items = useContext(CanvasArt),
    reduce = useReducedMotion()
  const label = (a: string, b: string) => (zh ? a : b)
  return (
    <motion.div
      className="sa-board"
      initial={reduce ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
    >
      <div className="sa-sketch" aria-hidden="true">
        <svg viewBox="0 0 420 180" fill="none">
          <motion.path
            d="M14 123C60 43 102 169 36 151C-4 136 109 56 229 90S344 171 395 55l-19 9m19-9 5 21"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="5 5"
            initial={reduce ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1, ease }}
          />
        </svg>
        {[-1, 0, 1].map((n, i) => {
          const item = items[i]
          return (
            <motion.span
              key={i}
              initial={reduce ? false : { x: 0, rotate: 0, scale: 0.6, opacity: 0, y: 30 }}
              animate={{ x: n * 77, rotate: n * 15 - 4, scale: 1, opacity: 1, y: n === 0 ? -6 : 14 }}
              transition={{ ...spring, delay: reduce ? 0 : n === 0 ? 0.04 : 0.18 }}
            >
              {item ? <img src={thumbUrlFor(item.attachment)} alt="" /> : <b>{['✳', '◒', '✦'][i]}</b>}
            </motion.span>
          )
        })}
        <i>✦</i>
      </div>
      <motion.div
        className="sa-intro"
        initial={reduce ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.46, ease, delay: 0.09 }}
      >
        <h3>{label('从一张空白画布开始', 'Start with a blank canvas')}</h3>
        <p>{label('拖入素材，或双击空白处添加节点', 'Drop an image or double-click the canvas to add a node')}</p>
        <div
          className="sa-starters nodrag nopan"
          onDoubleClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button type="button" onClick={upload}>
            <Upload size={15} />
            {label('导入图片', 'Import image')}
          </button>
          <button type="button" onClick={image}>
            <ImagePlus size={16} />
            {label('图片节点', 'Image node')}
          </button>
          <button type="button" onClick={video}>
            <Video size={16} />
            {label('视频节点', 'Video node')}
          </button>
        </div>
      </motion.div>
    </motion.div>
  )
}
export function ZoomReadout() {
  const { zoom } = useViewport()
  return <output className="sa-zoom">{Math.round(100 * zoom)}%</output>
}
export function BoardMotion({ tool }: { tool: string }) {
  const ref = useRef<HTMLSpanElement>(null),
    reduce = useReducedMotion()
  useLayoutEffect(() => {
    const root = ref.current?.parentElement
    if (!root || reduce) return
    const controls = new Set<ReturnType<typeof animate>>()
    const reveal = (el: HTMLElement) => {
      if (el.matches('.dsh-ig-rf-toolbar,.dsh-ig-rf-capsule,.dsh-ig-rf-stylebar,.sa-camera,.dsh-ig-rf-multi-pill')) {
        const c = animate(
          el,
          { opacity: [0, 1], translate: [el.matches('.dsh-ig-rf-toolbar') ? '-12px 0' : '0 12px', '0 0'] },
          { duration: 0.32, ease },
        )
        controls.add(c)
        void c.finished.then(() => controls.delete(c))
      }
    }
    root.querySelectorAll<HTMLElement>(':scope > div').forEach(reveal)
    const obs = new MutationObserver((entries) => {
      for (const row of entries) for (const el of row.addedNodes) if (el instanceof HTMLElement) reveal(el)
    })
    obs.observe(root, { childList: true })
    return () => {
      obs.disconnect()
      for (const c of controls) c.stop()
    }
  }, [reduce])
  useLayoutEffect(() => {
    const el = ref.current?.parentElement?.querySelector<HTMLElement>('.dsh-ig-rf-toolbar .is-active svg')
    if (!el || reduce) return
    const c = animate(
      el,
      { transform: ['scale(.76) rotate(-10deg)', 'scale(1.15) rotate(4deg)', 'scale(1) rotate(0deg)'] },
      { duration: 0.32, ease },
    )
    return () => c.stop()
  }, [tool, reduce])
  return <span hidden ref={ref} />
}
