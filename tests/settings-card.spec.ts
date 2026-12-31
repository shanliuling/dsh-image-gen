import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactElement, ReactNode } from 'react'
import { ImageGenerationSettingsCard } from '../src/client/index.js'
import { createChannelAssistant } from '../src/client/channel-assistant.js'
import { DEFAULT_OPENAI_MODEL } from '../src/shared.js'

// Exercise rendered handlers without a DOM. Run host effects only on demand.
const hooks = vi.hoisted(() => ({
  values: [] as unknown[], cursor: 0, scopeEffects: [] as Array<() => unknown>,
  snapshotEffects: [] as Array<() => unknown>,
  autoEffect: undefined as undefined | (() => unknown),
  assistantEffect: undefined as undefined | (() => unknown),
  credentialEffects: [] as Array<() => unknown>,
  refs: [] as Array<{ current: unknown }>, refCursor: 0,
}))
vi.mock('react', async importOriginal => {
  const react = await importOriginal<typeof import('react')>()
  return {
    ...react,
    useId: () => 'test-proxy-panel',
    useEffect(setup: () => unknown, dependencies?: unknown[]) {
      if (typeof (dependencies?.[0] as { describe?: unknown })?.describe === 'function') hooks.credentialEffects.push(setup)
      const dependency = dependencies?.[0] as { getSnapshot?: unknown; set?: unknown; subscribe?: unknown } | undefined
      if (typeof dependency?.getSnapshot === 'function' && typeof dependency.set === 'function'
        && typeof dependency.subscribe === 'function') {
        hooks.scopeEffects.push(setup)
        return
      }
      if (dependency && typeof dependency === 'object' && 'openai-compat' in dependency && 'google' in dependency) hooks.autoEffect = setup
      if (dependency && typeof dependency === 'object' && 'take' in dependency) hooks.assistantEffect = setup
      const snapshot = dependency as { writable?: unknown; value?: unknown } | undefined
      if (snapshot !== null && typeof snapshot === 'object' && 'writable' in snapshot && 'value' in snapshot) hooks.snapshotEffects.push(setup)
    },
    useState(initial: unknown) {
      const index = hooks.cursor++
      if (!(index in hooks.values)) hooks.values[index] = typeof initial === 'function' ? initial() : initial
      return [hooks.values[index], (next: unknown) => {
        hooks.values[index] = typeof next === 'function' ? next(hooks.values[index]) : next
      }]
    },
    useRef(initial: unknown) {
      const index = hooks.refCursor++
      if (!(index in hooks.refs)) hooks.refs[index] = { current: typeof initial === 'function' ? initial() : initial }
      return hooks.refs[index]
    },
  }
})

type Element = ReactElement<Record<string, any>>
/** Row key of the shipped ModelGo channel; the harness helpers target user channels only. */
const BUILT_IN_ROW_KEY = 'openai-compat:modelgo'
function elements(node: ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements)
  if (node === null || typeof node !== 'object' || !('props' in node)) return []
  const element = node as Element
  return [element, ...elements(element.props.children)]
}
function text(node: ReactNode): string {
  if (Array.isArray(node)) return node.map(text).join('')
  if (node === null || typeof node === 'boolean' || node === undefined) return ''
  if (typeof node !== 'object') return String(node)
  return 'props' in node ? text((node as Element).props.children) : ''
}

function formHarness(lang = 'zh', initialValue: Record<string, unknown> = { openaiCompatBaseURL: 'https://relay.example/v1' }, provider = 'openai-compat', state: { writable?: boolean; status?: 'loading' | 'ready' | 'unavailable'; mode?: 'host' | 'memory' } = {}) {
  let stored = { ...initialValue }
  const setKey = vi.fn(async () => ({ ok: true }))
  const unsetKey = vi.fn(async (_key: string) => ({ ok: true }))
  const describeKeys = vi.fn(async (keys: string[]) => ({
    ok: true,
    value: Object.fromEntries(keys.map(key => [key, { configured: false, writable: true }])),
  }))
  const setSetting = vi.fn(async (field: string, value: unknown): Promise<boolean | void> => {
    stored = { ...stored, [field]: value }
  })
  /** Simulate an unsolicited host snapshot push (independent of a write resolving). */
  const hostSet = (field: string, value: unknown): void => { stored = { ...stored, [field]: value } }
  const assistant = createChannelAssistant(() => undefined, { getSnapshot: () => ({}), subscribe: () => () => {} }, () => true)
  const props = {
    assistant,
    scope: {
      getSnapshot: () => ({ writable: true, value: stored, ...state }),
      subscribe: vi.fn(), set: setSetting,
    },
    credentials: { describe: describeKeys, set: setKey, unset: unsetKey },
    credentialsAvailable: () => true,
    locale: { getSnapshot: () => ({ active: lang }) },
  } as unknown as Parameters<typeof ImageGenerationSettingsCard>[0]
  const render = () => {
    hooks.cursor = 0
    hooks.refCursor = 0
    return ImageGenerationSettingsCard(props)
  }
  const row = () => elements(render()).find(element => element.key === provider
    && element.props.className?.startsWith('dsh-ig-provider-row'))!
  const find = (predicate: (element: Element) => boolean) => elements(row()).find(predicate)!
  const channelRow = () => elements(render()).find(element => element.props.className?.includes('dsh-ig-compat-channel-row')
    && element.key !== BUILT_IN_ROW_KEY)
  const builtInRow = () => elements(render()).find(element => element.key === BUILT_IN_ROW_KEY
    && element.props.className?.startsWith('dsh-ig-provider-row'))!
  const groupRowKeys = (groupId: string) => {
    const section = elements(render()).find(element => element.props['data-channel-group'] === groupId)!
    return elements(section).filter(element => element.props.className?.startsWith('dsh-ig-provider-row')).map(element => String(element.key))
  }
  const findChannel = (predicate: (element: Element) => boolean) => elements(channelRow()).find(predicate)
  // The card renders open on the plugin's own page now, so the provider row
  // and the advanced section (proxy, tldraw license) still need clicks to expand.
  find(element => element.props.className === 'dsh-ig-provider-head').props.onClick()
  elements(render()).find(element => element.props['data-provider-advanced-disclosure'] !== undefined && element.props['data-advanced-disclosure'] === undefined)?.props.onClick()
  elements(render()).find(element => element.props['data-advanced-disclosure'] !== undefined)!.props.onClick()
  return {
    setKey, unsetKey, describeKeys, setSetting, hostSet, stored: () => stored,
    videoAction: (id: string, title: string) => {
      const item = elements(render()).find(element => element.key === id && element.props.className?.startsWith('dsh-ig-provider-row'))
      elements(item).find(element => element.type === 'button' && (element.props['aria-label'] === title || text(element) === title))!.props.onClick()
    },
    videoRelayIds: () => elements(render()).filter(element => element.props.className?.startsWith('dsh-ig-provider-row')
      && String(element.key).startsWith('openai-compat:')).map(element => String(element.key)),
    probeKeys: async (...configured: string[]) => {
      describeKeys.mockImplementation(async (keys: string[]) => ({
        ok: true, value: Object.fromEntries(keys.map(key => [key, { configured: configured.includes(key), writable: true }])),
      }))
      hooks.credentialEffects = []
      render()
      for (const setup of hooks.credentialEffects.splice(0)) setup()
      await Promise.resolve()
    },
    expand: () => {
      find(element => element.props.className === 'dsh-ig-provider-head').props.onClick()
      elements(render()).find(element => element.props['data-provider-advanced-disclosure'] !== undefined && element.props['data-advanced-disclosure'] === undefined)?.props.onClick()
    },
    expandAdvanced: () => {
      const disclosure = elements(render()).find(element => element.props['data-advanced-disclosure'] !== undefined)!
      if (disclosure.props['aria-expanded'] !== true) disclosure.props.onClick()
    },
    applyAiModel: (model: string) => {
      const id = '0e5621da-b93b-487b-b7d0-26d165b37b52'
      const task = find(element => element.props.task?.target === provider).props.task
      assistant.remember(id, task)
      expect(assistant.review(id, { model })).toBe(true)
      hooks.assistantEffect!()
    },
    undoAi: () => elements(render()).find(element => element.type === 'button' && text(element) === '撤销')?.props.onClick(),
    runAutosave: () => {
      hooks.autoEffect = undefined
      render()
      return (hooks.autoEffect as (() => unknown) | undefined)?.()
    },
    cardText: () => text(render()),
    settingInput: (label: string) => {
      const field = elements(render()).find(element => element.type === 'label' && text(element).startsWith(label))!
      return elements(field).find(element => element.type === 'input')!
    },
    fetchedModelOptions: () => {
      return elements(row()).filter(element => element.type === 'button' && element.props.className?.includes('dsh-ig-fetched-model-option')).map(element => ({ value: element.props.title, label: text(element), checked: element.props['aria-pressed'] }))
    },
    chooseFetchedModel: (value: string) => {
      const option = elements(row()).find(element => element.type === 'button' && element.props.className?.includes('dsh-ig-fetched-model-option') && element.props.title === value)!
      option.props.onClick()
    },
    selectedModelOptions: () => {
      return elements(row()).filter(element => element.type === 'button' && element.props.className?.includes('dsh-ig-selected-model-pick')).map(element => ({ value: element.props.title, label: text(element), checked: element.props['aria-pressed'] }))
    },
    chooseSelectedModel: (value: string) => {
      const option = elements(row()).find(element => element.type === 'button' && element.props.className?.includes('dsh-ig-selected-model-pick') && element.props.title === value)!
      option.props.onClick()
    },
    removeSelectedModel: (value: string) => {
      const wrapper = elements(row()).find(element => element.props.role === 'listitem'
        && elements(element).some(child => child.props.className?.includes('dsh-ig-selected-model-pick') && child.props.title === value))!
      const remove = elements(wrapper).find(element => element.props.className?.includes('dsh-ig-selected-model-remove'))!
      remove.props.onClick()
    },
    syncScope: () => {
      for (const setup of hooks.scopeEffects.splice(0)) setup()
      // React reruns the field-sync effect when the snapshot state changes.
      hooks.snapshotEffects.splice(0)
      render()
      for (const setup of hooks.snapshotEffects.splice(0)) setup()
    },
    rowText: () => text(row()),
    videoTab: () => elements(render()).find(element => element.type === 'button' && text(element) === (lang === 'zh' ? '视频生成' : 'Video generation'))!.props.onClick(),
    channelFilter: (label: string) => elements(render()).find(element => element.type === 'button' && text(element) === label)!.props.onClick(),
    channelGroupIds: () => elements(render()).filter(element => element.props['data-channel-group'] !== undefined).map(element => element.props['data-channel-group'] as string),
    activeChannelFilter: () => text(elements(render()).find(element => element.type === 'button' && element.props.className === 'dsh-ig-filter-active')!),
    defaultSelect: () => elements(render()).find(element => element.props.className === 'dsh-ig-default-select')!,
    videoRow: (id: string) => elements(render()).find(element => element.key === id && element.props.className?.startsWith('dsh-ig-provider-row'))!,
    videoExpand: (id: string) => {
      const item = elements(render()).find(element => element.key === id && element.props.className?.startsWith('dsh-ig-provider-row'))!
      elements(item).find(element => element.props.className === 'dsh-ig-provider-head')!.props.onClick()
      elements(render()).find(element => element.props['data-provider-advanced-disclosure'] !== undefined)?.props.onClick()
    },
    videoText: (id: string) => text(elements(render()).find(element => element.key === id && element.props.className?.startsWith('dsh-ig-provider-row'))!),
    importWorkflow: (name: string, json: string, size = json.length) => {
      const input = elements(render()).find(element => element.props.type === 'file')!
      input.props.onChange({ target: { files: [{ name, size, text: async () => json }] } })
    },
    workflowFields: (field: 'name' | 'preset') => elements(render()).filter(element => element.props.className?.includes('dsh-ig-workflow-' + field)),
    videoField: (id: string, label: string, value: string) => {
      const item = elements(render()).find(element => element.key === id && element.props.className?.startsWith('dsh-ig-provider-row'))!
      const field = elements(item).find(element => element.type === 'label' && text(element).startsWith(label))!
      const control = elements(field).find(element => ['input', 'textarea', 'select'].includes(String(element.type)))!
      const option = elements(control).find(element => element.type === 'option' && text(element) === value)
      control.props.onChange({ target: { value: option?.props.value ?? value } })
    },
    videoValue: (id: string, label: string) => {
      const item = elements(render()).find(element => element.key === id && element.props.className?.startsWith('dsh-ig-provider-row'))!
      const field = elements(item).find(element => element.type === 'label' && text(element).startsWith(label))!
      const control = elements(field).find(element => ['input', 'textarea', 'select'].includes(String(element.type)))!
      const option = elements(control).find(element => element.type === 'option' && element.props.value === control.props.value)
      return option && control.props.value !== '' ? text(option) : control.props.value
    },
    videoTypeKey: (id: string, value: string) => {
      const item = elements(render()).find(element => element.key === id && element.props.className?.startsWith('dsh-ig-provider-row'))!
      elements(item).find(element => element.props.type === 'password')!.props.onChange({ target: { value } })
    },
    videoSave: (id: string) => {
      const item = elements(render()).find(element => element.key === id && element.props.className?.startsWith('dsh-ig-provider-row'))!
      elements(item).find(element => element.type === 'form')!.props.onSubmit({ preventDefault() {} })
    },
    videoCopy: (id: string) => {
      const item = elements(render()).find(element => element.key === id && element.props.className?.startsWith('dsh-ig-provider-row'))!
      return elements(item).find(element => element.type === 'button' && text(element) === (lang === 'zh' ? '从图片配置复制凭据' : 'Copy credential from image'))!.props.onClick()
    },
    providerHeadChildren: () => elements(row()).find(element => element.props.className === 'dsh-ig-provider-head-row')!.props.children as Element[],
    addChannel: () => elements(render()).find(element => element.props['aria-label'] === (lang === 'zh' ? '新增 OpenAI 兼容渠道' : 'Add OpenAI-compatible channel'))!.props.onClick(),
    channelExists: () => channelRow() !== undefined,
    channelRowCount: () => elements(render()).filter(element => element.props.className?.includes('dsh-ig-compat-channel-row')
      && element.key !== BUILT_IN_ROW_KEY).length,
    channelText: () => text(channelRow()),
    builtInRow,
    groupRowKeys,
    channelField: (label: string, value: string) => {
      const field = findChannel(element => element.type === 'label' && text(element).startsWith(label))!
      elements(field).find(element => ['input', 'textarea', 'select'].includes(String(element.type)))!.props.onChange({ target: { value } })
    },
    saveChannel: () => findChannel(element => element.type === 'form')!.props.onSubmit({ preventDefault() {} }),
    removeChannel: () => findChannel(element => element.type === 'button' && text(element) === (lang === 'zh' ? '删除渠道' : 'Remove channel'))!.props.onClick(),
    typeURL: (value: string) => find(element => element.props.type === 'url').props.onChange({ target: { value } }),
    urlValue: () => find(element => element.props.type === 'url').props.value,
    hasPasswordInput: () => find(element => element.props.type === 'password') !== undefined,
    typeKey: (value: string) => find(element => element.props.type === 'password').props.onChange({ target: { value } }),
    keyValue: () => find(element => element.props.type === 'password').props.value,
    field: (label: string, value: string) => {
      const field = find(element => element.type === 'label' && text(element).startsWith(label))
      elements(field).find(element => ['input', 'textarea', 'select'].includes(String(element.type)))!.props.onChange({ target: { value } })
    },
    disabled: (label: string) => find(element => element.type === 'button' && text(element) === label).props.disabled,
    click: (label: string) => find(element => element.type === 'button' && text(element) === label).props.onClick(),
    save: () => find(element => element.type === 'form').props.onSubmit({ preventDefault() {} }),
  }
}

/** Create a genuinely fresh component instance, as reopening the settings page would. */
function reopenFormHarness(...args: Parameters<typeof formHarness>) {
  hooks.values = []
  hooks.cursor = 0
  hooks.scopeEffects = []
  hooks.snapshotEffects = []
  hooks.credentialEffects = []
  hooks.refs = []
  hooks.refCursor = 0
  return formHarness(...args)
}

beforeEach(() => {
  hooks.values = []; hooks.cursor = 0; hooks.scopeEffects = []
  hooks.credentialEffects = []; hooks.snapshotEffects = []
  hooks.refs = []; hooks.refCursor = 0
})
afterEach(() => { vi.unstubAllGlobals() })

describe('settings card credential actions', () => {
  it('still accepts image workflows with image inputs and keeps the video selection untouched', async () => {
    const json = '{"1":{"inputs":{"text":"{{prompt}}"}}}'
    const imageJson = '{"1":{"inputs":{"text":"{{prompt}}","image":"{{image}}"}}}'
    const videoChannels = { comfyui: { baseURL: 'http://video.example', model: 'clip', workflows: [{ name: 'clip', json }] } }
    const form = formHarness('zh', { comfyuiWorkflows: [{ name: 'first', json }], videoChannels }, 'comfyui')
    form.importWorkflow('edit.json', imageJson)
    await vi.waitFor(() => expect(form.workflowFields('name')).toHaveLength(2))
    form.click('删除')
    form.workflowFields('name')[0]!.props.onChange({ target: { value: 'edit' } })
    form.workflowFields('preset')[0]!.props.onChange({ target: { value: 'photo' } })
    form.save()
    await vi.waitFor(() => expect(form.stored()).toMatchObject({
      comfyuiActiveWorkflow: 'edit', comfyuiWorkflowJson: imageJson,
      comfyuiWorkflows: [{ name: 'edit', json: imageJson, presetPrompt: 'photo' }],
      videoChannels,
    }))
  })

  it('reuses the Token Plan key without an editable copy or clearing it on save', async () => {
    const form = formHarness('en', { provider: 'qwen-token-plan', qwenTokenPlanModel: 'qwen-image-3.5', qwenTokenPlanEndpoint: 'https://token-plan.maas.qianwenaiapi.com/api/v1' }, 'qwen-token-plan')
    form.syncScope()
    await form.probeKeys()
    expect(form.stored().qwenTokenPlanEndpoint).toBe('https://token-plan.maas.qianwenaiapi.com/api/v1')
    await vi.waitFor(() => expect(form.rowText()).toContain('QWEN_TOKEN_PLAN_API_KEY is not configured'))
    expect(form.rowText()).not.toContain('API key')
    expect(form.rowText()).toContain('Fetch models')
    expect(form.rowText()).toContain('No images will be generated')
    const model = form.settingInput('Model')
    expect(model?.props.value).toBe('qwen-image-3.5')
    model.props.onChange({ target: { value: 'qwen-image-3.0-pro' } })
    form.save()
    await vi.waitFor(() => expect(form.stored()).toMatchObject({ qwenTokenPlanModel: 'qwen-image-3.0-pro' }))
    expect(form.stored().qwenTokenPlanEndpoint).toBe('https://token-plan.maas.qianwenaiapi.com/api/v1')
    expect(form.stored().provider).toBe('qwen-token-plan')
    expect(form.stored().qwenTokenPlanModel).toBe('qwen-image-3.0-pro')
    expect(form.setKey).not.toHaveBeenCalled()
    expect(form.unsetKey).not.toHaveBeenCalled()
  })

  it('saves a configured shared Token Plan key selection without touching the credential', async () => {
    const form = formHarness('en', { provider: 'qwen-token-plan', qwenTokenPlanModel: 'qwen-image-3.5', qwenTokenPlanEndpoint: 'https://token-plan.maas.qianwenaiapi.com/api/v1' }, 'qwen-token-plan')
    form.syncScope()
    await form.probeKeys('QWEN_TOKEN_PLAN_API_KEY')
    await vi.waitFor(() => expect(form.rowText()).toContain('Uses the existing QWEN_TOKEN_PLAN_API_KEY'))
    expect(form.rowText()).not.toContain('Clear key')
    const model = form.settingInput('Model')
    model.props.onChange({ target: { value: 'qwen-image-3.0-pro' } })
    form.save()
    await vi.waitFor(() => expect(form.stored()).toMatchObject({ qwenTokenPlanModel: 'qwen-image-3.0-pro' }))
    expect(form.stored().qwenTokenPlanEndpoint).toBe('https://token-plan.maas.qianwenaiapi.com/api/v1')
    expect(form.setKey).not.toHaveBeenCalled()
    expect(form.unsetKey).not.toHaveBeenCalled()
  })

  it('shows the Token Plan key as checking rather than missing before the credential lookup settles', () => {
    const form = formHarness('en', { provider: 'qwen-token-plan', qwenTokenPlanModel: 'qwen-image-3.0-pro' }, 'qwen-token-plan')
    expect(form.rowText()).toContain('Checking…')
    expect(form.rowText()).not.toContain('QWEN_TOKEN_PLAN_API_KEY is not configured')
  })

  it('does not treat a failed Token Plan credential lookup as a missing key', async () => {
    const form = formHarness('en', { provider: 'qwen-token-plan', qwenTokenPlanModel: 'qwen-image-3.0-pro' }, 'qwen-token-plan')
    form.describeKeys.mockImplementation(async () => ({ ok: false, error: { message: 'unavailable' } }))
    form.syncScope()
    for (const setup of hooks.credentialEffects.splice(0)) setup()
    await vi.waitFor(() => {
      expect(form.rowText()).toContain('Unknown')
      expect(form.rowText()).not.toContain('QWEN_TOKEN_PLAN_API_KEY is not configured')
      expect(form.rowText()).not.toContain('Uses the existing QWEN_TOKEN_PLAN_API_KEY')
    })
  })

  it('never offers Clear key for the shared Token Plan credential', async () => {
    const form = formHarness('en', { provider: 'qwen-token-plan', qwenTokenPlanModel: 'qwen-image-3.0-pro' }, 'qwen-token-plan')
    form.syncScope()
    await form.probeKeys('QWEN_TOKEN_PLAN_API_KEY')
    expect(form.rowText()).toContain('Test connection')
    expect(form.rowText()).not.toContain('Clear key')
    expect(form.hasPasswordInput()).toBe(false)
    expect(form.unsetKey).not.toHaveBeenCalled()
  })

  it('shows grouped configured channels first and reveals local channels with All', () => {
    const form = formHarness('zh')
    expect(form.channelGroupIds()).toEqual(['native', 'compat', 'subscription'])
    form.channelFilter('全部 13')
    expect(form.channelGroupIds()).toEqual(['native', 'compat', 'subscription', 'local'])
    form.videoTab()
    expect(form.channelGroupIds()).toEqual(['native', 'compat'])
    form.channelFilter('全部 6')
    expect(form.channelGroupIds()).toEqual(['native', 'compat', 'local'])
  })

  it('uses compact default selects without coupling image and video defaults', async () => {
    const form = formHarness('zh')
    form.defaultSelect().props.onChange({ target: { value: 'openai' } })
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('provider', 'openai'))
    form.videoTab()
    form.defaultSelect().props.onChange({ target: { value: 'google' } })
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('videoSource', 'google'))
    expect(form.setSetting).not.toHaveBeenCalledWith('provider', 'google')
  })

  it('selects a named image relay and restores the former relay if switching providers fails', async () => {
    const form = formHarness('zh', { provider: 'google', openaiCompatChannels: [
      { id: 'studio', label: 'Studio', baseURL: 'https://studio.example/v1', model: 'm', keyRef: 'STUDIO' },
    ] })
    form.setSetting.mockImplementationOnce(async () => {}).mockRejectedValueOnce(new Error('switch failed'))
    form.defaultSelect().props.onChange({ target: { value: 'openai-compat:studio' } })
    await vi.waitFor(() => expect(form.cardText()).toContain('switch failed'))
    expect(form.setSetting.mock.calls).toEqual([
      ['openaiCompatActiveChannel', 'studio'], ['provider', 'openai-compat'], ['openaiCompatActiveChannel', 'default'],
    ])
  })

  it.each(['zh', 'en'])('saves and reopens the global cloud timeout in %s', async lang => {
    const form = formHarness(lang)
    const label = lang === 'zh' ? '云端生成超时（秒）' : 'Cloud generation timeout (seconds)'
    expect(form.settingInput(label).props.value).toBe(150)
    expect(form.settingInput(label).props).toMatchObject({ min: '5', max: '3600', step: '1' })
    form.settingInput(label).props.onChange({ target: { value: '240' } })
    form.settingInput(label).props.onBlur()
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('cloudTimeoutMs', 240_000))
    hooks.values = []
    expect(form.settingInput(label).props.value).toBe(240)
    expect(form.cardText()).toContain(lang === 'zh' ? '不影响订阅通道和 ComfyUI' : 'Does not affect subscription channels or ComfyUI')
  })

  it('restores the saved cloud timeout when the host rejects the write', async () => {
    const form = formHarness('zh', { cloudTimeoutMs: 240_000 })
    const label = '云端生成超时（秒）'
    form.setSetting.mockRejectedValueOnce(new Error('timeout-write-rejected'))
    form.settingInput(label).props.onChange({ target: { value: '300' } })
    form.settingInput(label).props.onBlur()
    await vi.waitFor(() => expect(form.cardText()).toContain('timeout-write-rejected'))
    expect(form.settingInput(label).props.value).toBe(240)
  })

  it.each(['', '4', '3601', '5.5'].flatMap(value =>
    [undefined, 240_000].map(cloudTimeoutMs => ({ value, cloudTimeoutMs })),
  ))('restores the saved cloud timeout on blur for invalid input "$value" ($cloudTimeoutMs)', ({ value, cloudTimeoutMs }) => {
    const form = formHarness('zh', { cloudTimeoutMs })
    const label = '云端生成超时（秒）'
    form.settingInput(label).props.onChange({ target: { value } })
    form.settingInput(label).props.onBlur()
    expect(form.settingInput(label).props.value).toBe((cloudTimeoutMs ?? 150_000) / 1000)
    expect(form.setSetting).not.toHaveBeenCalled()
  })

  it('autosaves ordinary parameters only and leaves secrets and endpoint changes pending', async () => {
    const form = formHarness('zh', { openaiCompatBaseURL: 'https://relay.example/v1', openaiCompatModel: 'm' })
    await form.probeKeys('DSH_IMAGE_GEN_OPENAI_COMPAT_KEY')
    form.field('图生图模型', 'edit-model')
    expect(form.runAutosave()).toBeTypeOf('function')
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('openaiCompatEditModel', 'edit-model'))
    expect(form.setSetting).toHaveBeenCalledTimes(1)
    form.typeKey('pending-key')
    expect(form.runAutosave()).toBeUndefined()
    form.typeKey('')
    form.typeURL('https://other.example/v1')
    expect(form.runAutosave()).toBeUndefined()
    expect(form.setKey).not.toHaveBeenCalled()
  })

  it('keeps a failed autosave editable without repeatedly sending the rejected draft', async () => {
    const form = formHarness()
    await form.probeKeys('DSH_IMAGE_GEN_OPENAI_COMPAT_KEY')
    form.setSetting.mockRejectedValueOnce(new Error('save rejected'))
    form.field('图生图模型', 'draft')
    form.runAutosave()
    await vi.waitFor(() => expect(form.rowText()).toContain('save rejected'))
    expect(form.runAutosave()).toBeUndefined()
    expect(form.settingInput('图生图模型').props.value).toBe('draft')
    expect(form.setSetting).toHaveBeenCalledTimes(1)
    expect(form.disabled('保存')).toBe(false)
    form.field('图生图模型', 'retry')
    form.runAutosave()
    await vi.waitFor(() => expect(form.stored().openaiCompatEditModel).toBe('retry'))
  })

  it('undoes the AI default model together with its selectable and excluded lists after autosave', async () => {
    const initial = { openaiCompatBaseURL: 'https://relay.example/v1', openaiCompatModel: 'old',
      openaiCompatModels: ['old', 'keep'], openaiCompatExcludedModels: ['new'] }
    const form = formHarness('zh', initial)
    form.syncScope()
    await form.probeKeys('DSH_IMAGE_GEN_OPENAI_COMPAT_KEY')
    form.applyAiModel('new')
    form.runAutosave()
    await vi.waitFor(() => expect(form.stored()).toMatchObject({
      openaiCompatModel: 'new', openaiCompatModels: ['new', 'old', 'keep'], openaiCompatExcludedModels: [],
    }))
    form.syncScope()
    expect(form.cardText()).toContain('撤销')
    form.undoAi()
    form.runAutosave()
    await vi.waitFor(() => expect(form.stored()).toMatchObject(initial))
    expect(form.setKey).not.toHaveBeenCalled()
  })

  it('keeps unsaved provider drafts when a proxy-only snapshot lands', () => {
    const form = formHarness('zh', { openaiCompatBaseURL: 'https://relay.example/v1', openaiCompatModel: 'generation-model' })
    form.syncScope() // mount-time sync seeds the last persisted derivation
    // Two in-progress edits in the same row, neither saved yet.
    form.typeURL('https://draft.example/v1')
    form.field('图生图模型', 'draft-edit-model')
    // A host push that only carries proxy settings must not reset either draft.
    form.hostSet('providerProxies', { 'openai-compat': { mode: 'direct' } })
    form.syncScope()
    expect(form.urlValue()).toBe('https://draft.example/v1')
    expect(form.settingInput('图生图模型').props.value).toBe('draft-edit-model')
    // A field without a draft keeps tracking its persisted value.
    form.hostSet('openaiCompatModel', 'host-generation-model')
    form.syncScope()
    expect(form.settingInput('默认模型').props.value).toBe('host-generation-model')
    expect(form.urlValue()).toBe('https://draft.example/v1')
  })

  it('shows the first compatible model before blur so Save stays in place during a click', () => {
    const form = formHarness()
    form.field('默认模型', 'first-model')
    const before = form.selectedModelOptions()
    expect(before).toHaveLength(1)
    form.settingInput('默认模型').props.onBlur()
    expect(form.selectedModelOptions()).toEqual(before)
  })

  it('adopts host model-list updates after an unchanged blur rebuilds the models array', async () => {
    const form = formHarness('zh', { openaiCompatBaseURL: 'https://relay.example/v1', openaiCompatModel: 'generation-model' })
    form.syncScope()
    // Blurring the untouched default-model input rebuilds the models array with equal contents.
    form.settingInput('默认模型').props.onBlur()
    // A host-side list update must still reach the row and survive a save.
    form.hostSet('openaiCompatModels', ['host-a', 'host-b'])
    form.syncScope()
    form.save()
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('openaiCompatModels', expect.arrayContaining(['host-a', 'host-b'])))
  })

  it.each(['zh', 'en'])('saves, reopens and clears the separate edit model with the SiliconFlow format in %s', async lang => {
    const form = formHarness(lang, { openaiCompatBaseURL: 'https://relay.example/v1', openaiCompatModel: 'generation-model' })
    const modelLabel = lang === 'zh' ? '图生图模型' : 'Editing model'
    const formatLabel = lang === 'zh' ? '图生图请求形态' : 'Edit request format'
    form.field(modelLabel, ' Qwen/Qwen-Image-Edit ')
    form.field(formatLabel, 'siliconflowJson')
    form.save()
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('openaiCompatEditFormat', 'siliconflowJson'))
    expect(form.setSetting).toHaveBeenCalledWith('openaiCompatEditModel', 'Qwen/Qwen-Image-Edit')
    expect(form.setSetting).toHaveBeenCalledWith('openaiCompatModel', 'generation-model')
    hooks.values = []
    form.expand()
    expect(form.rowText()).toContain(lang === 'zh' ? '编辑尺寸由参考图决定' : 'Edit dimensions follow the reference')
    form.field(modelLabel, '')
    form.save()
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('openaiCompatEditModel', ''))
  })

  it('automatically recognizes the official SiliconFlow endpoint while keeping reference instructions visible', () => {
    const form = formHarness('zh', { openaiCompatBaseURL: 'https://api.siliconflow.cn/v1', openaiCompatModel: 'Qwen/Qwen-Image', openaiCompatEditModel: 'Qwen/Qwen-Image-Edit-2509' })
    expect(form.rowText()).toContain('自动：官方接口 JSON 格式')
    expect(form.rowText()).toContain('Edit-2509 最多三张')
    expect(form.rowText()).toContain('附加 JSON 字段')
  })

  it.each(['拉取模型', '测试连接'])('requires saving a changed Google protocol before %s', action => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const form = formHarness('zh', {}, 'google')
    form.field('请求协议', 'native')
    form.click(action)
    expect(form.rowText()).toContain('请求协议尚未保存')
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each(['zh', 'en'])('saves and reopens the Google native protocol setting in %s', async lang => {
    const form = formHarness(lang, {}, 'google')
    form.field(lang === 'zh' ? '请求协议' : 'Request protocol', 'native')
    form.typeURL('https://relay.example/v1beta')
    form.save()
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('googleNative', true))
    expect(form.setSetting).toHaveBeenCalledWith('googleEndpoint', 'https://relay.example/v1beta')
    hooks.values = []
    form.expand()
    expect(form.rowText()).toContain('https://example.com/v1beta')
    form.field(lang === 'zh' ? '请求协议' : 'Request protocol', 'interactions')
    form.save()
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('googleNative', false))
  })

  it.each([
    { openaiCompatBaseURL: 'https://token.sensenova.cn/v1', openaiCompatModel: 'sensenova-u1.5-lite' },
    { openaiCompatBaseURL: 'https://workspace-123.cn-beijing.maas.aliyuncs.com/compatible-mode/v1', openaiCompatModel: 'qwen-image-3.0' },
  ])('exposes JSON edit fields for a recognized official endpoint without a manual format switch', async config => {
    const form = formHarness('zh', config)
    expect(form.rowText()).toContain('自动：官方接口 JSON 格式')
    form.field('附加 JSON 字段', '{"watermark":false,"prompt_extend":false}')
    form.save()
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('openaiCompatEditExtra', { watermark: false, prompt_extend: false }))
  })
  it('saves independent resolution, quality and generation JSON fields', async () => {
    const form = formHarness()
    form.field('自定义分辨率表', '{"16:9":{"2K":"2048x1152"}}')
    form.field('默认生成质量', ' high ')
    form.field('可选生成质量', 'low, high, high')
    form.field('文生图附加字段', '{"watermark":false,"prompt_extend":false}')
    form.save()
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('openaiCompatExtraBody', { watermark: false, prompt_extend: false }))
    expect(form.setSetting).toHaveBeenCalledWith('openaiCompatSizes', { '16:9': { '2K': '2048x1152' } })
    expect(form.setSetting).toHaveBeenCalledWith('openaiCompatQuality', 'high')
    expect(form.setSetting).toHaveBeenCalledWith('openaiCompatQualityOptions', ['low', 'high'])
  })
  it.each(['[]', '{broken'])('rejects invalid generation JSON %s before any settings or key write', async invalid => {
    const form = formHarness()
    form.typeKey('test-draft')
    form.field('文生图附加字段', invalid)
    form.save()
    await vi.waitFor(() => expect(form.rowText()).toContain('合法的 JSON 对象'))
    expect(form.setSetting).not.toHaveBeenCalled()
    expect(form.setKey).not.toHaveBeenCalled()
  })
  it('rejects unsupported official sizes before saving any field', async () => {
    const form = formHarness('zh', { openaiModel: 'gpt-image-2' }, 'openai')
    form.field('自定义分辨率表', '{"1:1":{"4K":"4096x4096"}}')
    form.save()
    await vi.waitFor(() => expect(form.rowText()).toContain('尺寸'))
    expect(form.setSetting).not.toHaveBeenCalled()
  })
  it.each(['拉取模型', '测试连接'])('uses the typed key for %s without storing the draft', async action => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => ({ ok: true, json: async (): Promise<Record<string, unknown>> => ({ ok: false, reason: 'missing-key' }) }))
    vi.stubGlobal('fetch', fetch)
    const form = formHarness()
    form.typeKey('  sk-draft  ')
    form.click(action)
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
    expect(JSON.parse(String(fetch.mock.calls[0]![1].body)).draft).toEqual({ key: 'sk-draft', address: 'https://relay.example/v1' })
    expect(form.setKey).not.toHaveBeenCalled()
    expect(form.keyValue()).toBe('  sk-draft  ')
  })

  it('probes a replacement key without replacing the saved credential', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ ok: true }))
    vi.stubGlobal('fetch', fetch)
    const form = formHarness('en')
    form.typeKey('sk-old')
    form.save()
    await vi.waitFor(() => expect(form.keyValue()).toBe(''))
    form.typeKey('sk-replacement')
    form.click('Test connection')
    expect(JSON.parse(fetch.mock.calls[0]![1].body).draft.key).toBe('sk-replacement')
    expect(form.setKey).toHaveBeenCalledTimes(1)
  })

  it.each(['拉取模型', '测试连接'])('explains an unreachable DSH route for %s with a saved relay key', async action => {
    const request = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', request)
    const form = formHarness('zh', { openaiCompatBaseURL: 'http://relay.example:3425' })
    await form.probeKeys('DSH_IMAGE_GEN_OPENAI_COMPAT_KEY')
    form.click(action)
    await vi.waitFor(() => expect(form.rowText()).toContain('无法连接到 DSH'))
    expect(request).toHaveBeenCalledWith('/plugins/dsh-image-gen/test', expect.anything())
    expect(form.rowText()).not.toContain('Failed to fetch')
    expect(form.rowText()).toContain('Key 已配置')
    expect(form.setKey).not.toHaveBeenCalled()
  })

  it('distinguishes relay transport failures from a disconnected settings page', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ok: false, reason: 'error', message: 'fetch failed' })))
    const form = formHarness()
    form.click('拉取模型')
    await vi.waitFor(() => expect(form.rowText()).toContain('DSH 无法连接到服务商'))
    expect(form.rowText()).not.toContain('无法连接到 DSH')
  })

  it('can retry after DSH reconnects and save a namespaced default without re-entering the key', async () => {
    const models = ['opendesign/seedream-5.5', 'opendesign/seedream-5.0', 'opendesign/nano-banana-3']
    vi.stubGlobal('fetch', vi.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(Response.json({ ok: true, models, otherModels: ['opendesign/chat'] })))
    const form = formHarness('zh', { openaiCompatBaseURL: 'http://relay.example:3425', openaiCompatModel: '' })
    await form.probeKeys('DSH_IMAGE_GEN_OPENAI_COMPAT_KEY')
    form.click('拉取模型')
    await vi.waitFor(() => expect(form.rowText()).toContain('无法连接到 DSH'))
    form.click('拉取模型')
    await vi.waitFor(() => expect(form.selectedModelOptions().map(option => option.value)).toEqual(models))
    expect(form.rowText()).not.toContain('无法连接到 DSH')
    form.chooseSelectedModel('opendesign/nano-banana-3')
    form.save()
    await vi.waitFor(() => expect(form.rowText()).toContain('已保存'))
    expect(form.stored().openaiCompatModel).toBe('opendesign/nano-banana-3')
    expect(form.stored().openaiCompatModels).toEqual(expect.arrayContaining(models))
    expect(form.setKey).not.toHaveBeenCalled()
  })

  it('clears old model and connection errors after saving, then allows model fetching', async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => ({ ok: true, json: async (): Promise<Record<string, unknown>> => ({ ok: false, reason: 'missing-key' }) }))
    vi.stubGlobal('fetch', fetch)
    const form = formHarness()
    form.click('拉取模型')
    await vi.waitFor(() => expect(form.rowText()).toContain('Key 未配置'))
    form.click('测试连接')
    await vi.waitFor(() => expect(form.rowText().match(/Key 未配置/g)).toHaveLength(2))
    form.typeKey('  sk-saved  ')
    form.save()
    await vi.waitFor(() => expect(form.rowText()).toContain('已保存'))
    expect(form.setKey).toHaveBeenCalledWith('DSH_IMAGE_GEN_OPENAI_COMPAT_KEY', 'sk-saved')
    expect(form.keyValue()).toBe('')
    expect(form.rowText()).not.toContain('Key 未配置')
    fetch.mockResolvedValue({ ok: true, json: async () => ({ ok: true, models: ['gpt-image-1'] }) })
    form.click('拉取模型')
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(3))
    expect(JSON.parse(fetch.mock.calls[2]![1].body as string)).toEqual({ provider: 'openai-compat', channel: 'default', action: 'models' })
  })

  it('probes and lists models for the primary image row even when chat uses the second relay', async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ ok: true, models: ['image-a'] }))
    vi.stubGlobal('fetch', fetch)
    const form = formHarness('zh', {
      openaiCompatBaseURL: 'https://primary.example/v1', openaiCompatActiveChannel: 'other',
      openaiCompatChannels: [{ id: 'other', keyRef: 'DSH_IMAGE_GEN_OPENAI_COMPAT_KEY_OTHER', label: 'Other', baseURL: 'https://other.example/v1', model: 'other' }],
    })
    form.click('测试连接')
    await vi.waitFor(() => expect(form.rowText()).toContain('连接成功'))
    form.click('拉取模型')
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
    expect(fetch.mock.calls.map(([, init]) => JSON.parse(String(init.body)))).toEqual([
      { provider: 'openai-compat', channel: 'default' },
      { provider: 'openai-compat', channel: 'default', action: 'models' },
    ])
  })

  it('adds fetched official models to the selectable list and switches the default only from there', async () => {
    const fetch = vi.fn(async () => ({ ok: true, json: async () => ({
      ok: true,
      models: ['gpt-image-2.6-flare', 'gpt-image-2.6-sunburst', 'gpt-image-2.5-flare'],
    }) }))
    vi.stubGlobal('fetch', fetch)
    const form = formHarness('zh', { openaiModel: 'gpt-image-2.6-flare' }, 'openai')

    expect(form.settingInput('模型').props.value).toBe('gpt-image-2.6-flare')
    form.click('拉取模型')
    await vi.waitFor(() => expect(form.fetchedModelOptions().map(option => option.value)).toEqual([
      'gpt-image-2.6-flare', 'gpt-image-2.6-sunburst', 'gpt-image-2.5-flare',
    ]))
    expect(form.settingInput('模型').props.value).toBe('gpt-image-2.6-flare')

    expect(form.selectedModelOptions().map(option => option.value)).toEqual([
      'gpt-image-2.6-flare', 'gpt-image-2.6-sunburst', 'gpt-image-2.5-flare',
    ])
    form.chooseFetchedModel('gpt-image-2.6-sunburst')
    expect(form.settingInput('模型').props.value).toBe('gpt-image-2.6-flare')
    form.chooseSelectedModel('gpt-image-2.6-sunburst')
    expect(form.settingInput('模型').props.value).toBe('gpt-image-2.6-sunburst')
  })

  it('persists all fetched official models together with the default model', async () => {
    const fetch = vi.fn(async () => ({ ok: true, json: async () => ({
      ok: true,
      models: ['gpt-image-2.6-flare', 'gpt-image-2.6-sunburst'],
    }) }))
    vi.stubGlobal('fetch', fetch)
    const form = formHarness('zh', { openaiModel: 'gpt-image-2.6-flare' }, 'openai')
    form.click('拉取模型')
    await vi.waitFor(() => expect(form.fetchedModelOptions()).toHaveLength(2))
    form.chooseSelectedModel('gpt-image-2.6-sunburst')
    form.save()
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('imageModels', { openai: ['gpt-image-2.6-flare', 'gpt-image-2.6-sunburst'] }))
    expect(form.settingInput('模型').props.value).toBe('gpt-image-2.6-sunburst')
  })

  it('lets Google keep multiple discovered image models for the workbench', async () => {
    const fetch = vi.fn(async () => ({ ok: true, json: async () => ({
      ok: true,
      models: ['gemini-3.1-flash-image', 'gemini-3-pro-image', 'gemini-2.5-flash-image'],
    }) }))
    vi.stubGlobal('fetch', fetch)
    const form = formHarness('zh', { googleModel: 'gemini-3.1-flash-image' }, 'google')
    form.click('拉取模型')
    await vi.waitFor(() => expect(form.fetchedModelOptions()).toHaveLength(3))
    expect(form.fetchedModelOptions().find(option => option.value === 'gemini-3.1-flash-image')?.checked).toBe(true)
    form.chooseSelectedModel('gemini-3-pro-image')
    form.save()
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('imageModels', {
      google: ['gemini-3.1-flash-image', 'gemini-3-pro-image', 'gemini-2.5-flash-image'],
    }))
  })

  it('keeps OpenAI-compatible relay models multi-selectable', async () => {
    const fetch = vi.fn(async () => ({ ok: true, json: async () => ({
      ok: true,
      models: ['relay-image-a', 'relay-image-b', 'relay-image-c'],
    }) }))
    vi.stubGlobal('fetch', fetch)
    const form = formHarness('zh', {
      openaiCompatBaseURL: 'https://relay.example/v1',
      openaiCompatModel: 'relay-image-a',
    })
    form.click('拉取模型')
    await vi.waitFor(() => expect(form.fetchedModelOptions()).toHaveLength(3))
    form.chooseSelectedModel('relay-image-b')
    form.save()
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('openaiCompatModels', [
      'relay-image-a', 'relay-image-b', 'relay-image-c',
    ]))
  })

  it('adds an unrecognized relay model to the selectable list without making it the default', async () => {
    const fetch = vi.fn(async () => ({ ok: true, json: async () => ({
      ok: true, models: ['image-a'], otherModels: ['krea-3', 'unrecognized-x'],
    }) }))
    vi.stubGlobal('fetch', fetch)
    const form = formHarness('zh', {
      openaiCompatBaseURL: 'https://relay.example/v1',
      openaiCompatModel: 'image-a',
    })
    form.click('拉取模型')
    await vi.waitFor(() => expect(form.fetchedModelOptions()).toHaveLength(3))
    expect(form.rowText()).toContain('找到 1 个生图模型，另有 2 个未识别模型')
    expect(form.selectedModelOptions().map(option => option.value)).toEqual(['image-a'])
    expect(form.settingInput('默认模型').props.value).toBe('image-a')

    form.chooseFetchedModel('krea-3')
    expect(form.selectedModelOptions().map(option => option.value)).toEqual(['image-a', 'krea-3'])
    expect(form.settingInput('默认模型').props.value).toBe('image-a')
    expect(form.fetchedModelOptions().find(option => option.value === 'krea-3')?.checked).toBe(true)

    form.chooseSelectedModel('krea-3')
    expect(form.settingInput('默认模型').props.value).toBe('krea-3')
    form.save()
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('openaiCompatModels', ['image-a', 'krea-3']))
  })

  it('removes a model from the selectable list and does not auto-add it again after reopening settings', async () => {
    const fetch = vi.fn(async () => ({ ok: true, json: async () => ({
      ok: true, models: ['relay-image-a', 'relay-image-b'],
    }) }))
    vi.stubGlobal('fetch', fetch)
    const form = formHarness('zh', {
      openaiCompatBaseURL: 'https://relay.example/v1',
      openaiCompatModel: 'relay-image-a',
    })
    form.click('拉取模型')
    await vi.waitFor(() => expect(form.selectedModelOptions()).toHaveLength(2))

    form.removeSelectedModel('relay-image-b')
    expect(form.selectedModelOptions().map(option => option.value)).toEqual(['relay-image-a'])
    expect(form.fetchedModelOptions().find(option => option.value === 'relay-image-b')?.checked).toBe(false)
    form.save()
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('openaiCompatExcludedModels', ['relay-image-b']))
    expect(form.setSetting).toHaveBeenCalledWith('openaiCompatModels', ['relay-image-a'])
    await vi.waitFor(() => expect(form.rowText()).toContain('已保存'))

    const reopened = reopenFormHarness('zh', form.stored())
    expect(reopened.selectedModelOptions().map(option => option.value)).toEqual(['relay-image-a'])
    reopened.click('拉取模型')
    await vi.waitFor(() => expect(reopened.fetchedModelOptions()).toHaveLength(2))
    expect(reopened.selectedModelOptions().map(option => option.value)).toEqual(['relay-image-a'])
    expect(reopened.fetchedModelOptions().find(option => option.value === 'relay-image-b')?.checked).toBe(false)
  })

  it('keeps a stale default excluded across an endpoint round trip', async () => {
    const form = formHarness('zh', {
      openaiCompatBaseURL: 'https://relay.example/v1',
      openaiCompatModel: 'old',
      openaiCompatModels: ['other'],
      openaiCompatExcludedModels: ['old'],
    })
    expect(form.settingInput('默认模型').props.value).toBe('other')
    form.typeURL('https://another.example/v1')
    form.typeURL('https://relay.example/v1')
    form.save()
    await vi.waitFor(() => expect(form.rowText()).toContain('已保存'))
    expect(form.stored()).toMatchObject({ openaiCompatModel: 'other', openaiCompatModels: ['other'], openaiCompatExcludedModels: ['old'] })
  })

  it.each(['openaiCompatExcludedModels', 'openaiCompatModel'])('rolls back model changes when %s is rejected', async rejected => {
    const initial = { openaiCompatModel: 'a', openaiCompatModels: ['a', 'b'], openaiCompatExcludedModels: ['c'] }
    const form = formHarness('zh', { ...initial, openaiCompatBaseURL: 'https://relay.example/v1' })
    form.setSetting.mockImplementation(async (field, value) => {
      if (field === rejected) throw new Error('test rejection')
      form.hostSet(field, value)
    })
    form.removeSelectedModel('a')
    form.save()
    await vi.waitFor(() => expect(form.rowText()).toContain('test rejection'))
    expect(form.stored()).toMatchObject(initial)
  })

  it('advances and then clears the default when the current default model is removed', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({
      ok: true, models: ['relay-image-a', 'relay-image-b'],
    }) })))
    const form = formHarness('zh', {
      openaiCompatBaseURL: 'https://relay.example/v1',
      openaiCompatModel: 'relay-image-a',
    })
    form.click('拉取模型')
    await vi.waitFor(() => expect(form.selectedModelOptions()).toHaveLength(2))

    form.removeSelectedModel('relay-image-a')
    expect(form.settingInput('默认模型').props.value).toBe('relay-image-b')
    expect(form.selectedModelOptions().map(option => option.value)).toEqual(['relay-image-b'])

    form.removeSelectedModel('relay-image-b')
    expect(form.settingInput('默认模型').props.value).toBe('')
    expect(form.selectedModelOptions()).toEqual([])
  })

  it('allows saving after removing the last official model and preserves the empty default after reopen', async () => {
    const form = formHarness('zh', {
      openaiModel: DEFAULT_OPENAI_MODEL,
      imageModels: { openai: [DEFAULT_OPENAI_MODEL] },
    }, 'openai')
    form.removeSelectedModel(DEFAULT_OPENAI_MODEL)
    expect(form.settingInput('模型').props.value).toBe('')
    expect(form.settingInput('模型').props.required).toBe(false)
    expect(form.selectedModelOptions()).toEqual([])
    form.save()
    await vi.waitFor(() => expect(form.rowText()).toContain('已保存'))
    expect(form.setSetting).toHaveBeenCalledWith('openaiModel', '')
    expect(form.setSetting).toHaveBeenCalledWith('imageModelsExcluded', {
      openai: [DEFAULT_OPENAI_MODEL],
    })

    const reopened = reopenFormHarness('zh', form.stored(), 'openai')
    expect(reopened.settingInput('模型').props.value).toBe('')
    expect(reopened.settingInput('模型').props.required).toBe(false)
    expect(reopened.selectedModelOptions()).toEqual([])
  })

  it('keeps persisted official exclusions when fetching models again', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({
      ok: true, models: ['gpt-image-2.6-flare', 'gpt-image-2.6-sunburst'],
    }) })))
    const form = formHarness('zh', {
      openaiModel: 'gpt-image-2.6-flare',
      imageModelsExcluded: { openai: ['gpt-image-2.6-sunburst'] },
    }, 'openai')
    form.click('拉取模型')
    await vi.waitFor(() => expect(form.fetchedModelOptions()).toHaveLength(2))
    expect(form.selectedModelOptions().map(option => option.value)).toEqual(['gpt-image-2.6-flare'])
    expect(form.fetchedModelOptions().find(option => option.value === 'gpt-image-2.6-sunburst')?.checked).toBe(false)
  })

  it.each(['拉取模型', '测试连接'])('disables saving until the outstanding %s request finishes', async action => {
    let finish!: (response: Response) => void
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(resolve => { finish = resolve })))
    const form = formHarness()
    form.click(action)
    expect(form.disabled('保存')).toBe(true)
    finish(new Response(JSON.stringify({ ok: false, reason: 'missing-key' })))
    await vi.waitFor(() => expect(form.disabled('保存')).toBe(false))
  })

  it('disables model fetching and probing while the key is being saved', async () => {
    const form = formHarness()
    let finish!: () => void
    form.setSetting.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve }))
    form.typeKey('sk-draft')
    form.save()
    expect(form.disabled('拉取模型')).toBe(true)
    expect(form.disabled('测试连接')).toBe(true)
    finish()
    await vi.waitFor(() => expect(form.disabled('测试连接')).toBe(false))
    expect(form.disabled('拉取模型')).toBe(false)
  })

  it('preserves a failed key draft but clears the model error for the previous key', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ ok: false, reason: 'missing-key' }) })))
    const form = formHarness()
    form.click('拉取模型')
    await vi.waitFor(() => expect(form.rowText()).toContain('Key 未配置'))
    form.typeKey('sk-draft')
    form.setSetting.mockRejectedValueOnce(new Error('Settings unavailable'))
    form.save()
    await vi.waitFor(() => expect(form.rowText()).toContain('Settings unavailable'))
    expect(form.rowText()).not.toContain('Key 未配置')
    expect(form.keyValue()).toBe('sk-draft')
    expect(form.setKey).not.toHaveBeenCalled()
  })
})

describe('settings card compat channels', () => {
  it('does not restore a host-deleted channel while saving another draft', async () => {
    const form = formHarness('zh', {
      openaiCompatChannels: [{ id: 'gone', label: 'Old', baseURL: 'https://old.example/v1', keyRef: 'OLD', model: 'old' }],
    })
    form.syncScope()
    form.hostSet('openaiCompatChannels', [])
    form.syncScope()
    form.addChannel()
    form.channelField('接口地址', 'https://new.example/v1')
    form.saveChannel()
    await vi.waitFor(() => expect(form.stored().openaiCompatChannels).toEqual([expect.objectContaining({ baseURL: 'https://new.example/v1' })]))
  })

  it('places the add button after the default channel disclosure', () => {
    const form = formHarness()
    const children = form.providerHeadChildren()
    expect(children[0]!.props.className).toBe('dsh-ig-provider-head')
    expect(children[1]!.props['aria-label']).toBe('新增 OpenAI 兼容渠道')
  })

  it('removes an unsaved draft immediately without writing settings', async () => {
    vi.stubGlobal('window', { confirm: vi.fn(() => true) })
    const form = formHarness()
    form.addChannel()
    expect(form.channelExists()).toBe(true)
    form.removeChannel()
    await vi.waitFor(() => expect(form.channelExists()).toBe(false))
    expect(form.setSetting).not.toHaveBeenCalled()
  })

  it('keeps a newly added channel visible when the configured filter is active', () => {
    const form = formHarness()
    expect(form.activeChannelFilter()).toBe('已配置')
    form.addChannel()
    expect(form.activeChannelFilter()).toMatch(/^全部 /)
    expect(form.channelExists()).toBe(true)
  })

  it('saves a newly added channel with its own endpoint and model', async () => {
    const form = formHarness()
    form.addChannel()
    form.channelField('接口地址', 'https://relay-b.example/v1')
    form.channelField('默认模型', 'relay-b-model')
    form.saveChannel()
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('openaiCompatChannels', [
      expect.objectContaining({ label: 'OpenAI 兼容 2', baseURL: 'https://relay-b.example/v1', model: 'relay-b-model', models: ['relay-b-model'] }),
    ]))
    expect(form.channelExists()).toBe(true)
  })

  it('removes a persisted channel after the accepted write and resets its active selection', async () => {
    vi.stubGlobal('window', { confirm: vi.fn(() => true) })
    const form = formHarness('zh', {
      openaiCompatActiveChannel: 'relay-b',
      openaiCompatChannels: [{ id: 'relay-b', label: 'Relay B', keyRef: 'DSH_IMAGE_GEN_OPENAI_COMPAT_KEY_RELAY_B', baseURL: 'https://relay-b.example/v1', model: 'relay-b-model' }],
    })
    expect(form.channelExists()).toBe(true)
    form.removeChannel()
    await vi.waitFor(() => expect(form.channelExists()).toBe(false))
    expect(form.setSetting).toHaveBeenCalledWith('openaiCompatChannels', [])
    expect(form.setSetting).toHaveBeenCalledWith('openaiCompatActiveChannel', 'default')
  })

  it('lists the built-in ModelGo channel after OpenAI with its preset endpoint and model', () => {
    const form = formHarness('zh')
    expect(form.groupRowKeys('native')).toEqual(['google', 'openai', BUILT_IN_ROW_KEY, 'seedream', 'dashscope', 'qwen-token-plan', 'xai', 'zhipu'])
    expect(form.groupRowKeys('compat')).toEqual(['openai-compat'])
    const rowText = text(form.builtInRow())
    expect(rowText).toContain('ModelGo')
    expect(rowText).toContain('gpt-image-2.6-flare')
    expect(rowText).toContain('api.modelgo.ai/v1')
    elements(form.builtInRow()).find(element => element.props.className === 'dsh-ig-provider-head')!.props.onClick()
    expect(elements(form.builtInRow()).find(element => element.props.type === 'url')!.props.value).toBe('https://api.modelgo.ai/v1')
    expect(elements(form.builtInRow()).some(element => element.type === 'button' && text(element) === '删除渠道')).toBe(false)
  })

  it('shows the sponsor line with its link only on the built-in ModelGo channel', () => {
    const form = formHarness('zh')
    elements(form.builtInRow()).find(element => element.props.className === 'dsh-ig-provider-head')!.props.onClick()
    const rowText = text(form.builtInRow())
    expect(rowText).toContain('🌟 赞助商')
    expect(rowText).toContain('享 5 折 DeepSeek V4.1 Flash 1214最新版')
    const link = elements(form.builtInRow()).find(element => element.type === 'a' && element.props.className === 'dsh-ig-link')!
    expect(link.props.href).toBe('https://modelgo.ai/?utm_source=dsh-image-gen&utm_medium=sponsorship&utm_content=provider&campaign_id=dsh-image-gen&ad_group_id=provider')
    expect(text(link)).toBe('去官方获取 Key ↗')
    form.addChannel()
    expect(form.channelText()).not.toContain('赞助商')
  })

  it('shows the English sponsor line in an English host', () => {
    const form = formHarness('en')
    elements(form.builtInRow()).find(element => element.props.className === 'dsh-ig-provider-head')!.props.onClick()
    const rowText = text(form.builtInRow())
    expect(rowText).toContain('🌟 Sponsor')
    expect(rowText).toContain('50% off DeepSeek V4.1 Flash (latest 1214 build)')
  })

  it('persists the built-in ModelGo channel only when its own row is saved', async () => {
    const form = formHarness('zh')
    elements(form.builtInRow()).find(element => element.props.className === 'dsh-ig-provider-head')!.props.onClick()
    elements(form.builtInRow()).find(element => element.type === 'form')!.props.onSubmit({ preventDefault() {} })
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('openaiCompatChannels', [
      expect.objectContaining({ id: 'modelgo', label: 'ModelGo', baseURL: 'https://api.modelgo.ai/v1', model: 'gpt-image-2.6-flare' }),
    ]))
  })

  it.each(['拉取模型', '测试连接'])('asks to save the built-in ModelGo channel before %s reaches the host', async action => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const form = formHarness('zh')
    elements(form.builtInRow()).find(element => element.props.className === 'dsh-ig-provider-head')!.props.onClick()
    elements(form.builtInRow()).find(element => element.type === 'button' && text(element) === action)!.props.onClick()
    await vi.waitFor(() => expect(text(form.builtInRow())).toContain('请先填写 API Key'))
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('settings card host state', () => {
  it('reads a form that became ready between render and subscription instead of staying disabled', () => {
    const state = { writable: true, status: 'loading' as 'loading' | 'ready', mode: 'host' as const }
    const form = formHarness('en', {}, 'openai-compat', state)
    expect(form.disabled('Save')).toBe(true)
    state.status = 'ready'
    form.syncScope()
    expect(form.disabled('Save')).toBe(false)
    expect(form.cardText()).not.toContain('Settings are loading')
  })
  it('explains remote memory mode instead of telling users to edit a profile file', () => {
    const form = formHarness('zh', {}, 'openai-compat', { writable: false, status: 'unavailable', mode: 'memory' })
    expect(form.cardText()).toContain('当前连接不支持保存到宿主')
    expect(form.cardText()).not.toContain('设置由配置文件提供')
    expect(form.disabled('保存')).toBe(true)
  })

  it('blocks writes while the real host form is loading even when writable is true', async () => {
    const form = formHarness('en', {}, 'openai-compat', { writable: true, status: 'loading', mode: 'host' })
    expect(form.cardText()).toContain('Settings are loading')
    expect(form.disabled('Save')).toBe(true)
    form.save()
    await vi.waitFor(() => expect(form.rowText()).toContain('Settings are loading'))
    expect(form.setSetting).not.toHaveBeenCalled()
    expect(form.setKey).not.toHaveBeenCalled()
  })

  it('explains an unavailable namespace and refuses writes without claiming success', async () => {
    const form = formHarness('zh', {}, 'openai-compat', { writable: true, status: 'unavailable', mode: 'host' })
    expect(form.cardText()).toContain('宿主尚未提供图像生成设置')
    expect(form.disabled('保存')).toBe(true)
    form.save()
    await vi.waitFor(() => expect(form.rowText()).toContain('宿主尚未提供图像生成设置'))
    expect(form.setSetting).not.toHaveBeenCalled()
  })

  it('keeps an actual read-only document distinct from unavailable services', () => {
    const form = formHarness('zh', {}, 'openai-compat', { writable: false, status: 'ready', mode: 'host' })
    expect(form.cardText()).toContain('设置由配置文件提供')
    expect(form.cardText()).not.toContain('宿主尚未提供图像生成设置')
    expect(form.disabled('保存')).toBe(true)
  })
})

describe('settings card endpoint actions', () => {
  it('requires a fresh API key when a configured relay endpoint changes', async () => {
    const form = formHarness('zh', {
      openaiCompatBaseURL: 'https://relay.example/v1',
      openaiCompatModel: 'relay-image',
    })
    await form.probeKeys('DSH_IMAGE_GEN_OPENAI_COMPAT_KEY')
    form.typeURL('https://replacement.example/v1')
    form.save()
    await vi.waitFor(() => expect(form.rowText()).toContain('接口地址已变化，请重新填写 API Key 后再保存'))
    expect(form.setSetting).not.toHaveBeenCalled()
    expect(form.unsetKey).not.toHaveBeenCalled()
  })

  it('keeps a saved key and endpoint if validation fails while replacing them', async () => {
    const form = formHarness()
    await form.probeKeys('DSH_IMAGE_GEN_OPENAI_COMPAT_KEY')
    form.typeURL('https://replacement.example/v1')
    form.typeKey('new-key')
    form.field('自定义分辨率表', 'invalid')
    form.save()
    await vi.waitFor(() => expect(form.rowText()).toContain('JSON'))
    expect(form.unsetKey).not.toHaveBeenCalled()
    expect(form.setKey).not.toHaveBeenCalled()
    expect(form.setSetting).not.toHaveBeenCalled()
  })

  it('fails closed when the existing relay credential cannot be checked', async () => {
    const form = formHarness('zh')
    form.describeKeys.mockRejectedValueOnce(new Error('credential probe failed'))
    form.typeURL('https://replacement.example/v1')
    form.save()
    await vi.waitFor(() => expect(form.rowText()).toContain('credential probe failed'))
    expect(form.setSetting).not.toHaveBeenCalled()
  })

  it('clears discovered model choices when the relay endpoint changes', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ ok: true, models: ['old-image-a', 'old-image-b'] }),
    })))
    const form = formHarness('zh', {
      openaiCompatBaseURL: 'https://relay.example/v1',
      openaiCompatModel: 'old-image-a',
      openaiCompatModels: ['old-image-a', 'old-image-b'],
    })
    form.click('拉取模型')
    await vi.waitFor(() => expect(form.fetchedModelOptions()).toHaveLength(2))
    form.typeURL('https://replacement.example/v1')
    expect(form.selectedModelOptions().map(option => option.value)).toEqual(['old-image-a'])
    expect(form.fetchedModelOptions()).toEqual([])
  })

  it('ignores an in-flight model response from the previous relay endpoint', async () => {
    let finish!: (response: Response) => void
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(resolve => { finish = resolve })))
    const form = formHarness('zh', { openaiCompatBaseURL: 'https://relay.example/v1' })
    form.click('拉取模型')
    form.typeURL('https://replacement.example/v1')
    finish(new Response(JSON.stringify({ ok: true, models: ['stale-image'] })))
    await vi.waitFor(() => expect(form.fetchedModelOptions()).toEqual([]))
  })

  it.each(['拉取模型', '测试连接'])('asks to save a newly entered relay address before %s', async action => {
    const fetch = vi.fn(async () => ({ ok: true, json: async () => ({ ok: false, reason: 'error', message: 'Base URL is not configured' }) }))
    vi.stubGlobal('fetch', fetch)
    const form = formHarness('zh', {})
    form.typeURL('https://relay.example/v1')
    form.click(action)
    expect(form.rowText()).toContain('接口地址尚未保存。填入对应密钥')
    expect(fetch).not.toHaveBeenCalled()
    expect(form.setSetting).not.toHaveBeenCalled()
  })

  it.each(['拉取模型', '测试连接'])('asks for an empty relay address before %s', action => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const form = formHarness('zh', {})
    form.click(action)
    expect(form.rowText()).toContain('请填写接口地址并保存')
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each(['拉取模型', '测试连接'])('allows %s after the edited address is saved', async action => {
    const fetch = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, models: ['gpt-image-1'] }) }))
    vi.stubGlobal('fetch', fetch)
    const form = formHarness()
    form.typeURL('https://replacement.example/v1')
    form.click(action)
    expect(fetch).not.toHaveBeenCalled()
    form.save()
    await vi.waitFor(() => expect(form.rowText()).toContain('已保存'))
    expect(form.setSetting).toHaveBeenCalledWith('openaiCompatBaseURL', 'https://replacement.example/v1')
    form.click(action)
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
  })

  it('keeps blocking requests when the address write is refused', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const form = formHarness()
    form.typeURL('https://replacement.example/v1')
    form.setSetting.mockImplementationOnce(async () => {}).mockResolvedValueOnce(false)
    form.save()
    await vi.waitFor(() => expect(form.rowText()).toContain('设置未能保存'))
    form.click('拉取模型')
    expect(form.rowText()).toContain('接口地址尚未保存。填入对应密钥')
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each(['拉取模型', '测试连接'])('localizes a missing saved address returned by the host during %s', async action => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ ok: false, reason: 'error', message: 'Base URL is not configured' }) })))
    const form = formHarness()
    form.click(action)
    await vi.waitFor(() => expect(form.rowText()).toContain('未读取到已保存的接口地址，请保存后重试'))
    expect(form.rowText()).not.toContain('Base URL is not configured')
  })

  it('checks edited official addresses too, while allowing unchanged defaults', async () => {
    const fetch = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true }) }))
    vi.stubGlobal('fetch', fetch)
    const form = formHarness('en', {}, 'openai')
    form.typeURL('https://relay.example/v1')
    form.click('Test connection')
    expect(form.rowText()).toContain('Enter a key for the new address')
    expect(fetch).not.toHaveBeenCalled()
    form.typeURL('  https://api.openai.com/v1  ')
    form.click('Test connection')
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
  })
})

const videoGraph = '{"1":{"class_type":"CLIPTextEncode","inputs":{"text":"{{prompt}}"}},"2":{"class_type":"SaveVideo","inputs":{}}}'

describe('settings card video sources', () => {
  it('blocks duplicate names before writing keys and accepts an independent image label', async () => {
    const form = formHarness('zh', { openaiCompatLabel: 'City', videoChannels: {
      'openai-compat:default': { label: 'Video A', model: 'one', baseURL: 'https://first.example' },
    } })
    form.videoTab()
    form.videoAction('openai-compat:default', '新增 OpenAI 兼容渠道')
    const id = form.videoRelayIds()[1]!
    form.videoTypeKey(id, 'new-key')
    for (const name of ['Video A', '  video  Ａ ', 'ComfyUI']) {
      form.videoField(id, '渠道名称', name)
      form.videoSave(id)
      expect(form.videoText(id)).toContain('视频渠道名称已被使用')
    }
    expect(form.setSetting).not.toHaveBeenCalled()
    expect(form.setKey).not.toHaveBeenCalled()
    form.videoField(id, '渠道名称', 'City')
    form.videoSave(id)
    await vi.waitFor(() => expect(form.videoText(id)).toContain('已保存'))
    expect(form.setKey).toHaveBeenCalledTimes(1)
  })

  it('distinguishes two legacy defaults and offers an unused name after a deletion', async () => {
    const channel = { model: 'm', baseURL: 'https://example.test', label: 'OpenAI 兼容 3' }
    const form = formHarness('zh', { videoChannels: {
      'openai-compat:default': channel, 'openai-compat:b': channel,
    } })
    form.videoTab()
    await form.probeKeys('DSH_VIDEO_GEN_OPENAI_COMPAT_KEY', 'DSH_VIDEO_GEN_OPENAI_COMPAT_KEY_B')
    expect(text(form.defaultSelect())).toContain('#1 · OpenAI 兼容 3')
    expect(text(form.defaultSelect())).toContain('#2 · OpenAI 兼容 3')
    form.videoAction('openai-compat:default', '新增 OpenAI 兼容渠道')
    const id = form.videoRelayIds()[2]!
    expect(form.videoValue(id, '渠道名称')).toBe('OpenAI 兼容 2')
  })

  it('leaves the current workflow intact on a still import or cancelled custom import', async () => {
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValue(true)
    vi.stubGlobal('window', { confirm })
    const form = formHarness()
    form.videoTab()
    form.channelFilter('全部 6')
    form.videoExpand('comfyui')
    form.importWorkflow('clip', videoGraph)
    await vi.waitFor(() => expect(form.videoValue('comfyui', '视频工作流')).toBe('clip'))
    form.importWorkflow('still', videoGraph.replace('SaveVideo', 'SaveImage'))
    await vi.waitFor(() => expect(form.videoText('comfyui')).toContain('未找到可保存 MP4'))
    expect(form.videoText('comfyui')).toContain('有未保存的修改')
    expect(confirm).not.toHaveBeenCalled()
    const custom = videoGraph.replace('SaveVideo', 'CustomWriter')
    form.importWorkflow('custom', custom)
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(1))
    expect(form.workflowFields('name')).toHaveLength(1)
    form.importWorkflow('custom', custom)
    await vi.waitFor(() => expect(form.workflowFields('name')).toHaveLength(2))
    expect(form.videoValue('comfyui', '视频工作流')).toBe('clip')
  })

  it('does not mark a saved workflow dirty when the next import fails before host refresh', async () => {
    const form = formHarness()
    form.videoTab()
    form.channelFilter('全部 6')
    form.videoExpand('comfyui')
    form.importWorkflow('clip', videoGraph)
    await vi.waitFor(() => expect(form.videoValue('comfyui', '视频工作流')).toBe('clip'))
    form.videoSave('comfyui')
    await vi.waitFor(() => expect(form.videoText('comfyui')).toContain('已保存'))
    form.importWorkflow('still', videoGraph.replace('SaveVideo', 'SaveImage'))
    await vi.waitFor(() => expect(form.videoText('comfyui')).toContain('未找到可保存 MP4'))
    expect(form.videoText('comfyui')).not.toContain('有未保存的修改')
    expect(form.videoValue('comfyui', '视频工作流')).toBe('clip')
  })

  it('rejects reactivation of a legacy image graph but allows disabling without erasing it', async () => {
    const workflows = [{ name: 'still', json: videoGraph.replace('SaveVideo', 'SaveImage') }]
    const form = formHarness('zh', { videoSource: 'comfyui', videoChannels: {
      comfyui: { model: 'still', workflows, baseURL: 'http://localhost:8188' },
    } })
    form.videoTab()
    form.videoExpand('comfyui')
    expect(form.cardText()).toContain('默认视频渠道配置不完整')
    expect(form.videoText('comfyui')).toContain('工作流不可用')
    form.videoSave('comfyui')
    expect(form.videoText('comfyui')).toContain('未找到可保存 MP4')
    expect(form.setSetting).not.toHaveBeenCalled()
    form.videoField('comfyui', '视频工作流', '')
    form.videoSave('comfyui')
    await vi.waitFor(() => expect(form.stored().videoChannels).toMatchObject({ comfyui: { model: '', workflows } }))
  })

  it.each(['image', 'video'])('keeps the selected %s workflow through a duplicate name and correction', async kind => {
    const json = videoGraph
    const workflows = [{ name: 'first', json }, { name: 'second', json, presetPrompt: 'chosen' }]
    const form = formHarness('zh', {
      comfyuiWorkflows: workflows, comfyuiActiveWorkflow: 'second',
      videoChannels: { comfyui: { model: 'second', baseURL: 'http://local.test', workflows } },
    }, 'comfyui')
    const video = kind === 'video'
    if (video) { form.videoTab(); form.videoExpand('comfyui') }
    const save = () => video ? form.videoSave('comfyui') : form.save()
    const rename = (value: string) => form.workflowFields('name')[0]!.props.onChange({ target: { value } })
    rename('second')
    save()
    expect(form.cardText()).toContain('名称不能重复')
    expect(form.setSetting).not.toHaveBeenCalled()
    rename('third')
    save()
    await vi.waitFor(() => expect(form.cardText()).toContain('已保存'))
    if (video) expect(form.stored().videoChannels).toMatchObject({ comfyui: { model: 'second' } })
    else expect(form.stored().comfyuiActiveWorkflow).toBe('second')
    expect(form.workflowFields('preset')[1]!.props.value).toBe('chosen')
  })

  it('retires saved messages on both tabs and clears the draft warning on undo', async () => {
    const form = formHarness()
    form.save()
    await vi.waitFor(() => expect(form.rowText()).toContain('已保存'))
    form.syncScope()
    form.typeURL('https://unsaved.test')
    expect(form.rowText()).not.toContain('已保存')
    expect(form.rowText()).toContain('有未保存的修改')
    form.typeURL('https://relay.example/v1')
    expect(form.rowText()).not.toContain('有未保存的修改')
    form.videoTab()
    form.videoExpand('google')
    form.videoField('google', '视频模型', 'one')
    form.videoSave('google')
    await vi.waitFor(() => expect(form.videoText('google')).toContain('已保存'))
    form.syncScope()
    form.videoField('google', '视频模型', 'two')
    expect(form.videoText('google')).not.toContain('已保存')
    expect(form.videoText('google')).toContain('有未保存的修改')
  })

  it('copies only the credential after confirmation and discards the conflicting key only on success', async () => {
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValue(true)
    vi.stubGlobal('window', { confirm })
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ ok: false, error: 'source-credential-missing' }, { status: 404 }))
      .mockResolvedValue(Response.json({ ok: true }))
    vi.stubGlobal('fetch', fetch)
    const form = formHarness()
    form.videoTab()
    form.videoExpand('google')
    form.videoTypeKey('google', 'draft')
    form.videoField('google', '视频模型', 'unsaved-model')
    form.videoCopy('google')
    expect(fetch).not.toHaveBeenCalled()
    form.videoCopy('google')
    await vi.waitFor(() => expect(form.videoText('google')).toContain('图片渠道尚未保存 Key'))
    form.videoCopy('google')
    await vi.waitFor(() => expect(form.videoText('google')).toContain('凭据已复制'))
    expect(confirm).toHaveBeenCalledTimes(3)
    expect(form.stored().videoChannels).toMatchObject({ google: { model: '' } })
    form.syncScope()
    expect(form.videoValue('google', '视频模型')).toBe('unsaved-model')
    expect(form.videoText('google')).toContain('有未保存的修改')
    form.videoSave('google')
    await vi.waitFor(() => expect(form.stored().videoChannels).toMatchObject({ google: { model: 'unsaved-model' } }))
    expect(form.setKey).not.toHaveBeenCalled()
  })

  it.each([
    ['openai-compat:gone', '已删除'],
    ['comfyui', '已停用'],
    ['google', '缺少 Key'],
  ])('explains an unavailable default %s without selecting a fallback', async (videoSource, reason) => {
    const form = formHarness('zh', { videoSource, videoChannels: {
      google: { baseURL: 'https://example.test', model: 'one' }, comfyui: { model: '', workflows: [] },
    } })
    form.videoTab()
    await form.probeKeys()
    expect(form.cardText()).toContain(reason)
    expect(text(form.defaultSelect())).not.toContain(videoSource)
    expect(form.defaultSelect().props.value).toBe(videoSource)
    expect(form.setSetting).not.toHaveBeenCalled()
  })

  it('hides channels without a key after lookup, keeping an open video form visible while editing', async () => {
    const form = formHarness()
    form.videoTab()
    form.videoExpand('seedream')
    await form.probeKeys()
    expect(form.videoRelayIds()).toEqual([])
    form.videoField('seedream', '视频模型', 'test-model')
    expect(form.videoText('seedream')).toContain('Key 未配置')
    form.videoExpand('seedream')
    expect(form.channelGroupIds()).toEqual([])
    form.channelFilter('全部 6')
    expect(form.videoRelayIds()).toEqual(['openai-compat:default'])
    expect(form.videoText('comfyui')).not.toContain('Key 未配置')
  })

  it('discards unsaved video relays without writing settings or using credentials', () => {
    vi.stubGlobal('window', { confirm: () => true })
    const form = formHarness()
    form.videoTab()
    form.videoAction('openai-compat:default', '新增 OpenAI 兼容渠道')
    const id = form.videoRelayIds()[1]!
    form.videoTypeKey(id, 'unused')
    form.videoAction(id, '删除渠道')
    expect(form.videoRelayIds()).toEqual(['openai-compat:default'])
    expect(form.setSetting).not.toHaveBeenCalled()
    expect(form.setKey).not.toHaveBeenCalled()
    expect(form.unsetKey).not.toHaveBeenCalled()
  })

  it('tests a draft video endpoint only with its own key and explains reachability-only results', async () => {
    const request = vi.fn(async () => Response.json({ ok: true, reachableOnly: true }))
    vi.stubGlobal('fetch', request)
    const form = formHarness('zh', { videoChannels: { kling: { baseURL: 'https://video.example', model: 'kling' } } })
    form.videoTab()
    form.videoExpand('kling')
    form.videoField('kling', '接口地址', 'https://other.example')
    form.videoAction('kling', '测试连接')
    expect(form.videoText('kling')).toContain('接口地址尚未保存')
    form.videoTypeKey('kling', 'draft-key')
    form.videoAction('kling', '测试连接')
    expect(request).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
      body: JSON.stringify({ action: 'video', sourceId: 'kling', draft: { key: 'draft-key', address: 'https://other.example' } }),
    }))
    await vi.waitFor(() => expect(form.videoText('kling')).toContain('仅确认服务可达'))
    expect(form.setKey).not.toHaveBeenCalled()
    form.videoSave('kling')
    await vi.waitFor(() => expect(form.videoText('kling')).toContain('已保存'))
    form.videoAction('kling', '测试连接')
    expect(elements(form.videoRow('kling')).find(e => e.props.type === 'submit')?.props.disabled).toBe(true)
    await vi.waitFor(() => expect(form.videoText('kling')).toContain('仅确认服务可达'))
    expect(request).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
      body: JSON.stringify({ action: 'video', sourceId: 'kling' }),
    }))
    form.videoAction('kling', '重置')
    expect(form.videoText('kling')).not.toContain('仅确认服务可达')
    expect(form.videoValue('kling', '接口地址')).not.toBe('https://other.example')
  })

  it('keeps deleted legacy video relays hidden without changing the image channel or silently replacing the default', async () => {
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValue(true)
    vi.stubGlobal('window', { confirm })
    const id = 'openai-compat:old'
    const channels = [{ id: 'old', label: 'old', baseURL: 'https://relay.example', model: 'picture', videoModel: 'clip' }]
    const form = formHarness('zh', { openaiCompatChannels: channels, videoSource: id })
    form.videoTab()
    form.videoAction(id, '删除渠道')
    expect(form.videoRelayIds()).toContain(id)
    form.videoAction(id, '删除渠道')
    await vi.waitFor(() => expect(form.videoRelayIds()).not.toContain(id))
    form.syncScope()
    expect(form.videoRelayIds()).not.toContain(id)
    expect(form.stored()).toMatchObject({ openaiCompatChannels: channels, videoSource: id, videoChannels: { [id]: { removed: true } } })
    expect(form.unsetKey).not.toHaveBeenCalled()
  })

  it('adds an independent video relay, keeps its draft through a refresh, and removes only that relay', async () => {
    vi.stubGlobal('window', { confirm: vi.fn(() => true) })
    const form = formHarness()
    form.videoTab()
    form.videoAction('openai-compat:default', '新增 OpenAI 兼容渠道')
    expect(form.activeChannelFilter()).toMatch(/^全部 /)
    const id = form.videoRelayIds()[1]!
    expect(id).toMatch(/^openai-compat:channel-/)
    form.videoField(id, '渠道名称', 'Video B')
    form.videoField(id, '接口地址', 'https://videos.example/v1')
    form.videoField(id, '视频模型', 'clip-v2')
    form.videoTypeKey(id, 'example')
    form.hostSet('saveVideoToWorkspace', false)
    form.syncScope()
    expect(form.videoValue(id, '渠道名称')).toBe('Video B')
    await form.probeKeys()
    form.videoSave(id)
    await vi.waitFor(() => expect(form.videoText(id)).toContain('已保存'))
    const ref = 'DSH_VIDEO_GEN_OPENAI_COMPAT_KEY_' + id.split(':')[1]!.replaceAll('-', '_').toUpperCase()
    expect(form.setKey).toHaveBeenCalledWith(ref, 'example')
    expect(form.stored().videoChannels).toMatchObject({ [id]: { label: 'Video B', model: 'clip-v2', baseURL: 'https://videos.example/v1', keyRef: ref } })
    form.syncScope()
    form.videoAction(id, '删除渠道')
    await vi.waitFor(() => expect(form.videoRelayIds()).toEqual(['openai-compat:default']))
    expect(form.stored().videoChannels).toEqual({})
    expect(form.stored().openaiCompatBaseURL).toBe('https://relay.example/v1')
    expect(form.stored().openaiCompatChannels).toBeUndefined()
    expect(form.unsetKey).not.toHaveBeenCalled()
  })

  it('protects the shared image key until a video-only key is saved', async () => {
    const form = formHarness('zh', { seedreamVideoModel: 'old-video' }, 'seedream')
    form.videoTab()
    form.videoExpand('seedream')
    await form.probeKeys('ARK_API_KEY')
    const clear = () => elements(form.videoRow('seedream')).find(e => e.type === 'button' && text(e) === '清除 Key')
    expect(form.videoText('seedream')).toContain('ARK_API_KEY')
    expect(clear()).toBeUndefined()
    form.videoTypeKey('seedream', 'video-only')
    form.videoSave('seedream')
    await vi.waitFor(() => expect(form.videoText('seedream')).toContain('已保存'))
    clear()!.props.onClick()
    await vi.waitFor(() => expect(form.unsetKey).toHaveBeenCalledWith('DSH_VIDEO_GEN_SEEDREAM_KEY'))
    expect(form.unsetKey).toHaveBeenCalledTimes(1)
  })

  it('keeps video controls out of the image tab and exposes a separate video tab', () => {
    const form = formHarness('zh', { seedreamVideoModel: 'doubao-seedance-2-0-260128' }, 'seedream')
    expect(form.rowText()).not.toContain('视频模型')
    form.videoTab()
    form.videoExpand('seedream')
    expect(form.videoValue('seedream', '视频模型')).toBe('doubao-seedance-2-0-260128')
  })

  it('saves native video settings into videoChannels without writing image fields', async () => {
    const form = formHarness('zh', { seedreamVideoModel: 'old-video', videoExtraBody: { kling: { old: true } } }, 'seedream')
    form.videoTab()
    form.videoExpand('seedream')
    form.videoField('seedream', '视频模型', ' doubao-seedance-2-0-260128 ')
    form.videoField('seedream', '视频附加字段', '{"resolution":"1080p"}')
    form.videoSave('seedream')
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('videoChannels', expect.objectContaining({ seedream: expect.objectContaining({ model: 'doubao-seedance-2-0-260128', extraBody: { resolution: '1080p' } }) })))
    expect(form.setSetting).not.toHaveBeenCalledWith('seedreamVideoModel', expect.anything())
  })

  it('keeps a legacy video credential usable when only the model changes', async () => {
    const form = formHarness('zh', { seedreamVideoModel: 'old-video' }, 'seedream')
    form.videoTab()
    form.videoExpand('seedream')
    form.videoField('seedream', '视频模型', 'new-video')
    form.videoSave('seedream')
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('videoChannels', expect.objectContaining({
      seedream: expect.objectContaining({ keyRef: 'ARK_API_KEY' }),
    })))
  })

  it('leaves the previous video configuration intact if the host rejects the new key', async () => {
    const form = formHarness('zh', { googleVideoModel: 'old-video' }, 'google')
    form.videoTab()
    form.videoExpand('google')
    form.videoField('google', '视频模型', 'updated-video')
    form.videoTypeKey('google', 'replacement')
    form.setKey.mockResolvedValueOnce({ ok: false })
    form.videoSave('google')
    await vi.waitFor(() => expect(form.videoText('google')).toContain('保存 Key 失败'))
    expect(form.setSetting).not.toHaveBeenCalled()
    expect(form.videoText('google')).toContain('GEMINI_API_KEY')
    form.videoSave('google')
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('videoChannels', {
      google: expect.objectContaining({ model: 'updated-video', keyRef: 'DSH_VIDEO_GEN_GOOGLE_KEY' }),
    }))
  })

  it('preserves both video channels when the second save starts before the first resolves', async () => {
    const form = formHarness('zh', { seedreamVideoModel: 'seedance', dashscopeVideoModel: 'wan' })
    form.videoTab()
    form.videoExpand('seedream')
    form.videoExpand('dashscope')
    const first = Promise.withResolvers<void>()
    form.setSetting.mockImplementationOnce(async (field, value) => {
      await first.promise
      form.hostSet(field, value)
    })
    form.videoSave('seedream')
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledTimes(1))
    form.videoSave('dashscope')
    first.resolve()
    await vi.waitFor(() => expect(form.videoText('dashscope')).toContain('已保存'))
    expect(form.setSetting).toHaveBeenLastCalledWith('videoChannels', {
      seedream: expect.objectContaining({ model: 'seedance' }),
      dashscope: expect.objectContaining({ model: 'wan' }),
    })
  })

  it('rejects invalid video JSON before saving the video channel', async () => {
    const form = formHarness('zh', { dashscopeVideoModel: 'wan3.0-video' }, 'dashscope')
    form.videoTab()
    form.videoExpand('dashscope')
    form.videoField('dashscope', '视频附加字段', '[1]')
    form.videoSave('dashscope')
    await vi.waitFor(() => expect(form.videoText('dashscope')).toContain('合法的 JSON 对象'))
    expect(form.setSetting).not.toHaveBeenCalledWith('videoChannels', expect.anything())
  })

  it('saves OpenAI-compatible video settings separately from the image channel', async () => {
    const form = formHarness('zh', { openaiCompatBaseURL: 'https://image.example/v1', openaiCompatVideoModel: 'old-video' })
    form.videoTab()
    form.videoExpand('openai-compat:default')
    form.videoField('openai-compat:default', '视频模型', 'muse/muse-video')
    form.videoField('openai-compat:default', '视频附加字段', '{"metadata":{"resolution":"720p"}}')
    form.videoSave('openai-compat:default')
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('videoChannels', expect.objectContaining({ 'openai-compat:default': expect.objectContaining({ model: 'muse/muse-video', extraBody: { metadata: { resolution: '720p' } } }) })))
    expect(form.setSetting).not.toHaveBeenCalledWith('openaiCompatVideoModel', expect.anything())
  })

  it('writes a Kling key to the independent video credential reference', async () => {
    const form = formHarness('zh', { klingVideoModel: 'kling-4.0' }, 'openai-compat')
    form.videoTab()
    form.videoExpand('kling')
    form.videoTypeKey('kling', ' kling-key ')
    form.videoField('kling', '接口地址', 'https://api-singapore.klingai.com')
    form.videoField('kling', '视频模型', 'kling-4.0')
    form.videoSave('kling')
    await vi.waitFor(() => expect(form.setKey).toHaveBeenCalledWith('DSH_VIDEO_GEN_KLING_KEY', 'kling-key'))
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('videoChannels', expect.objectContaining({ kling: expect.objectContaining({ keyRef: 'DSH_VIDEO_GEN_KLING_KEY' }) })))
  })

  it('keeps an in-progress video draft when an unrelated setting changes', () => {
    const form = formHarness('zh', { videoChannels: { google: { model: 'old-video', baseURL: 'https://video.example', keyRef: 'DSH_VIDEO_GEN_GOOGLE_KEY' } } }, 'google')
    form.videoTab()
    form.videoExpand('google')
    form.videoField('google', '视频模型', 'draft-video')
    form.hostSet('saveVideoToWorkspace', false)
    form.syncScope()
    expect(form.videoValue('google', '视频模型')).toBe('draft-video')
  })

  it('keeps the manual image-credential copy available for a new video row', async () => {
    const fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      expect(JSON.parse(String(init?.body))).toEqual({ from: 'GEMINI_API_KEY', to: 'DSH_VIDEO_GEN_GOOGLE_KEY' })
      return Response.json({ ok: true })
    })
    vi.stubGlobal('fetch', fetch)
    const form = formHarness('zh', {}, 'google')
    form.videoTab()
    form.videoExpand('google')
    await form.probeKeys()
    form.videoCopy('google')
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('videoChannels', expect.objectContaining({ google: expect.objectContaining({ keyRef: 'DSH_VIDEO_GEN_GOOGLE_KEY' }) })))
  })

  it('imports, renames, disables and removes video workflows without touching image workflows', async () => {
    const json = videoGraph
    const images = [{ name: 'image', json }]
    const form = formHarness('zh', { comfyuiWorkflows: images }, 'comfyui')
    form.videoTab()
    form.channelFilter('全部 6')
    form.videoExpand('comfyui')
    expect(form.workflowFields('name')).toHaveLength(0)
    form.importWorkflow('wan.json', json)
    form.importWorkflow('wan.json', json)
    await vi.waitFor(() => expect(form.workflowFields('name').map(e => e.props.value)).toEqual(['wan.json', 'wan.json (2)']))
    expect(form.videoValue('comfyui', '视频工作流')).toBe('wan.json')
    form.workflowFields('name')[0]!.props.onChange({ target: { value: 'wan' } })
    form.workflowFields('preset')[0]!.props.onChange({ target: { value: ' cinematic ' } })
    form.hostSet('saveToWorkspace', false)
    form.syncScope()
    expect(form.videoValue('comfyui', '视频工作流')).toBe('wan')
    form.videoSave('comfyui')
    await vi.waitFor(() => expect(form.stored().videoChannels).toMatchObject({
      comfyui: { model: 'wan', workflows: [{ name: 'wan', json, presetPrompt: 'cinematic' }, { name: 'wan.json (2)', json }] },
    }))
    form.syncScope()
    form.videoAction('comfyui', '删除')
    expect(form.videoValue('comfyui', '视频工作流')).toBe('wan.json (2)')
    form.channelFilter('已配置')
    form.videoField('comfyui', '视频工作流', '')
    form.videoSave('comfyui')
    await vi.waitFor(() => expect(form.stored().videoChannels).toMatchObject({
      comfyui: { model: '', workflows: [{ name: 'wan.json (2)', json }] },
    }))
    expect(form.stored().comfyuiWorkflows).toEqual(images)
  })

  it('rejects invalid or unsupported video workflows and duplicate names before saving', async () => {
    const form = formHarness()
    form.videoTab()
    form.channelFilter('全部 6')
    form.videoExpand('comfyui')
    const json = videoGraph
    form.importWorkflow('too-large.json', json, 6 * 1024 * 1024)
    expect(form.videoText('comfyui')).toContain('5 MB')
    form.importWorkflow('invalid.json', 'invalid')
    await vi.waitFor(() => expect(form.videoText('comfyui')).toContain('not valid JSON'))
    form.importWorkflow('edit.json', '{"1":{"inputs":{"text":"{{prompt}}","image":"{{image}}"}}}')
    await vi.waitFor(() => expect(form.videoText('comfyui')).toContain('不支持 {{image}}'))
    expect(form.workflowFields('name')).toHaveLength(0)
    form.importWorkflow('a', json)
    form.importWorkflow('b', json)
    await vi.waitFor(() => expect(form.workflowFields('name')).toHaveLength(2))
    form.workflowFields('name')[1]!.props.onChange({ target: { value: ' a  ' } })
    form.videoSave('comfyui')
    expect(form.videoText('comfyui')).toContain('名称不能重复')
    expect(form.setSetting).not.toHaveBeenCalled()
  })

  it('stores the selected ComfyUI video workflow in videoChannels', async () => {
    const workflows = [{ name: 'flux', json: '{"1":{"inputs":{"text":"{{prompt}}"}}}' }, { name: 'wan-t2v', json: videoGraph }]
    const form = formHarness('zh', { comfyuiWorkflows: workflows, comfyuiVideoWorkflow: 'deleted' }, 'comfyui')
    form.videoTab()
    form.videoExpand('comfyui')
    form.videoField('comfyui', '视频工作流', 'wan-t2v')
    form.videoSave('comfyui')
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('videoChannels', expect.objectContaining({ comfyui: expect.objectContaining({ model: 'wan-t2v' }) })))
  })

  it('keeps an explicitly saved video workflow separate from image workflows', async () => {
    const imageWorkflows = [{ name: 'image-txt2img', json: '{"1":{"inputs":{"text":"{{prompt}}"}}}' }]
    const videoWorkflows = [{ name: 'video-wan', json: videoGraph }]
    const form = formHarness('zh', {
      comfyuiWorkflows: imageWorkflows,
      comfyuiVideoWorkflow: 'image-txt2img',
      videoChannels: {
        comfyui: { model: 'video-wan', baseURL: 'http://video.example', workflows: videoWorkflows },
      },
    }, 'comfyui')
    form.videoTab()
    form.videoExpand('comfyui')
    expect(form.videoValue('comfyui', '视频工作流')).toBe('video-wan')
    form.videoSave('comfyui')
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('videoChannels', expect.objectContaining({
      comfyui: expect.objectContaining({ model: 'video-wan', workflows: videoWorkflows }),
    })))
  })
})
