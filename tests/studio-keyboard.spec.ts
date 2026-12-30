// @vitest-environment jsdom
import { act, createElement as h, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { CanvasDialog } from '../src/client/canvas/canvas-dialog.js'
import { Overlay } from '../src/client/studio-motion.js'
import { StudioViewer } from '../src/client/studio-viewer.js'
import { StudioToast } from '../src/client/studio-nav.js'
import { copyStudioText, StudioNoticePortal, useStudioDialog } from '../src/client/studio-dialog.js'
import { GeneratedImagesCard } from '../src/client/image-result-view.js'
import { VideoResultNode } from '../src/client/video-view.js'

vi.mock('../src/client/gallery-view.js', () => ({ copyImageBlob: vi.fn() }))
vi.mock('../src/client/gallery-media.js', () => ({ persistGalleryRecord: vi.fn(async () => true) }))
vi.mock('../src/client/gallery-store.js', () => ({ syncGalleryVideos: vi.fn(async () => {}) }))
vi.mock('../src/client/image-cache.js', () => ({ fetchAttachmentBlob: vi.fn(async () => new Blob()) }))

vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
URL.createObjectURL = () => 'blob:fixture'
URL.revokeObjectURL = () => {}
HTMLMediaElement.prototype.load = () => {}
// jsdom has no native top layer or layout. Exercise the React handlers and focus transitions.
HTMLDialogElement.prototype.showModal = function () { this.open = true; this.querySelector('button')?.focus() }
HTMLDialogElement.prototype.close = function () { this.open = false }
let root: ReturnType<typeof createRoot>
const find = (selector: string) => document.querySelector<HTMLElement>(selector)!
const cancel = (selector: string) => act(() => { find(selector).dispatchEvent(new Event('cancel', { cancelable: true })) })
const key = (key: string, shiftKey = false) => act(() => {
  document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }))
})
beforeEach(() => {
  root = createRoot(document.body.appendChild(document.createElement('div')))
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as never)
})
afterEach(() => { act(() => root.unmount()); document.body.replaceChildren(); vi.restoreAllMocks() })

it('cancels only the inner picker and preserves the outer unsaved shot', () => {
  const close = vi.fn()
  function Board() {
    const [open, show] = useState(false)
    return h(CanvasDialog, { lang: 'zh', label: 'board', variant: 'board', onClose: close, children: [
      h('textarea', { key: 'draft' }),
      h('button', { key: 'open', id: 'open', onClick: () => show(true) }),
      open && h(CanvasDialog, { key: 'pick', lang: 'zh', label: 'pick', variant: 'pick', onClose: () => show(false), children: null }),
    ] })
  }
  act(() => root.render(h(Board)))
  const draft = find('textarea') as HTMLTextAreaElement
  draft.value = 'unsaved'
  find('#open').focus()
  act(() => find('#open').click())
  cancel('dialog dialog')
  expect(close).not.toHaveBeenCalled()
  expect(document.activeElement).toBe(find('#open'))
  expect((find('textarea') as HTMLTextAreaElement).value).toBe('unsaved')
  cancel('dialog')
  expect(close).toHaveBeenCalledOnce()
})

it('cycles both ways and returns focus after leaving an inspiration overlay', () => {
  const opener = document.body.appendChild(document.createElement('button'))
  opener.focus()
  const close = vi.fn()
  act(() => root.render(h(Overlay, { label: 'gallery', close, children:
    h('section', null, h('button', { id: 'first' }), h('button', { id: 'last' })) })))
  expect(document.activeElement).toBe(find('#first'))
  key('Tab', true)
  expect(document.activeElement).toBe(find('#last'))
  key('Tab')
  expect(document.activeElement).toBe(find('#first'))
  cancel('dialog')
  expect(close).toHaveBeenCalledOnce()
  act(() => root.render(null))
  expect(document.activeElement).toBe(opener)
})

it('hands off focus to the editor only when completion requests it during exit', () => {
  const button = document.body.appendChild(document.createElement('button'))
  const editor = document.body.appendChild(document.createElement('textarea'))
  const target = { current: null as HTMLElement | null }
  button.focus()
  act(() => root.render(h(Overlay, { label: 'gallery', close: vi.fn(), returnFocus: target, children: h('button') })))
  target.current = editor
  act(() => root.render(null))
  expect(document.activeElement).toBe(editor)
})

it('moves parent notices between the page, viewer and top confirmation', () => {
  function Parent({ level }: { level: number }) {
    const dialog = useStudioDialog(vi.fn(), level === 2)
    return h('div', null, h(StudioToast, { message: 'notice' }),
      level > 0 && h(StudioViewer, { lang: 'zh', prompt: 'cat', close: vi.fn(), children: null }),
      level === 2 && h('dialog', { ...dialog, id: 'front' }, h('button')))
  }
  for (const level of [0, 1, 2, 1, 0]) {
    act(() => root.render(h(Parent, { level })))
    const region = find('[role=status]')
    expect(region.textContent).toContain('notice')
    expect(region.parentElement).toBe(level === 2 ? find('#front') : level ? find('.ig-viewer') : document.body)
  }
})

it('keeps the inspiration page error visible during detail failure and restores its inline position on close', () => {
  function Detail({ open }: { open: boolean }) {
    return h('section', { id: 'ideas' },
      open && h(Overlay, { label: 'detail', close: vi.fn(), children: h('button') }),
      h(StudioNoticePortal, { inline: true, children: h('div', { role: 'status' }, 'style load failed') }))
  }
  act(() => root.render(h(Detail, { open: true })))
  expect(find('dialog [role=status]').textContent).toBe('style load failed')
  act(() => root.render(h(Detail, { open: false })))
  expect(find('[role=status]').parentElement).toBe(find('#ideas'))
})

it.each([true, false])('selects prompt text inside the modal and cleans up after legacy copy (%s)', async ok => {
  act(() => root.render(h(Overlay, { label: 'copy', close: vi.fn(), children: h('button') })))
  const original = document.activeElement
  const copy = vi.fn(() => {
    const field = find('dialog textarea') as HTMLTextAreaElement
    expect(document.activeElement).toBe(field)
    expect(field.value.substring(field.selectionStart, field.selectionEnd)).toBe('new prompt')
    return ok
  })
  Object.defineProperty(document, 'execCommand', { value: copy, configurable: true })
  try {
    if (ok) await copyStudioText('new prompt')
    else await expect(copyStudioText('new prompt')).rejects.toThrow('copy-failed')
    expect(copy).toHaveBeenCalledWith('copy')
    expect(document.activeElement).toBe(original)
    expect(document.querySelector('textarea')).toBeNull()
  } finally { Reflect.deleteProperty(document, 'execCommand') }
})

it('restores a preview opener even when it lost focus during async rendering', () => {
  const opener = document.body.appendChild(document.createElement('button'))
  opener.focus()
  opener.blur()
  act(() => root.render(h(Overlay, { label: 'preview', returnFocus: { current: opener }, close: vi.fn(), children: h('button') })))
  act(() => root.render(null))
  expect(document.activeElement).toBe(opener)
})

it('lets a confirmation take focus from a viewer, starting with cancel and returning to delete', () => {
  const close = vi.fn()
  function Preview() {
    const [open, show] = useState(false)
    const dialog = useStudioDialog(() => show(false), open, '#cancel')
    return h('div', null, h(StudioViewer, { lang: 'zh', prompt: 'cat', close, children: null,
      actions: h('button', { id: 'remove', onClick: () => show(true) }) }),
    open && h('dialog', { ...dialog, id: 'confirm' }, h('button', { id: 'cancel' }), h('button', { id: 'danger' })))
  }
  act(() => root.render(h(Preview)))
  find('#remove').focus()
  act(() => find('#remove').click())
  expect(document.activeElement).toBe(find('#cancel'))
  key('Tab', true)
  expect(document.activeElement).toBe(find('#danger'))
  cancel('#confirm')
  expect(close).not.toHaveBeenCalled()
  expect(document.activeElement).toBe(find('#remove'))
})

it('keeps the same grid buttons through enlargement, consecutive arrows and grid return', async () => {
  const images = [1, 2, 3].map(n => ({ kind: 'dsh-image-gen', prompt: 'cat', model: 'test', provider: 'google',
    attachment: { attachmentId: 'img' + n, bytes: 20, width: 100, height: 100, mediaType: 'image/png' } }))
  await act(async () => root.render(h(GeneratedImagesCard, { block: { kind: 'toolResult', meta: { kind: 'dsh-image-gen-batch', images } } } as never)))
  const buttons = document.querySelectorAll<HTMLButtonElement>('.ig-grid-tile')
  buttons[0]!.focus()
  act(() => buttons[0]!.click())
  expect(document.activeElement).toBe(buttons[0])
  key('ArrowRight')
  key('ArrowRight')
  expect(document.activeElement).toBe(buttons[2])
  await act(async () => {})
  find('.ig-grid-back').focus()
  act(() => find('.ig-grid-back').click())
  expect(document.activeElement).toBe(buttons[2])
  key('ArrowLeft')
  expect(document.activeElement).toBe(buttons[1])
})

it('resets the player, keeps clip focus and drops a previous playback failure', async () => {
  const assets = [1, 2, 3].map(id => ({ id: 'clip-' + id, prompt: 'clip', width: 200, height: 100, seconds: 2, warnings: [] }))
  await act(async () => root.render(h(VideoResultNode, { node: { data: { assets, seq: 1 } } } as never)))
  const first = find('video')
  act(() => { first.dispatchEvent(new Event('error')) })
  expect(find('[role=alert]')).toBeTruthy()
  const buttons = document.querySelectorAll<HTMLButtonElement>('.dsh-ig-clip-strip button')
  buttons[0]!.focus()
  for (const [arrow, i] of [['ArrowRight', 1], ['ArrowRight', 2], ['ArrowLeft', 1], ['ArrowLeft', 0]] as const) {
    key(arrow)
    expect(document.activeElement).toBe(buttons[i])
    expect(buttons[i]?.getAttribute('aria-pressed')).toBe('true')
    expect(find('video').getAttribute('src')).toContain(assets[i]!.id)
    expect(find('video')).not.toBe(first)
    expect(find('[role=alert]')).toBeNull()
  }
})
