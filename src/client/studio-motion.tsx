import { motion, AnimatePresence, LayoutGroup, MotionConfig, useReducedMotion, useIsPresent } from 'motion/react'
import { useStudioDialog } from './studio-dialog.js'
import { animate } from 'motion/mini'
import { useId, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'
export { motion, AnimatePresence }
const curve = [0.21, 0.82, 0.21, 1] as const
const glide = { type: 'spring', stiffness: 410, damping: 34, mass: 0.85 } as const
export function MotionHome({ children }: { children: ReactNode }) {
  const id = useId()
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.24, ease: curve }}>
      <LayoutGroup id={id}>{children}</LayoutGroup>
    </MotionConfig>
  )
}
export function Pill({ id }: { id: string }) {
  return (
    <motion.i
      aria-hidden="true"
      className="ig-home-glide"
      layoutId={id}
      transition={glide}
      style={{ borderRadius: 'inherit' }}
    />
  )
}
function clear(list: (() => void)[]) {
  for (const stop of list.splice(0)) stop()
}
function sweep(
  el: HTMLElement | null,
  from: string,
  to: string,
  seconds: number,
  delay: number,
  stops: (() => void)[],
  fade = true,
) {
  if (!el || !el.getClientRects().length) return
  const prev = [el.style.opacity, el.style.transform]
  const control = animate(
    el,
    { transform: [from, to], ...(fade ? { opacity: [0, 1] } : {}) },
    { duration: seconds, delay, ease: curve },
  )
  let done = false
  const release = () => {
    if (done) return
    done = true
    control.stop()
    el.style.transform = prev[1] || ''
    if (fade) el.style.opacity = prev[0] || ''
  }
  stops.push(release)
  void control.finished.then(() => requestAnimationFrame(release))
}
export function useStudioEntrance(scope: RefObject<HTMLElement | null>, ready: boolean) {
  const reduce = useReducedMotion()
  useLayoutEffect(() => {
    const root = scope.current
    if (!root || !ready || reduce) return
    const list: (() => void)[] = []
    const q = (selector: string) => root.querySelector<HTMLElement>(selector)
    const all = (selector: string) => Array.from(root.querySelectorAll<HTMLElement>(selector))
    const pop = (selector: string, from: string, d: number, delay: number) =>
      sweep(q(selector), from, 'translate3d(0,0,0) scale(1) rotate(0deg)', d, delay, list)
    pop('.ig-idea-title', 'translate3d(0,15px,0) scale(.985) rotate(0deg)', 0.52, 0)
    sweep(q('.ig-idea-title svg'), 'rotate(-102deg) scale(.36)', 'rotate(9deg) scale(1)', 0.72, 0.035, list)
    pop('.ig-home-editor', 'translate3d(0,28px,0) scale(.977) rotate(0deg)', 0.56, 0.08)
    all('.ig-idea-paths button').forEach((button, i) =>
      sweep(button, 'translateY(13px)', 'translateY(0px)', 0.38, 0.19 + 0.039 * i, list),
    )
    all('.ig-idea-wing .ig-idea-print').forEach((card, i) => {
      const n = i % 3,
        side = i < 3 ? -1 : 1
      const finish = [-16, 16, side === 1 ? 6 : -4][n]!
      const offset = [0.68, -0.68, 0][n]! * card.offsetWidth
      sweep(
        card,
        'translate(' + offset + 'px,34px) rotate(' + -side * 8 + 'deg) scale(.79)',
        'translate(0px,0px) rotate(' + finish + 'deg) scale(1)',
        0.72,
        0.055 + [0.18, 0.14, 0][n]!,
        list,
      )
    })
    pop('.dsh-ig-inspiration-head', 'translate3d(0,10px,0) scale(1) rotate(0deg)', 0.4, 0.18)
    pop('.dsh-ig-inspiration-sources', 'translate3d(0,10px,0) scale(1) rotate(0deg)', 0.4, 0.2)
    const cards = all('.dsh-ig-inspiration-card').slice(0, 25)
    for (const [i, card] of cards.entries()) {
      const box = card.getBoundingClientRect()
      if (box.y > innerHeight || box.bottom < 0) continue
      const delay = 0.28 + Math.min(0.32, i * 0.025)
      const visual = card.querySelector<HTMLElement>('.dsh-ig-inspiration-visual')
      sweep(visual, 'translateY(30px) scale(.94)', 'translateY(0px) scale(1)', 0.51, delay, list)
    }
    return () => clear(list)
  }, [ready, reduce])
}
export function Overlay({ children, close, label, returnFocus }: {
  children: ReactNode; close: () => void; label: string; returnFocus?: RefObject<HTMLElement | null>
}) {
  const dialog = useStudioDialog(close, true, undefined, returnFocus)
  const present = useIsPresent(),
    reduce = useReducedMotion()
  return (
    <motion.dialog {...dialog} aria-label={label}
      className="ig-home-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduce ? 0 : 0.18 }}
      style={{ pointerEvents: present ? 'auto' : 'none' }}
      onClick={close}
    >
      <motion.div
        className="ig-home-pop"
        initial={reduce ? false : { y: 18, scale: 0.962 }}
        animate={{ y: 0, scale: 1 }}
        exit={reduce ? {} : { y: 9, scale: 0.982 }}
        transition={present ? glide : { duration: 0.15, ease: curve }}
      >
        {children}
      </motion.div>
    </motion.dialog>
  )
}
export function useStyleFlight(scope: RefObject<HTMLElement | null>, styleFile: File | undefined) {
  const from = useRef<DOMRect | null>(null),
    reduce = useReducedMotion()
  useLayoutEffect(() => {
    if (!styleFile || reduce || !from.current) return
    const src = from.current
    from.current = null
    const dest = scope.current?.querySelector<HTMLElement>('.ig-home-thumb:has(small)')
    if (!dest || !src.width || src.y > innerHeight || src.bottom < 0) return
    const end = dest.getBoundingClientRect()
    const img = document.createElement('img'),
      url = URL.createObjectURL(styleFile)
    img.src = url
    img.className = 'ig-home-reference-flight'
    const w = Math.min(132, src.width),
      h = w * 1.16
    const x = src.left + src.width / 2 - w / 2,
      y = src.top + src.height / 2 - h / 2
    const dx = end.left + end.width / 2 - w / 2 - x,
      dy = end.top + end.height / 2 - h / 2 - y
    Object.assign(img.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' })
    document.body.appendChild(img)
    const ctrl = animate(
      img,
      {
        transform: [
          'translate(0,0) rotate(0deg) scale(.9)',
          'translate(' + dx * 0.52 + 'px,' + (dy * 0.5 - 55) + 'px) rotate(-7deg) scale(.79)',
          'translate(' + dx + 'px,' + dy + 'px) rotate(0deg) scale(' + end.width / w + ')',
        ],
        opacity: [0, 1, 1, 0],
      },
      { duration: 0.52, ease: [0.24, 0.62, 0.24, 1] },
    )
    const finish = () => {
      img.remove()
      URL.revokeObjectURL(url)
    }
    void ctrl.finished.then(finish)
    return () => {
      ctrl.cancel()
      finish()
    }
  }, [styleFile, reduce])
  return () => {
    from.current =
      scope.current
        ?.querySelector(
          '.dsh-ig-inspiration-inspector-image img,.dsh-ig-inspiration-card:hover .dsh-ig-inspiration-visual img,.dsh-ig-inspiration-card:focus-within .dsh-ig-inspiration-visual img',
        )
        ?.getBoundingClientRect() ?? null
  }
}
