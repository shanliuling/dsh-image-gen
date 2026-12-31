import type { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import { DEFAULT_QWEN_TOKEN_PLAN_ENDPOINT, QWEN_TOKEN_PLAN_API_KEY_ENV } from '../src/shared.js'
import { discoverOfficialModels, forgetDiscoveredChannelModels } from '../src/channel-model-discovery.js'
import { studioProviderDefaultParams, restoreStudioProviderParams } from '../src/client/studio-session.js'
import { conversationRegenerateRequest } from '../src/client/conversation-regenerate.js'
import { describeStudio, generateFromStudio } from '../src/studio.js'
import { fetchOpenAIImageModels, probeProviderConnection, probeTarget } from '../src/test-route.js'

describe('Qwen Token Plan connection check and model discovery', () => {
  it('uses the subscription native origin and model list, with Bearer auth', () => {
    expect(probeTarget('qwen-token-plan', {}, 'sk-sp-test')).toEqual({
      url: 'https://token-plan.maas.qianwenaiapi.com/api/v1/models',
      headers: { authorization: 'Bearer sk-sp-test' },
    })
    expect(probeTarget('qwen-token-plan', {}, 'sk-sp-test').url).toBe(`${DEFAULT_QWEN_TOKEN_PLAN_ENDPOINT}/models`)
    expect(probeTarget('qwen-token-plan', { qwenTokenPlanEndpoint: 'https://plan.example/api/v1/' }, 'sk-sp-test').url).toBe('https://plan.example/api/v1/models')
  })

  it('reports missing key before contacting the server', async () => {
    await expect(probeProviderConnection('qwen-token-plan', {}, undefined)).resolves.toEqual({ ok: false, reason: 'missing-key' })
  })

  it('discovers only the plan catalog and keeps the selected endpoint and credential', async () => {
    const image = Buffer.from('iVBORw0KGgo=', 'base64')
    const ctx = { credentials: { resolve: vi.fn(async (name: string) => name === QWEN_TOKEN_PLAN_API_KEY_ENV ? { value: 'sk-sp-plan' } : undefined) } } as unknown as Context
    const api = 'https://plan.example/api/v1/models'
    const fetchMock = vi.fn(async (url: string | URL | Request) => new Response(JSON.stringify({
      data: [{ id: 'qwen-image-3.0-pro' }, { id: 'qwen-image-3.5' }, { id: 'qwen-image-3.0' }, { id: 'qwen3-vl' }], models: [],
    }), { headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    const config = { provider: 'qwen-token-plan' as const, qwenTokenPlanEndpoint: 'https://plan.example/api/v1/' }
    await expect(fetchOpenAIImageModels('qwen-token-plan', config, 'sk-sp-plan')).resolves.toEqual({ ok: true, models: ['qwen-image-3.0-pro', 'qwen-image-3.5'] })
    expect(fetchMock.mock.calls[0]?.[0]).toBe(api)
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('authorization')).toBe('Bearer sk-sp-plan')
    await expect(discoverOfficialModels(ctx, config, 'qwen-token-plan')).resolves.toEqual(['qwen-image-3.0-pro', 'qwen-image-3.5'])
    forgetDiscoveredChannelModels()
  })
})

afterEach(async () => {
  // describeStudio may have launched background model discovery; let it settle
  // before restoring fetch and clear the shared cache for the next test.
  await new Promise(resolve => setTimeout(resolve, 0))
  forgetDiscoveredChannelModels()
  vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks()
})

describe('workbench with Qwen Token Plan', () => {
  const image = Buffer.from('iVBORw0KGgo=', 'base64')
  function setup(value: string | undefined) {
    const ctx = {
      credentials: { resolve: vi.fn(async () => value === undefined ? undefined : { value }) },
      attachments: {
        imageLimits: { maxImageBytes: 1024 * 1024, mediaTypes: ['image/png'] },
        readImage: vi.fn(async () => ({ data: image, ref: { mediaType: 'image/png' } })),
        validateImage: vi.fn(async () => {}),
        saveImage: vi.fn(async ({ mediaType }) => ({ attachmentId: 'sha256:result', mediaType, bytes: image.length, width: 1, height: 1 })),
      },
      logger: { warn: vi.fn() },
    } as unknown as Context
    return ctx
  }
  /** Keep describeStudio's background catalog probes offline in unit tests. */
  function stubDiscovery() {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const href = String(url)
      if (href.endsWith('/models') || href.includes('generativelanguage.googleapis.com')) {
        return new Response(JSON.stringify({ data: [] }), { headers: { 'content-type': 'application/json' } })
      }
      return Response.json({ output: { choices: [{ message: { content: [{ image: 'https://result.example/generated.png' }] } }] } })
    })
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  it('offers generation and editing as one configured provider for the existing key only', async () => {
    stubDiscovery()
    const ctx = setup('sk-sp-plan')
    ctx.credentials.resolve = vi.fn(async (name: string) => name === QWEN_TOKEN_PLAN_API_KEY_ENV ? { value: 'sk-sp-plan' } : undefined) as never
    const description = await describeStudio(ctx, { provider: 'qwen-token-plan' }, undefined, { comfyui: false })
    const plan = description.providers.find(profile => profile.provider === 'qwen-token-plan')
    expect(description.activeProvider).toBe('qwen-token-plan')
    expect(plan).toMatchObject({ model: 'qwen-image-3.0-pro', configured: true, supportsEditing: true })
    expect(plan?.modelOptions).toBeUndefined()
    expect(JSON.stringify(description)).not.toContain('sk-sp-plan')
    expect(description.providers.find(profile => profile.provider === 'dashscope')?.configured).toBe(false)
  })

  it('does not call the model configured unless the plan credential is available', async () => {
    stubDiscovery()
    vi.stubEnv(QWEN_TOKEN_PLAN_API_KEY_ENV, '')
    const ctx = setup(undefined)
    ctx.credentials.resolve = vi.fn(async () => undefined) as never
    try {
      const description = await describeStudio(ctx, { provider: 'qwen-token-plan' }, undefined, { comfyui: false })
      expect(description.providers.find(profile => profile.provider === 'qwen-token-plan')?.configured).toBe(false)
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('uses the exact credential reference without accepting unrelated provider keys', async () => {
    stubDiscovery()
    const ctx = setup('sk-sp-plan')
    ctx.credentials.resolve = vi.fn(async (name: string) => name === credentialRef(QWEN_TOKEN_PLAN_API_KEY_ENV) ? { value: 'sk-sp-plan' } : undefined) as never
    const description = await describeStudio(ctx, { provider: 'qwen-token-plan' }, undefined, { comfyui: false })
    expect(description.providers.find(profile => profile.provider === 'qwen-token-plan')?.configured).toBe(true)
    expect(description.providers.find(profile => profile.provider === 'dashscope')?.configured).toBe(false)
  })

  it('regenerates a plan image with its native model, aspect ratio, and tier', () => {
    expect(conversationRegenerateRequest({ provider: 'qwen-token-plan', model: 'qwen-image-3.0-pro', output: '2016x864' }, '  keep the mountains  ')).toMatchObject({
      mode: 'generate', provider: 'qwen-token-plan', model: 'qwen-image-3.0-pro', prompt: 'keep the mountains', ratio: '21:9', quality: '2K',
    })
    expect(conversationRegenerateRequest({ provider: 'qwen-token-plan', model: 'wan2.7-image-pro', output: '1024*1024' }, 'brighter sky'))
      .toMatchObject({ provider: 'qwen-token-plan', model: 'wan2.7-image-pro', ratio: '1:1', quality: '1K' })
    expect(conversationRegenerateRequest({ provider: 'qwen-token-plan', model: 'qwen-image-3.0-pro', output: '1024x1280' }, 'portrait'))
      .toMatchObject({ ratio: '4:5', quality: '1K' })
    expect(conversationRegenerateRequest({ provider: 'qwen-token-plan', model: 'qwen-image-3.0-pro', output: '1280x1024' }, 'landscape'))
      .toMatchObject({ ratio: '5:4', quality: '1K' })
    expect(conversationRegenerateRequest({ provider: 'qwen-token-plan', model: 'qwen-image-3.0-pro', output: '512x640' }, 'small'))
      .toMatchObject({ ratio: '4:5', quality: '512' })
  })

  it('routes a Wan default with a Qwen 512 selection and rejects its offered-but-invalid sized pair', async () => {
    const image = Buffer.from('iVBORw0KGgo=', 'base64')
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      if (String(url).endsWith('/models')) return new Response(JSON.stringify({ data: [] }), { headers: { 'content-type': 'application/json' } })
      return Response.json({ output: { choices: [{ message: { content: [{ image: `data:image/png;base64,${image.toString('base64')}` }] } }] } })
    })
    vi.stubGlobal('fetch', fetchMock)
    const ctx = setup('sk-sp-plan')
    ctx.credentials.resolve = vi.fn(async (name: string) => name === QWEN_TOKEN_PLAN_API_KEY_ENV ? { value: 'sk-sp-plan' } : undefined) as never
    const config = {
      provider: 'qwen-token-plan' as const,
      qwenTokenPlanModel: 'wan2.7-image-pro',
      imageModels: { 'qwen-token-plan': ['qwen-image-3.0-pro', 'wan2.7-image-pro'] },
    }
    const description = await describeStudio(ctx, config, undefined, { comfyui: false })
    const profile = description.providers.find(entry => entry.provider === 'qwen-token-plan')!
    expect(profile.qualityOptions.map(option => option.value)).toEqual(['1K', '2K'])
    expect(profile.modelCapabilities?.['qwen-image-3.0-pro']?.qualityOptions.map(option => option.value)).toEqual(['512', '1K', '2K'])
    const result = await generateFromStudio(ctx, config, {
      mode: 'generate', provider: 'qwen-token-plan', model: 'qwen-image-3.0-pro', prompt: 'a winter fox', ratio: '4:5', quality: '512',
    }, new AbortController().signal)
    expect(result.output).toBe('512x640')
    const generationCalls = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/services/aigc/multimodal-generation/generation'))
    expect(generationCalls).toHaveLength(1)
    const [, init] = generationCalls[0]!
    expect(JSON.parse(String(init?.body))).toMatchObject({ model: 'qwen-image-3.0-pro', parameters: { size: '512*640' } })
    fetchMock.mockClear()
    await expect(generateFromStudio(ctx, config, {
      mode: 'generate', provider: 'qwen-token-plan', model: 'qwen-image-3.0-pro', prompt: 'fox', ratio: '1:1', quality: 'standard',
    }, new AbortController().signal)).resolves.toMatchObject({ output: '1024x1024' })
    await expect(generateFromStudio(ctx, config, {
      mode: 'generate', provider: 'qwen-token-plan', model: 'wan2.7-image-pro', prompt: 'fox', ratio: '1:1', quality: '512',
    }, new AbortController().signal)).rejects.toThrow('清晰度')
  })

  it('reports an allowed Google fallback model as configured when googleModel is empty', async () => {
    stubDiscovery()
    const ctx = setup('google-key')
    const description = await describeStudio(ctx, {
      provider: 'google', googleModel: '', imageModels: { google: ['gemini-3-pro-image'] },
    }, undefined, { comfyui: false })
    expect(description.providers.find(profile => profile.provider === 'google')).toMatchObject({ configured: true, model: 'gemini-3-pro-image' })
  })

  it('validates a discovered Qwen model against Qwen capabilities even when Wan is the saved default', async () => {
    const image = Buffer.from('iVBORw0KGgo=', 'base64')
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const href = String(url)
      if (href.endsWith('/models')) return new Response(JSON.stringify({ data: [{ id: 'qwen-image-3.0-pro' }, { id: 'qwen-image-3.5' }] }), { headers: { 'content-type': 'application/json' } })
      return Response.json({ output: { choices: [{ message: { content: [{ image: `data:image/png;base64,${image.toString('base64')}` }] } }] } })
    })
    vi.stubGlobal('fetch', fetchMock)
    forgetDiscoveredChannelModels()
    const ctx = setup('sk-sp-plan')
    ctx.credentials.resolve = vi.fn(async (name: string) => name === QWEN_TOKEN_PLAN_API_KEY_ENV ? { value: 'sk-sp-plan' } : undefined) as never
    const config = { provider: 'qwen-token-plan' as const, qwenTokenPlanModel: 'wan2.7-image-pro' }
    try {
      await discoverOfficialModels(ctx, config, 'qwen-token-plan')
      const description = await describeStudio(ctx, config, undefined, { comfyui: false })
      const profile = description.providers.find(entry => entry.provider === 'qwen-token-plan')!
      expect(profile.modelOptions?.map(option => option.value)).toEqual(['wan2.7-image-pro', 'qwen-image-3.0-pro', 'qwen-image-3.5'])
      expect(profile.modelCapabilities?.['qwen-image-3.5']?.qualityOptions.map(option => option.value)).toEqual(['512', '1K', '2K'])
      await expect(generateFromStudio(ctx, config, {
        mode: 'generate', provider: 'qwen-token-plan', model: 'qwen-image-3.5', prompt: 'a winter fox', ratio: '4:5', quality: '512',
      }, new AbortController().signal)).resolves.toMatchObject({ model: 'qwen-image-3.5', output: '512x640' })
    } finally {
      forgetDiscoveredChannelModels()
    }
  })

  it('uses the selected model capabilities when restoring remembered picker parameters', () => {
    const wanDefault = {
      provider: 'qwen-token-plan', label: 'Qwen Token Plan', configured: true, supportsEditing: true,
      ratioOptions: [{ value: '1:1', label: '1:1' }], qualityOptions: [{ value: '1K', label: '1K' }, { value: '2K', label: '2K' }],
      defaultRatio: '1:1', defaultQuality: '1K',
      modelCapabilities: {
        'wan2.7-image-pro': { ratioOptions: [{ value: '1:1', label: '1:1' }], qualityOptions: [{ value: '1K', label: '1K' }, { value: '2K', label: '2K' }], defaultRatio: '1:1', defaultQuality: '1K' },
        'qwen-image-3.0-pro': { ratioOptions: [{ value: '1:1', label: '1:1' }], qualityOptions: [{ value: '512', label: '512' }, { value: '1K', label: '1K' }, { value: '2K', label: '2K' }], defaultRatio: '1:1', defaultQuality: '1K' },
      },
    } as never
    expect(studioProviderDefaultParams(wanDefault)).toMatchObject({ quality: '1K' })
    const qwen = { ...wanDefault as Record<string, unknown>, model: 'qwen-image-3.0-pro' } as never
    expect(restoreStudioProviderParams(qwen, { ratio: '1:1', quality: '512', resolution: '512', generationQuality: '512', watermark: 'default' } as never).quality).toBe('512')
  })

  it('keeps the model entered in Studio instead of falling back to a DashScope or default model', async () => {
    stubDiscovery()
    const ctx = setup('sk-sp-plan')
    ctx.credentials.resolve = vi.fn(async (name: string) => name === QWEN_TOKEN_PLAN_API_KEY_ENV ? { value: 'sk-sp-plan' } : undefined) as never
    const description = await describeStudio(ctx, { provider: 'qwen-token-plan', dashscopeModel: 'qwen-image-3.0', qwenTokenPlanModel: 'qwen-image-3.5' })
    expect(description.providers.find(profile => profile.provider === 'qwen-token-plan')).toMatchObject({ model: 'qwen-image-3.5', configured: true })
    expect(description.providers.find(profile => profile.provider === 'dashscope')).toMatchObject({ model: 'qwen-image-3.0', configured: false })
  })

  it.each(['generate', 'edit'] as const)('routes %s to the plan API and respects selected ratio/size', async mode => {
    const api = `${DEFAULT_QWEN_TOKEN_PLAN_ENDPOINT}/services/aigc/multimodal-generation/generation`
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ output: { choices: [{ message: { content: [{ image: `data:image/png;base64,${image.toString('base64')}` }] } }] } }), { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    const ctx = setup('sk-sp-plan')
    const input = {
      mode, provider: 'qwen-token-plan' as const, model: 'qwen-image-3.0-pro', prompt: 'a winter fox',
      ratio: '4:3', quality: '2K',
      ...(mode === 'edit' ? { reference: { mediaType: 'image/png' as const, data: image.toString('base64') } } : {}),
    }
    const result = await generateFromStudio(ctx, { saveToWorkspace: false }, input, new AbortController().signal)
    expect(result).toMatchObject({ provider: 'qwen-token-plan', model: 'qwen-image-3.0-pro', output: '2048x1536' })
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe(api)
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer sk-sp-plan')
    const body = JSON.parse(String(init?.body))
    expect(body.model).toBe('qwen-image-3.0-pro')
    expect(body.parameters.size).toBe('2048*1536')
    expect(body.input.messages[0].content).toHaveLength(mode === 'edit' ? 2 : 1)
  })

  it('rejects a model that is not in the plan catalog before sending it', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const ctx = setup('sk-sp-plan')
    await expect(generateFromStudio(ctx, {}, { mode: 'generate', provider: 'qwen-token-plan', model: 'qwen-image-3.0', prompt: 'fox', ratio: '1:1', quality: '1K' }, new AbortController().signal))
      .rejects.toThrow('模型配置已变化')
    expect(fetchMock).not.toHaveBeenCalled()

  })
})
