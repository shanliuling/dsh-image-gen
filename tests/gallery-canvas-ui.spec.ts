import { afterEach, describe, expect, it, vi } from 'vitest'
import { GalleryCanvasButton } from '../src/client/tl/gallery-canvas-button.js'
import { RecentItem } from '../src/client/studio-helpers.js'
import { GalleryCard } from '../src/client/gallery-card.js'
import { clearTlLandings, registerTlLandingConsumer } from '../src/client/tl/tl-canvas-bridge.js'

vi.mock('react', async original => ({
  ...await original<typeof import('react')>(),
  memo: (fn: unknown) => fn,
  useCallback: (fn: unknown) => fn,
  useRef: (current: unknown) => ({ current }),
  useMemo: (fn: () => unknown) => fn(),
  useState: (initial: unknown) => [typeof initial === 'function' ? (initial as () => unknown)() : initial, vi.fn()],
  useEffect: vi.fn(),
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
}))

const item = {
  id: 'g-123',
  prompt: 'a cat',
  provider: 'google' as const,
  model: 'gemini',
  createdAt: 1,
  attachment: { attachmentId: 'sha256:cat', mediaType: 'image/png' as const, bytes: 3, width: 32, height: 24 },
}

afterEach(() => clearTlLandings())

describe('history canvas button wiring', () => {
  it('stays enabled even when no canvas is mounted and queues the image', async () => {
    const onToast = vi.fn()
    const stopPropagation = vi.fn()
    const button: any = GalleryCanvasButton({ item, lang: 'zh', onToast })
    expect(button.props.disabled).toBeFalsy()
    expect(button.props.title).toBe('发送到画布')
    button.props.onClick({ stopPropagation })
    expect(stopPropagation).toHaveBeenCalledOnce()
    expect(onToast).toHaveBeenCalledWith('已加入画布，打开「无限画布」标签即可看到')

    const landed: string[] = []
    const stop = registerTlLandingConsumer(async items => {
      landed.push(...items.map(i => i.galleryId))
      return true
    })
    await vi.waitFor(() => expect(landed).toEqual(['g-123']))
    stop()
  })

  it('sends immediately with live toast when a canvas is mounted', async () => {
    const landed: string[] = []
    const stop = registerTlLandingConsumer(async items => {
      landed.push(...items.map(i => i.galleryId))
      return true
    })
    const onToast = vi.fn()
    const button: any = GalleryCanvasButton({ item, lang: 'zh', onToast })
    button.props.onClick({ stopPropagation: vi.fn() })
    await vi.waitFor(() => expect(landed).toEqual(['g-123']))
    expect(onToast).toHaveBeenCalledWith('已发送到画布')
    stop()
  })

  it('disables the action while the image is loading', () => {
    const button: any = GalleryCanvasButton({ item, lang: 'en', disabled: true, onToast: vi.fn() })
    expect(button.props.disabled).toBe(true)
    expect(button.props.title).toBe('Wait for the image to load')
  })

  it('keeps cold recent thumbnails draggable and exposes GalleryCanvasButton', () => {
    const recent: any = (RecentItem as any)({
      item, active: false, mode: 'select', lang: 'zh',
      actions: { select: vi.fn(), favorite: vi.fn(), toast: vi.fn() },
    })
    expect(recent.props.children[0].props.draggable).toBe(true)
    expect(recent.props.children[1].type).toBe(GalleryCanvasButton)
  })

  it.each([false, true])('only disables cold gallery dragging in manage mode (%s)', isManageMode => {
    const card: any = (GalleryCard as any)({
      item, index: 0, lang: 'zh', isManageMode, isSelected: false, t: (key: string) => key,
      actions: { click: vi.fn(), toggleSelect: vi.fn(), requestDelete: vi.fn(), preview: vi.fn(), toast: vi.fn() },
    })
    const image = card.props.children[0].props.children.find((child: any) => child?.type === 'img')
    expect(image.props.draggable).toBe(!isManageMode)
  })
})
