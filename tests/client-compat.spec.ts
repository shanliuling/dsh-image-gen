import { Context } from '@deepseek-ai/cordis'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import * as plugin from '../src/client/index.js'
import { imageRef, toolResultError } from '../src/client/image-ref.js'
import { IMAGE_RESULT_NODE_KIND } from '../src/client/image-result-node.js'

function snapshotStore<T>(initial: T) {
  let value = initial
  const listeners = new Set<() => void>()
  return { getSnapshot: () => value, subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } },
    set(next: T) { value = next; for (const fn of listeners) fn() }, listeners }
}

it('connects a late uiSession service and cleans up both session subscriptions on disposal', async () => {
  const h = clientHarness({ connection: {}, remote: { credentials: { describe: vi.fn(), set: vi.fn() } } })
  const list = snapshotStore({ current: 's1' })
  const source = () => snapshotStore({ entries: [], change: { kind: 'append', entries: [] } })
  const sources = { s1: source(), s2: source() }
  const binding = vi.fn((id: keyof typeof sources) => ({ eventSource: sources[id] }))
  h.ctx.provide('sessions', { list, binding })
  const fiber = h.ctx.plugin(plugin)
  await fiber.await()
  await vi.waitFor(() => expect(sources.s1.listeners.size).toBe(1))
  const current = snapshotStore<{ key?: string }>({ key: 's2' })
  h.ctx.provide('uiSession', { adapter: { current } })
  await vi.waitFor(() => expect(binding).toHaveBeenLastCalledWith('s2'))
  expect(sources.s1.listeners.size).toBe(0)
  expect(sources.s2.listeners.size).toBe(1)
  current.set({})
  expect(sources.s2.listeners.size).toBe(0)
  await fiber.dispose()
  expect(list.listeners.size).toBe(0)
  expect(current.listeners.size).toBe(0)
  expect(sources.s1.listeners.size).toBe(0)
})

it('registers the session panel activity and icon only with the optional DSH 0.3 service', async () => {
  const h = clientHarness({ connection: {}, remote: { credentials: { describe: vi.fn(), set: vi.fn() } } })
  const list = snapshotStore({ current: 's1' })
  h.ctx.provide('sessions', { list, binding: vi.fn(() => undefined) })
  const fiber = h.ctx.plugin(plugin)
  await fiber.await()
  const disposeActivity = vi.fn()
  const register = vi.fn(() => disposeActivity)
  h.ctx.provide('sessionPanelActivities', { register })
  await vi.waitFor(() => expect(register).toHaveBeenCalledOnce())
  expect(register.mock.calls[0]?.[0]).toMatchObject({ id: 'dsh-image-gen', order: 350 })
  const injection = h.slotInjections.find(candidate => candidate.name === 'conversation.session.panel.activity.icon')
  expect(injection).toBeDefined()
  injection?.factory()
  expect(h.slotRegistrations.some(({ options }) => options.name === 'conversation.session.panel.activity.icon' && options.key === 'dsh-image-gen')).toBe(true)
  await fiber.dispose()
  expect(disposeActivity).toHaveBeenCalledOnce()
})

const imageResultNodeShape = expect.objectContaining({
  kind: IMAGE_RESULT_NODE_KIND,
  target: 'chat',
})

interface ClientHarness {
  ctx: Context
  registrations: Map<string, () => unknown>
  slotInjections: Array<{ name: string; factory: () => unknown }>
  slotRegistrations: Array<{ options: Record<string, unknown>; component: unknown }>
  injectedCredentials: () => unknown
  settingsFace: () => { credentials?: unknown; credentialsAvailable?: () => boolean } | undefined
  legacyBind: ReturnType<typeof vi.fn>
}

function clientHarness(options: {
  connection: unknown
  remote: object
  remoteCredentials?: unknown
  uiConversation?: unknown
  transcriptView?: string
  /** Settings service generation the host ships; DSH 0.1.7+: configForms, 0.1.5/0.1.6: settingsScope. */
  settingsGeneration?: 'configForms' | 'settingsScope' | 'none'
}): ClientHarness {
  const registrations = new Map<string, () => unknown>()
  const slotInjections: Array<{ name: string; factory: () => unknown }> = []
  const slotRegistrations: Array<{ options: Record<string, unknown>; component: unknown }> = []
  let credentialsFace: unknown
  let face: { credentials?: unknown; credentialsAvailable?: () => boolean } | undefined
  const slots = {
    register: vi.fn((registration: { name?: string; inject?: () => { credentials?: unknown; credentialsAvailable?: () => boolean } }, component: unknown) => {
      if (registration.name === 'plugins.bundle.config') {
        face = registration.inject?.()
        credentialsFace = face?.credentials
      }
      slotRegistrations.push({ options: registration as Record<string, unknown>, component })
      return vi.fn()
    }),
    inject: vi.fn((name: string, factory: () => unknown) => {
      registrations.set(name, factory)
      slotInjections.push({ name, factory })
    }),
  }
  const style = { dataset: {} as Record<string, string>, textContent: '', remove: vi.fn() }
  vi.stubGlobal('document', {
    createElement: vi.fn(() => style),
    head: { appendChild: vi.fn() },
  })

  const ctx = new Context()
  ctx.provide('slots', slots)
  ctx.provide('connection', options.connection)
  ctx.provide('remote', options.remote)
  if (options.remoteCredentials !== undefined) ctx.provide('remote.credentials', options.remoteCredentials)
  if (options.uiConversation !== undefined) ctx.provide('uiConversation', options.uiConversation)
  const legacyBind = vi.fn((options_: { namespace: string }) => ({
    getSnapshot: vi.fn(() => ({ value: undefined, writable: true })),
    subscribe: vi.fn(),
    set: vi.fn(async () => {}),
  }))
  const generation = options.settingsGeneration ?? 'configForms'
  if (generation === 'configForms') {
    ctx.provide('configForms', {
      get: vi.fn((id: string) => ({
        getSnapshot: vi.fn(() => ({ value: id === 'ui-chat' && options.transcriptView !== undefined
          ? { transcriptView: options.transcriptView } : undefined })),
        subscribe: vi.fn(), set: vi.fn(),
      })),
    })
  } else if (generation === 'settingsScope') {
    ctx.provide('settingsScope', { bind: legacyBind })
  }
  ctx.provide('locale', {})
  return { ctx, registrations, slotInjections, slotRegistrations, injectedCredentials: () => credentialsFace, settingsFace: () => face, legacyBind }
}

afterEach(() => { vi.unstubAllGlobals() })

describe('DSH client compatibility', () => {
  it('renders a legacy batch as one image collection and suppresses duplicate tool cards after promotion', () => {
    const meta = { kind: 'dsh-image-gen-batch', images: ['first', 'second'].map(name => ({
      kind: 'dsh-image-gen',
      attachment: { attachmentId: `sha256:${name}`, mediaType: 'image/png', bytes: 12, width: 32, height: 24 },
      prompt: name, provider: 'google', model: 'gemini', output: '2:3',
    })) }
    const block = { kind: 'tool-result', meta }
    const legacy = renderToStaticMarkup(createElement(plugin.GeneratedImagesCard, { block, promoted: false } as never))
    expect(legacy.match(/<section class="dsh-ig-result"/g)).toHaveLength(1)
    expect(legacy).toContain('dsh-ig-image-collection')
    expect(legacy).toContain('1 / 2')
    expect(legacy).toContain('下载全部图片')
    const promoted = renderToStaticMarkup(createElement(plugin.GeneratedImagesCard, { block, promoted: true } as never))
    expect(promoted).not.toContain('<section')
  })

  it('renders a GIF result with its badge and without a canvas outside a browser', () => {
    const results = [{
      attachment: { attachmentId: 'sha256:gif', mediaType: 'image/webp', bytes: 12, width: 32, height: 24 },
      prompt: 'a waving cat', provider: 'openai-compat', model: 'relay', output: 'auto',
      original: { key: 'a'.repeat(64), bytes: 500, mediaType: 'image/gif' },
    }]
    const markup = renderToStaticMarkup(createElement(plugin.PromotedImageResultNode, { node: { data: { results } } } as never))
    expect(markup).toContain('dsh-ig-gif-badge')
    expect(markup).not.toContain('<canvas')
    const still = renderToStaticMarkup(createElement(plugin.PromotedImageResultNode, { node: { data: { results: [{ ...results[0], original: undefined }] } } } as never))
    expect(still).not.toContain('dsh-ig-gif-badge')
  })

  it('shows a completed batch failure instead of an endless image loader', () => {
    const block = { kind: 'tool-result', content: [{ type: 'text', text: 'Generated 0 of 1 images. failed: quota' }] }
    const rendered = renderToStaticMarkup(createElement(plugin.GeneratedImagesCard, { block, promoted: true } as never))
    expect(rendered).toContain('failed: quota')
    expect(rendered).not.toContain('dsh-ig-loading')
  })

  it('activates on npm DSH 0.1.1-rc.2 and adapts connection credentials', async () => {
    const describeCredential = vi.fn(async () => ({
      result: { ok: true, value: { credentials: { GEMINI_API_KEY: { configured: true } } } },
    }))
    const setCredential = vi.fn(async () => ({ result: { ok: true, value: {} } }))
    const harness = clientHarness({
      connection: { api: { credentials: { describe: describeCredential, set: setCredential } } },
      remote: {},
    })

    const fiber = harness.ctx.plugin(plugin)
    await fiber.await()

    expect(fiber.state).toBe(2)
    const injectSettingsCard = harness.registrations.get('plugins.bundle.config')
    expect(injectSettingsCard).toBeTypeOf('function')
    expect(() => injectSettingsCard?.()).not.toThrow()
    const credentials = harness.injectedCredentials() as {
      describe(refs: string[]): Promise<unknown>
      set(ref: string, value: string): Promise<unknown>
    }
    await expect(credentials.describe(['GEMINI_API_KEY'])).resolves.toEqual({
      ok: true,
      value: { GEMINI_API_KEY: { configured: true } },
    })
    await expect(credentials.set('GEMINI_API_KEY', 'test-key')).resolves.toEqual({ ok: true })
    expect(describeCredential).toHaveBeenCalledWith({ refs: ['GEMINI_API_KEY'] })
    expect(setCredential).toHaveBeenCalledWith({ ref: 'GEMINI_API_KEY', value: 'test-key' })

    await fiber.dispose()
  })

  it('binds the legacy settingsScope namespaces on hosts without configForms', async () => {
    const harness = clientHarness({
      connection: {},
      remote: { credentials: { describe: vi.fn(), set: vi.fn() } },
      settingsGeneration: 'settingsScope',
    })

    const fiber = harness.ctx.plugin(plugin)
    await fiber.await()

    // DSH 0.1.5/0.1.6: no configForms service exists, so plugin settings
    // still bind through settingsScope. Image placement no longer reads ui-chat.
    expect(fiber.state).toBe(2)
    expect(harness.legacyBind).toHaveBeenCalledWith({ namespace: 'image-generation' })
    expect(harness.legacyBind).not.toHaveBeenCalledWith({ namespace: 'ui-chat' })
    const injectSettingsCard = harness.registrations.get('plugins.bundle.config')
    expect(() => injectSettingsCard?.()).not.toThrow()

    await fiber.dispose()
  })

  it('degrades to a read-only scope when the host has no settings service', async () => {
    const harness = clientHarness({
      connection: {},
      remote: { credentials: { describe: vi.fn(), set: vi.fn() } },
      settingsGeneration: 'none',
    })

    const fiber = harness.ctx.plugin(plugin)
    await fiber.await()

    // Neither generation: the fiber still mounts and the card degrades its
    // settings UI instead of parking or crashing.
    expect(fiber.state).toBe(2)
    expect(harness.legacyBind).not.toHaveBeenCalled()
    const injectSettingsCard = harness.registrations.get('plugins.bundle.config')
    expect(() => injectSettingsCard?.()).not.toThrow()
    const scope = (harness.settingsFace() as unknown as { scope: { getSnapshot(): unknown } }).scope
    expect(scope.getSnapshot()).toEqual({ value: undefined, writable: false, status: 'unavailable' })
    await expect(scope.set('provider', 'google' as never)).resolves.toBe(false)

    await fiber.dispose()
  })

  it('uses credentials supplied by the latest DSH Remote service', async () => {
    const credentials = { describe: vi.fn(), set: vi.fn() }
    const harness = clientHarness({
      connection: {},
      remote: { credentials },
      remoteCredentials: credentials,
    })

    const fiber = harness.ctx.plugin(plugin)
    await fiber.await()

    expect(fiber.state).toBe(2)
    const injectSettingsCard = harness.registrations.get('plugins.bundle.config')
    expect(injectSettingsCard).toBeTypeOf('function')
    expect(() => injectSettingsCard?.()).not.toThrow()
    // The face carries a stable delegating proxy, never the raw remote: the
    // host caches inject results, so identity must not change per render.
    expect(harness.injectedCredentials()).not.toBe(credentials)
    expect(harness.settingsFace()?.credentialsAvailable?.()).toBe(true)

    await fiber.dispose()
  })

  it('promotes image results only when modern DSH exposes uiConversation events', async () => {
    const registerEvent = vi.fn((_definition: unknown) => vi.fn())
    const harness = clientHarness({
      connection: {},
      remote: { credentials: { describe: vi.fn(), set: vi.fn() } },
      uiConversation: { events: { register: registerEvent } },
    })

    const fiber = harness.ctx.plugin(plugin)
    await fiber.await()

    expect(registerEvent).toHaveBeenCalledWith(imageResultNodeShape)
    const definition = registerEvent.mock.calls[0]?.[0] as {
      buildViewNode(context: unknown): { anchorSeq: number } | null
    }
    // Image results keep their own event position without reading ui-chat.
    expect(definition.buildViewNode({
      key: 'image:1', id: '1', matches: [],
      state: { results: [{ seq: 4 }] },
    })).toMatchObject({ anchorSeq: 4, location: { kind: 'session' } })
    expect(harness.slotInjections.some(injection => injection.name === 'conversation.chat.node')).toBe(true)

    for (const injection of harness.slotInjections.filter(candidate => candidate.name === 'tool.call.toolview')) {
      injection.factory()
    }
    const toolRegistrations = harness.slotRegistrations.filter(({ options }) =>
      options.name === 'tool.call.toolview')
    expect(toolRegistrations.map(({ options }) => options.key)).toEqual(['generate_image', 'dsh_generate_image', 'generate_images', 'edit_image', 'generate_video', 'video_result', 'merge_videos', 'plan_video'])
    const conversation = { createDrafts: vi.fn() }
    harness.ctx.provide('conversation', conversation)
    for (const { options } of toolRegistrations) {
      const face = (options.inject as () => unknown)()
      expect(face).toMatchObject({ promoted: true })
      if (options.key === 'generate_image' || options.key === 'dsh_generate_image') {
        expect(face).toMatchObject({ draftOwner: conversation, openSettings: expect.any(Function) })
      }
    }

    await fiber.dispose()
  })

  it.each([
    ['compact', 4],
    ['standard', 4],
    ['detailed', 4],
    ['verbose', 4],
  ] as const)('keeps image results outside process folding in %s mode', async (transcriptView, anchorSeq) => {
    const registerEvent = vi.fn((_definition: unknown) => vi.fn())
    const harness = clientHarness({
      connection: {},
      remote: { credentials: { describe: vi.fn(), set: vi.fn() } },
      uiConversation: { events: { register: registerEvent } },
      transcriptView,
    })
    const fiber = harness.ctx.plugin(plugin)
    await fiber.await()

    const definition = registerEvent.mock.calls[0]?.[0] as {
      buildViewNode(context: unknown): { anchorSeq: number; location: unknown } | null
    }
    expect(definition.buildViewNode({
      key: 'image:1', id: '1', matches: [],
      state: { results: [{ seq: 4 }] },
    })).toMatchObject({ anchorSeq, location: { kind: 'session' } })

    await fiber.dispose()
  })

  it('keeps the legacy tool card when modern conversation events are absent', async () => {
    const harness = clientHarness({ connection: {}, remote: { credentials: { describe: vi.fn(), set: vi.fn() } } })

    const fiber = harness.ctx.plugin(plugin)
    await fiber.await()

    expect(harness.slotInjections.some(injection => injection.name === 'conversation.chat.node')).toBe(false)
    for (const injection of harness.slotInjections.filter(candidate => candidate.name === 'tool.call.toolview')) {
      injection.factory()
    }
    for (const { options } of harness.slotRegistrations.filter(({ options }) => options.name === 'tool.call.toolview')) {
      expect((options.inject as () => unknown)()).toMatchObject({ promoted: false })
    }

    await fiber.dispose()
  })

  it('activates promotion when uiConversation is provided after plugin startup', async () => {
    const registerEvent = vi.fn(() => vi.fn())
    const harness = clientHarness({ connection: {}, remote: { credentials: { describe: vi.fn(), set: vi.fn() } } })

    const fiber = harness.ctx.plugin(plugin)
    await fiber.await()
    expect(registerEvent).not.toHaveBeenCalled()

    harness.ctx.provide('uiConversation', { events: { register: registerEvent } })
    await vi.waitFor(() => {
      expect(registerEvent).toHaveBeenCalledWith(imageResultNodeShape)
    })
    expect(harness.slotInjections.some(injection => injection.name === 'conversation.chat.node')).toBe(true)

    for (const injection of harness.slotInjections.filter(candidate => candidate.name === 'tool.call.toolview')) {
      injection.factory()
    }
    for (const { options } of harness.slotRegistrations.filter(({ options }) => options.name === 'tool.call.toolview')) {
      expect((options.inject as () => unknown)()).toMatchObject({ promoted: true })
    }

    await fiber.dispose()
  })

  it('waits for latest DSH Remote credentials without leaving the plugin pending', async () => {
    const credentials = { describe: vi.fn(async () => ({ ok: false })), set: vi.fn(async () => ({ ok: true })) }
    const harness = clientHarness({ connection: {}, remote: {} })

    const fiber = harness.ctx.plugin(plugin)
    await fiber.await()

    expect(fiber.state).toBe(2)
    // #32 regression guard: the settings card and the composer pill mount even
    // before any credentials service exists; only the key UI degrades.
    expect(harness.registrations.has('plugins.bundle.config')).toBe(true)
    // Hosts that predate the Plugins tab row only ship the per-plugin seat;
    // the same build must keep the card reachable there.
    expect(harness.registrations.has('settings.plugin.item')).toBe(true)
    expect(harness.registrations.has('conversation.input.right')).toBe(true)
    expect(() => harness.registrations.get('plugins.bundle.config')?.()).not.toThrow()
    // The legacy per-plugin seat must stay mountable on the very same build.
    expect(() => harness.registrations.get('settings.plugin.item')?.()).not.toThrow()
    expect(harness.settingsFace()?.credentialsAvailable?.()).toBe(false)
    const degraded = harness.injectedCredentials() as {
      describe(refs: string[]): Promise<unknown>
      set(ref: string, value: string): Promise<unknown>
    }
    await expect(degraded.describe(['GEMINI_API_KEY'])).resolves.toEqual({ ok: false })
    await expect(degraded.set('GEMINI_API_KEY', 'test-key')).resolves.toMatchObject({ ok: false })

    harness.ctx.provide('remote.credentials', credentials)
    await vi.waitFor(() => {
      expect(harness.settingsFace()?.credentialsAvailable?.()).toBe(true)
    })
    // The same stable proxy now delegates to the late service.
    expect(harness.injectedCredentials()).toBe(degraded)
    await expect(degraded.describe(['GEMINI_API_KEY'])).resolves.toEqual({ ok: false })
    expect(credentials.describe).toHaveBeenCalledWith(['GEMINI_API_KEY'])

    await fiber.dispose()
  })

  it('registers the gallery as a global left-sidebar panel', async () => {
    const harness = clientHarness({ connection: {}, remote: { credentials: { describe: vi.fn(), set: vi.fn() } } })
    const fiber = harness.ctx.plugin(plugin)
    await fiber.await()

    expect(harness.registrations.has('main')).toBe(true)
    expect(harness.registrations.has('sidebar.panellist')).toBe(true)
    harness.registrations.get('main')?.()
    harness.registrations.get('sidebar.panellist')?.()

    const main = harness.slotRegistrations.find(({ options }) => options.name === 'main' && options.key === 'image-gen')
    expect(main).toBeDefined()
    const selectPanel = vi.fn()
    harness.ctx.provide('layout', { selectPanel })
    const standalone = (main?.options.inject as () => { onOpenFullConversation(): void })()
    expect(standalone).toMatchObject({ inSidebar: false, defaultTab: 'gallery' })
    standalone.onOpenFullConversation()
    expect(selectPanel).toHaveBeenCalledWith(null)

    harness.registrations.get('conversation.view')?.()
    const nested = harness.slotRegistrations.find(({ options }) => options.name === 'conversation.view' && options.id === 'gallery')
    expect((nested?.options.inject as () => unknown)()).not.toHaveProperty('onOpenFullConversation')

    const panel = harness.slotRegistrations.find(({ options }) => options.name === 'sidebar.panellist' && options.id === 'image-gen')
    expect(panel?.options).toMatchObject({ order: 15 })
    expect((panel?.options.label as () => string)()).toBe('视觉创作')

    await fiber.dispose()
  })

  it('puts the studio shortcut beside the model select only when the host has a right sidebar', async () => {
    const harness = clientHarness({ connection: {}, remote: { credentials: { describe: vi.fn(), set: vi.fn() } } })
    const fiber = harness.ctx.plugin(plugin)
    await fiber.await()
    const shortcut = () => harness.slotInjections.filter(injection => injection.name === 'conversation.input.right')
      .flatMap(injection => { injection.factory(); return harness.slotRegistrations.filter(({ options }) => options.id === 'image-studio') })
    expect(shortcut()).toHaveLength(0)
    const left = harness.slotInjections.find(injection => injection.name === 'conversation.input.left')
    left?.factory()
    expect(harness.slotRegistrations.filter(({ options }) => options.name === 'conversation.input.left')
      .map(({ options }) => options.id)).toEqual(['dsh-image-gen.create'])

    harness.ctx.provide('sidebarRight', { openTab: vi.fn(), close: vi.fn(), active: vi.fn() })
    await vi.waitFor(() => expect(shortcut().length).toBeGreaterThan(0))
    const [registration] = shortcut()
    const pill = harness.slotRegistrations.find(({ options }) => options.id === 'image-provider')
    expect(registration?.options).toMatchObject({ name: 'conversation.input.right', order: 20 })
    expect(Number(registration?.options.order)).toBeGreaterThan(Number(pill?.options.order))
    const face = (registration?.options.inject as () => { scope?: unknown })()
    expect(face).toMatchObject({ studioTab: { id: 'dsh-image-gen/studio', kind: 'dsh-image-gen-studio' } })
    // Same settings scope as the pill, so one toggle shows or hides both.
    expect(face.scope).toBe((pill?.options.inject as () => { scope?: unknown })().scope)

    await fiber.dispose()
  })

  it('mounts the settings card on cores that never expose a credentials service (#32)', async () => {
    const harness = clientHarness({ connection: {}, remote: {} })

    const fiber = harness.ctx.plugin(plugin)
    await fiber.await()

    expect(fiber.state).toBe(2)
    expect(harness.registrations.get('plugins.bundle.config')).toBeTypeOf('function')
    expect(() => harness.registrations.get('plugins.bundle.config')?.()).not.toThrow()
    expect(harness.registrations.has('conversation.input.right')).toBe(true)
    // The key UI reports the degraded state instead of hiding the card.
    expect(harness.settingsFace()?.credentialsAvailable?.()).toBe(false)
    const degraded = harness.injectedCredentials() as {
      describe(refs: string[]): Promise<unknown>
    }
    await expect(degraded.describe(['GEMINI_API_KEY'])).resolves.toEqual({ ok: false })

    await fiber.dispose()
  })

  describe('imageRef dual-path compatibility', () => {
    const attachment = {
      attachmentId: 'sha256:test1234',
      mediaType: 'image/jpeg' as const,
      bytes: 4096,
      width: 512,
      height: 512,
    }

    it('resolves image attachment from legacy rc.2 resultView.content', () => {
      const block = {
        kind: 'tool-result' as const,
        seq: 1,
        time: 1000,
        callId: 'call-1',
        call: { name: 'generate_image', argsRaw: '{}' },
        callTime: 900,
        content: [{ type: 'text' as const, text: 'Generated one image' }],
        isError: false,
        callView: null,
        resultView: {
          card: 'generic' as const,
          title: 'Generated image',
          content: [{ type: 'image' as const, attachment }],
        },
        subCalls: [],
      }
      expect(imageRef(block)).toEqual(attachment)
    })

    it('resolves image attachment from new DSH block.content without resultView fields', () => {
      const block = {
        kind: 'tool-result' as const,
        seq: 2,
        time: 2000,
        callId: 'call-2',
        call: { name: 'generate_image', argsRaw: '{}' },
        callTime: 1900,
        content: [
          { type: 'text' as const, text: 'Generated one image' },
          { type: 'image' as const, attachment },
        ],
        isError: false,
        subCalls: [],
      }
      expect(imageRef(block as never)).toEqual(attachment)
    })

    it('returns undefined while tool is running or when no image exists', () => {
      const runningCall = {
        callId: 'call-3',
        name: 'generate_image',
        argsRaw: '{}',
        turn: 1,
        step: 1,
        time: 3000,
        subCalls: [],
      }
      expect(imageRef(runningCall as never)).toBeUndefined()

      const textOnlyResult = {
        kind: 'tool-result' as const,
        seq: 4,
        time: 4000,
        callId: 'call-4',
        call: { name: 'generate_image', argsRaw: '{}' },
        callTime: 3900,
        content: [{ type: 'text' as const, text: 'no image' }],
        isError: false,
        subCalls: [],
      }
      expect(imageRef(textOnlyResult as never)).toBeUndefined()
    })

    it('exposes a failed image tool result so the card cannot stay in a loading state', () => {
      const failedResult = {
        kind: 'tool-result' as const,
        seq: 5,
        time: 5000,
        callId: 'call-5',
        call: { name: 'generate_image', argsRaw: '{}' },
        callTime: 4900,
        content: [{ type: 'text' as const, text: 'provider failed' }],
        isError: true,
        error: { name: 'Error', code: 'upstream-failed', reason: 'provider failed' },
        subCalls: [],
      }
      expect(toolResultError(failedResult as never)).toBe('provider failed')
    })
  })
})
