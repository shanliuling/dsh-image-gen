import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { createChannelAssistant, instruction, publicDoc, taskForRow } from '../src/client/channel-assistant.js'
import { parseUpdate } from '../src/channel-update.js'
import { changeSummary, ChannelUpdateCard, channelUpdateDefinition } from '../src/client/channel-assistant-ui.js'

const id = 'b8431052-0ce4-4506-aae7-d3c61b5f7533'
const task = taskForRow('image', 'openai-compat', 'openai-compat:private', {
  baseURL: 'https://private.example/v1', model: 'org/image-1', generationQuality: 'high',
  keyInput: 'sk-secret', customProtocolText: '{"authorization":"private-token"}',
}, 'HTTP 403')

function harness() {
  const input = { state: { getSnapshot: () => ({ phase: 'plain', attachmentIds: [] as string[], draft: '' }) }, setDraft: vi.fn() }
  const chat = { send: vi.fn().mockResolvedValue(undefined), input: { for: () => input } }
  const snapshot = { blank: true, running: false, removed: false, subagent: null, openState: 'open' }
  const binding = { sessionId: 'new', ctx: { get: () => chat }, session: { getSnapshot: () => snapshot } }
  const sessions = {
    list: { getSnapshot: () => ({}) },
    create: vi.fn().mockResolvedValue('new'),
    using: vi.fn((_id: string, _opts: unknown, run: Function) => run({ binding })),
  }
  const uiWorkspace = { openSession: vi.fn() }
  const workspaces = { list: { getSnapshot: () => ({ items: [
    { workspaceId: 'other', sessionIds: [] }, { workspaceId: 'current', sessionIds: ['old'] },
  ] }) } }
  const services: Record<string, unknown> = { sessions, uiWorkspace, workspaces }
  const navigate = vi.fn(() => true)
  const assistant = createChannelAssistant(name => services[name], { getSnapshot: () => ({ key: 'old' }), subscribe: () => () => {} }, navigate)
  return { assistant, input, chat, snapshot, binding, sessions, uiWorkspace, navigate }
}

describe('DSH channel assistant', () => {
  it('includes only safe fields, known failure codes and public documentation', () => {
    const text = instruction('image', id, task)
    expect(text).toContain('HTTP 403')
    expect(text).toContain('org/image-1')
    expect(text).not.toMatch(/private|sk-secret|authorization/)
    const unsafe = taskForRow('video', 'dashscope', 'private', { extraText: '{"seed":123,"token":"sensitive"}', model: 'sk-sensitive' }, 'bad sensitive')
    expect(instruction('video', id, unsafe)).not.toContain('sensitive')
    expect(instruction('video', id, unsafe)).toContain('"seed":123')
    expect(instruction('video', id, undefined, 'https://docs.example/videos')).toContain('propose_custom_channel')
    for (const value of ['file:///doc', 'https://docs.example/?token=secret', 'https://user:pass@docs.example', 'https://docs.example/#secret',
      'https://127.0.0.1/docs', 'https://[::1]/', 'https://localhost/', 'https://docs.local/', 'https://docs.example/sk-example']) {
      expect(() => publicDoc(value)).toThrow()
    }
  })

  it('provides only the chosen channel options and can handle a direct goal offline', () => {
    const row = taskForRow('image', 'seedream', 'seedream', { outputFormat: 'jpeg', watermark: true })
    const text = instruction('image', id, row, '', { lang: 'zh', goal: '只改成 PNG' })
    expect(text).toContain('配置seedream · 只改成 PNG')
    expect(text).toContain('无需联网')
    expect(text).toContain('propose_channel_update')
    expect(text).toContain('"outputFormat":["jpeg","png"]')
    expect(text).toContain('"watermark":[true,false]')
    expect(text).not.toContain('editModel')
    expect(changeSummary('outputFormat', row.values, { outputFormat: 'png' }, true)).toBe('输出格式 JPEG → PNG')
    expect(instruction('image', id, row, 'https://docs.example/format')).toContain('Use only the linked public docs')
    for (const goal of ['sk-test', 'https://private.example/v1', '用 127.0.0.1', 'a'.repeat(181), 'Bearer demo', 'api_key=oops']) {
      expect(() => instruction('image', id, row, '', { goal })).toThrow()
    }
  })

  it('offers only selectable edit formats and rejects changes to automatic protocols', () => {
    const { assistant, navigate } = harness()
    for (const baseURL of ['https://openrouter.ai/api/v1', 'https://api-inference.modelscope.ai/v1', 'https://api.siliconflow.cn/v1']) {
      const fixed = taskForRow('image', 'openai-compat', 'openai-compat', { baseURL, editFormat: 'multipart' })
      expect(instruction('image', id, fixed)).not.toContain('editFormat')
      assistant.remember(id, fixed)
      expect(assistant.review(id, { editFormat: 'jsonImageUrlArray' })).toBe(false)
    }
    expect(navigate).not.toHaveBeenCalled()
    const editable = instruction('image', id, task)
    expect(editable).toContain('editFormat')
    expect(editable).not.toContain('modelscopeAsync')
    expect(() => parseUpdate({ request: id, changes: { editFormat: 'modelscopeAsync' } })).toThrow()
  })

  it.each(['model', 'editModel'])('lets the user deselect a conflicting format and apply %s on the same card once', field => {
    const { assistant, navigate } = harness()
    const baseURL = 'https://token.sensenova.cn/v1'
    const current = taskForRow('image', 'openai-compat', 'openai-compat', { baseURL, model: 'old', editFormat: 'multipart' })
    const modelOnly = { [field]: 'sensenova-u1.5-lite' }
    const changes = { ...modelOnly, editFormat: 'openrouterJson' }
    expect(instruction('image', id, current)).not.toContain('sensenova.cn')
    assistant.remember(id, current)
    expect(assistant.review(id, changes)).toBe(false)
    expect(navigate).not.toHaveBeenCalled()
    expect(assistant.take()).toBeUndefined()
    const html = renderToStaticMarkup(createElement(ChannelUpdateCard, {
      assistant, node: { data: { seq: 1, request: id, changes } },
    }))
    expect(html).toMatch(/取消勾选|[Uu]ncheck/)
    expect(html).toMatch(/<button[^>]*disabled/)
    expect(html).not.toMatch(/<input[^>]*disabled/)
    expect(assistant.review(id, modelOnly)).toBe(true)
    expect(assistant.take()).toEqual({ task: current, changes: modelOnly })
    expect(assistant.review(id, modelOnly)).toBe(false)
    expect(navigate).toHaveBeenCalledTimes(1)
  })

  it('submits once to a new session in the active workspace, then accepts a selection only once', async () => {
    const { assistant, chat, sessions, uiWorkspace, navigate } = harness()
    expect(assistant.workspaces().selected).toBe('current')
    const sending = assistant.send('current', 'text', id, task)
    expect(await assistant.send('current', 'text', id, task)).toBe('pending')
    expect(await sending).toBe('submitted')
    expect(sessions.create).toHaveBeenCalledExactlyOnceWith({ workspaceId: 'current' })
    expect(uiWorkspace.openSession).toHaveBeenCalledExactlyOnceWith('new')
    expect(chat.send).toHaveBeenCalledExactlyOnceWith('text')
    expect(assistant.review(id, { googleNative: true })).toBe(false)
    expect(navigate).not.toHaveBeenCalled()
    expect(assistant.review(id, { model: 'new-image' })).toBe(true)
    expect(assistant.take()).toEqual({ task, changes: { model: 'new-image' } })
    expect(assistant.review(id, { model: 'other' })).toBe(false)
    expect(assistant.take()).toBeUndefined()
  })

  it('does not send to a running, mismatched or already edited session', async () => {
    const { assistant, binding, input, snapshot, chat, uiWorkspace } = harness()
    snapshot.running = true
    expect(await assistant.send('current', 'text', id)).toBe('occupied')
    snapshot.running = false
    binding.sessionId = 'old'
    expect(await assistant.send('current', 'text', id)).toBe('occupied')
    binding.sessionId = 'new'
    input.state.getSnapshot = () => ({ phase: 'plain', draft: 'mine', attachmentIds: [] })
    expect(await assistant.send('current', 'text', id)).toBe('occupied')
    expect(uiWorkspace.openSession).not.toHaveBeenCalled()
    expect(chat.send).not.toHaveBeenCalled()
  })

  it('stages a draft only when send is absent and never retries an ambiguous send', async () => {
    const { assistant, input, chat } = harness()
    chat.send.mockRejectedValueOnce(new Error('disconnected'))
    expect(await assistant.send('current', 'text', id)).toBe('check-session')
    expect(input.setDraft).not.toHaveBeenCalled()
    Reflect.deleteProperty(chat, 'send')
    expect(await assistant.send('current', 'text', id)).toBe('draft')
    expect(input.setDraft).toHaveBeenCalledExactlyOnceWith('text')
  })

  it('rejects credentials, destinations, arbitrary payloads and out-of-range values even on replay', () => {
    const match = (changes: unknown) => channelUpdateDefinition.match({
      type: 'tool/result', seq: 1, data: { name: 'propose_channel_update', content: [{ type: 'text', text: JSON.stringify({ request: id, changes }) }] },
    } as Parameters<typeof channelUpdateDefinition.match>[0])
    for (const changes of [{}, { baseURL: 'https://evil' }, { apiKey: 'secret' }, { extraText: '{}' }, { seed: -1 }, { model: 'sk-secret' }, { quality: 'custom' }]) {
      expect(() => parseUpdate({ request: id, changes })).toThrow()
      expect(match(changes)).toBeNull()
    }
    expect(match({ model: 'org/image-1' })).toEqual({ id, role: 'start' })
  })
})
