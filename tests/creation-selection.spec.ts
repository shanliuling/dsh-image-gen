// @vitest-environment jsdom
import { act, createElement, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Creation } from '../src/client/creation-home.js'
import { emptyHome } from '../src/client/creation-draft.js'
import { fetchAttachmentBlob } from '../src/client/image-cache.js'

vi.mock('../src/client/image-cache.js', () => ({ fetchAttachmentBlob: vi.fn() }))
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true) })
HTMLDialogElement.prototype.showModal = function () { this.open = true }
HTMLDialogElement.prototype.close = function () { this.open = false }
URL.createObjectURL = () => 'blob:sample'
URL.revokeObjectURL = () => {}
const root = () => createRoot(document.body.appendChild(document.createElement('div')))
let mounted: ReturnType<typeof root>
afterEach(() => {
  act(() => mounted.unmount())
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it.each(['append', 'limit', 'workspace', 'reset'])('reconciles a slow picker with concurrent edits (%s)', async scenario => {
  const file = (name: string) => new File([name], name + '.png', { type: 'image/png' })
  const original = file('original')
  const replacement = file('replacement')
  const latest = scenario === 'limit' ? [replacement, file('b'), file('c'), file('d')] : [replacement]
  let resolve!: (file: File) => void
  vi.mocked(fetchAttachmentBlob).mockReturnValueOnce(new Promise(done => { resolve = done }))
  let current = emptyHome()
  let reset!: () => void
  function Host({ workspace }: { workspace: string }) {
    const [draft, setDraft] = useState(emptyHome)
    current = draft
    reset = () => setDraft(emptyHome())
    return createElement(Creation, { pending: false, intent: undefined, home: {
      draft, setDraft, workspace, items: [{ id: 'g', prompt: 'hat', model: 'm', attachment: { attachmentId: 'hat', name: 'hat.png' } }],
    } as never })
  }
  mounted = root()
  act(() => mounted.render(createElement(Host, { workspace: 'a' })))
  function upload(files: File[]) {
    const input = document.querySelector('input[type=file]')!
    Object.defineProperty(input, 'files', { configurable: true, value: files })
    act(() => { input.dispatchEvent(new Event('change', { bubbles: true })) })
  }
  upload([original])
  const click = (selector: string) => act(() => document.querySelector<HTMLButtonElement>(selector)!.click())
  click('.ig-home-pick button')
  click('button[title=hat]')
  click('[aria-label="关闭素材库"]')
  click('[title="移除图片"]')
  upload(latest)
  if (scenario === 'workspace') act(() => mounted.render(createElement(Host, { workspace: 'b' })))
  if (scenario === 'reset') act(() => reset())
  await act(async () => resolve(file('hat')))
  expect(current.files).not.toContain(original)
  if (scenario !== 'reset') expect(current.files[0]).toBe(replacement)
  if (scenario === 'limit') {
    expect(current.files.map(f => f.name)).toEqual(latest.map(f => f.name))
    expect(document.body.textContent).toContain('最多添加四张')
  } else {
    expect(current.files.map(f => f.name)).toEqual(scenario === 'append' ? ['replacement.png', 'hat.png'] : scenario === 'reset' ? [] : ['replacement.png'])
  }
})

it('clears a submitted video frame error when the extra image is removed', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ channels: [] })))
  const files = ['first', 'extra'].map(name => new File([name], name + '.png', { type: 'image/png' }))
  const createDraft = vi.fn()
  function Host() {
    const [draft, setDraft] = useState<ReturnType<typeof emptyHome>>(() => ({ ...emptyHome(), mode: 'video' as const, files }))
    return createElement(Creation, { pending: false, intent: undefined, home: {
      draft, setDraft, workspace: 'ws', items: [], createDraft, toChat: vi.fn(),
      session: 'chat', title: '', disabled: false,
    } })
  }
  mounted = root()
  await act(async () => mounted.render(createElement(Host)))
  await act(async () => document.querySelector<HTMLButtonElement>('.ig-home-primary')!.click())
  expect(document.body.textContent).toContain('视频草稿只接收一张首帧图')
  act(() => document.querySelectorAll<HTMLButtonElement>('[title="移除图片"]')[1]!.click())
  expect(document.querySelector('.ig-home-error')).toBeNull()
  expect(createDraft).not.toHaveBeenCalled()
})

it.each(['upload error', 'upload success', 'preview error', 'preview success', 'picker error'])(
  'ignores a stale %s while the next session is busy', async scenario => {
    const upload = Promise.withResolvers<Response>()
    const delivery = Promise.withResolvers<void>()
    const pick = Promise.withResolvers<File>()
    vi.stubGlobal('fetch', vi.fn(() => upload.promise))
    if (scenario.startsWith('picker')) vi.mocked(fetchAttachmentBlob).mockReturnValueOnce(pick.promise)
    const createDraft = vi.fn()
    const toChat = vi.fn(() => delivery.promise)
    const draft = { ...emptyHome(), text: 'poster', mode: 'image' as const }
    if (scenario.startsWith('upload')) draft.files = [new File(['a'], 'a.png', { type: 'image/png' })]
    let finishPreview!: BlobCallback
    if (scenario.startsWith('preview')) {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect() {}, fillText() {} } as never)
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => { finishPreview = callback })
    }
    mounted = root()
    function render(session: string) {
      act(() => mounted.render(createElement(Creation, { pending: false, intent: undefined, home: {
        workspace: 'same', session, title: session, setDraft: vi.fn(), createDraft, toChat, disabled: false,
        draft: session === 'a' ? draft : { ...draft, mode: 'ai' },
        items: [{ id: 'g', prompt: 'hat', attachment: { attachmentId: 'hat' } } as never],
      } })))
    }
    const button = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!
    const click = (selector: string) => act(() => button(selector).click())
    const submit = '.ig-home-primary'
    render('a')
    if (scenario.startsWith('picker')) {
      click('.ig-home-pick button')
      click('button[title=hat]')
      click('[aria-label="关闭素材库"]')
    } else click(scenario.startsWith('preview') ? '.ig-idea-preview' : submit)
    expect(button(submit).disabled).toBe(true)
    render('b')
    expect(button(submit).disabled).toBe(false)
    click(submit)
    await act(async () => {
      if (scenario === 'upload success') upload.resolve(Response.json({ images: [{ attachment: { attachmentId: 'a' } }] }))
      if (scenario === 'upload error') upload.reject(new Error('obsolete'))
      if (scenario === 'picker error') pick.reject(new Error('obsolete'))
      if (scenario.startsWith('preview')) finishPreview(scenario.endsWith('error') ? null : new Blob(['image']))
    })
    expect(button(submit).disabled).toBe(true)
    expect(createDraft).not.toHaveBeenCalled()
    expect(document.querySelector('.ig-home-error, .ig-idea-proof')).toBeNull()
    click(submit)
    expect(toChat).toHaveBeenCalledOnce()
    await act(async () => delivery.reject(new Error('current error')))
    expect(button(submit).disabled).toBe(false)
    expect(document.body.textContent).toContain('current error')
  },
)
