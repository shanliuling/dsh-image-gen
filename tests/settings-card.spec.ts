import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactElement, ReactNode } from 'react'
import { ImageGenerationSettingsCard } from '../src/client/index.js'

// Exercise rendered handlers without a DOM. Run host effects only on demand.
const hooks = vi.hoisted(() => ({
  values: [] as unknown[], cursor: 0, scopeEffects: [] as Array<() => unknown>,
  snapshotEffects: [] as Array<() => unknown>,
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
  const describeKeys = vi.fn()
  const setSetting = vi.fn(async (field: string, value: unknown): Promise<boolean | void> => {
    stored = { ...stored, [field]: value }
  })
  /** Simulate an unsolicited host snapshot push (independent of a write resolving). */
  const hostSet = (field: string, value: unknown): void => { stored = { ...stored, [field]: value } }
  const props = {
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
  const channelRow = () => elements(render()).find(element => element.props.className?.includes('dsh-ig-compat-channel-row'))
  const findChannel = (predicate: (element: Element) => boolean) => elements(channelRow()).find(predicate)
  // The card renders open on the plugin's own page now, so the provider row
  // and the advanced section (proxy, tldraw license) still need clicks to expand.
  find(element => element.props.className === 'dsh-ig-provider-head').props.onClick()
  elements(render()).find(element => element.props['data-provider-advanced-disclosure'] !== undefined && element.props['data-advanced-disclosure'] === undefined)?.props.onClick()
  elements(render()).find(element => element.props['data-advanced-disclosure'] !== undefined)!.props.onClick()
  return {
    setKey, unsetKey, setSetting, hostSet,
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
    videoField: (id: string, label: string, value: string) => {
      const item = elements(render()).find(element => element.key === id && element.props.className?.startsWith('dsh-ig-provider-row'))!
      const field = elements(item).find(element => element.type === 'label' && text(element).startsWith(label))!
      elements(field).find(element => ['input', 'textarea', 'select'].includes(String(element.type)))!.props.onChange({ target: { value } })
    },
    videoValue: (id: string, label: string) => {
      const item = elements(render()).find(element => element.key === id && element.props.className?.startsWith('dsh-ig-provider-row'))!
      const field = elements(item).find(element => element.type === 'label' && text(element).startsWith(label))!
      return elements(field).find(element => ['input', 'textarea', 'select'].includes(String(element.type)))!.props.value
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
    channelText: () => text(channelRow()),
    channelField: (label: string, value: string) => {
      const field = findChannel(element => element.type === 'label' && text(element).startsWith(label))!
      elements(field).find(element => ['input', 'textarea', 'select'].includes(String(element.type)))!.props.onChange({ target: { value } })
    },
    saveChannel: () => findChannel(element => element.type === 'form')!.props.onSubmit({ preventDefault() {} }),
    removeChannel: () => findChannel(element => element.type === 'button' && text(element) === (lang === 'zh' ? '删除渠道' : 'Remove channel'))!.props.onClick(),
    typeURL: (value: string) => find(element => element.props.type === 'url').props.onChange({ target: { value } }),
    urlValue: () => find(element => element.props.type === 'url').props.value,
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

beforeEach(() => {
  hooks.values = []; hooks.cursor = 0; hooks.scopeEffects = []
  hooks.credentialEffects = []; hooks.snapshotEffects = []
  hooks.refs = []; hooks.refCursor = 0
})
afterEach(() => { vi.unstubAllGlobals() })

describe('settings card credential actions', () => {
  it('shows grouped configured channels first and reveals local channels with All', () => {
    const form = formHarness('zh')
    expect(form.channelGroupIds()).toEqual(['native', 'compat', 'subscription'])
    form.channelFilter('全部 11')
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

  it.each(['zh', 'en'])('saves and reopens the tldraw license key in %s', async lang => {
    const form = formHarness(lang)
    const label = lang === 'zh' ? 'tldraw License Key' : 'tldraw license key'
    expect(form.settingInput(label).props.value).toBe('')
    form.settingInput(label).props.onChange({ target: { value: '  tldraw-abc123  ' } })
    form.settingInput(label).props.onBlur()
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('tldrawLicenseKey', 'tldraw-abc123'))
    hooks.values = []
    form.expandAdvanced()
    expect(form.settingInput(label).props.value).toBe('tldraw-abc123')
    expect(form.cardText()).toContain(lang === 'zh' ? '约 5 秒后停止渲染' : 'stops rendering after about five seconds')
  })

  it('restores the saved tldraw license key when the host rejects the write', async () => {
    const form = formHarness('zh', { tldrawLicenseKey: 'tldraw-saved' })
    form.setSetting.mockRejectedValueOnce(new Error('license-write-rejected'))
    form.settingInput('tldraw License Key').props.onChange({ target: { value: 'tldraw-other' } })
    form.settingInput('tldraw License Key').props.onBlur()
    await vi.waitFor(() => expect(form.cardText()).toContain('license-write-rejected'))
    expect(form.settingInput('tldraw License Key').props.value).toBe('tldraw-saved')
  })

  it('keeps a newer tldraw license draft when a stale snapshot and save land later', async () => {
    const form = formHarness('zh', { tldrawLicenseKey: 'tldraw-old' })
    let resolveSave!: (value: boolean | void) => void
    form.setSetting.mockImplementationOnce(() => new Promise(resolve => { resolveSave = resolve }))
    const label = 'tldraw License Key'
    form.settingInput(label).props.onChange({ target: { value: 'tldraw-a' } })
    form.settingInput(label).props.onBlur()
    expect(form.setSetting).toHaveBeenCalledWith('tldrawLicenseKey', 'tldraw-a')
    // The user keeps typing while the first write is still in flight.
    form.settingInput(label).props.onChange({ target: { value: 'tldraw-b' } })
    // A host snapshot carrying the older submitted value must not win.
    form.hostSet('tldrawLicenseKey', 'tldraw-a')
    form.syncScope()
    expect(form.settingInput(label).props.value).toBe('tldraw-b')
    resolveSave(true)
    await vi.waitFor(() => expect(form.cardText()).toContain('已保存'))
    expect(form.settingInput(label).props.value).toBe('tldraw-b')
  })

  it('keeps a newer tldraw license draft when the earlier save fails', async () => {
    const form = formHarness('zh', { tldrawLicenseKey: 'tldraw-old' })
    let rejectSave!: (error: Error) => void
    form.setSetting.mockImplementationOnce(() => new Promise((_, reject) => { rejectSave = reject }))
    const label = 'tldraw License Key'
    form.settingInput(label).props.onChange({ target: { value: 'tldraw-a' } })
    form.settingInput(label).props.onBlur()
    form.settingInput(label).props.onChange({ target: { value: 'tldraw-b' } })
    rejectSave(new Error('license-write-rejected'))
    await vi.waitFor(() => expect(form.cardText()).toContain('license-write-rejected'))
    expect(form.settingInput(label).props.value).toBe('tldraw-b')
  })

  it('lets the newest of two in-flight tldraw license saves win', async () => {
    const form = formHarness('zh', { tldrawLicenseKey: 'tldraw-old' })
    const resolvers: Array<(value: boolean | void) => void> = []
    form.setSetting.mockImplementation((_field: string, _value: unknown) => new Promise(resolve => { resolvers.push(resolve) }))
    const label = 'tldraw License Key'
    form.settingInput(label).props.onChange({ target: { value: 'tldraw-a' } })
    form.settingInput(label).props.onBlur()
    form.settingInput(label).props.onChange({ target: { value: 'tldraw-b' } })
    form.settingInput(label).props.onBlur()
    expect(form.setSetting).toHaveBeenNthCalledWith(1, 'tldrawLicenseKey', 'tldraw-a')
    expect(form.setSetting).toHaveBeenNthCalledWith(2, 'tldrawLicenseKey', 'tldraw-b')
    resolvers[0]!(true)
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(form.settingInput(label).props.value).toBe('tldraw-b')
    resolvers[1]!(true)
    await vi.waitFor(() => expect(form.cardText()).toContain('已保存'))
    expect(form.settingInput(label).props.value).toBe('tldraw-b')
  })

  it('adopts an external tldraw license change while the draft is untouched', () => {
    const form = formHarness('zh', { tldrawLicenseKey: 'tldraw-a' })
    const label = 'tldraw License Key'
    expect(form.settingInput(label).props.value).toBe('tldraw-a')
    form.hostSet('tldrawLicenseKey', 'tldraw-b')
    form.syncScope()
    expect(form.settingInput(label).props.value).toBe('tldraw-b')
  })

  it('writes a tldraw license key once when Enter is followed by blur', async () => {
    const form = formHarness('zh')
    const label = 'tldraw License Key'
    form.settingInput(label).props.onChange({ target: { value: 'tldraw-abc123' } })
    form.settingInput(label).props.onKeyDown({ key: 'Enter' })
    form.settingInput(label).props.onBlur()
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledTimes(1))
    expect(form.setSetting).toHaveBeenCalledWith('tldrawLicenseKey', 'tldraw-abc123')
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
  it.each(['拉取模型', '测试连接'])('asks to save before %s without sending a request or storing the draft', async action => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => ({ ok: true, json: async (): Promise<Record<string, unknown>> => ({ ok: false, reason: 'missing-key' }) }))
    vi.stubGlobal('fetch', fetch)
    const form = formHarness()
    form.typeKey('  sk-draft  ')
    form.click(action)
    await vi.waitFor(() => expect(form.rowText()).toContain('请先保存 API Key'))
    expect(fetch).not.toHaveBeenCalled()
    expect(form.setKey).not.toHaveBeenCalled()
    expect(form.keyValue()).toBe('  sk-draft  ')
  })

  it('also blocks probing a replacement key when a previous key was saved', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const form = formHarness('en')
    form.typeKey('sk-old')
    form.save()
    await vi.waitFor(() => expect(form.keyValue()).toBe(''))
    form.typeKey('sk-replacement')
    form.click('Test connection')
    expect(form.rowText()).toContain('Save the API key first')
    expect(fetch).not.toHaveBeenCalled()
    expect(form.setKey).toHaveBeenCalledTimes(1)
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
    expect(JSON.parse(fetch.mock.calls[2]![1].body as string)).toEqual({ provider: 'openai-compat', action: 'models' })
  })

  it('shows fetched official models as clickable default choices', async () => {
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

    form.chooseFetchedModel('gpt-image-2.6-sunburst')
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
    form.chooseFetchedModel('gpt-image-2.6-sunburst')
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
    form.chooseFetchedModel('gemini-3-pro-image')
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
    form.chooseFetchedModel('relay-image-b')
    form.save()
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('openaiCompatModels', [
      'relay-image-a', 'relay-image-b', 'relay-image-c',
    ]))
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

  it('preserves the draft and earlier model error when saving fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ ok: false, reason: 'missing-key' }) })))
    const form = formHarness()
    form.click('拉取模型')
    await vi.waitFor(() => expect(form.rowText()).toContain('Key 未配置'))
    form.typeKey('sk-draft')
    form.setSetting.mockRejectedValueOnce(new Error('Settings unavailable'))
    form.save()
    await vi.waitFor(() => expect(form.rowText()).toContain('Settings unavailable'))
    expect(form.rowText()).toContain('Key 未配置')
    expect(form.keyValue()).toBe('sk-draft')
    expect(form.setKey).not.toHaveBeenCalled()
  })
})

describe('settings card compat channels', () => {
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
  it.each(['拉取模型', '测试连接'])('asks to save a newly entered relay address before %s', async action => {
    const fetch = vi.fn(async () => ({ ok: true, json: async () => ({ ok: false, reason: 'error', message: 'Base URL is not configured' }) }))
    vi.stubGlobal('fetch', fetch)
    const form = formHarness('zh', {})
    form.typeURL('https://relay.example/v1')
    form.click(action)
    expect(form.rowText()).toContain('接口地址尚未保存，请先点击保存')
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
    expect(form.rowText()).toContain('接口地址尚未保存，请先点击保存')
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
    expect(form.rowText()).toContain('The endpoint address has not been saved')
    expect(fetch).not.toHaveBeenCalled()
    form.typeURL('  https://api.openai.com/v1  ')
    form.click('Test connection')
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
  })
})

describe('settings card video sources', () => {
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
    form.videoCopy('google')
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('videoChannels', expect.objectContaining({ google: expect.objectContaining({ keyRef: 'DSH_VIDEO_GEN_GOOGLE_KEY' }) })))
  })

  it('stores the selected ComfyUI video workflow in videoChannels', async () => {
    const workflows = [{ name: 'flux', json: '{"1":{"inputs":{"text":"{{prompt}}"}}}' }, { name: 'wan-t2v', json: '{"1":{"inputs":{"text":"{{prompt}}"}}}' }]
    const form = formHarness('zh', { comfyuiWorkflows: workflows, comfyuiVideoWorkflow: 'deleted' }, 'comfyui')
    form.videoTab()
    form.videoExpand('comfyui')
    form.videoField('comfyui', '视频工作流', 'wan-t2v')
    form.videoSave('comfyui')
    await vi.waitFor(() => expect(form.setSetting).toHaveBeenCalledWith('videoChannels', expect.objectContaining({ comfyui: expect.objectContaining({ model: 'wan-t2v' }) })))
  })

  it('keeps an explicitly saved video workflow separate from image workflows', async () => {
    const imageWorkflows = [{ name: 'image-txt2img', json: '{"1":{"inputs":{"text":"{{prompt}}"}}}' }]
    const videoWorkflows = [{ name: 'video-wan', json: '{"2":{"inputs":{"text":"{{prompt}}"}}}' }]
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
