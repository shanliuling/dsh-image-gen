import type { ReactElement, ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DurationPicker } from '../src/client/video-board.js'
import { VideoStudio } from '../src/client/video-studio.js'
import { planRequest } from '../src/client/video-studio-state.js'
import type { VideoStudioInput } from '../src/shared.js'

// Keep hook state across renders so the upload can finish after later edits.
const hooks = vi.hoisted(() => ({ slots: [] as unknown[], cursor: 0, paste: undefined as undefined | (() => void) }))
vi.mock('react', async importOriginal => ({
  ...await importOriginal<typeof import('react')>(),
  useMemo: (fn: () => unknown) => fn(),
  useEffect(fn: () => void, deps?: unknown[]) { if (!deps) hooks.paste = fn },
  useRef(initial: unknown) { return hooks.slots[hooks.cursor++] ??= { current: initial } },
  useState(initial: unknown) {
    const i = hooks.cursor++
    if (!(i in hooks.slots)) hooks.slots[i] = typeof initial === 'function' ? initial() : initial
    return [hooks.slots[i], (next: unknown) => {
      hooks.slots[i] = typeof next === 'function' ? next(hooks.slots[i]) : next
    }]
  },
}))

const relay = { id: 'openai-compat:relay', provider: 'openai-compat', channel: 'relay', label: 'Relay', model: 'relay-video', configured: true }
const google = { id: 'google', provider: 'google', label: 'Google', model: 'gemini-omni-1.2-flash', configured: true }
vi.mock('../src/client/video-studio-state.js', () => ({
  useStudioVideos: () => ({ channels: [relay, google], defaultSource: relay.id, items: [], tasks: [], reload: vi.fn() }),
  usePlanStatus: () => ({}),
  studioEntries: () => [],
  studioSelection: () => ({}),
  planRequest: vi.fn(async (id, { input }) => ({ id, input, revision: 1, task: { task_id: 'task' } })),
}))

type Element = ReactElement<Record<string, any>>
function elements(node: ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements)
  if (!node || typeof node !== 'object' || !('props' in node)) return []
  const element = node as Element
  return [element, ...elements(element.props.children)]
}

const file = new File(['test'], 'ref.png', { type: 'image/png' })
const image = { attachmentId: 'new', mediaType: file.type, width: 640, height: 360 }
const onReturn = vi.fn()
function render(initial: Partial<VideoStudioInput> = {}) {
  hooks.cursor = 0
  const input = { prompt: 'before', size: '9:16', ...initial }
  const nodes = elements(VideoStudio({ lang: 'en', initialPlan: { id: 'plan', model: relay.model, revision: 1, input }, onReturn }))
  const get = (type: Element['type'], props: Record<string, unknown> = {}) =>
    nodes.find(n => n.type === type && Object.entries(props).every(([k, v]) => n.props[k] === v))!.props
  return {
    nodes,
    start: () => get('input', { type: 'file' }).onChange({ target: { files: [file] } }),
    submit: () => get('form').onSubmit({ preventDefault() {} }),
    key: (mod: string) => get('textarea').onKeyDown({ [mod]: true, key: 'Enter', nativeEvent: {}, preventDefault() {} }),
    generate: get('button', { type: 'submit' }),
    save: get('button', { className: 'ig-save' }),
    channel: get('select'),
    editor: get(DurationPicker),
    alert: nodes.find(n => n.props.role === 'alert')?.props.children,
  }
}

function modes(nodes: Element[]) {
  const group = nodes.find(n => n.props.className === 'ig-modes ig-frame-modes')
  return elements(group).filter(n => n.type === 'button')
}

function deferUpload() {
  const { promise, resolve } = Promise.withResolvers<Response>()
  vi.stubGlobal('fetch', vi.fn(() => promise))
  return async (attachment = image, status = 200) => {
    resolve(Response.json({ images: [{ attachment }] }, { status }))
    await new Promise<void>(done => setImmediate(done))
    return render()
  }
}

beforeEach(() => {
  hooks.slots = []
  vi.clearAllMocks()
})
afterEach(() => { vi.unstubAllGlobals() })

describe('video studio reference uploads', () => {
  it('blocks save, form and keyboard submission even before the pending render', async () => {
    const finish = deferUpload()
    const before = render()
    expect(before.generate.disabled).toBe(false)
    before.start()
    before.submit()
    const pending = render()
    pending.key('ctrlKey')
    pending.key('metaKey')
    pending.save.onClick()
    expect(planRequest).not.toHaveBeenCalled()
    expect(pending.generate.disabled).toBe(true)
    expect(pending.save.disabled).toBe(true)
    const done = await finish()
    expect(done.generate.disabled).toBe(false)
    done.key('ctrlKey')
    expect(planRequest).toHaveBeenCalledWith('plan', expect.objectContaining({ input: expect.objectContaining({ reference: image }) }))
  })

  it('keeps later edits and strips the relay id when automatically selecting Google', async () => {
    const finish = deferUpload()
    render().channel.onChange({ target: { value: relay.id } })
    render().start()
    const { editor } = render()
    editor.update({ ...editor.input, prompt: 'after', shots: ['first', 'last'], shotSeconds: [3, 5], size: '16:9' })
    const done = await finish({ ...image, width: 180 })
    const expected = { provider: 'google', prompt: 'after', shots: ['first', 'last'], shotSeconds: [3, 5], size: '16:9', reference: { ...image, width: 180 } }
    expect(done.channel.value).toBe(google.id)
    expect(done.editor.input).toStrictEqual(expected)
    done.save.onClick()
    expect(planRequest).toHaveBeenCalledWith('plan', { action: 'save', revision: 1, model: google.model, input: expected })
    await vi.waitFor(() => expect(onReturn).toHaveBeenCalledOnce())
  })

  it('blocks generation with the old image during paste and allows retry after failure', async () => {
    const fail = deferUpload()
    const old = { ...image, attachmentId: 'old' }
    const events = new EventTarget()
    vi.stubGlobal('document', events)
    vi.stubGlobal('HTMLElement', class {})
    const paste = () => events.dispatchEvent(Object.assign(new Event('paste'), {
      clipboardData: { getData: () => '', items: [{ kind: 'file', type: file.type, getAsFile: () => file }] },
    }))
    render({ provider: 'google', reference: old })
    hooks.paste!()
    paste()
    paste()
    expect(fetch).toHaveBeenCalledOnce()
    expect(render().generate.disabled).toBe(true)
    const failed = await fail(image, 503)
    expect(failed.alert).toContain('503')
    expect(failed.editor.input.reference).toEqual(old)
    const retry = deferUpload()
    paste()
    const done = await retry()
    expect(done.editor.input.reference).toEqual(image)
    expect(done.generate.disabled).toBe(false)
    expect(planRequest).not.toHaveBeenCalled()
  })

  it('preserves an explicit channel change while the upload is in flight', async () => {
    const finish = deferUpload()
    render({ provider: 'google' }).start()
    render().channel.onChange({ target: { value: relay.id } })
    const done = await finish()
    expect(done.channel.value).toBe(relay.id)
    expect(done.generate.disabled).toBe(true)
    expect(done.alert).toContain('Google')
  })

  it('uses a supported video ratio for a square reference', async () => {
    const finish = deferUpload()
    render({ size: '16:9' }).start()
    expect((await finish({ ...image, width: image.height })).editor.input.size).toBe('16:9')
  })

  it('sanitizes a previously saved Google draft without breaking relay submissions', () => {
    render({ provider: 'google', channel: 'relay' }).save.onClick()
    expect(vi.mocked(planRequest).mock.calls[0]![1]).not.toHaveProperty('input.channel')
    hooks.slots = []
    render({ provider: 'openai-compat', channel: 'relay' }).save.onClick()
    expect(vi.mocked(planRequest).mock.calls[1]![1]).toHaveProperty('input.channel', 'relay')
  })

  it('keeps a chosen mode before any image is added', () => {
    const before = modes(render({ provider: 'google' }).nodes)
    const reference = before.find(node => node.props.children === 'Reference')!
    expect(reference.props['aria-pressed']).toBe(false)
    expect(before.find(node => node.props.children === 'First frame')!.props.disabled).toBe(true)
    reference.props.onClick()
    const after = render()
    expect(modes(after.nodes).find(node => node.props.children === 'Reference')!.props['aria-pressed']).toBe(true)
    expect(after.generate.disabled).toBe(true)
  })
})
