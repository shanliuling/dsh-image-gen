import type { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { apply } from '../src/index.js'
import type { Config } from '../src/config.js'
import { SubscriptionManager } from '../src/subscription.js'
import { imageToolContext } from '../src/image-tool-context.js'

function harness(occupied?: string) {
  const tools: any[] = []
  const contexts: Array<{ name: string; text: () => string }> = []
  const promptDisposers: Array<() => void> = []
  const credentialListeners = new Map<string, () => void>()
  const config: Config = { provider: 'openai-compat', openaiCompatBaseURL: 'https://relay.example/v1', openaiCompatModel: 'relay-generate', openaiCompatEditModel: 'relay-edit', saveToWorkspace: false }
  const ref = { attachmentId: 'sha256:source', mediaType: 'image/png', bytes: 8, width: 1, height: 1 }
  const resolveCredential = vi.fn(async () => ({ value: 'offline-test-key' } as { value: string } | undefined))
  const ctx = {
    tools: {
      get: (name: string) => name === occupied ? { name } : undefined,
      register(tool: { name: string }) {
        if (tool.name === occupied) throw new Error(`tool "${tool.name}" is already registered`)
        tools.push(tool)
      },
    },
    effect: (setup: () => unknown) => setup(),
    webServer: { register: () => () => {} }, credentials: { resolve: resolveCredential },
    inject: (services: string[], callback: (owner: unknown) => void) => {
      if (services.includes('credentials')) callback({ on: (event: string, listener: () => void) => { credentialListeners.set(event, listener) } })
      if (services.includes('settings')) callback({ settings: { installSection: vi.fn() } })
      if (services.includes('systemPrompt')) callback({
        inject: (childServices: string[], childCallback: (owner: { on: (event: string, listener: () => void) => void }) => void) => {
          if (childServices.includes('credentials')) childCallback({ on: (event: string, listener: () => void) => { credentialListeners.set(event, listener) } })
        },
        effect: (setup: () => unknown) => {
          const dispose = setup()
          if (typeof dispose === 'function') promptDisposers.push(dispose as () => void)
        },
        systemPrompt: {
          context: (item: { name: string; text: () => string }) => {
            contexts.push(item)
            return () => { contexts.splice(contexts.indexOf(item), 1) }
          },
        },
      })
    },
    attachments: { imageLimits: { maxImageBytes: 1024, mediaTypes: ['image/png'] }, readImage: vi.fn(async () => ({ ref, data: new Uint8Array([137,80,78,71]) })), saveImage: vi.fn(async () => ref) },
    logger: { warn: vi.fn() },
  } as unknown as Context
  apply(ctx, config)
  const exec = { signal: new AbortController().signal, agent: { session: { header: {}, deriveMessages: () => [{ source: { kind: 'user' }, content: [{ type: 'image', attachment: ref }] }] } } }
  return { config, contexts, promptDisposers, credentialListeners, resolveCredential, tool: (name: string) => tools.find(tool => tool.name === name), exec }
}
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('image tool defaults and placeholders', () => {
  it('leaves another plugin’s generate_image in place and advertises the local name', () => {
    const h = harness('generate_image')
    expect(h.tool('generate_image')).toBeUndefined()
    expect(h.tool('dsh_generate_image').execute).toBeTypeOf('function')
    for (const name of ['generate_images', 'find_inspiration']) {
      expect(h.tool(name).description).toContain('dsh_generate_image')
    }
    for (const name of ['edit_image', 'decompose_image_layers']) expect(h.tool(name)).toBeDefined()
    const context = h.contexts.find(item => item.name === 'dsh-image-gen:image-defaults')!.text()
    expect(context).toContain('dsh_generate_image(')
    expect(context).not.toMatch(/\bgenerate_image\b/)
    expect(() => harness('edit_image')).toThrow('tool "edit_image" is already registered')
  })

  it('exposes live defaults and credential-free configured providers', async () => {
    const h = harness()
    const context = h.contexts.find(item => item.name === 'dsh-image-gen:image-defaults')
    expect(context).toBeDefined()
    await vi.waitFor(() => { expect(context!.text()).toContain('openai-compat (channel: default)') })
    expect(context!.text()).toContain('relay-generate')
    expect(context!.text()).toContain('relay-edit')
    expect(context!.text()).not.toContain('relay.example')
    expect(context!.text()).not.toContain('offline-test-key')
    h.config.provider = 'chatgpt-sub'
    expect(context!.text()).toContain('chatgpt-sub')
    expect(context!.text()).toContain('image_size')
    expect(context!.text()).not.toContain('relay-generate')
    h.resolveCredential.mockResolvedValue(undefined)
    h.credentialListeners.get('credentials/reference-updated')!()
    await vi.waitFor(() => { expect(context!.text()).toContain(': none.') })
    expect(context!.text()).not.toContain('offline-test-key')
  })
  it('describes the active relay channel that tool calls run on', () => {
    const relay2 = { id: 'relay2', label: 'Relay 2', keyRef: 'DSH_IMAGE_GEN_OPENAI_COMPAT_KEY_RELAY2', baseURL: 'https://relay2.example/v1', model: 'relay2-generate', editModel: 'relay2-edit' }
    const onlyNamed = imageToolContext({ provider: 'openai-compat', openaiCompatChannels: [relay2], openaiCompatActiveChannel: 'relay2' } as never)
    expect(onlyNamed).toContain('generation model: "relay2-generate"; editing model: "relay2-edit".')
    expect(onlyNamed).not.toContain('relay2.example')
    const withLegacy = imageToolContext({ provider: 'openai-compat', openaiCompatBaseURL: 'https://relay.example/v1', openaiCompatModel: 'relay-generate', openaiCompatEditModel: 'relay-edit', openaiCompatChannels: [relay2], openaiCompatActiveChannel: 'relay2' } as never)
    expect(withLegacy).toContain('generation model: "relay2-generate"; editing model: "relay2-edit".')
    const legacyActive = imageToolContext({ provider: 'openai-compat', openaiCompatBaseURL: 'https://relay.example/v1', openaiCompatModel: 'relay-generate', openaiCompatChannels: [relay2] } as never)
    expect(legacyActive).toContain('generation model: "relay-generate"')
  })

  it('explains how to request an exact DashScope size', () => {
    const text = imageToolContext({ provider: 'dashscope', dashscopeModel: 'qwen-image-3.0' } as never)
    expect(text).toContain('DashScope requires pixel dimensions in size')
    expect(text).toContain('aspect_ratio is mapped to a supported pixel size')
    expect(text).toContain('1024x1536')
  })

  it('maps DashScope chat aspect ratios for generation and editing', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/services/aigc/multimodal-generation/generation')) {
        return Response.json({ output: { choices: [{ message: { content: [{ image: 'https://dashscope-result.example/image.png' }] } }] } })
      }
      return new Response(new Uint8Array(Buffer.from('png')), { headers: { 'content-type': 'image/png' } })
    })
    vi.stubGlobal('fetch', fetchMock)
    const h = harness()
    h.config.provider = 'dashscope'
    h.config.dashscopeModel = 'qwen-image-3.0'

    await h.tool('generate_image').execute({ prompt: 'a portrait', aspect_ratio: '3:4' }, h.exec)
    await h.tool('edit_image').execute({ prompt: 'keep the portrait', aspect_ratio: '3:4' }, h.exec)

    const generation = JSON.parse(String(fetchMock.mock.calls[0]![1]!.body))
    const edit = JSON.parse(String(fetchMock.mock.calls[2]![1]!.body))
    expect(generation.parameters.size).toBe('864*1152')
    expect(edit.parameters.size).toBe('864*1152')
  })

  it('lists the ComfyUI workflow names the workflow argument accepts', () => {
    expect(imageToolContext({ provider: 'openai' } as never)).not.toContain('ComfyUI workflows')
    const workflows = [{ name: '人像 "8步"', json: '{}' }, { name: 'landscape', json: '{}' }]
    const text = imageToolContext({ provider: 'comfyui', comfyuiWorkflows: workflows, comfyuiActiveWorkflow: 'landscape' } as never)
    expect(text).toContain('ComfyUI workflows available for the workflow argument (provider=comfyui): "人像 \\"8步\\"", "landscape"; active: "landscape"')
    const many = Array.from({ length: 23 }, (_, index) => ({ name: `wf-${String(index)}`, json: '{}' }))
    const capped = imageToolContext({ provider: 'comfyui', comfyuiWorkflows: many } as never)
    expect(capped).toContain('"wf-19" (+3 more); active: "wf-0"')
    expect(capped).not.toContain('"wf-20"')
  })
  it('requires an explicit user request before model arguments are supplied', () => {
    const h = harness()
    for (const name of ['generate_image', 'generate_images', 'edit_image']) {
      expect(h.tool(name).parameters.properties.model.description).toContain('OMIT unless the user explicitly requests')
    }
  })
  it('disposes image and canvas prompt contexts with their Cordis scope', () => {
    const h = harness()
    expect(h.contexts).toHaveLength(2)
    expect(h.promptDisposers).toHaveLength(2)
    for (const dispose of h.promptDisposers) dispose()
    expect(h.contexts).toHaveLength(0)
  })
  it('cleans size placeholders for subscription generation, batch and edits', async () => {
    const generate = vi.spyOn(SubscriptionManager.prototype, 'generate').mockResolvedValue([{ b64_json: 'iVBORw0KGgo=' }])
    const h = harness()
    const args = { prompt: 'boat', provider: 'chatgpt-sub', size: '  ', aspect_ratio: '1:1' }
    await h.tool('generate_image').execute(args, h.exec)
    await h.tool('generate_images').execute({ ...args, prompts: ['one', 'two'] }, h.exec)
    await h.tool('edit_image').execute(args, h.exec)
    expect(generate).toHaveBeenCalledTimes(4)
    expect(generate.mock.calls.every(([call]) => call.size === '1024x1024')).toBe(true)
  })
  it('does not revive an excluded relay default on generation or edit, and honors explicit overrides', async () => {
    const fetchMock = vi.fn(async () => Response.json({ data: [{ b64_json: 'iVBORw0KGgo=' }] }))
    vi.stubGlobal('fetch', fetchMock)
    const h = harness()
    h.config.openaiCompatExcludedModels = ['relay-generate']
    delete h.config.openaiCompatEditModel
    for (const name of ['generate_image', 'edit_image'] as const) {
      expect(await h.tool(name).execute({ prompt: 'boat' }, h.exec)).toMatchObject({ model: '' })
      expect(await h.tool(name).execute({ prompt: 'boat', model: 'relay-generate' }, h.exec)).toMatchObject({ model: 'relay-generate' })
    }
  })
  it('keeps the configured provider, omits blank size/quality and selects the edit model only for edits', async () => {
    const fetchMock = vi.fn(async (_url: unknown, _init?: RequestInit) => Response.json({ data: [{ b64_json: 'iVBORw0KGgo=' }] }))
    vi.stubGlobal('fetch', fetchMock)
    const h = harness()
    const one = await h.tool('generate_image').execute({ prompt: 'boat', size: '', quality: ' ' }, h.exec)
    const edit = await h.tool('edit_image').execute({ prompt: 'blue boat', size: '', quality: ' ' }, h.exec)
    expect(one).toMatchObject({ provider: 'openai-compat', model: 'relay-generate' })
    expect(edit).toMatchObject({ provider: 'openai-compat', model: 'relay-edit' })
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]!.body))).toEqual({ model: 'relay-generate', prompt: 'boat', size: '1024x1024' })
    await h.tool('edit_image').execute({ prompt: 'boat', model: 'explicit-edit' }, h.exec)
    expect((fetchMock.mock.calls[2]![1]!.body as FormData).get('model')).toBe('explicit-edit')
  })
  it('uses the effective provider proxy on generate, batch, and edit without leaking it to an override', async () => {
    const fetchMock = vi.fn(async (_url: unknown, _init: RequestInit & { dispatcher?: unknown }) => Response.json({ data: [{ b64_json: 'iVBORw0KGgo=' }] }))
    vi.stubGlobal('fetch', fetchMock)
    const h = harness()
    h.config.providerProxies = { 'openai-compat': { mode: 'proxy', url: 'http://127.0.0.1:7890' } }
    const args = { prompt: 'boat' }
    await h.tool('generate_image').execute(args, h.exec)
    await h.tool('generate_images').execute({ prompts: ['one', 'two'] }, h.exec)
    await h.tool('edit_image').execute(args, h.exec)
    const proxied = fetchMock.mock.calls.map(([, init]) => init.dispatcher)
    expect(proxied).toHaveLength(4)
    expect(proxied[0]).toBeDefined()
    expect(new Set(proxied).size).toBe(1)
    await h.tool('generate_image').execute({ ...args, provider: 'openai' }, h.exec)
    expect(fetchMock.mock.calls[4]?.[1].dispatcher).toBeUndefined()
    h.config.providerProxies['openai-compat'] = { mode: 'direct' }
    await h.tool('generate_image').execute(args, h.exec)
    expect(fetchMock.mock.calls[5]?.[1].dispatcher).toBeDefined()
    expect(fetchMock.mock.calls[5]?.[1].dispatcher).not.toBe(proxied[0])
    // The upstream relay default still works through the explicit proxy.
    h.config.openaiCompatModel = ''
    h.config.providerProxies['openai-compat'] = { mode: 'proxy', url: 'http://127.0.0.1:7890' }
    await h.tool('generate_image').execute(args, h.exec)
    const relayDefault = fetchMock.mock.calls[6]![1]
    expect(relayDefault.dispatcher).toBe(proxied[0])
    expect(JSON.parse(String(relayDefault.body))).not.toHaveProperty('model')
  })
  it('preserves explicit provider overrides and real unsupported parameter errors', async () => {
    vi.spyOn(SubscriptionManager.prototype, 'generate').mockResolvedValue([{ b64_json: 'iVBORw0KGgo=' }])
    const h = harness()
    expect(await h.tool('generate_image').execute({ prompt: 'boat', provider: 'google-sub' }, h.exec)).toMatchObject({ provider: 'google-sub' })
    await expect(h.tool('generate_image').execute({ prompt: 'boat', provider: 'grok-sub', image_size: '4K' }, h.exec)).rejects.toThrow('不支持清晰度')
    await expect(h.tool('generate_image').execute({ prompt: 'boat', provider: 'chatgpt-sub', size: '1024x1024', aspect_ratio: '9:16' }, h.exec)).rejects.toThrow('只选一个')
  })
})

describe('systemPrompt credential listeners', () => {
  it('releases credential listeners with the systemPrompt fiber instead of stacking them on the plugin root', () => {
    const root = new Map<string, Set<() => void>>()
    const generations: Array<Map<string, Set<() => void>>> = []
    let restart: (() => void) | undefined
    const attach = (store: Map<string, Set<() => void>>) => (event: string, listener: () => void) => {
      const set = store.get(event) ?? new Set<() => void>()
      set.add(listener)
      store.set(event, set)
      return () => { set.delete(listener) }
    }
    const ctx = {
      tools: { register: () => {} },
      effect: (setup: () => unknown) => setup(),
      webServer: { register: () => () => {} },
      credentials: { resolve: vi.fn(async () => undefined) },
      attachments: { imageLimits: { maxImageBytes: 1024, mediaTypes: ['image/png'] }, readImage: vi.fn(), saveImage: vi.fn() },
      logger: { warn: vi.fn() },
      inject(services: string[], callback: (owner: {
        on?: (event: string, listener: () => void) => void
        inject?: (services: string[], child: (owner: { on: (event: string, listener: () => void) => void }) => void) => void
        effect?: (setup: () => unknown) => void
        systemPrompt?: { context: () => () => void }
        settings?: { installSection: ReturnType<typeof vi.fn> }
      }) => void) {
        if (services.includes('credentials')) callback({ on: attach(root) })
        if (services.includes('settings')) callback({ settings: { installSection: vi.fn() } })
        if (!services.includes('systemPrompt')) return
        const provide = () => {
          const child = new Map<string, Set<() => void>>()
          generations.push(child)
          const disposers: Array<() => void> = []
          callback({
            inject(childServices, childCallback) {
              if (childServices.includes('credentials')) {
                childCallback({ on: attach(child) })
                disposers.push(() => { child.clear() })
              }
            },
            effect(setup) {
              const dispose = setup()
              if (typeof dispose === 'function') disposers.push(dispose as () => void)
            },
            systemPrompt: { context: () => () => {} },
          })
          return () => { for (const dispose of disposers) dispose() }
        }
        let dispose = provide()
        restart = () => { dispose(); dispose = provide() }
      },
    }
    apply(ctx as never, { provider: 'openai', saveToWorkspace: false } as never)
    const live = (store: Map<string, Set<() => void>> | undefined) =>
      ['credentials/reference-updated', 'credentials/record-updated'].map(event => store?.get(event)?.size ?? 0)
    expect(live(root)).toEqual([0, 0])
    expect(live(generations.at(-1))).toEqual([1, 1])
    restart?.()
    expect(live(root)).toEqual([0, 0])
    expect(live(generations.at(-2))).toEqual([0, 0])
    expect(live(generations.at(-1))).toEqual([1, 1])
  })
})

describe('video prompt context', () => {
  function videoContext(config: Config) {
    const contexts: Array<{ name: string; text: () => string }> = []
    const warn = vi.fn()
    const scope = { effect: (setup: () => unknown) => setup(), systemPrompt: { context: (entry: { name: string; text: () => string }) => { contexts.push(entry); return () => {} } } }
    const owner = {
      get: (name: string) => name === 'jobs' ? { start: vi.fn() } : undefined,
      tools: { register: () => {} }, effect: (setup: () => unknown) => setup(), on: () => () => {},
      inject: (services: string[], callback: (value: unknown) => void) => { if (services.includes('systemPrompt')) callback(scope) },
    }
    const ctx = {
      tools: { register: () => {} }, effect: (setup: () => unknown) => setup(),
      credentials: { resolve: vi.fn(async () => undefined) },
      inject: (services: string[], callback: (value: unknown) => void) => { if (services.includes('jobs')) callback(owner) },
      attachments: { imageLimits: { maxImageBytes: 1024, mediaTypes: ['image/png'] }, readImage: vi.fn(), saveImage: vi.fn() },
      logger: { warn }, get: () => undefined, on: () => () => {},
    } as unknown as Context
    apply(ctx, config)
    return { text: contexts.find(entry => entry.name === 'dsh-image-gen:video')!.text, warn }
  }

  it('describes exact, soft, text-only and unknown image support including named overrides', () => {
    const wan = videoContext({ dashscopeVideoModel: 'wan3.0-video' }).text()
    expect(wan).toContain('first_frame_index')
    expect(wan).toContain('Never search code')
    const omni = videoContext({ googleVideoModel: 'gemini-omni-1.2-flash' }).text()
    expect(omni).toContain('soft reference')
    expect(omni).not.toContain('first_frame_index')
    expect(videoContext({ dashscopeVideoModel: 'wan2.7-t2v' }).text()).toContain('Text-to-video only')
    expect(videoContext({ dashscopeVideoModel: 'unknown' }).text()).toContain('Image support is unknown')
    const mixed = videoContext({ videoSource: 'google', googleVideoModel: 'gemini-omni-1.2-flash', dashscopeVideoModel: 'wan3.0-video' }).text()
    expect(mixed).toContain('Selected: google')
    expect(mixed).toContain('wan3.0-video: For an exact first frame')
  })

  it('keeps the agent turn working when two video channels share a credential slot', () => {
    const { text } = videoContext({ saveToWorkspace: false, videoChannels: {
      'openai-compat:a': { model: 'one', baseURL: 'https://a.example/v1', keyRef: 'DSH_VIDEO_GEN_OPENAI_COMPAT_KEY_SHARED' },
      'openai-compat:b': { model: 'two', baseURL: 'https://b.example/v1', keyRef: 'DSH_VIDEO_GEN_OPENAI_COMPAT_KEY_SHARED' },
      kling: { model: 'kling-4.0', baseURL: 'https://kling.example', keyRef: 'DSH_VIDEO_GEN_KLING_KEY' },
    } })
    expect(text()).toContain('generate_video')
  })

  it('drops only the hint when the video configuration cannot be read', () => {
    const { text, warn } = videoContext({ saveToWorkspace: false, videoChannels: { comfyui: { model: 'wan', baseURL: 'http://127.0.0.1:8188', keyRef: undefined, workflows: 'broken' as never } } })
    expect(text()).toBe('')
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('video prompt context unavailable'))
  })
})
