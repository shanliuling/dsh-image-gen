import { describe, expect, it, vi } from 'vitest'
import { createImageGenerationActivity, imageActivityText, imageGenerationItems, registerImageGenerationActivity, type SessionPanelActivity } from '../src/client/session-activity.js'

const zh = imageActivityText('zh')
function entry(type: string, seq: number, time: number, data: Record<string, unknown>) {
  return { type: 'event' as const, event: { type, seq, time, data } }
}
function call(seq: number, callId: string, name = 'generate_image', args: unknown = { prompt: 'a cat' }, turn = 1) {
  return entry('tool/call', seq, seq * 100, { turn, step: 1, callId, name, arguments: typeof args === 'string' ? args : JSON.stringify(args) })
}
function result(seq: number, callId: string, options: { isError?: boolean; meta?: unknown } = {}) {
  return entry('tool/result', seq, seq * 100, {
    turn: 1, step: 1,
    message: { source: { callId }, ...(options.isError === true ? { isError: true } : {}) },
    ...(options.meta === undefined ? {} : { meta: options.meta }),
  })
}
const imageMeta = {
  kind: 'dsh-image-gen',
  attachment: { attachmentId: 'sha256:image', mediaType: 'image/png', bytes: 10, width: 2, height: 2 },
  prompt: 'a cat', provider: 'google', model: 'gemini-image', output: '1:1',
}

describe('image generation session activity items', () => {
  it('shows an unresolved image call as running with its call time', () => {
    expect(imageGenerationItems([call(1, 'c1')], zh)).toEqual([{ id: 'c1', status: 'running', text: 'a cat', time: 100 }])
  })

  it('shows a successful result as done with provider and model details', () => {
    const items = imageGenerationItems([call(1, 'c1'), result(2, 'c1', { meta: imageMeta })], zh)
    expect(items[0]).toMatchObject({ status: 'done', time: 200, details: { description: ['google · gemini-image'] } })
  })

  it('shows an error result as failed', () => {
    expect(imageGenerationItems([call(1, 'c1'), result(2, 'c1', { isError: true, meta: imageMeta })], zh)[0]).toMatchObject({ status: 'failed', time: 200 })
    expect(imageGenerationItems([call(1, 'c1'), result(2, 'c1', { isError: true, meta: imageMeta })], zh)[0]).not.toHaveProperty('details')
  })

  it('shows a call canceled by the end of its turn', () => {
    const items = imageGenerationItems([
      call(1, 'c1', 'generate_image', { prompt: 'a cat' }, 4),
      entry('turn/end', 2, 200, { turn: 4, reason: 'aborted' }),
    ], zh)
    expect(items[0]).toMatchObject({ status: 'canceled', time: 200 })
  })

  it('ignores non-image tools', () => {
    expect(imageGenerationItems([call(1, 'c1', 'read_file')], zh)).toEqual([])
  })

  it('uses the localized fallback for malformed arguments', () => {
    expect(imageGenerationItems([call(1, 'c1', 'edit_image', '{bad')], zh)[0]?.text).toBe('编辑图片')
    expect(imageGenerationItems([call(1, 'c1', 'dsh_generate_image', '{bad')], zh)[0]?.text).toBe('生成图片')
    expect(imageGenerationItems([call(1, 'c1', 'edit_image', '{bad')], imageActivityText('en'))[0]?.text).toBe('Edit image')
  })

  it('uses the first batch prompt with a count suffix', () => {
    const items = imageGenerationItems([call(1, 'c1', 'generate_images', { prompts: ['first', 'second', 'third'] })], zh)
    expect(items[0]?.text).toBe('first (+2)')
  })

  it('uses the decompose fallback even when the call carries a prompt', () => {
    expect(imageGenerationItems([call(1, 'c1', 'decompose_image_layers', { prompt: 'split this' })], zh)[0]?.text).toBe('拆分图层')
  })

  it('collapses whitespace and truncates text to eighty characters', () => {
    const items = imageGenerationItems([call(1, 'c1', 'generate_image', { prompt: `  a
  ${'x'.repeat(100)}  ` })], zh)
    expect(items[0]?.text).toHaveLength(80)
    expect(items[0]?.text.endsWith('…')).toBe(true)
    expect(items[0]?.text.startsWith('a x')).toBe(true)
  })

  it('keeps only the newest twenty items', () => {
    const entries = Array.from({ length: 25 }, (_, index) => call(index + 1, `c${String(index + 1)}`))
    const items = imageGenerationItems(entries, zh)
    expect(items).toHaveLength(20)
    expect(items[0]?.id).toBe('c6')
    expect(items.at(-1)?.id).toBe('c25')
  })
})

function snapshotStore<T>(initial: T) {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => value,
    subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } },
    set(next: T) { value = next; for (const fn of listeners) fn() },
    listeners,
  }
}

describe('image generation activity observation', () => {
  function source(entries: ReturnType<typeof call>[] = []) {
    return snapshotStore({ entries, change: { kind: 'append', entries: [] } })
  }

  it('keeps snapshot identity while entries are unchanged and changes it after an append', () => {
    const list = snapshotStore({ current: 's1' })
    const eventSource = source([call(1, 'c1')])
    const sessions = { list, binding: () => ({ eventSource }) }
    const activity = createImageGenerationActivity({ sessions })
    const observed = activity.observe('s1')
    const first = observed.getSnapshot()
    expect(observed.getSnapshot()).toBe(first)
    const nextEntries = [...eventSource.getSnapshot().entries, call(2, 'c2')]
    eventSource.set({ entries: nextEntries, change: { kind: 'append', entries: [call(2, 'c2')] } })
    const second = observed.getSnapshot()
    expect(second).not.toBe(first)
    expect(second.map(item => item.id)).toEqual(['c1', 'c2'])
  })

  it('re-binds when the session binding changes and releases every listener', () => {
    const list = snapshotStore({ current: 's1' })
    const first = source([call(1, 'c1')])
    const second = source([call(1, 'c2')])
    let binding: { eventSource: typeof first } | undefined = { eventSource: first }
    const sessions = { list, binding: () => binding }
    const activity = createImageGenerationActivity({ sessions })
    const observed = activity.observe('s1')
    const listener = vi.fn()
    const stop = observed.subscribe(listener)
    expect(first.listeners.size).toBe(1)
    expect(listener).toHaveBeenCalledTimes(1)
    binding = { eventSource: second }
    list.set({ current: 's1' })
    expect(first.listeners.size).toBe(0)
    expect(second.listeners.size).toBe(1)
    expect(observed.getSnapshot()[0]?.id).toBe('c2')
    stop()
    expect(list.listeners.size).toBe(0)
    expect(second.listeners.size).toBe(0)
  })

  it('returns a stable empty snapshot without a binding', () => {
    const list = snapshotStore({ current: 's1' })
    const activity = createImageGenerationActivity({ sessions: { list, binding: () => undefined } })
    const observed = activity.observe('s1')
    expect(observed.getSnapshot()).toEqual([])
    expect(observed.getSnapshot()).toBe(observed.getSnapshot())
  })
})

describe('image generation activity registration', () => {
  const activity: SessionPanelActivity = { id: 'dsh-image-gen', title: () => '图像生成', observe: () => ({ getSnapshot: () => [], subscribe: () => () => {} }) }

  it('does nothing when the optional service is absent or incompatible', () => {
    expect(() => registerImageGenerationActivity(undefined, activity)).not.toThrow()
    expect(registerImageGenerationActivity(undefined, activity)).toBeTypeOf('function')
    expect(() => registerImageGenerationActivity({} as never, activity)).not.toThrow()
  })

  it('registers once and returns the service disposer', () => {
    const dispose = vi.fn()
    const register = vi.fn(() => dispose)
    const stop = registerImageGenerationActivity({ register }, activity)
    expect(register).toHaveBeenCalledWith(activity)
    stop()
    expect(dispose).toHaveBeenCalledOnce()
  })

  it('uses the required id, order and localized title', () => {
    const list = snapshotStore({ current: 's1' })
    const created = createImageGenerationActivity({ sessions: { list, binding: () => undefined }, locale: { getSnapshot: () => ({ active: 'en-US' }), subscribe: () => () => {} } })
    expect(created).toMatchObject({ id: 'dsh-image-gen', order: 350 })
    expect(created.title()).toBe('Image generation')
  })
})
