import { describe, expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { registerImageDeliverables } from '../src/deliverables.js'

function harness(options: { agents?: unknown; append?: () => void } = {}) {
  const listeners = new Map<string, (exec: never, result: { isError?: boolean }) => void>()
  const appended: unknown[] = []
  const session = {
    append: vi.fn((type: string, data: unknown) => {
      if (options.append) options.append()
      appended.push({ type, data })
    }),
  }
  const exec = { callId: 'call-1', agent: { session }, signal: new AbortController().signal }
  const ctx = {
    get: (name: string) => name === 'agents' ? options.agents : undefined,
    on: (name: string, listener: (exec: never, result: { isError?: boolean }) => void) => {
      listeners.set(name, listener)
      return () => listeners.delete(name)
    },
  } as unknown as Context
  const logger = { warn: vi.fn() }
  return { ctx, logger, listeners, appended, exec, session }
}

const agents = { turnBoundaryOf: vi.fn(() => ({ openTurnStartSeq: 3, lastTurn: 7 })) }
const saved = { savedTo: '/workspace/dsh-image-gen/image-a.png' }

describe('image deliverables registration', () => {
  it('appends one deliverables event with turn, callId and files on success', () => {
    const h = harness({ agents })
    const delivery = registerImageDeliverables(h.ctx, h.logger)
    delivery.note(h.exec, [saved], ['  a   cat  '])
    h.listeners.get('tools/result')?.(h.exec as never, {})
    expect(h.appended).toEqual([{ type: 'deliverables/presented', data: { turn: 7, callId: 'call-1', files: [{ path: saved.savedTo, description: 'a cat' }] } }])
  })

  it('does not append when the tool result is an error', () => {
    const h = harness({ agents })
    const delivery = registerImageDeliverables(h.ctx, h.logger)
    delivery.note(h.exec, [saved], ['a cat'])
    h.listeners.get('tools/result')?.(h.exec as never, { isError: true })
    expect(h.appended).toEqual([])
  })

  it.each([{ agents: undefined }, { agents: {} }, { agents: { turnBoundaryOf: () => undefined } }])('does not throw or append without a compatible agents service', ({ agents: service }) => {
    const h = harness({ agents: service })
    const delivery = registerImageDeliverables(h.ctx, h.logger)
    expect(() => delivery.note(h.exec, [saved], ['a cat'])).not.toThrow()
    h.listeners.get('tools/result')?.(h.exec as never, {})
    expect(h.appended).toEqual([])
  })

  it('does not append when no turn is open', () => {
    const h = harness({ agents: { turnBoundaryOf: () => ({ openTurnStartSeq: null, lastTurn: 7 }) } })
    const delivery = registerImageDeliverables(h.ctx, h.logger)
    delivery.note(h.exec, [saved], ['a cat'])
    h.listeners.get('tools/result')?.(h.exec as never, {})
    expect(h.appended).toEqual([])
  })

  it('merges repeated notes for one execution into one event', () => {
    const h = harness({ agents })
    const delivery = registerImageDeliverables(h.ctx, h.logger)
    delivery.note(h.exec, [saved], ['first'])
    delivery.note(h.exec, [{ savedTo: '/workspace/dsh-image-gen/image-b.png' }], ['second'])
    h.listeners.get('tools/result')?.(h.exec as never, {})
    expect(h.appended).toHaveLength(1)
    expect((h.appended[0] as { data: { files: unknown[] } }).data.files).toEqual([
      { path: saved.savedTo, description: 'first' },
      { path: '/workspace/dsh-image-gen/image-b.png', description: 'second' },
    ])
  })

  it('logs an append failure instead of rethrowing it', () => {
    const h = harness({ agents, append: () => { throw new Error('read-only session') } })
    const delivery = registerImageDeliverables(h.ctx, h.logger)
    delivery.note(h.exec, [saved], ['a cat'])
    expect(() => h.listeners.get('tools/result')?.(h.exec as never, {})).not.toThrow()
    expect(h.logger.warn).toHaveBeenCalledWith(expect.stringContaining('read-only session'))
  })

  it('skips values without savedTo', () => {
    const h = harness({ agents })
    const delivery = registerImageDeliverables(h.ctx, h.logger)
    delivery.note(h.exec, [{}, { savedTo: 1 }, saved], ['one', 'two', 'three'])
    h.listeners.get('tools/result')?.(h.exec as never, {})
    expect((h.appended[0] as { data: { files: unknown[] } }).data.files).toEqual([{ path: saved.savedTo, description: 'three' }])
  })

  it('collapses whitespace and truncates descriptions to eighty characters', () => {
    const h = harness({ agents })
    const delivery = registerImageDeliverables(h.ctx, h.logger)
    delivery.note(h.exec, [saved], [` ${'x'.repeat(100)} `])
    h.listeners.get('tools/result')?.(h.exec as never, {})
    const file = (h.appended[0] as { data: { files: Array<{ description: string }> } }).data.files[0]!
    expect(file.description).toHaveLength(80)
    expect(file.description.endsWith('…')).toBe(true)
  })
})
