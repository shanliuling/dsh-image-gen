import { createPortal } from 'react-dom'
import { useLayoutEffect, useRef, useSyncExternalStore, type KeyboardEvent, type ReactElement, type RefObject, type SyntheticEvent } from 'react'

// Native dialogs are in the browser's top layer. A body portal is inert while one is open.
const dialogs = new Set<HTMLDialogElement>()
const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
function currentDialog() {
  return Array.from(dialogs).at(-1)
}

export function StudioNoticePortal({ children, inline }: { children: ReactElement; inline?: boolean }) {
  const modal = useSyncExternalStore(subscribe, currentDialog, () => undefined)
  if (!modal && inline) return children
  if (typeof document === 'undefined') return null
  return createPortal(children, modal ?? document.body)
}

export async function copyStudioText(value: string) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(value)
  const opener = document.activeElement
  const textarea = document.createElement('textarea')
  textarea.value = value
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  const target = currentDialog() ?? document.body
  target.appendChild(textarea)
  try {
    textarea.focus({ preventScroll: true })
    textarea.select()
    if (!document.execCommand('copy')) throw new Error('copy-failed')
  } finally {
    textarea.remove()
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
  }
}

/** Native modal stacking makes background content inert, including sibling viewers. */
export function useStudioDialog(close: () => void, active = true, initial?: string, returnFocus?: RefObject<HTMLElement | null>) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog || !active) return
    const opener = document.activeElement
    dialog.showModal()
    dialogs.add(dialog)
    listeners.forEach(listener => listener())
    if (initial) dialog.querySelector<HTMLElement>(initial)?.focus({ preventScroll: true })
    return () => {
      dialogs.delete(dialog)
      dialog.close()
      listeners.forEach(listener => listener())
      // Successful actions may choose the editor while the exit animation is still running.
      const target = returnFocus?.current?.isConnected ? returnFocus.current : opener
      if (target instanceof HTMLElement && target.isConnected) target.focus({ preventScroll: true })
    }
  }, [active, initial, returnFocus])

  function onCancel(event: SyntheticEvent<HTMLDialogElement>) {
    // React can bubble a child dialog's native cancel to its parent.
    if (event.target !== event.currentTarget) return
    event.preventDefault()
    event.stopPropagation()
    close()
  }

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape') event.stopPropagation()
    if (event.key !== 'Tab') return
    event.stopPropagation()
    const dialog = event.currentTarget
    const stops = Array.from(dialog.querySelectorAll<HTMLElement>(
      'button, input, textarea, select, a[href], video[controls], [tabindex]',
    )).filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[hidden], [inert]') &&
      el.closest('dialog') === dialog && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden')
    const first = stops[0], last = stops.at(-1)
    if (!first || !last) { event.preventDefault(); return }
    if (event.target === dialog || event.target === (event.shiftKey ? first : last)) {
      event.preventDefault()
      const next = event.shiftKey ? last : first
      next.focus()
    }
  }
  return { ref, onCancel, onKeyDown }
}
