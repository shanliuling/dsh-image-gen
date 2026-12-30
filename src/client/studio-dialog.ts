import { useLayoutEffect, useRef, type KeyboardEvent, type RefObject, type SyntheticEvent } from 'react'

/** Native modal stacking makes background content inert, including sibling viewers. */
export function useStudioDialog(close: () => void, active = true, initial?: string, returnFocus?: RefObject<HTMLElement | null>) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog || !active) return
    const opener = returnFocus?.current ?? document.activeElement
    dialog.showModal()
    if (initial) dialog.querySelector<HTMLElement>(initial)?.focus({ preventScroll: true })
    return () => {
      dialog.close()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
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
