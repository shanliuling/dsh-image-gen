type PinchTarget = Pick<HTMLElement, 'setAttribute' | 'removeAttribute'>

// React Flow can emit a pinch as a move within a drag, and its scroll-end
// timer runs independently. Only pinch events should extend the paint hint.
export function createCanvasPinchMarker(wrapper: { readonly current: PinchTarget | null }) {
  let active: PinchTarget | null = null
  let timer: ReturnType<typeof setTimeout> | undefined

  function clear() {
    clearTimeout(timer)
    timer = undefined
    active?.removeAttribute('data-pinching')
    active = null
  }

  function move(event: Pick<MouseEvent, 'type' | 'ctrlKey'> | null) {
    if (event?.type !== 'wheel' || !event.ctrlKey || !wrapper.current) return
    if (active !== wrapper.current) {
      clear()
      active = wrapper.current
      active.setAttribute('data-pinching', '')
    } else clearTimeout(timer)
    timer = setTimeout(clear, 150)
  }

  return { move, clear }
}
