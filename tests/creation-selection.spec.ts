// @vitest-environment jsdom
import { act, createElement, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { Creation } from '../src/client/creation-home.js'
import { emptyHome } from '../src/client/creation-draft.js'
import { fetchAttachmentBlob } from '../src/client/image-cache.js'

vi.mock('../src/client/image-cache.js', () => ({ fetchAttachmentBlob: vi.fn() }))
vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
HTMLDialogElement.prototype.showModal = function () { this.open = true }
HTMLDialogElement.prototype.close = function () { this.open = false }
URL.createObjectURL = () => 'blob:sample'
URL.revokeObjectURL = () => {}
const root = () => createRoot(document.body.appendChild(document.createElement('div')))
let mounted: ReturnType<typeof root>
afterEach(() => { act(() => mounted.unmount()); document.body.replaceChildren() })

it.each(['append', 'limit', 'workspace', 'reset'])('reconciles a slow picker with concurrent edits (%s)', async scenario => {
  const local = new File(['local'], 'local.png', { type: 'image/png' })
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
  function upload(count: number) {
    const input = document.querySelector('input[type=file]')!
    Object.defineProperty(input, 'files', { configurable: true, value: Array(count).fill(local) })
    act(() => { input.dispatchEvent(new Event('change', { bubbles: true })) })
  }
  upload(1)
  const click = (selector: string) => act(() => document.querySelector<HTMLButtonElement>(selector)!.click())
  click('.ig-home-pick button')
  click('button[title=hat]')
  click('[aria-label="关闭素材库"]')
  click('[title="移除图片"]')
  upload(scenario === 'limit' ? 4 : 1)
  if (scenario === 'workspace') act(() => mounted.render(createElement(Host, { workspace: 'b' })))
  if (scenario === 'reset') act(() => reset())
  await act(async () => resolve(local))
  if (scenario === 'limit') {
    expect(current.files).toHaveLength(4)
    expect(document.body.textContent).toContain('最多添加四张')
  } else {
    expect(current.files.map(f => f.name)).toEqual(scenario === 'append' ? ['local.png', 'hat.png'] : scenario === 'reset' ? [] : ['local.png'])
  }
})
