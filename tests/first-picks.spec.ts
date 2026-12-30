// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { FirstPicks } from '../src/client/gallery-layout.js'
import { toggleFavoriteGalleryItem } from '../src/client/gallery-store.js'

vi.mock('../src/client/gallery-store.js', () => ({ toggleFavoriteGalleryItem: vi.fn() }))
vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)

it.each([[true, '已加入收藏'], [false, '已取消收藏'], [undefined, '收藏失败，请重试']] as const)(
  'reports %s accurately from the empty favorites page', async (result, message) => {
    const toast = vi.fn()
    vi.mocked(toggleFavoriteGalleryItem).mockResolvedValueOnce(result)
    const container = document.body.appendChild(document.createElement('div'))
    const root = createRoot(container)
    try {
      act(() => root.render(createElement(FirstPicks, {
        items: [{ id: 'img', attachment: { attachmentId: 'img' } } as never], zh: true, toast, library: vi.fn(),
      })))
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="收藏素材 1"]')!.click())
      expect(toast).toHaveBeenCalledExactlyOnceWith(message)
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  },
)
