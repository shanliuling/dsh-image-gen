import { useId, useRef, useEffect, useState, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react'
import { ChevronDown, Info, type LucideIcon } from 'lucide-react'
import type { TabKey } from './gallery-view.js'

interface NavProps {
  active: TabKey
  select: (tab: TabKey) => void
  label: string
  lang: string
  tabs: [TabKey, string, LucideIcon][]
}

export function StudioNav({ active, select, tabs, label, lang }: NavProps) {
  const id = useId()
  const bar = useRef<HTMLElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const mouse = useRef(false)
  const pending = useRef<ReturnType<typeof setTimeout>>()
  const [open, setOpen] = useState(false)
  const reduce = useReducedMotion()
  const current = tabs.findIndex(([key]) => key === active)
  const [, name, Current] = tabs[current]!

  const cancelClose = useCallback(() => clearTimeout(pending.current), [])
  const close = useCallback(() => {
    cancelClose()
    if (bar.current?.querySelector('.ig-nav-track :focus')) {
      trigger.current?.focus({ preventScroll: true })
    }
    setOpen(false)
  }, [cancelClose])

  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      if (!bar.current?.contains(event.target as Node)) close()
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      const focused = bar.current?.contains(document.activeElement)
      if (focused) {
        event.preventDefault()
        event.stopPropagation()
      }
      close()
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', escape, true)
    window.addEventListener('blur', close)
    return () => {
      cancelClose()
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', escape, true)
      window.removeEventListener('blur', close)
    }
  }, [open, close, cancelClose])

  function focusTab(index: number) {
    cancelClose()
    setOpen(true)
    requestAnimationFrame(() => {
      if (bar.current?.dataset.open === 'true') {
        bar.current.querySelectorAll<HTMLButtonElement>('.ig-nav-track button')[index]?.focus({ preventScroll: true })
      }
    })
  }

  return (
    <LayoutGroup id={id}>
      <nav
        className="dsh-ig-studio-tabs-bar"
        ref={bar}
        aria-label={label}
        lang={lang}
        data-open={open}
        onPointerEnter={event => {
          cancelClose()
          if (event.pointerType === 'mouse') setOpen(true)
        }}
        onPointerDownCapture={event => {
          mouse.current = event.pointerType === 'mouse'
          cancelClose()
        }}
        onPointerLeave={event => {
          if (!open || event.pointerType !== 'mouse') return
          cancelClose()
          pending.current = setTimeout(() => {
            // Escape returns focus to the trigger. Only keyboard navigation inside the track pins it open.
            if (!bar.current?.querySelector('.ig-nav-track :focus-visible')) close()
          }, 240)
        }}
        onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) close()
        }}
        onKeyDown={event => {
          if (event.altKey || event.metaKey || event.ctrlKey) return
          const buttons = event.currentTarget.querySelectorAll('.ig-nav-track button')
          const index = Array.from(buttons).indexOf(event.target as Element)
          const from = index < 0 ? current : index
          const n = tabs.length
          const to = {
            ArrowRight: (from + 1) % n,
            ArrowLeft: (from + n - 1) % n,
            ArrowDown: current,
            Home: 0,
            End: n - 1,
          }[event.key]
          if (to === undefined) return
          event.preventDefault()
          event.stopPropagation()
          focusTab(to)
        }}
      >
        <div className="ig-nav-surface">
          <button
            className="ig-nav-trigger"
            type="button"
            ref={trigger}
            aria-expanded={open}
            aria-controls={id}
            aria-label={label + ' · ' + name}
            tabIndex={open ? -1 : 0}
            onClick={() => focusTab(current)}
          >
            <Current size={16} />
            <span>{name}</span>
            <ChevronDown size={14} />
          </button>
          <div className="ig-nav-track" id={id} aria-hidden={!open}>
            {tabs.map(([key, text, Icon], index) => (
              <button
                type="button"
                key={key}
                title={text}
                aria-label={text}
                tabIndex={open ? 0 : -1}
                aria-current={key === active ? 'page' : undefined}
                className={'dsh-ig-studio-tab-btn' + (key === active ? ' is-active' : '')}
                style={{
                  transitionDelay: open && !reduce
                    ? Math.abs(index - (tabs.length - 1) / 2) * 28 + 'ms, 0s, 0s, 0s'
                    : undefined,
                }}
                onClick={event => {
                  // Touch browsers can keep :hover after a tap. Only a mouse should keep the dock open.
                  if (!mouse.current || event.detail === 0) close()
                  select(key)
                }}
              >
                {active === key && (
                  <motion.i
                    aria-hidden
                    layoutId="selected"
                    layoutDependency={active}
                    className="ig-nav-current"
                    initial={false}
                    transition={
                      reduce
                        ? { duration: 0 }
                        : { layout: { type: 'spring', stiffness: 490, damping: 38 }, opacity: { duration: 0.14 } }
                    }
                  />
                )}
                <Icon size={17} strokeWidth={key === active ? 2 : 1.7} />
                <span>{text}</span>
              </button>
            ))}
          </div>
        </div>
      </nav>
    </LayoutGroup>
  )
}

export function useStudioToast() {
  const [toast, setToast] = useState<{ message: string; duration: number }>()
  const show = useCallback((message: string, duration = 2600) => setToast({ message, duration }), [])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(undefined), toast.duration)
    return () => clearTimeout(timer)
  }, [toast])
  return [toast?.message, show] as const
}

export function StudioToast({ message }: { message: string | undefined }) {
  const reduce = useReducedMotion()
  if (typeof document === 'undefined') return null
  return createPortal(
    <div className="ig-studio-notifications" role="status" aria-live="polite" aria-atomic="true">
      <AnimatePresence mode="wait">
        {message && (
          <motion.div
            key={message}
            className="ig-studio-notice"
            initial={reduce ? false : { opacity: 0, y: -14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? {} : { opacity: 0, y: -6, transition: { duration: 0.13 } }}
            transition={{ type: 'spring', stiffness: 430, damping: 29 }}
          >
            <Info size={17} />
            <span>{message}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>,
    document.body,
  )
}
