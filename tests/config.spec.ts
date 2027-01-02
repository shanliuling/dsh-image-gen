import { describe, expect, it } from 'vitest'
import {
  Config,
  DEFAULT_DASHSCOPE_ENDPOINT,
  DEFAULT_DASHSCOPE_MODEL,
  DEFAULT_COMFYUI_BASE_URL,
  DEFAULT_COMFYUI_TIMEOUT_MS,
  DEFAULT_COMFYUI_WORKFLOW_LABEL,
  DEFAULT_GOOGLE_ENDPOINT,
  DEFAULT_GOOGLE_MODEL,
  DEFAULT_OPENAI_BASE_URL,
  DEFAULT_OPENAI_MODEL,
  DEFAULT_SEEDREAM_BASE_URL,
  DEFAULT_SEEDREAM_MODEL,
  DEFAULT_XAI_BASE_URL,
  DEFAULT_XAI_MODEL,
  DEFAULT_ZHIPU_BASE_URL,
  DEFAULT_ZHIPU_MODEL,
  migrateOpenAICompatConfig,
  resolveProvider,
  selectComfyUIWorkflow,
  withOpenAICompatChannel,
  withProviderOverrides,
} from '../src/config.js'
import { mergeComfyUIPrompt, resolveComfyUIWorkflows, resolveModelExclusions, resolveOpenAICompatChannel, resolveOpenAICompatChannels, resolveOpenAICompatModels, uniqueComfyUIWorkflowName } from '../src/shared.js'

/** DSH 0.1.7 resolves `.volatile()` schema fields to boxes; unwrap for assertions. */
function unwrap<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).map(([key, field]) => [
    key,
    field !== null && typeof field === 'object' && typeof (field as { get?: unknown }).get === 'function'
      ? (field as { get(): unknown }).get()
      : field,
  ])) as T
}

describe('resolveProvider', () => {
  it('resolves the Google defaults', () => {
    expect(resolveProvider({})).toEqual({ provider: 'google', apiKeyEnv: 'GEMINI_API_KEY', endpoint: DEFAULT_GOOGLE_ENDPOINT, model: DEFAULT_GOOGLE_MODEL, native: false, aspectRatio: '1:1', imageSize: '1K' })
  })

  it('resolves editable OpenAI-compatible profiles independently', () => {
    expect(resolveProvider({ provider: 'openai' })).toEqual({ provider: 'openai', apiKeyEnv: 'OPENAI_API_KEY', baseURL: DEFAULT_OPENAI_BASE_URL, model: DEFAULT_OPENAI_MODEL, imageSize: '1024x1024' })
    expect(resolveProvider({ provider: 'seedream' })).toEqual({
      provider: 'seedream',
      apiKeyEnv: 'ARK_API_KEY',
      baseURL: DEFAULT_SEEDREAM_BASE_URL,
      model: DEFAULT_SEEDREAM_MODEL,
      imageSize: '2K',
      arkOptions: { outputFormat: 'jpeg', watermark: true, background: 'opaque' },
    })
  })

  it('carries the Seedream output controls through to the resolved profile', () => {
    expect(resolveProvider({
      provider: 'seedream',
      seedreamOutputFormat: 'png',
      seedreamWatermark: false,
      seedreamBackground: 'transparent',
    })).toMatchObject({
      provider: 'seedream',
      arkOptions: { outputFormat: 'png', watermark: false, background: 'transparent' },
    })
  })

  // Ark rejects `output_format: jpeg` together with `background: transparent` —
  // a JPEG cannot carry the alpha channel the transparent mode exists to produce.
  // The settings UI keeps the two controls independent, so the profile couples them.
  it('forces PNG output when the Seedream background is transparent', () => {
    expect(resolveProvider({
      provider: 'seedream',
      seedreamOutputFormat: 'jpeg',
      seedreamBackground: 'transparent',
    })).toMatchObject({
      arkOptions: { outputFormat: 'png', background: 'transparent' },
    })
    // An opaque background leaves the chosen format alone.
    expect(resolveProvider({
      provider: 'seedream',
      seedreamOutputFormat: 'jpeg',
      seedreamBackground: 'opaque',
    })).toMatchObject({
      arkOptions: { outputFormat: 'jpeg', background: 'opaque' },
    })
  })

  it('resolves DashScope profile', () => {
    expect(resolveProvider({ provider: 'dashscope' })).toEqual({
      provider: 'dashscope',
      apiKeyEnv: 'DASHSCOPE_API_KEY',
      endpoint: DEFAULT_DASHSCOPE_ENDPOINT,
      model: DEFAULT_DASHSCOPE_MODEL,
      imageSize: '1024*1024',
    })
  })

  it('resolves a credential-free ComfyUI profile', () => {
    expect(resolveProvider({ provider: 'comfyui' })).toEqual({
      provider: 'comfyui',
      baseURL: DEFAULT_COMFYUI_BASE_URL,
      workflows: [],
      timeoutMs: DEFAULT_COMFYUI_TIMEOUT_MS,
    })
  })
})

describe('openai-compat provider', () => {
  it('resolves the compat profile with its dedicated credential ref', () => {
    expect(resolveProvider({ provider: 'openai-compat', openaiCompatBaseURL: 'https://relay.example.com/v1', openaiCompatModel: 'flux-pro-1.1' })).toEqual({
      provider: 'openai-compat',
      apiKeyEnv: 'DSH_IMAGE_GEN_OPENAI_COMPAT_KEY',
      baseURL: 'https://relay.example.com/v1',
      model: 'flux-pro-1.1',
      imageSize: '1024x1024',
      editFormat: 'multipart',
      editExtra: {},
    })
  })

  it('carries the edit format and extra fields through to the profile (#41)', () => {
    expect(resolveProvider({
      provider: 'openai-compat',
      openaiCompatBaseURL: 'https://token.sensenova.cn/v1',
      openaiCompatModel: 'sensenova-u1.5-lite',
      openaiCompatEditFormat: 'jsonImageUrlArray',
      openaiCompatEditExtra: { watermark: false, prompt_extend: true },
    })).toMatchObject({
      provider: 'openai-compat',
      editFormat: 'jsonImageUrlArray',
      editExtra: { watermark: false, prompt_extend: true },
    })
  })

  it('requires a base URL but allows an empty model (server-side default)', () => {
    expect(() => resolveProvider({ provider: 'openai-compat' })).toThrow('base URL')
    expect(resolveProvider({ provider: 'openai-compat', openaiCompatBaseURL: 'https://relay.example.com/v1' }))
      .toMatchObject({ provider: 'openai-compat', model: '' })
  })

  it('routes per-call model overrides to the compat field', () => {
    const config = withProviderOverrides(
      { provider: 'openai-compat', openaiCompatBaseURL: 'https://relay.example.com/v1', openaiCompatModel: 'flux-pro-1.1', openaiCompatModels: ['flux-pro-1.1', 'qwen-image'] },
      undefined,
      'qwen-image',
    )
    expect(resolveProvider(config)).toMatchObject({ provider: 'openai-compat', model: 'qwen-image' })
  })

  it('normalizes multiple models and keeps the legacy default selectable', () => {
    expect(unwrap(Config({})).openaiCompatModels).toEqual([])
    expect(unwrap(Config({})).openaiCompatExcludedModels).toEqual([])
    expect(unwrap(Config({})).imageModelsExcluded).toEqual({})
    expect(unwrap(Config({ openaiCompatChannels: [{ id: 'relay', keyRef: 'K' }] })).openaiCompatChannels?.[0]?.excludedModels).toEqual([])
    expect(resolveOpenAICompatModels({ openaiCompatModel: ' image-2 ' })).toEqual(['image-2'])
    expect(resolveOpenAICompatModels({
      openaiCompatModel: 'image-2',
      openaiCompatModels: [' image-2.5 ', 'image-2', 'image-2.5', ''],
    })).toEqual(['image-2.5', 'image-2'])
    expect(resolveOpenAICompatModels({
      openaiCompatModel: 'image-2',
      openaiCompatModels: ['image-2.5'],
    })).toEqual(['image-2', 'image-2.5'])
    expect(resolveModelExclusions([' hidden ', 'selected', ''], ['selected'])).toEqual(['hidden'])
  })

  it('projects a named channel without changing the legacy default channel', () => {
    const config: Config = {
      provider: 'openai-compat',
      openaiCompatLabel: 'Legacy relay',
      openaiCompatBaseURL: 'https://legacy.example/v1',
      openaiCompatModel: 'legacy-model',
      openaiCompatModels: ['legacy-model'],
      openaiCompatExcludedModels: ['legacy-hidden'],
      openaiCompatChannels: [{
        id: 'relay-b', label: 'Relay B', keyRef: '', baseURL: 'https://relay-b.example/v1', model: 'relay-b-model',
        models: ['relay-b-model', 'relay-b-pro'], editModel: 'relay-b-edit', quality: 'high', qualityOptions: ['low', 'high'],
        excludedModels: ['relay-b-hidden'],
        extraBody: { watermark: false }, editSizeMode: 'selected', editFormat: 'jsonImageUrlArray', editExtra: { prompt_extend: true },
        sizes: { '16:9': { '2K': '2048x1152' } },
      }],
    }
    expect(resolveOpenAICompatChannels(config)).toMatchObject([
      { id: 'default', label: 'Legacy relay', keyRef: 'DSH_IMAGE_GEN_OPENAI_COMPAT_KEY', baseURL: 'https://legacy.example/v1', model: 'legacy-model', excludedModels: ['legacy-hidden'] },
      { id: 'relay-b', label: 'Relay B', keyRef: 'DSH_IMAGE_GEN_OPENAI_COMPAT_KEY_RELAY_B', baseURL: 'https://relay-b.example/v1', model: 'relay-b-model', excludedModels: ['relay-b-hidden'] },
    ])
    const scoped = withOpenAICompatChannel(config, 'relay-b')
    expect(scoped).toMatchObject({
      openaiCompatLabel: 'Relay B', openaiCompatBaseURL: 'https://relay-b.example/v1', openaiCompatModel: 'relay-b-model',
      openaiCompatExcludedModels: ['relay-b-hidden'],
      openaiCompatModels: ['relay-b-model', 'relay-b-pro'], openaiCompatEditModel: 'relay-b-edit', openaiCompatQuality: 'high',
      openaiCompatQualityOptions: ['low', 'high'], openaiCompatExtraBody: { watermark: false }, openaiCompatEditSizeMode: 'selected',
      openaiCompatEditFormat: 'jsonImageUrlArray', openaiCompatEditExtra: { prompt_extend: true }, openaiCompatActiveChannel: 'relay-b',
    })
    expect(resolveProvider(scoped)).toMatchObject({ baseURL: 'https://relay-b.example/v1', model: 'relay-b-model', editFormat: 'jsonImageUrlArray', editExtra: { prompt_extend: true } })
    expect(config.openaiCompatBaseURL).toBe('https://legacy.example/v1')
    expect(config.openaiCompatModel).toBe('legacy-model')
    expect(resolveOpenAICompatChannel({ ...config, openaiCompatActiveChannel: 'relay-b' }).id).toBe('relay-b')
    expect(() => resolveOpenAICompatChannel(config, 'missing')).toThrow('Unknown OpenAI-compatible channel')
  })

  it('passes the ModelScope async edit format through channels and resolveProvider (#140)', () => {
    const config: Config = {
      provider: 'openai-compat',
      openaiCompatBaseURL: 'https://api-inference.modelscope.cn/v1',
      openaiCompatModel: 'MiniMax/MiniMax-H3-Image',
      openaiCompatEditFormat: 'modelscopeAsync',
    }
    expect(resolveProvider(config)).toMatchObject({ provider: 'openai-compat', model: 'MiniMax/MiniMax-H3-Image', editFormat: 'modelscopeAsync' })
    const channelConfig: Config = {
      provider: 'openai-compat',
      openaiCompatChannels: [{
        id: 'modelscope', label: 'ModelScope', keyRef: '', baseURL: 'https://api-inference.modelscope.cn/v1',
        model: 'MiniMax/MiniMax-H3-Image', editFormat: 'modelscopeAsync',
      }],
    }
    const scoped = withOpenAICompatChannel(channelConfig, 'modelscope')
    expect(scoped.openaiCompatEditFormat).toBe('modelscopeAsync')
    expect(resolveProvider(scoped)).toMatchObject({ baseURL: 'https://api-inference.modelscope.cn/v1', editFormat: 'modelscopeAsync' })
    // Unrelated channels keep the standard multipart default.
    expect(resolveProvider({ provider: 'openai-compat', openaiCompatBaseURL: 'https://relay.example/v1', openaiCompatModel: 'm' }).editFormat).toBe('multipart')
  })
})

describe('xai and zhipu providers', () => {
  it('resolves the xai profile with its dedicated credential ref and defaults', () => {
    expect(resolveProvider({ provider: 'xai' })).toEqual({
      provider: 'xai',
      apiKeyEnv: 'XAI_API_KEY',
      baseURL: DEFAULT_XAI_BASE_URL,
      model: DEFAULT_XAI_MODEL,
      imageSize: '1024x1024',
    })
  })

  it('resolves the zhipu profile with its dedicated credential ref and defaults', () => {
    expect(resolveProvider({ provider: 'zhipu' })).toEqual({
      provider: 'zhipu',
      apiKeyEnv: 'ZHIPUAI_API_KEY',
      baseURL: DEFAULT_ZHIPU_BASE_URL,
      model: DEFAULT_ZHIPU_MODEL,
      imageSize: '1024x1024',
    })
  })

  it('honours configured endpoint and model overrides', () => {
    const config = withProviderOverrides(
      { provider: 'xai', xaiBaseURL: 'https://proxy.example.com/v1', xaiModel: 'grok-imagine-image-2.0' },
      undefined,
      'grok-imagine-image-2.0-alt',
    )
    expect(resolveProvider(config)).toMatchObject({ provider: 'xai', baseURL: 'https://proxy.example.com/v1', model: 'grok-imagine-image-2.0-alt' })
  })

  it('routes per-call model overrides to the zhipu field', () => {
    const config = withProviderOverrides({ provider: 'zhipu' }, undefined, 'glm-image-test')
    expect(resolveProvider(config)).toMatchObject({ provider: 'zhipu', model: 'glm-image-test' })
  })

  it('validates both providers through the schema with their defaults', () => {
    const xai = unwrap(Config({ provider: 'xai' }))
    expect(xai.xaiBaseURL).toBe(DEFAULT_XAI_BASE_URL)
    expect(xai.xaiModel).toBe(DEFAULT_XAI_MODEL)
    const zhipu = unwrap(Config({ provider: 'zhipu' }))
    expect(zhipu.zhipuBaseURL).toBe(DEFAULT_ZHIPU_BASE_URL)
    expect(zhipu.zhipuModel).toBe(DEFAULT_ZHIPU_MODEL)
  })
})

describe('openai-compat migration', () => {
  it('moves a legacy relay base URL into the compat row and re-points the default provider', () => {
    const migrated = migrateOpenAICompatConfig({
      provider: 'openai',
      openaiBaseURL: 'https://relay.example.com/v1',
      openaiModel: 'flux-pro-1.1',
    })
    expect(migrated).toMatchObject({
      provider: 'openai-compat',
      openaiBaseURL: DEFAULT_OPENAI_BASE_URL,
      openaiCompatBaseURL: 'https://relay.example.com/v1',
      openaiCompatModel: 'flux-pro-1.1',
      openaiCompatModels: ['flux-pro-1.1'],
    })
  })

  it('keeps the official row and other providers untouched', () => {
    const official = { provider: 'openai', openaiBaseURL: DEFAULT_OPENAI_BASE_URL, openaiModel: 'gpt-image-2' }
    expect(migrateOpenAICompatConfig(official)).toBe(official)
    const google = { provider: 'google' }
    expect(migrateOpenAICompatConfig(google)).toBe(google)
  })

  it('never overwrites an existing compat configuration', () => {
    const config = { provider: 'openai', openaiBaseURL: 'https://old-relay.example.com/v1', openaiCompatBaseURL: 'https://new-relay.example.com/v1', openaiCompatModel: 'qwen-image' }
    expect(migrateOpenAICompatConfig(config)).toBe(config)
  })

  it('migrates relay settings without hijacking a non-OpenAI default provider', () => {
    const migrated = migrateOpenAICompatConfig({ provider: 'google', openaiBaseURL: 'https://relay.example.com/v1', openaiModel: 'flux-pro-1.1' })
    expect(migrated).toMatchObject({
      provider: 'google',
      openaiCompatBaseURL: 'https://relay.example.com/v1',
      openaiCompatModel: 'flux-pro-1.1',
      openaiCompatModels: ['flux-pro-1.1'],
    })
  })
})

describe('ComfyUI workflow resolution', () => {
  const workflows = [
    { name: 'flux.json', json: '{"6":{"class_type":"CLIPTextEncode","inputs":{"text":"{{prompt}}"}}}' },
    { name: 'img2img.json', json: '{"1":{"class_type":"LoadImage","inputs":{"image":"{{image}}"}},"6":{"class_type":"CLIPTextEncode","inputs":{"text":"{{prompt}}"}}}' },
  ]

  it('prefers named workflows and resolves the configured active one', () => {
    expect(resolveProvider({ provider: 'comfyui', comfyuiWorkflows: workflows, comfyuiActiveWorkflow: 'img2img.json' })).toMatchObject({
      provider: 'comfyui',
      workflows,
      workflow: workflows[1],
    })
  })

  it('falls back to the first workflow when the active name is missing', () => {
    expect(resolveProvider({ provider: 'comfyui', comfyuiWorkflows: workflows, comfyuiActiveWorkflow: 'missing.json' }))
      .toMatchObject({ workflow: workflows[0] })
  })

  it('falls back to the legacy single-workflow fields', () => {
    expect(resolveProvider({ provider: 'comfyui', comfyuiWorkflowJson: '{"6":{}}', comfyuiWorkflowName: 'legacy.json' })).toMatchObject({
      workflows: [{ name: 'legacy.json', json: '{"6":{}}' }],
      workflow: { name: 'legacy.json', json: '{"6":{}}' },
    })
    expect(resolveProvider({ provider: 'comfyui', comfyuiWorkflowJson: '{"6":{}}' })).toMatchObject({
      workflows: [{ name: DEFAULT_COMFYUI_WORKFLOW_LABEL, json: '{"6":{}}' }],
    })
  })

  it('ignores malformed workflow entries instead of failing the profile', () => {
    const malformed = [
      { name: '', json: 'x' },
      { name: 'ok.json', json: 'y' },
      { json: 'z' },
      'nope',
    ] as never
    expect(resolveProvider({ provider: 'comfyui', comfyuiWorkflows: malformed })).toMatchObject({
      workflows: [{ name: 'ok.json', json: 'y' }],
    })
  })

  it('derives collision-free workflow labels for imports', () => {
    expect(uniqueComfyUIWorkflowName('flux.json', ['other.json'])).toBe('flux.json')
    expect(uniqueComfyUIWorkflowName('flux.json', ['flux.json'])).toBe('flux.json (2)')
    expect(uniqueComfyUIWorkflowName('flux.json', ['flux.json', 'flux.json (2)'])).toBe('flux.json (3)')
    expect(uniqueComfyUIWorkflowName('  ', [])).toBe(DEFAULT_COMFYUI_WORKFLOW_LABEL)
  })
})

describe('mergeComfyUIPrompt', () => {
  it('prepends the preset before the user prompt with one separator', () => {
    expect(mergeComfyUIPrompt('masterpiece, best quality', 'a cat')).toBe('masterpiece, best quality, a cat')
  })

  it('never doubles separators when the preset ends with commas or whitespace', () => {
    expect(mergeComfyUIPrompt('masterpiece, ', 'a cat')).toBe('masterpiece, a cat')
    expect(mergeComfyUIPrompt('masterpiece,', 'a cat')).toBe('masterpiece, a cat')
    expect(mergeComfyUIPrompt('masterpiece ;', 'a cat')).toBe('masterpiece, a cat')
  })

  it('reduces to the non-empty side', () => {
    expect(mergeComfyUIPrompt('', 'a cat')).toBe('a cat')
    expect(mergeComfyUIPrompt(undefined, 'a cat')).toBe('a cat')
    expect(mergeComfyUIPrompt('masterpiece', '')).toBe('masterpiece')
    expect(mergeComfyUIPrompt('  ', '  ')).toBe('')
  })
})

describe('resolveComfyUIWorkflows preset handling', () => {
  it('keeps trimmed presets on named entries and omits blank ones', () => {
    expect(resolveComfyUIWorkflows({ comfyuiWorkflows: [
      { name: 'a.json', json: 'x', presetPrompt: ' masterpiece, ' },
      { name: 'b.json', json: 'y', presetPrompt: '   ' },
    ] })).toEqual([
      { name: 'a.json', json: 'x', presetPrompt: 'masterpiece,' },
      { name: 'b.json', json: 'y' },
    ])
  })
})

describe('selectComfyUIWorkflow', () => {
  const workflows = [
    { name: 'gen.json', json: '{"gen":{}}' },
    { name: 'alt.json', json: '{"alt":{}}' },
  ]

  it('returns the active workflow when no name is requested', () => {
    expect(selectComfyUIWorkflow({ workflows, workflow: workflows[1] })).toBe(workflows[1])
    expect(selectComfyUIWorkflow({ workflows, workflow: workflows[1] }, '  ')).toBe(workflows[1])
  })

  it('resolves a requested workflow by exact name', () => {
    expect(selectComfyUIWorkflow({ workflows, workflow: workflows[0] }, 'alt.json')).toBe(workflows[1])
  })

  it('lists available workflows when the requested name is unknown', () => {
    expect(() => selectComfyUIWorkflow({ workflows, workflow: workflows[0] }, 'nope.json'))
      .toThrow('No ComfyUI workflow named "nope.json" is configured. Available workflows: gen.json, alt.json.')
  })

  it('explains the missing workflow before any ComfyUI request runs', () => {
    expect(() => selectComfyUIWorkflow({ workflows: [], workflow: undefined }))
      .toThrow('requires an imported workflow')
  })
})

describe('Config Schema validation', () => {
  it('defaults the cloud timeout to 150 seconds and exposes a live override', () => {
    expect(unwrap(Config({})).cloudTimeoutMs).toBe(150_000)
    const configured = Config({ cloudTimeoutMs: 240_000 })
    expect(configured.cloudTimeoutMs).toHaveProperty('get')
    expect(unwrap(configured).cloudTimeoutMs).toBe(240_000)
  })

  it.each([5_000, 3_600_000])('accepts the cloud timeout boundary %s', cloudTimeoutMs => {
    expect(unwrap(Config({ cloudTimeoutMs })).cloudTimeoutMs).toBe(cloudTimeoutMs)
  })

  it.each([4_999, 3_600_001])('rejects an out-of-range cloud timeout %s', cloudTimeoutMs => {
    expect(() => Config({ cloudTimeoutMs })).toThrow()
  })

  it('keeps native Google opt-in and exposes it as a live field', () => {
    expect(unwrap(Config({})).googleNative).toBe(false)
    const enabled = Config({ googleNative: true })
    expect(enabled.googleNative).toHaveProperty('get')
    expect(resolveProvider(unwrap(enabled))).toMatchObject({ provider: 'google', native: true })
  })

  it('exposes the opt-in composer pill as a live settings field', () => {
    expect(unwrap(Config({})).showProviderPill).toBe(false)
    const enabled = Config({ showProviderPill: true })
    expect(enabled.showProviderPill).toHaveProperty('get')
    expect(unwrap(enabled).showProviderPill).toBe(true)
    expect(unwrap(Config({})).showChatLauncher).toBe(true)
    const hidden = Config({ showChatLauncher: false })
    expect(hidden.showChatLauncher).toHaveProperty('get')
    expect(unwrap(hidden).showChatLauncher).toBe(false)
  })

  it('exposes the optional tldraw license key as a live settings field', () => {
    expect(unwrap(Config({})).tldrawLicenseKey).toBe('')
    const configured = Config({ tldrawLicenseKey: 'tldraw-abc123' })
    expect(configured.tldrawLicenseKey).toHaveProperty('get')
    expect(unwrap(configured).tldrawLicenseKey).toBe('tldraw-abc123')
  })

  it('validates provider: dashscope without rejection', () => {
    const validated = unwrap(Config({ provider: 'dashscope' }))
    expect(validated.provider).toBe('dashscope')
    expect(validated.dashscopeModel).toBe(DEFAULT_DASHSCOPE_MODEL)
    expect(validated.dashscopeEndpoint).toBe(DEFAULT_DASHSCOPE_ENDPOINT)
  })

  it('validates provider: comfyui and applies local defaults', () => {
    const validated = unwrap(Config({ provider: 'comfyui' }))
    expect(validated.provider).toBe('comfyui')
    expect(validated.comfyuiBaseURL).toBe(DEFAULT_COMFYUI_BASE_URL)
    expect(validated.comfyuiTimeoutMs).toBe(DEFAULT_COMFYUI_TIMEOUT_MS)
    expect(validated.comfyuiWorkflows).toEqual([])
    expect(validated.comfyuiActiveWorkflow).toBe('')
  })

  it('round-trips named workflows through the schema, defaulting blank presets', () => {
    const validated = unwrap(Config({
      provider: 'comfyui',
      comfyuiWorkflows: [{ name: 'a.json', json: '{}' }, { name: 'b.json', json: '{}', presetPrompt: 'masterpiece' }],
      comfyuiActiveWorkflow: 'a.json',
    }))
    expect(validated.comfyuiWorkflows).toEqual([
      { name: 'a.json', json: '{}', presetPrompt: '' },
      { name: 'b.json', json: '{}', presetPrompt: 'masterpiece' },
    ])
    expect(validated.comfyuiActiveWorkflow).toBe('a.json')
  })
})
