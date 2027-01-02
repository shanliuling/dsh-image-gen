import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import type { AddressInfo } from 'node:net'
import { DEFAULT_GOOGLE_MODEL, DEFAULT_OPENAI_MODEL, DEFAULT_SEEDREAM_MODEL, DEFAULT_DASHSCOPE_MODEL, DEFAULT_XAI_MODEL, DEFAULT_ZHIPU_MODEL } from '../src/config.js'
import { channelSelectsGif, generateFromStudio, runPool, studioProfile, describeStudio, openAIRequestSize, withGenerationModel } from '../src/studio.js'
import { parseStudioGenerateRequest, serveStudio } from '../src/studio-route.js'
import { SUBSCRIPTION_PROVIDERS, DEFAULT_SUBSCRIPTION_MODELS, SUBSCRIPTION_TIMEOUT_MS, STUDIO_PROVIDERS, CLOUD_IMAGE_PROVIDERS, studioModelForMode, studioModelOptionsForMode, studioWatermarkCapability, type StudioProvider, type SubscriptionProvider } from '../src/shared.js'
import { comfyUIStudioOnline, comfyUIStudioProfile, comfyUIStudioTimeoutMs } from '../src/studio-comfyui.js'
import { PROVIDER_DEFAULT_QUALITY } from '../src/openai-output.js'
import { CLOUD_CAPABILITIES, SUBSCRIPTION_CAPABILITIES, cloudCapability } from '../src/capabilities.js'
import type { SubscriptionManager, SubscriptionVendor } from '../src/subscription/manager.js'
import {
  fetchAttachmentBlob,
  clearAttachmentCache,
  evictAttachmentCache,
  getCacheMetrics,
  MAX_CACHE_COUNT,
} from '../src/client/image-cache.js'
import { formatRelativeTime, downloadBlobUrl } from '../src/client/browser-image-utils.js'
import { canRegenerateProvider, conversationRegenerateRequest, gifOutputRequest } from '../src/client/conversation-regenerate.js'
import { gifBytes } from './gif-fixture.js'
import {
  appendConversationImageRevision,
  loadConversationImageRevisionChain,
  selectConversationImageRevision,
} from '../src/client/conversation-image-revisions.js'
import { imageVersionKey } from '../src/client/image-result-node.js'
import { buildComparisonTargets, comparisonOptionUnion, comparisonReferenceLimit, comparisonReferencesCompatible, comparisonTargetKey, expandComparisonProfiles, initialComparisonProviders, runComparisonJobs } from '../src/client/multi-model-compare.js'
import { isSettingsActionableError } from '../src/client/studio-view.js'
import { comfyUIStatusKey } from '../src/client/studio-helpers.js'
import { studioT } from '../src/client/studio-i18n.js'

describe('multi-model comparison planning', () => {
  const profiles = [
    studioProfile({}, 'google', true),
    studioProfile({}, 'openai', true),
    studioProfile({}, 'seedream', true),
    studioProfile({}, 'dashscope', false),
  ]

  it('starts with the active provider and one additional configured model', () => {
    expect(initialComparisonProviders(profiles, 'openai')).toEqual(['openai', 'google'])
  })

  it('keeps named compat channels as independent comparison targets', () => {
    const config = {
      openaiCompatBaseURL: 'https://legacy.example/v1', openaiCompatModel: 'legacy-model',
      openaiCompatChannels: [{ id: 'relay-b', label: 'Relay B', keyRef: '', baseURL: 'https://relay-b.example/v1', model: 'relay-b-model' }],
    }
    const channelProfiles = [
      studioProfile(config, 'openai-compat', true, 'default'),
      studioProfile(config, 'openai-compat', true, 'relay-b'),
    ]
    expect(initialComparisonProviders(channelProfiles, 'openai-compat', 'relay-b')).toEqual(['openai-compat:relay-b', 'openai-compat:default'])
    expect(buildComparisonTargets(channelProfiles, ['openai-compat:default', 'openai-compat:relay-b'], '1:1', 'standard')
      .map(target => target.profile.channel)).toEqual(['default', 'relay-b'])
  })

  it('maps unsupported shared settings to each provider default', () => {
    const targets = buildComparisonTargets(profiles, ['google', 'openai', 'seedream', 'dashscope'], '16:9', '4K')
    expect(targets.map(target => ({
      provider: target.profile.provider,
      ratio: target.ratio,
      quality: target.quality,
      adjusted: target.adjusted,
    }))).toEqual([
      { provider: 'google', ratio: '16:9', quality: '4K', adjusted: false },
      // openai speaks 16:9 now but tops out at low/medium/high, so only the
      // quality falls back to its default.
      { provider: 'openai', ratio: '16:9', quality: 'auto', adjusted: true },
      // Seedream 5.0 pro tops out at 2K.
      { provider: 'seedream', ratio: '16:9', quality: '2K', adjusted: true },
    ])
  })

  it('unions configured profile options for the shared comparison pickers in canonical order', () => {
    const chatgptSub = {
      provider: 'chatgpt-sub' as StudioProvider,
      label: 'ChatGPT 订阅',
      model: DEFAULT_SUBSCRIPTION_MODELS['chatgpt-sub'],
      configured: true,
      supportsEditing: true,
      ...SUBSCRIPTION_CAPABILITIES['chatgpt-sub'],
    }
    const unionProfiles = [...profiles, chatgptSub]
    expect(comparisonOptionUnion(unionProfiles, 'ratioOptions').map(option => option.value)).toEqual([
      'auto', '1:1', '3:2', '2:3', '4:3', '3:4', '4:5', '5:4', '16:9', '9:16', '21:9',
    ])
    // dashscope is signed out above, so its 512/1K/2K tiers stay out of the union.
    expect(comparisonOptionUnion(unionProfiles, 'qualityOptions').map(option => option.value)).toEqual([
      'auto', '1K', '1.5K', '2K', '4K', 'low', 'medium', 'high', 'xhigh', 'max',
    ])
  })
})

describe('image workbench provider capabilities', () => {
  it('exposes only parameters implemented by each cloud adapter', () => {
    const google = studioProfile({}, 'google', true)
    expect(google).toMatchObject({ model: DEFAULT_GOOGLE_MODEL, defaultRatio: '1:1', defaultQuality: '1K', configured: true })
    expect(google.ratioOptions.map(option => option.value)).toEqual(['1:1', '3:2', '2:3', '4:3', '3:4', '4:5', '5:4', '16:9', '9:16', '21:9'])
    expect(google.qualityOptions.map(option => option.value)).toEqual(['1K', '2K', '4K'])

    const openai = studioProfile({}, 'openai', false)
    expect(openai).toMatchObject({ model: DEFAULT_OPENAI_MODEL, defaultRatio: '1:1', defaultQuality: 'auto', configured: false })
    expect(openai.ratioOptions.map(option => option.value)).toEqual(['1:1', '3:2', '2:3', '4:3', '3:4', '16:9', '9:16'])
    expect(openai.qualityOptions.map(option => option.value)).toEqual(['auto', 'low', 'medium', 'high', 'xhigh', 'max'])
    expect(studioProfile({ openaiModel: 'gpt-image-1' }, 'openai', true).qualityOptions.map(option => option.value))
      .toEqual(['auto', 'low', 'medium', 'high'])

    const seedream = studioProfile({}, 'seedream', true)
    expect(seedream).toMatchObject({ model: DEFAULT_SEEDREAM_MODEL, defaultRatio: 'auto', defaultQuality: '2K', configured: true })
    // Seedream 5.5 takes 1K/1.5K/2K; the earlier models keep 2K/3K/4K, where
    // 1K used to be a guaranteed upstream error.
    expect(seedream.ratioOptions.map(o => o.value)).toEqual(['auto', '1:1', '4:3', '3:4', '16:9', '9:16', '3:2', '2:3', '21:9'])
    expect(seedream.qualityOptions.map(o => o.value)).toEqual(['1K', '1.5K', '2K'])
    expect(studioProfile({ seedreamModel: 'doubao-seedream-5-5-261028' }, 'seedream', true).qualityOptions.map(o => o.value)).toEqual(['1K', '1.5K', '2K'])
    expect(studioProfile({ seedreamModel: 'doubao-seedream-5-5-261028-lite' }, 'seedream', true).qualityOptions.map(o => o.value)).toEqual(['2K', '3K', '4K'])
    expect(studioProfile({ seedreamModel: 'doubao-seedream-4-0-250828' }, 'seedream', true).qualityOptions.map(o => o.value)).toEqual(['2K', '3K', '4K'])
    // A saved retired model, the former default among them, runs on its replacement.
    expect(studioProfile({ seedreamModel: 'doubao-seedream-5-0-260128' }, 'seedream', true).model).toBe(DEFAULT_SEEDREAM_MODEL)

    const selected = studioProfile({
      seedreamModel: DEFAULT_SEEDREAM_MODEL,
      imageModels: { seedream: [DEFAULT_SEEDREAM_MODEL, 'doubao-seedream-5-0-flash-260915'] },
    }, 'seedream', true)
    expect(selected.modelOptions?.map(option => option.value)).toEqual([
      DEFAULT_SEEDREAM_MODEL, 'doubao-seedream-5-0-flash-260915',
    ])

    const dashscope = studioProfile({}, 'dashscope', true)
    expect(dashscope).toMatchObject({ model: DEFAULT_DASHSCOPE_MODEL, defaultRatio: '1:1', defaultQuality: '1K', configured: true })
    expect(dashscope.ratioOptions.map(o => o.value)).toEqual(['1:1', '3:2', '2:3', '4:3', '3:4', '4:5', '5:4', '16:9', '9:16', '21:9'])
    expect(dashscope.qualityOptions.map(o => o.value)).toEqual(['512', '1K', '2K'])

    // xAI takes aspect_ratio+resolution, not size — the profile must not offer
    // pixel tiers it cannot express.
    const xai = studioProfile({}, 'xai', true)
    expect(xai).toMatchObject({ model: DEFAULT_XAI_MODEL, defaultRatio: 'auto', defaultQuality: '1k', configured: true })
    expect(xai.ratioOptions.map(o => o.value)).toEqual(['auto', '1:1', '3:2', '2:3', '4:3', '3:4', '16:9', '9:16', '21:9'])
    expect(xai.qualityOptions.map(o => o.value)).toEqual(['1k', '2k'])

    const zhipu = studioProfile({}, 'zhipu', true)
    expect(zhipu).toMatchObject({ model: DEFAULT_ZHIPU_MODEL, defaultRatio: '1:1', defaultQuality: 'hd', configured: true })
    expect(zhipu.ratioOptions.map(o => o.value)).toEqual(['1:1', '3:2', '2:3', '4:3', '3:4', '16:9', '9:16'])
    expect(zhipu.qualityOptions.map(o => o.value)).toEqual(['hd'])
  })

  it('selects the Wan 2.7 DashScope capability without the sub-minimum 512 tier', () => {
    const wan = cloudCapability('dashscope', 'wan2.7-image')
    expect(wan.qualityOptions.map(option => option.value)).toEqual(['1K', '2K'])
    expect(wan.defaultQuality).toBe('1K')
    expect(wan.sizeFor?.('16:9', '512')).toBe('1664x928')
    expect(wan.sizeFor?.('16:9', 'standard')).toBe('1664x928')
    expect(wan.sizeFor?.('16:9', 'unknown')).toBe('1664x928')
    expect(cloudCapability('dashscope', 'wan2.7-image-pro').qualityOptions.map(option => option.value)).toEqual(['1K', '2K'])
    expect(cloudCapability('dashscope', 'qwen-image-3.0')).toBe(CLOUD_CAPABILITIES.dashscope)
  })

  it('sends DashScope 1:1 sizes from 512 through 2048 and keeps the historical mid size', async () => {
    const cap = CLOUD_CAPABILITIES.dashscope
    const minArea = 512 * 512
    const maxArea = 2048 * 2048
    for (const ratio of cap.ratioOptions.map(option => option.value)) {
      for (const quality of ['512', '1K', '2K', 'standard']) {
        const size = cap.sizeFor?.(ratio, quality)
        expect(size, `${ratio} ${quality}`).toMatch(/^\d+x\d+$/)
        const [width, height] = size!.split('x').map(Number)
        expect(width! * height!, size).toBeGreaterThanOrEqual(minArea)
        expect(width! * height!, size).toBeLessThanOrEqual(maxArea)
        expect(Math.max(width!, height!), size).toBeLessThanOrEqual(2048)
      }
    }
    expect(cap.sizeFor?.('1:1', '512')).toBe('512x512')
    expect(cap.sizeFor?.('1:1', '1K')).toBe('1024x1024')
    expect(cap.sizeFor?.('1:1', 'standard')).toBe('1024x1024')
    expect(cap.sizeFor?.('1:1', '2K')).toBe('2048x2048')

    const ctx = studioCtx()
    ctx.credentials.resolve.mockResolvedValue({ value: 'dash-key' })
    const fetch = vi.fn(async (url: unknown) => {
      if (String(url) === 'https://result.example/image.png') return new Response(Buffer.from(TINY_PNG, 'base64'), { headers: { 'content-type': 'image/png' } })
      return new Response(JSON.stringify({ output: { choices: [{ message: { content: [{ image: 'https://result.example/image.png' }] } }] } }), { headers: { 'content-type': 'application/json' } })
    })
    vi.stubGlobal('fetch', fetch)
    const signal = new AbortController().signal
    const base = { mode: 'generate' as const, provider: 'dashscope' as const, model: DEFAULT_DASHSCOPE_MODEL, prompt: 'square', ratio: '1:1' }
    for (const [quality, size] of [['2K', '2048*2048'], ['512', '512*512'], ['standard', '1024*1024'], ['1K', '1024*1024']] as const) {
      fetch.mockClear()
      const result = await generateFromStudio(ctx, { saveToWorkspace: false }, { ...base, quality }, signal)
      expect(result.output).toBe(size.replace('*', 'x'))
      const body = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))
      expect(body.parameters.size).toBe(size)
    }
  })

  it('keeps ComfyUI out of the cloud profile builder (it has its own workflow rows)', () => {
    expect(() => studioProfile({}, 'comfyui' as never, true)).toThrow()
  })

  it('lists subscription channels after the cloud rows, then ComfyUI', () => {
    expect(STUDIO_PROVIDERS).toEqual([...CLOUD_IMAGE_PROVIDERS, ...SUBSCRIPTION_PROVIDERS, 'comfyui'])
  })
})

describe('image workbench request validation', () => {
  const base = {
    mode: 'generate' as const,
    provider: 'google' as const,
    model: DEFAULT_GOOGLE_MODEL,
    prompt: '  a warm editorial portrait  ',
    ratio: '2:3',
    quality: '2K',
  }

  it('normalizes a cloud generation request', () => {
    expect(parseStudioGenerateRequest(base)).toEqual({ ...base, prompt: 'a warm editorial portrait' })
  })

  it('accepts a compat channel id and rejects it for other providers', () => {
    expect(parseStudioGenerateRequest({ ...base, provider: 'openai-compat', model: 'relay-image', channel: ' relay-b ' }))
      .toMatchObject({ provider: 'openai-compat', channel: 'relay-b' })
    expect(() => parseStudioGenerateRequest({ ...base, channel: 'relay-b' })).toThrow('仅 OpenAI 兼容 Provider 支持选择渠道')
  })

  it('requires a valid reference for image editing', () => {
    expect(() => parseStudioGenerateRequest({ ...base, mode: 'edit' })).toThrow('参考图')
    expect(parseStudioGenerateRequest({
      ...base,
      mode: 'edit',
      reference: {
        attachment: {
          attachmentId: 'sha256:image', mediaType: 'image/png', bytes: 8, width: 32, height: 32,
        },
      },
    })).toMatchObject({ mode: 'edit', reference: { attachment: { attachmentId: 'sha256:image' } } })
  })

  it('supports multiple references for image editing and enforces 5 images max', () => {
    const ref = {
      attachment: {
        attachmentId: 'sha256:image', mediaType: 'image/png' as const, bytes: 8, width: 32, height: 32,
      },
    }
    const result = parseStudioGenerateRequest({
      ...base,
      mode: 'edit',
      references: [ref, ref],
    })
    expect(result.references).toHaveLength(2)
    expect(() => parseStudioGenerateRequest({
      ...base,
      mode: 'edit',
      references: [ref, ref, ref, ref, ref, ref],
    })).toThrow('5')
  })

  it('accepts ComfyUI with an optional fixed seed and accepts long prompts', () => {
    expect(parseStudioGenerateRequest({ ...base, provider: 'comfyui', model: 'flux', quality: 'workflow', seed: 42 }))
      .toMatchObject({ provider: 'comfyui', model: 'flux', seed: 42 })
    expect(() => parseStudioGenerateRequest({ ...base, seed: 42 })).toThrow('仅 ComfyUI 支持固定种子')
    expect(() => parseStudioGenerateRequest({ ...base, provider: 'comfyui', model: 'flux', seed: -1 })).toThrow('种子')
    expect(() => parseStudioGenerateRequest({ ...base, provider: 'comfyui', model: 'flux', seed: 1.5 })).toThrow('种子')
    expect(() => parseStudioGenerateRequest({ ...base, provider: 'comfyui', model: 'flux', seed: 2 ** 32 })).toThrow('种子')
    expect(() => parseStudioGenerateRequest({ ...base, provider: 'nope' as never })).toThrow('Provider')
    expect(() => parseStudioGenerateRequest({ ...base, prompt: '' })).toThrow('请输入提示词')
    expect(parseStudioGenerateRequest({ ...base, prompt: 'x'.repeat(20_000) })).toMatchObject({ prompt: 'x'.repeat(20_000) })
  })

  it('preserves valid workspaceRoot when provided', () => {
    const result = parseStudioGenerateRequest({
      ...base,
      workspaceRoot: 'D:\\z\\standalone',
    })
    expect(result.workspaceRoot).toBe('D:\\z\\standalone')
  })

  it('validates image generation count (1 to 4)', () => {
    expect(parseStudioGenerateRequest({ ...base, count: 1 })).toMatchObject({ count: 1 })
    expect(parseStudioGenerateRequest({ ...base, count: 4 })).toMatchObject({ count: 4 })
    expect(parseStudioGenerateRequest({ ...base })).not.toHaveProperty('count')

    expect(() => parseStudioGenerateRequest({ ...base, count: 0 })).toThrow('生成数量仅支持 1 到 4 张')
    expect(() => parseStudioGenerateRequest({ ...base, count: 5 })).toThrow('生成数量仅支持 1 到 4 张')
    expect(() => parseStudioGenerateRequest({ ...base, count: -1 })).toThrow('生成数量仅支持 1 到 4 张')
    expect(() => parseStudioGenerateRequest({ ...base, count: 2.5 })).toThrow('生成数量仅支持 1 到 4 张')
    expect(() => parseStudioGenerateRequest({ ...base, count: '2' as never })).toThrow('生成数量仅支持 1 到 4 张')
  })

  it('accepts subscription providers for both text-to-image and edits at the boundary', () => {
    for (const provider of SUBSCRIPTION_PROVIDERS) {
      expect(parseStudioGenerateRequest({ ...base, provider, model: DEFAULT_SUBSCRIPTION_MODELS[provider], ratio: 'auto', quality: 'auto' }))
        .toMatchObject({ provider, ratio: 'auto', quality: 'auto' })
    }
    expect(parseStudioGenerateRequest({
      ...base,
      provider: 'chatgpt-sub',
      model: DEFAULT_SUBSCRIPTION_MODELS['chatgpt-sub'],
      mode: 'edit',
      reference: {
        attachment: { attachmentId: 'sha256:image', mediaType: 'image/png', bytes: 8, width: 32, height: 32 },
      },
    })).toMatchObject({ provider: 'chatgpt-sub', mode: 'edit' })
  })
})

describe('subscription workbench profiles', () => {
  it('builds a stub SubscriptionManager whose loginStatus reflects credentials', async () => {
    const manager = stubSubscriptionManager({ 'chatgpt-sub': { state: 'logged-in', email: 'user@example.com' } })
    expect((await manager.loginStatus('codex')).state).toBe('logged-in')
    expect((await manager.loginStatus('grok')).state).toBe('logged-out')
  })

  it('exposes signed-in subscriptions as configured rows with their full parameter pickers', async () => {
    const manager = stubSubscriptionManager({
      'chatgpt-sub': { state: 'logged-in', email: 'user@example.com' },
      'grok-sub': { state: 'logged-in', email: 'user@example.com' },
      'google-sub': { state: 'logged-out' },
    })
    const config = await describeStudio(studioCtx(), {}, manager)
    const byProvider = new Map(config.providers.map(profile => [profile.provider, profile]))
    expect([...byProvider.keys()]).toEqual([...CLOUD_IMAGE_PROVIDERS, ...SUBSCRIPTION_PROVIDERS])

    const chatgpt = byProvider.get('chatgpt-sub')!
    expect(chatgpt).toMatchObject({
      label: 'ChatGPT 订阅',
      model: DEFAULT_SUBSCRIPTION_MODELS['chatgpt-sub'],
      configured: true,
      supportsEditing: true,
      defaultRatio: 'auto',
      defaultQuality: 'auto',
    })
    expect(chatgpt.ratioOptions.map(o => o.value)).toEqual(['auto', '1:1', '3:2', '2:3', '4:3', '3:4', '16:9', '9:16'])
    expect(chatgpt.qualityOptions.map(o => o.value)).toEqual(['auto', 'low', 'medium', 'high', 'xhigh', 'max'])

    const grok = byProvider.get('grok-sub')!
    expect(grok).toMatchObject({ configured: true, defaultRatio: 'auto', defaultQuality: '1k' })
    expect(grok.ratioOptions.map(o => o.value)).toEqual(['auto', '1:1', '3:2', '2:3', '4:3', '3:4', '16:9', '9:16', '21:9'])
    expect(grok.qualityOptions.map(o => o.value)).toEqual(['1k', '2k'])

    const googleSub = byProvider.get('google-sub')!
    expect(googleSub).toMatchObject({ configured: false, defaultRatio: 'auto', defaultQuality: 'standard' })
    expect(googleSub.ratioOptions.map(o => o.value)).toEqual(['auto', '1:1', '3:2', '2:3', '4:3', '3:4', '4:5', '5:4', '16:9', '9:16', '21:9'])
    expect(googleSub.qualityOptions.map(o => o.value)).toEqual(['standard', 'hd'])
  })

  it('falls back to the first configured provider when the preference cannot drive the workbench', async () => {
    const manager = stubSubscriptionManager({})
    const config = await describeStudio(studioCtx(), { provider: 'comfyui' }, manager)
    expect(config.activeProvider).toBe('google')
  })

  it('keeps a preferred subscription provider as the active workbench provider', async () => {
    const manager = stubSubscriptionManager({
      'chatgpt-sub': { state: 'logged-in', email: 'user@example.com' },
    })
    const config = await describeStudio(studioCtx(), { provider: 'chatgpt-sub' }, manager)
    expect(config.activeProvider).toBe('chatgpt-sub')
  })
})

describe('workbench configuration projection', () => {
  it('omits deprecated tldraw license keys from workbench projection', async () => {
    expect(await describeStudio(studioCtx(), { tldrawLicenseKey: '  tldraw-abc123  ' })).not.toHaveProperty('tldrawLicenseKey')
    expect(await describeStudio(studioCtx(), {})).not.toHaveProperty('tldrawLicenseKey')
  })
})

describe('subscription workbench generation', () => {
  it('forwards selected subscription ratio and quality through the shared wrapper', async () => {
    for (const [provider, vendor, ratio, quality, size] of [
      ['chatgpt-sub', 'codex', '9:16', 'high', '864x1536'],
      ['grok-sub', 'grok', '9:16', '2k', '9:16'],
      ['google-sub', 'antigravity', '9:16', 'hd', '9:16'],
    ] as const) {
      const manager = stubSubscriptionManager({ [provider]: { state: 'logged-in', email: 'user@example.com' } })
      await generateFromStudio(studioCtx(), {}, {
        mode: 'generate', provider, model: DEFAULT_SUBSCRIPTION_MODELS[provider],
        prompt: 'a warm editorial portrait', ratio, quality,
      }, new AbortController().signal, undefined, manager)
      expect(manager.generateCalls).toEqual([{ vendor, prompt: 'a warm editorial portrait', size, quality }])
    }
  })

  it('reports actual attachment dimensions when the subscription returns a square image for 9:16', async () => {
    const manager = stubSubscriptionManager({ 'chatgpt-sub': { state: 'logged-in', email: 'user@example.com' } })
    vi.spyOn(manager, 'generate').mockResolvedValueOnce([{ b64_json: TINY_PNG, reportedQuality: 'medium' }])
    const ctx = studioCtx()
    ctx.attachments.saveImage.mockImplementation(async ({ mediaType }: { mediaType: string }) => ({
      attachmentId: 'att-square', mediaType, bytes: 100, width: 1254, height: 1254,
    }))
    const result = await generateFromStudio(ctx, {}, {
      mode: 'generate', provider: 'chatgpt-sub', model: DEFAULT_SUBSCRIPTION_MODELS['chatgpt-sub'],
      prompt: 'a warm editorial portrait', ratio: '9:16', quality: 'high',
    }, new AbortController().signal, undefined, manager)
    expect(result.output).toContain('请求 9:16, high')
    expect(result.output).toContain('实际 1254×1254')
    expect(result.output).toContain('服务端回报清晰度 medium')
    expect(result.output).toContain('比例未生效')
  })

  it('routes prompt-only subscription requests through generateSubscriptionImage', async () => {
    const manager = stubSubscriptionManager({ 'chatgpt-sub': { state: 'logged-in', email: 'user@example.com' } })
    const ctx = studioCtx()
    const result = await generateFromStudio(
      ctx,
      {},
      {
        mode: 'generate',
        provider: 'chatgpt-sub',
        model: DEFAULT_SUBSCRIPTION_MODELS['chatgpt-sub'],
        prompt: 'a warm editorial portrait',
        ratio: 'auto',
        quality: 'auto',
      },
      new AbortController().signal,
      undefined,
      manager,
    )
    expect(manager.generateCalls.map(call => call.vendor)).toEqual(['codex'])
    expect(result.output).toBe('通道默认')
    expect(result.provider).toBe('chatgpt-sub')
    expect(result.model).toBe(DEFAULT_SUBSCRIPTION_MODELS['chatgpt-sub'])
    expect(result.items).toHaveLength(1)
    expect(ctx.attachments.saveImage).toHaveBeenCalledTimes(1)
  })

  it('passes reference images through to the subscription manager for edits', async () => {
    const manager = stubSubscriptionManager({ 'grok-sub': { state: 'logged-in', email: 'user@example.com' } })
    const ctx = studioCtx()
    const result = await generateFromStudio(
      ctx,
      {},
      {
        mode: 'edit',
        provider: 'grok-sub',
        model: DEFAULT_SUBSCRIPTION_MODELS['grok-sub'],
        prompt: 'a warm editorial portrait',
        ratio: 'auto',
        quality: '1k',
        references: [{ data: Buffer.from('stub-image').toString('base64'), mediaType: 'image/png' }],
      },
      new AbortController().signal,
      undefined,
      manager,
    )
    expect(manager.generateCalls).toHaveLength(1)
    expect(manager.generateCalls[0]!.vendor).toBe('grok')
    expect(manager.generateCalls[0]!.referenceImages).toHaveLength(1)
    expect(result.provider).toBe('grok-sub')
    expect(result.items).toHaveLength(1)
    expect(ctx.attachments.saveImage).toHaveBeenCalledTimes(1)
  })

  it('keeps the subscription original when the host normalizes the attachment', async () => {
    const manager = stubSubscriptionManager({ 'grok-sub': { state: 'logged-in', email: 'user@example.com' } })
    const dir = await mkdtemp(join(tmpdir(), 'dsh-sub-vault-'))
    try {
      const result = await generateFromStudio(studioCtx(), { vaultDir: dir }, {
        mode: 'generate', provider: 'grok-sub', model: DEFAULT_SUBSCRIPTION_MODELS['grok-sub'],
        prompt: 'a lighthouse', ratio: 'auto', quality: '1k',
      }, new AbortController().signal, undefined, manager)
      const png = Buffer.from(TINY_PNG, 'base64')
      const expected = { key: createHash('sha256').update(png).digest('hex'), bytes: png.byteLength, mediaType: 'image/png' }
      expect(result.original).toEqual(expected)
      expect(result.items[0]!.original).toEqual(expected)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('rejects subscription edits that arrive without any reference image', async () => {
    const manager = stubSubscriptionManager({ 'grok-sub': { state: 'logged-in', email: 'user@example.com' } })
    await expect(generateFromStudio(
      studioCtx(),
      {},
      {
        mode: 'edit',
        provider: 'grok-sub',
        model: DEFAULT_SUBSCRIPTION_MODELS['grok-sub'],
        prompt: 'a warm editorial portrait',
        ratio: 'auto',
        quality: '1k',
      },
      new AbortController().signal,
      undefined,
      manager,
    )).rejects.toThrow('图生图需要至少一张参考图')
    expect(manager.generateCalls).toHaveLength(0)
  })

  it('rejects invalid base64 subscription references without falling back to text-to-image', async () => {
    const manager = stubSubscriptionManager({ 'grok-sub': { state: 'logged-in', email: 'user@example.com' } })
    await expect(generateFromStudio(
      studioCtx(),
      {},
      {
        mode: 'edit',
        provider: 'grok-sub',
        model: DEFAULT_SUBSCRIPTION_MODELS['grok-sub'],
        prompt: 'a warm editorial portrait',
        ratio: 'auto',
        quality: '1k',
        references: [{ data: 'not-valid-base64!!', mediaType: 'image/png' }],
      },
      new AbortController().signal,
      undefined,
      manager,
    )).rejects.toThrow('参考图编码无效')
    expect(manager.generateCalls).toHaveLength(0)
  })

  it('rejects subscription generation when the manager is missing', async () => {
    await expect(generateFromStudio(
      studioCtx(),
      {},
      {
        mode: 'generate',
        provider: 'chatgpt-sub',
        model: DEFAULT_SUBSCRIPTION_MODELS['chatgpt-sub'],
        prompt: 'a warm editorial portrait',
        ratio: 'auto',
        quality: 'auto',
      },
      new AbortController().signal,
    )).rejects.toThrow('订阅管理器未初始化')
  })

  it('runs multi-image subscription batches through the same 2-slot pool', async () => {
    const manager = stubSubscriptionManager({ 'google-sub': { state: 'logged-in', email: 'user@example.com' } })
    const ctx = studioCtx()
    const result = await generateFromStudio(
      ctx,
      {},
      {
        mode: 'generate',
        provider: 'google-sub',
        model: DEFAULT_SUBSCRIPTION_MODELS['google-sub'],
        prompt: 'a warm editorial portrait',
        ratio: 'auto',
        quality: 'standard',
        count: 3,
      },
      new AbortController().signal,
      undefined,
      manager,
    )
    expect(manager.generateCalls).toHaveLength(3)
    expect(result.requestedCount).toBe(3)
    expect(result.failedCount).toBe(0)
    expect(result.items).toHaveLength(3)
    expect(ctx.attachments.saveImage).toHaveBeenCalledTimes(3)
  })
})

describe('mixed subscription and API comparison planning', () => {
  // Mirror the real subscription pickers from the capability table so the
  // mapping assertions stay honest when the table changes.
  const subProfile = (provider: SubscriptionProvider, configured: boolean) => ({
    provider,
    label: provider,
    model: DEFAULT_SUBSCRIPTION_MODELS[provider],
    configured,
    supportsEditing: true,
    ...SUBSCRIPTION_CAPABILITIES[provider],
  })

  it('maps one shared intent onto mixed API-key and subscription rows', () => {
    const profiles = [
      studioProfile({}, 'google', true),
      studioProfile({}, 'openai', true),
      subProfile('chatgpt-sub', true),
      subProfile('grok-sub', false),
    ]
    const targets = buildComparisonTargets(profiles, ['google', 'openai', 'chatgpt-sub', 'grok-sub'], '16:9', '4K')
    expect(targets.map(target => ({
      provider: target.profile.provider,
      ratio: target.ratio,
      quality: target.quality,
    }))).toEqual([
      { provider: 'google', ratio: '16:9', quality: '4K' },
      // Both speak 16:9 now; neither has a 4K tier, so quality alone falls back.
      { provider: 'openai', ratio: '16:9', quality: 'auto' },
      { provider: 'chatgpt-sub', ratio: '16:9', quality: 'auto' },
    ])
  })

  it('starts mixed comparisons from the active provider regardless of channel kind', () => {
    const profiles = [
      studioProfile({}, 'google', true),
      subProfile('chatgpt-sub', true),
      subProfile('grok-sub', true),
    ]
    expect(initialComparisonProviders(profiles, 'chatgpt-sub')).toEqual(['chatgpt-sub', 'google'])
    expect(initialComparisonProviders(profiles, 'grok-sub')).toEqual(['grok-sub', 'google'])
  })
})

describe('multi-image worker pool', () => {
  it('strictly limits concurrency to 2 and preserves task order', async () => {
    let active = 0
    let peak = 0
    const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

    const tasks = [
      async () => {
        active++
        peak = Math.max(peak, active)
        await delay(30)
        active--
        return 'task1'
      },
      async () => {
        active++
        peak = Math.max(peak, active)
        await delay(10)
        active--
        return 'task2'
      },
      async () => {
        active++
        peak = Math.max(peak, active)
        await delay(20)
        active--
        return 'task3'
      },
      async () => {
        active++
        peak = Math.max(peak, active)
        await delay(10)
        active--
        return 'task4'
      },
    ]

    const results = await runPool(tasks, 2)
    expect(peak).toBeLessThanOrEqual(2)
    expect(results).toEqual([
      { status: 'fulfilled', value: 'task1' },
      { status: 'fulfilled', value: 'task2' },
      { status: 'fulfilled', value: 'task3' },
      { status: 'fulfilled', value: 'task4' },
    ])
  })

  it('captures rejections without aborting other concurrent tasks', async () => {
    const tasks = [
      async () => 'ok1',
      async () => { throw new Error('fail2') },
      async () => 'ok3',
    ]
    const results = await runPool(tasks, 2)
    expect(results[0]).toEqual({ status: 'fulfilled', value: 'ok1' })
    expect(results[1]).toMatchObject({ status: 'rejected' })
    expect(results[2]).toEqual({ status: 'fulfilled', value: 'ok3' })
  })
})

describe('conversation and gallery image regeneration', () => {
  it('edits the selected version using its real aspect, even after an auto-sized subscription result', () => {
    const image = { provider: 'chatgpt-sub', model: 'gpt-image-2.6-flare', output: 'subscription' }
    const ref = { attachmentId: 'chosen', width: 1254, height: 1254, bytes: 301, mediaType: 'image/png' as const }
    expect(conversationRegenerateRequest(image, '只换帽子的颜色', undefined, ref))
      .toMatchObject({ mode: 'edit', references: [{ attachment: ref }], ratio: '1:1', quality: 'auto' })
    const other = { ...ref, attachmentId: 'other', width: 1536, height: 1024 }
    expect(conversationRegenerateRequest(image, '换颜色', { ratio: 'auto', quality: 'high' }, other))
      .toMatchObject({ mode: 'edit', references: [{ attachment: other }], ratio: '3:2', quality: 'high' })
    expect(conversationRegenerateRequest(image, '从头画')).not.toHaveProperty('references')
  })

  it('reuses provider output settings while allowing the prompt to change', () => {
    expect(conversationRegenerateRequest({
      provider: 'google', model: DEFAULT_GOOGLE_MODEL, output: '2:3, 2K',
    }, '  softer evening light  ')).toEqual({
      mode: 'generate', provider: 'google', model: DEFAULT_GOOGLE_MODEL,
      prompt: 'softer evening light', ratio: '2:3', quality: '2K',
    })
    expect(conversationRegenerateRequest({
      provider: 'openai', model: DEFAULT_OPENAI_MODEL, output: '1536x1024',
    }, 'another version')).toMatchObject({ ratio: '3:2', quality: 'auto' })
    expect(conversationRegenerateRequest({
      provider: 'dashscope', model: DEFAULT_DASHSCOPE_MODEL, output: '928*1664',
    }, 'another version')).toMatchObject({ ratio: '9:16', quality: '1K' })
    expect(conversationRegenerateRequest({
      provider: 'dashscope', model: DEFAULT_DASHSCOPE_MODEL, output: '2048x2048',
    }, 'another version')).toMatchObject({ ratio: '1:1', quality: '2K' })
    expect(conversationRegenerateRequest({
      provider: 'dashscope', model: DEFAULT_DASHSCOPE_MODEL, output: '1664x928',
    }, 'another version')).toMatchObject({ ratio: '16:9', quality: '1K' })
    expect(conversationRegenerateRequest({
      provider: 'openai-compat', channel: 'relay-b', model: 'relay-image', output: '1024x1024',
    }, 'another version')).toMatchObject({ provider: 'openai-compat', channel: 'relay-b' })
  })

  it('supports gallery items with undefined output and explicit ratio/quality', () => {
    const request = conversationRegenerateRequest(
      { provider: 'google', model: DEFAULT_GOOGLE_MODEL },
      'new prompt',
      { ratio: '16:9', quality: '4K' },
    )
    expect(request).toEqual({
      mode: 'generate',
      provider: 'google',
      model: DEFAULT_GOOGLE_MODEL,
      prompt: 'new prompt',
      ratio: '16:9',
      quality: '4K',
    })
  })

  it('can regenerate subscription images through the studio defaults', () => {
    expect(conversationRegenerateRequest({
      provider: 'grok-sub', model: 'grok-imagine-image-2.0', output: 'subscription',
    }, '  another version  ')).toEqual({
      mode: 'generate', provider: 'grok-sub', model: 'grok-imagine-image-2.0',
      prompt: 'another version', ratio: 'auto', quality: '1k',
    })
    expect(conversationRegenerateRequest({
      provider: 'google-sub', model: 'gemini-3.1-flash-image', output: 'subscription',
    }, 'another version', { ratio: '16:9', quality: 'hd' })).toMatchObject({
      provider: 'google-sub', ratio: '16:9', quality: 'hd',
    })
  })

  it('allows subscription stills but limits animated regeneration to Studio GIF providers', () => {
    for (const provider of ['chatgpt-sub', 'google-sub', 'grok-sub']) {
      expect(canRegenerateProvider(provider, false)).toBe(true)
      expect(canRegenerateProvider(provider, true)).toBe(false)
    }
    expect(canRegenerateProvider('openai', true)).toBe(true)
    expect(canRegenerateProvider('openai-compat', true)).toBe(true)
  })

  it('rejects providers not supported by the API workbench', () => {
    expect(canRegenerateProvider('google')).toBe(true)
    expect(canRegenerateProvider('grok-sub')).toBe(true)
    expect(canRegenerateProvider('comfyui')).toBe(false)
    expect(canRegenerateProvider('future-provider')).toBe(false)
    expect(() => conversationRegenerateRequest({
      provider: 'comfyui', model: 'workflow', output: 'API workflow',
    }, 'another version')).toThrow('Provider')
  })

  it('persists revisions and the selected in-place version', () => {
    const values = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value) },
    })
    const originId = 'sha256:origin'
    const revision = {
      attachment: {
        attachmentId: 'sha256:revision' as any,
        mediaType: 'image/png' as const,
        bytes: 8,
        width: 32,
        height: 32,
      },
      prompt: 'a revised image',
      provider: 'google' as const,
      model: DEFAULT_GOOGLE_MODEL,
      output: '1:1, 1K',
      createdAt: 123,
      ratio: '1:1',
      quality: '1K',
    }

    expect(appendConversationImageRevision(originId, revision)).toMatchObject({ currentIndex: 1 })
    expect(loadConversationImageRevisionChain(originId).revisions).toEqual([revision])
    expect(selectConversationImageRevision(originId, 0).currentIndex).toBe(0)
    expect(loadConversationImageRevisionChain(originId).currentIndex).toBe(0)
    vi.unstubAllGlobals()
  })

  it('asks for a GIF again with whichever frame facts of the current animation are within the contract', () => {
    const delays = (frames: number, ms: number) => Array.from({ length: frames }, () => ms)
    expect(gifOutputRequest({ frames: 8, delaysMs: delays(8, 120), width: 1024, height: 512 })).toEqual({ format: 'gif', frameCount: 8, frameDurationMs: 120, size: '1024x512' })
    expect(gifOutputRequest({ frames: 17, delaysMs: delays(17, 120), width: 512, height: 512 })).toEqual({ format: 'gif', frameDurationMs: 120, size: '512x512' })
    // An imported GIF whose frame size breaks the contract keeps the provider's default size, like its frame count.
    expect(gifOutputRequest({ frames: 4, delaysMs: [0, 0, 0, 0], width: 300, height: 200 })).toEqual({ format: 'gif', frameCount: 4 })
    expect(gifOutputRequest({ frames: 4, delaysMs: delays(4, 100), width: 4096, height: 16 })).toEqual({ format: 'gif', frameCount: 4, frameDurationMs: 100 })
    expect(gifOutputRequest(undefined)).toEqual({ format: 'gif' })
  })

  it('keeps a valid original on a stored revision and drops a corrupt one without losing the revision', () => {
    const values = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value) },
    })
    const originId = 'sha256:gif-origin'
    const original = { key: 'a'.repeat(64), bytes: 10, mediaType: 'image/gif' as const }
    const revision = {
      attachment: { attachmentId: 'sha256:gif-revision' as any, mediaType: 'image/webp' as const, bytes: 8, width: 32, height: 32 },
      prompt: 'a revised gif', provider: 'openai-compat' as const, model: 'relay', output: 'auto', createdAt: 123, ratio: '1:1', quality: 'standard', original,
    }
    appendConversationImageRevision(originId, revision)
    expect(loadConversationImageRevisionChain(originId).revisions[0]).toEqual(revision)
    const [storageKey] = [...values.keys()]
    values.set(storageKey!, JSON.stringify({ originId, currentIndex: 1, revisions: [{ ...revision, original: { ...original, key: 'not-a-key' } }] }))
    const loaded = loadConversationImageRevisionChain(originId)
    expect(loaded.revisions).toHaveLength(1)
    expect(loaded.revisions[0]).not.toHaveProperty('original')
    vi.unstubAllGlobals()
  })

  it('keeps two animations that share a first-frame still as separate versions', () => {
    const values = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value) },
    })
    const originId = 'sha256:gif-origin-shared'
    // The host normalized both GIFs to the same first-frame still.
    const still = { attachmentId: 'sha256:same-first-frame' as any, mediaType: 'image/webp' as const, bytes: 8, width: 32, height: 32 }
    const base = { attachment: still, prompt: 'a gif', provider: 'openai-compat' as const, model: 'relay', output: 'auto', createdAt: 1, ratio: '1:1', quality: 'standard' }
    const first = { ...base, original: { key: 'a'.repeat(64), bytes: 10, mediaType: 'image/gif' as const } }
    const second = { ...base, createdAt: 2, original: { key: 'b'.repeat(64), bytes: 12, mediaType: 'image/gif' as const } }
    appendConversationImageRevision(originId, first)
    const chain = appendConversationImageRevision(originId, second)
    expect(chain.revisions.map(revision => revision.original?.key)).toEqual(['a'.repeat(64), 'b'.repeat(64)])
    // The same animation appended again is still one version.
    expect(appendConversationImageRevision(originId, { ...first, createdAt: 3 }).revisions).toHaveLength(2)
    // A still keeps its attachment as its identity.
    expect(imageVersionKey('sha256:x', undefined)).toBe('sha256:x')
    expect(imageVersionKey('sha256:x', first.original)).not.toBe(imageVersionKey('sha256:x', second.original))
    vi.unstubAllGlobals()
  })
})

it('survives canvas disconnect and returns the original result without resubmission', async () => {
  const jobs = new Map()
  let finish!: () => void
  const result = new Promise<void>(resolve => { finish = resolve })
  let signal!: AbortSignal
  const generate = vi.fn(async (_: unknown, s: AbortSignal) => {
    signal = s
    await result
    return { prompt: 'poster' } as never
  })
  const deps = { canvasJobs: jobs, generate, maxBodyBytes: 1024, describe: async () => ({} as never) }
  const request = (method: string, key = 'a'.repeat(32)) => {
    const req = Object.assign(Readable.from([JSON.stringify({
      mode: 'generate', provider: 'google', model: 'test', prompt: 'poster', ratio: '1:1', quality: '1K',
    })]), { method, headers: { 'content-type': 'application/json', 'x-canvas-job': key } }) as unknown as IncomingMessage
    const res = Object.assign(new EventEmitter(), { writeHead: vi.fn(), write: vi.fn(), end: vi.fn(), destroyed: false, writableEnded: false })
    const done = serveStudio(req, res as unknown as ServerResponse, deps)
    return { res, done, read: async () => { await done; return JSON.parse(res.end.mock.calls[0]![0] as string) } }
  }
  const post = request('POST')
  await vi.waitFor(() => expect(generate).toHaveBeenCalledOnce())
  post.res.destroyed = true
  post.res.emit('close')
  expect(signal.aborted).toBe(false)
  expect(await request('GET').read()).toEqual({ pending: true })
  expect(await request('GET', 'b'.repeat(32)).read()).toHaveProperty('error')
  expect(await request('POST').read()).toEqual({ pending: true })
  finish()
  await post.done
  expect(await request('GET').read()).toEqual({ prompt: 'poster' })
  expect(await request('POST').read()).toEqual({ prompt: 'poster' })
  expect(generate).toHaveBeenCalledOnce()
})

describe('real HTTP server cancellation with Fetch Abort', () => {
  let server: Server
  let serverUrl: string
  let serverAbortFired: boolean
  let serverPromiseResolve: () => void

  beforeEach(async () => {
    serverAbortFired = false
    new Promise<void>((resolve) => {
      serverPromiseResolve = resolve
    })

    server = createServer(async (req, res) => {
      await serveStudio(req, res, {
        describe: async () => ({ providers: [], activeProvider: 'google' }),
        comfyUIOnline: async () => true,
        generate: async (_input, signal) => {
          signal.addEventListener('abort', () => {
            serverAbortFired = true
            serverPromiseResolve()
          })
          // Wait indefinitely until aborted by client disconnect
          await new Promise((_, reject) => {
            signal.addEventListener('abort', () => reject(new Error('aborted')))
          })
          throw new Error('should not reach here')
        },
        maxBodyBytes: 1024 * 1024,
      })
    })

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo
        serverUrl = `http://127.0.0.1:${addr.port}`
        resolve()
      })
    })
  })

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  })

  it('serves local reachability separately from the workbench config', async () => {
    expect(await (await fetch(serverUrl)).json()).toEqual({ providers: [], activeProvider: 'google' })
    expect(await (await fetch(serverUrl + '?probe=comfyui')).json()).toEqual({ configured: true })
  })

  it('triggers upstream abort signal when browser fetch is aborted after body upload', async () => {
    const clientController = new AbortController()
    const payload = JSON.stringify({
      mode: 'generate',
      provider: 'google',
      model: DEFAULT_GOOGLE_MODEL,
      prompt: 'a tranquil lake at dawn',
      ratio: '1:1',
      quality: '1K',
    })

    const fetchPromise = fetch(serverUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: serverUrl,
      },
      body: payload,
      signal: clientController.signal,
    })

    // Give server time to parse the body and enter the generate() call
    await new Promise((resolve) => setTimeout(resolve, 50))

    // Client actively aborts the ongoing request
    clientController.abort()

    await expect(fetchPromise).rejects.toThrow()

    // Wait for the server-side abort handler to complete
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(serverAbortFired).toBe(true)
  })
})

describe('image-cache bounded LRU & lifecycle', () => {
  beforeEach(() => {
    clearAttachmentCache()
  })

  afterEach(() => {
    clearAttachmentCache()
    vi.unstubAllGlobals()
  })

  it('deduplicates concurrent fetches for the same attachment', async () => {
    const mockBlob = new Blob(['bytes'], { type: 'image/png' })
    const fetchMock = vi.fn(async () => new Response(mockBlob, { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const ref = { attachmentId: 'sha256:same' as any, mediaType: 'image/png' as const, bytes: 5 }
    const [b1, b2] = await Promise.all([fetchAttachmentBlob(ref), fetchAttachmentBlob(ref)])

    expect(b1).toBe(b2)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('refreshes LRU order when an entry is accessed again', async () => {
    let callCount = 0
    vi.stubGlobal('fetch', vi.fn(async () => {
      callCount++
      return new Response(new Blob([`blob-${callCount}`]), { status: 200 })
    }))

    // Fill up to MAX_CACHE_COUNT
    for (let i = 1; i <= MAX_CACHE_COUNT; i++) {
      await fetchAttachmentBlob({ attachmentId: `sha256:${i}` as any, mediaType: 'image/png' as const, bytes: 10 })
    }
    expect(getCacheMetrics().count).toBe(MAX_CACHE_COUNT)

    // Touch item 1 again so it moves to MRU
    await fetchAttachmentBlob({ attachmentId: 'sha256:1' as any, mediaType: 'image/png' as const, bytes: 10 })

    // Now insert item 31, which should evict item 2 (the new oldest), NOT item 1
    await fetchAttachmentBlob({ attachmentId: 'sha256:31' as any, mediaType: 'image/png' as const, bytes: 10 })

    expect(getCacheMetrics().count).toBe(MAX_CACHE_COUNT)

    // Verify item 1 is still in cache (no new fetch)
    const currentFetches = callCount
    await fetchAttachmentBlob({ attachmentId: 'sha256:1' as any, mediaType: 'image/png' as const, bytes: 10 })
    expect(callCount).toBe(currentFetches)
  })

  it('evicts cached items when byte limit is exceeded', async () => {
    // 50MB blobs
    const bigBlobBytes = 50 * 1024 * 1024
    vi.stubGlobal('fetch', vi.fn(async () => {
      const fakeBlob = { size: bigBlobBytes, type: 'image/png' } as unknown as Blob
      return { ok: true, blob: async () => fakeBlob } as Response
    }))

    // 1st item: 50MB
    await fetchAttachmentBlob({ attachmentId: 'sha256:big1' as any, mediaType: 'image/png' as const, bytes: bigBlobBytes })
    // 2nd item: 50MB (total 100MB, <= 128MB)
    await fetchAttachmentBlob({ attachmentId: 'sha256:big2' as any, mediaType: 'image/png' as const, bytes: bigBlobBytes })
    expect(getCacheMetrics().count).toBe(2)
    expect(getCacheMetrics().bytes).toBe(100 * 1024 * 1024)

    // 3rd item: 50MB (total 150MB > 128MB, must evict big1)
    await fetchAttachmentBlob({ attachmentId: 'sha256:big3' as any, mediaType: 'image/png' as const, bytes: bigBlobBytes })
    expect(getCacheMetrics().count).toBe(2)
    expect(getCacheMetrics().bytes).toBe(100 * 1024 * 1024)
  })

  it('removes failed requests immediately from cache', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 500 })))

    const ref = { attachmentId: 'sha256:fail' as any, mediaType: 'image/png' as const, bytes: 0 }
    await expect(fetchAttachmentBlob(ref)).rejects.toThrow()
    expect(getCacheMetrics().count).toBe(0)
  })

  it('evicts targeted item when deleted', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Blob(['hello']), { status: 200 })))
    const ref = { attachmentId: 'sha256:del' as any, mediaType: 'image/png' as const, bytes: 5 }
    await fetchAttachmentBlob(ref)
    expect(getCacheMetrics().count).toBe(1)

    evictAttachmentCache('sha256:del')
    expect(getCacheMetrics().count).toBe(0)
  })
})

describe('browser-image-utils', () => {
  it('formats relative time accurately for zh and en', () => {
    const now = Date.now()
    expect(formatRelativeTime(now - 10_000, 'zh')).toBe('刚刚')
    expect(formatRelativeTime(now - 10_000, 'en')).toBe('Just now')

    expect(formatRelativeTime(now - 5 * 60_000, 'zh')).toBe('5 分钟前')
    expect(formatRelativeTime(now - 5 * 60_000, 'en')).toBe('5m ago')

    expect(formatRelativeTime(now - 3 * 3600_000, 'zh')).toBe('3 小时前')
    expect(formatRelativeTime(now - 3 * 3600_000, 'en')).toBe('3h ago')

    expect(formatRelativeTime(now - 2 * 86400_000, 'zh')).toBe('2 天前')
    expect(formatRelativeTime(now - 2 * 86400_000, 'en')).toBe('2d ago')
  })

  it('safely downloads blob URL by mounting and unmounting anchor', () => {
    let clickCalled = false
    let appended = false
    let removed = false
    const mockAnchor = {
      href: '',
      download: '',
      click: () => { clickCalled = true },
    }
    const mockDocument = {
      createElement: (tag: string) => (tag === 'a' ? mockAnchor : {}),
      body: {
        appendChild: (node: any) => { if (node === mockAnchor) appended = true },
        removeChild: (node: any) => { if (node === mockAnchor) removed = true },
      },
    }
    vi.stubGlobal('document', mockDocument)

    downloadBlobUrl('blob:http://test/123', 'sample.png')

    expect(mockAnchor.href).toBe('blob:http://test/123')
    expect(mockAnchor.download).toBe('sample.png')
    expect(appended).toBe(true)
    expect(clickCalled).toBe(true)
    expect(removed).toBe(true)

    vi.unstubAllGlobals()
  })
})

describe('generateFromStudio multi-image execution', () => {
  let originalFetch: typeof globalThis.fetch

  beforeEach(() => {
    originalFetch = globalThis.fetch
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('generates multiple images with count = 3 and concurrency 2', async () => {
    let callCount = 0
    let activeCalls = 0
    let peakConcurrency = 0

    globalThis.fetch = vi.fn().mockImplementation(async () => {
      callCount++
      activeCalls++
      peakConcurrency = Math.max(peakConcurrency, activeCalls)
      await new Promise(resolve => setTimeout(resolve, 20))
      activeCalls--
      return new Response(JSON.stringify({
        output_image: {
          data: Buffer.from('fake-image-bytes').toString('base64'),
          mime_type: 'image/jpeg',
        },
      }), { status: 200, headers: { 'content-type': 'application/json' } })
    })

    const ctx = {
      credentials: {
        resolve: vi.fn().mockResolvedValue({ value: 'fake-key' }),
      },
      attachments: {
        imageLimits: {
          maxImageBytes: 10 * 1024 * 1024,
          mediaTypes: ['image/jpeg', 'image/png'],
        },
        saveImage: vi.fn().mockImplementation(async ({ mediaType }) => ({
          attachmentId: `att-${callCount}`,
          mediaType,
          bytes: 100,
        })),
      },
      logger: { warn: vi.fn() },
    } as any

    const controller = new AbortController()
    const result = await generateFromStudio(
      ctx,
      {},
      {
        mode: 'generate',
        provider: 'google',
        model: DEFAULT_GOOGLE_MODEL,
        prompt: 'test prompt',
        ratio: '1:1',
        quality: '1K',
        count: 3,
      },
      controller.signal,
    )

    expect(callCount).toBe(3)
    expect(peakConcurrency).toBeLessThanOrEqual(2)
    expect(result.requestedCount).toBe(3)
    expect(result.failedCount).toBe(0)
    expect(result.items).toHaveLength(3)
    expect(result.attachment).toBeDefined()
    expect(result.attachment).toEqual(result.items![0].attachment)
  })

  it('supports partial success when 1 out of 2 requests fails', async () => {
    let callCount = 0
    globalThis.fetch = vi.fn().mockImplementation(async () => {
      callCount++
      if (callCount === 2) {
        return new Response('Rate limit reached', { status: 429 })
      }
      return new Response(JSON.stringify({
        output_image: {
          data: Buffer.from('fake-image-bytes').toString('base64'),
          mime_type: 'image/jpeg',
        },
      }), { status: 200, headers: { 'content-type': 'application/json' } })
    })

    const ctx = {
      credentials: {
        resolve: vi.fn().mockResolvedValue({ value: 'fake-key' }),
      },
      attachments: {
        imageLimits: {
          maxImageBytes: 10 * 1024 * 1024,
          mediaTypes: ['image/jpeg', 'image/png'],
        },
        saveImage: vi.fn().mockImplementation(async ({ mediaType }) => ({
          attachmentId: `att-${callCount}`,
          mediaType,
          bytes: 100,
        })),
      },
      logger: { warn: vi.fn() },
    } as any

    const controller = new AbortController()
    const result = await generateFromStudio(
      ctx,
      {},
      {
        mode: 'generate',
        provider: 'google',
        model: DEFAULT_GOOGLE_MODEL,
        prompt: 'test prompt',
        ratio: '1:1',
        quality: '1K',
        count: 2,
      },
      controller.signal,
    )

    expect(result.requestedCount).toBe(2)
    expect(result.failedCount).toBe(1)
    expect(result.items).toHaveLength(1)
    expect(result.errors).toHaveLength(1)
    expect(result.errors![0].index).toBe(1)
    expect(result.attachment).toBeDefined()
  })

  it('throws error when all requests in batch fail', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(new Response('Upstream error', { status: 500 }))

    const ctx = {
      credentials: {
        resolve: vi.fn().mockResolvedValue({ value: 'fake-key' }),
      },
      attachments: {
        imageLimits: {
          maxImageBytes: 10 * 1024 * 1024,
          mediaTypes: ['image/jpeg'],
        },
        saveImage: vi.fn(),
      },
      logger: { warn: vi.fn() },
    } as any

    const controller = new AbortController()
    await expect(generateFromStudio(
      ctx,
      {},
      {
        mode: 'generate',
        provider: 'google',
        model: DEFAULT_GOOGLE_MODEL,
        prompt: 'test prompt',
        ratio: '1:1',
        quality: '1K',
        count: 2,
      },
      controller.signal,
    )).rejects.toThrow()
  })

  it('rejects with a configuration hint when the credential is missing', async () => {
    // The missing/empty/whitespace classification itself is covered by the
    // tool-level suite against the shared resolver; this only wires the studio
    // entry point to that shared behaviour.
    const ctx = {
      credentials: { resolve: vi.fn().mockResolvedValue(undefined) },
      attachments: {
        imageLimits: { maxImageBytes: 10 * 1024 * 1024, mediaTypes: ['image/jpeg'] },
        saveImage: vi.fn(),
      },
      logger: { warn: vi.fn() },
    } as any
    const fetchMock = vi.fn(() => { throw new Error('fetch must not be called') })
    globalThis.fetch = fetchMock as any

    await expect(generateFromStudio(
      ctx,
      {},
      {
        mode: 'generate',
        provider: 'seedream',
        model: DEFAULT_SEEDREAM_MODEL,
        prompt: 'test prompt',
        ratio: 'auto',
        quality: '2K',
      },
      new AbortController().signal,
    )).rejects.toThrow('Seedream 尚未配置 API Key，请先在「图像生成」插件设置中配置')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------------------
// Test doubles shared by the subscription workbench suites.
// ---------------------------------------------------------------------------

/** Minimal Context shape the studio paths touch (credentials + attachments). */
function studioCtx(): any {
  return {
    credentials: {
      resolve: vi.fn().mockResolvedValue(undefined),
    },
    attachments: {
      imageLimits: {
        maxImageBytes: 10 * 1024 * 1024,
        mediaTypes: ['image/jpeg', 'image/png'],
      },
      saveImage: vi.fn().mockImplementation(async ({ mediaType }: { mediaType: string }) => ({
        attachmentId: `att-${saveImageSeq++}`,
        mediaType,
        bytes: 100,
      })),
      readImage: vi.fn(async (ref: { attachmentId: string }) => ({
        ref: { attachmentId: ref.attachmentId, mediaType: 'image/png' },
        data: new Uint8Array(10),
      })),
      validateImage: vi.fn(async ({ data }: { data: Uint8Array }) => {
        if (data.byteLength === 0) throw new Error('参考图编码无效')
      }),
    },
    logger: { warn: vi.fn() },
  }
}

let saveImageSeq = 0

interface StubSubscriptionManager extends SubscriptionManager {
  generateCalls: Array<{ vendor: SubscriptionVendor; prompt: string; size?: string; quality?: string; referenceImages?: ReadonlyArray<{ data: Uint8Array; mediaType: string }> }>
}

/** 1x1 PNG the stub generate() returns; passes the format sniffing. */
const TINY_PNG = 'iVBORw0KGgo='

/** In-memory SubscriptionManager: status per provider, generated PNGs, no network. */
function stubSubscriptionManager(statuses: Partial<Record<SubscriptionProvider, { state: 'logged-in'; email: string } | { state: 'logged-out' }>>): StubSubscriptionManager {
  const generateCalls: StubSubscriptionManager['generateCalls'] = []
  const manager = {
    generateCalls,
    async loginStatus(vendor: SubscriptionVendor) {
      const provider = vendor === 'codex' ? 'chatgpt-sub' as const
        : vendor === 'antigravity' ? 'google-sub' as const
        : 'grok-sub' as const
      const status = statuses[provider]
      return status?.state === 'logged-in' ? { state: 'logged-in' as const, email: status.email } : { state: 'logged-out' as const }
    },
    async generate(options: { vendor: SubscriptionVendor; prompt: string; size?: string; quality?: string; referenceImages?: ReadonlyArray<{ data: Uint8Array; mediaType: string }> }) {
      const vendor = options.vendor
      const provider = vendor === 'codex' ? 'chatgpt-sub' as const
        : vendor === 'antigravity' ? 'google-sub' as const
        : 'grok-sub' as const
      const status = statuses[provider]
      if (status?.state !== 'logged-in') throw new Error(`${String(vendor)} is not logged in`)
      generateCalls.push({ vendor, prompt: options.prompt,
        ...(options.size !== undefined ? { size: options.size } : {}),
        ...(options.quality !== undefined ? { quality: options.quality } : {}),
        ...(options.referenceImages !== undefined ? { referenceImages: options.referenceImages } : {}),
      })
      return [{ b64_json: TINY_PNG }]
    },
  }
  return manager as unknown as StubSubscriptionManager
}

describe('openai-compat size table', () => {
  const table = {
    '1:1': { '1K': '1024x1024', '4K': '4096x4096' },
    '16:9': { '1K': '1536x864', '2K': '2048x1152', '4K': '3840x2160' },
  }

  it('keeps the legacy standard profile when no table is configured', () => {
    const legacy = studioProfile({}, 'openai-compat', true)
    expect(legacy.ratioOptions.map(option => option.value)).toEqual(['1:1', '3:2', '2:3'])
    expect(legacy.qualityOptions).toEqual([{ value: 'standard', label: '标准（推荐）' }])
    expect(legacy.defaultQuality).toBe('standard')
    expect(openAIRequestSize({}, '3:2', 'standard')).toBe('1536x1024')
  })

  it.each([{}, { openaiCompatBaseURL: 'https://relay.example/v1' }, { openaiCompatModel: 'image-2' }])('exposes independent quality before relay setup is complete: %j', config => {
    const incomplete = studioProfile(config, 'openai-compat', true)
    expect(incomplete).toMatchObject({ model: '', configured: false, defaultGenerationQuality: '__default__' })
    expect(incomplete.generationQualityOptions?.map(option => option.value)).toEqual(['__default__', 'auto', 'low', 'medium', 'high'])
    expect(incomplete.resolutionOptions?.['1:1']).toEqual([{ value: 'standard', label: '标准 · 1024x1024' }])
  })

  it('retains custom sizes and quality even before the relay model is configured', () => {
    const incomplete = studioProfile({ openaiCompatSizes: table, openaiCompatQuality: 'best', openaiCompatQualityOptions: ['draft', 'best'] }, 'openai-compat', false)
    expect(incomplete.ratioOptions.map(option => option.value)).toEqual(['1:1', '16:9'])
    expect(incomplete.resolutionOptions?.['16:9']?.map(option => option.label)).toEqual(['1K · 1536x864', '2K · 2048x1152', '4K · 3840x2160'])
    expect(incomplete.generationQualityOptions?.map(option => option.value)).toEqual(['__default__', 'draft', 'best'])
    expect(incomplete.defaultGenerationQuality).toBe('best')
  })

  it('derives ratio and tier options from the configured table', () => {
    const derived = studioProfile({ openaiCompatSizes: table, openaiCompatModel: 'image-2', openaiCompatBaseURL: 'https://relay.example/v1' }, 'openai-compat', true)
    expect(derived.ratioOptions.map(option => option.value)).toEqual(['1:1', '16:9'])
    expect(derived.qualityOptions.map(option => option.value)).toEqual(['1K', '2K', '4K'])
    expect(derived.defaultRatio).toBe('1:1')
    // The 1:1 row tops out at 1K/4K: a global 2K default would silently
    // downsample, so the default quality comes from the default ratio itself.
    expect(derived.defaultQuality).toBe('1K')
  })

  it('keeps the default pair generatable on a sparse table', () => {
    const sparse = { '16:9': { '1K': '1536x864' }, '21:9': { '2K': '5120x2176' } }
    const derived = studioProfile({ openaiCompatSizes: sparse, openaiCompatModel: 'image-2', openaiCompatBaseURL: 'https://relay.example/v1' }, 'openai-compat', true)
    // Old behavior picked the global 2K default here, and 16:9 offers nothing
    // at or below it — the first generate would reject before any user input.
    expect(derived.defaultRatio).toBe('16:9')
    expect(derived.defaultQuality).toBe('1K')
    expect(openAIRequestSize({ openaiCompatSizes: sparse }, derived.defaultRatio, derived.defaultQuality)).toBe('1536x864')
  })

  it('prefers 2K as the default when the default ratio offers it', () => {
    const derived = studioProfile({ openaiCompatSizes: { '1:1': { '1K': '1024x1024', '2K': '2048x2048' } }, openaiCompatModel: 'image-2', openaiCompatBaseURL: 'https://relay.example/v1' }, 'openai-compat', true)
    expect(derived.defaultRatio).toBe('1:1')
    expect(derived.defaultQuality).toBe('2K')
  })

  it('falls back to the default ratio\'s lowest tier when it has no 2K row', () => {
    const derived = studioProfile({ openaiCompatSizes: { '4:3': { '1K': '1536x1152', '4K': '3072x2304' } }, openaiCompatModel: 'image-2', openaiCompatBaseURL: 'https://relay.example/v1' }, 'openai-compat', true)
    expect(derived.defaultRatio).toBe('4:3')
    expect(derived.defaultQuality).toBe('1K')
  })

  it('sends the exact configured size for a supported combination', () => {
    expect(openAIRequestSize({ openaiCompatSizes: table }, '16:9', '2K')).toBe('2048x1152')
  })

  it('falls down to the largest tier below the request, never up', () => {
    expect(openAIRequestSize({ openaiCompatSizes: table }, '16:9', '4K')).toBe('3840x2160')
    expect(openAIRequestSize({ openaiCompatSizes: table }, '1:1', '2K')).toBe('1024x1024')
  })

  it('rejects a ratio that offers nothing at or below the requested tier', () => {
    expect(() => openAIRequestSize({ openaiCompatSizes: { '1:1': { '4K': '4096x4096' } } }, '1:1', '1K')).toThrow('清晰度')
  })

  it('keeps the legacy trio mapping for ratios outside the table', () => {
    expect(openAIRequestSize({ openaiCompatSizes: table }, '2:3', '1K')).toBe('1024x1536')
  })
})

describe('openai-compat model choices', () => {
  const config = {
    openaiCompatBaseURL: 'https://relay.example/v1',
    openaiCompatModel: 'image-2',
    openaiCompatModels: ['image-2.5', 'image-2'],
  }

  it('exposes the configured list and falls back to the legacy single model', () => {
    const current = studioProfile(config, 'openai-compat', true)
    expect(current.model).toBe('image-2')
    expect(studioModelOptionsForMode(current, 'generate').map(option => option.value)).toEqual(['image-2.5', 'image-2'])
    const legacy = studioProfile({ openaiCompatBaseURL: config.openaiCompatBaseURL, openaiCompatModel: config.openaiCompatModel }, 'openai-compat', true)
    expect(studioModelOptionsForMode(legacy, 'generate').map(option => option.value)).toEqual(['image-2'])
  })

  it('keeps the independent edit model ahead of the generation list', () => {
    const editing = studioProfile({ ...config, openaiCompatEditModel: 'image-edit' }, 'openai-compat', true)
    expect(studioModelOptionsForMode(editing, 'edit').map(option => option.value)).toEqual(['image-edit'])
    expect(studioModelOptionsForMode(editing, 'generate').map(option => option.value)).toEqual(['image-2.5', 'image-2'])
  })

  it('regenerates an edit result with the generation model instead of rejecting the editing model', () => {
    const editing = studioProfile({ ...config, openaiCompatEditModel: 'image-edit' }, 'openai-compat', true)
    const request = { mode: 'generate' as const, provider: 'openai-compat' as const, model: 'image-edit', prompt: 'again', ratio: '1:1', quality: 'standard' }
    expect(withGenerationModel(editing, request).model).toBe('image-2')
    // An edit keeps its editing model, and an unknown model is left for the stale-workbench check.
    expect(withGenerationModel(editing, { ...request, mode: 'edit' }).model).toBe('image-edit')
    expect(withGenerationModel(editing, { ...request, model: 'gone' }).model).toBe('gone')
    expect(withGenerationModel(studioProfile(config, 'openai-compat', true), request).model).toBe('image-edit')
  })
})

describe('model selection fallback', () => {
  it('treats a relay with selectable models but no default as configured', () => {
    const profile = studioProfile({
      openaiCompatBaseURL: 'https://relay.example/v1',
      openaiCompatModel: '',
      openaiCompatModels: ['image-a', 'image-b'],
    }, 'openai-compat', true)
    expect(profile).toMatchObject({ configured: true, model: 'image-a' })
    expect(studioModelOptionsForMode(profile, 'generate').map(option => option.value)).toEqual(['image-a', 'image-b'])
  })

  it('uses the first allowed official model when the effective default is excluded', () => {
    const google = studioProfile({
      googleModel: DEFAULT_GOOGLE_MODEL,
      imageModels: { google: [DEFAULT_GOOGLE_MODEL, 'gemini-3-pro-image'] },
      imageModelsExcluded: { google: [DEFAULT_GOOGLE_MODEL] },
    }, 'google', true)
    expect(google).toMatchObject({ configured: true, model: 'gemini-3-pro-image' })
    expect(studioModelOptionsForMode(google, 'generate').map(option => option.value)).toEqual(['gemini-3-pro-image'])

    const seedream = studioProfile({
      seedreamModel: DEFAULT_SEEDREAM_MODEL,
      imageModels: { seedream: [DEFAULT_SEEDREAM_MODEL, 'doubao-seedream-5-0-flash-260915'] },
      imageModelsExcluded: { seedream: [DEFAULT_SEEDREAM_MODEL] },
    }, 'seedream', true)
    expect(seedream).toMatchObject({ configured: true, model: 'doubao-seedream-5-0-flash-260915' })
    expect(studioModelOptionsForMode(seedream, 'generate').map(option => option.value)).toEqual(['doubao-seedream-5-0-flash-260915'])
  })

})

describe('openai-compat named channels', () => {
  const config = {
    provider: 'openai-compat' as const,
    openaiCompatLabel: 'Legacy relay',
    openaiCompatBaseURL: 'https://legacy.example/v1',
    openaiCompatModel: 'legacy-model',
    openaiCompatModels: ['legacy-model'],
    openaiCompatChannels: [{
      id: 'relay-b', label: 'Relay B', keyRef: '', baseURL: 'https://relay-b.example/v1', model: 'relay-b-model',
      models: ['relay-b-model'], quality: 'high', qualityOptions: ['low', 'high'], extraBody: { watermark: false },
      sizes: { '16:9': { '2K': '2048x1152' } },
    }],
    openaiCompatActiveChannel: 'relay-b',
    saveToWorkspace: false,
  }

  it('describes every channel and resolves credential status independently', async () => {
    const ctx = studioCtx()
    ctx.credentials.resolve.mockImplementation(async (ref: unknown) => JSON.stringify(ref).includes('RELAY_B') ? { value: 'key-b' } : undefined)
    const described = await describeStudio(ctx, config)
    expect(described.activeProvider).toBe('openai-compat')
    expect(described.activeChannel).toBe('relay-b')
    expect(described.providers.filter(profile => profile.provider === 'openai-compat').map(profile => ({
      channel: profile.channel, label: profile.label, model: profile.model, configured: profile.configured,
    }))).toEqual([
      { channel: 'default', label: 'Legacy relay', model: 'legacy-model', configured: false },
      { channel: 'relay-b', label: 'Relay B', model: 'relay-b-model', configured: true },
    ])
  })

  it('uses only the selected channel endpoint, credential and generation fields', async () => {
    const ctx = studioCtx()
    ctx.credentials.resolve.mockImplementation(async (ref: unknown) => ({ value: JSON.stringify(ref).includes('RELAY_B') ? 'key-b' : 'legacy-key' }))
    const fetch = vi.fn(async () => new Response(JSON.stringify({ data: [{ b64_json: TINY_PNG }] }), { headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetch)
    try {
      const result = await generateFromStudio(ctx, config, {
        mode: 'generate', provider: 'openai-compat', channel: 'relay-b', model: 'relay-b-model', prompt: 'lake',
        ratio: '16:9', quality: '2K', generationQuality: 'high',
      }, new AbortController().signal)
      expect(result.channel).toBe('relay-b')
      const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
      expect(url).toBe('https://relay-b.example/v1/images/generations')
      expect(init.headers).toMatchObject({ authorization: 'Bearer key-b' })
      expect(JSON.parse(String(init.body))).toEqual({ model: 'relay-b-model', prompt: 'lake', size: '2048x1152', quality: 'high', watermark: false })
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('OpenAI studio dimensions, quality and generation extras (#73, #74)', () => {
  const signal = new AbortController().signal
  const relayConfig = { openaiCompatModel: 'relay-image', openaiCompatBaseURL: 'https://relay.example/v1', openaiCompatSizes: { '16:9': { '2K': '2048x1152' } }, saveToWorkspace: false }
  afterEach(() => vi.unstubAllGlobals())
  const setup = () => {
    const ctx = studioCtx()
    ctx.credentials.resolve.mockResolvedValue({ value: 'test-key' })
    const fetch = vi.fn(async (_url: unknown, _init?: RequestInit) => new Response(JSON.stringify({ data: [{ b64_json: TINY_PNG }] }), { headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetch)
    return { ctx, fetch }
  }
  it('changes quality without changing the selected official pixel dimensions', async () => {
    const { ctx, fetch } = setup()
    for (const quality of ['low', 'high']) await generateFromStudio(ctx, { saveToWorkspace: false }, { mode: 'generate', provider: 'openai', model: DEFAULT_OPENAI_MODEL, prompt: 'landscape', ratio: '16:9', quality, resolution: '2K' }, signal)
    expect(fetch.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
      { model: DEFAULT_OPENAI_MODEL, prompt: 'landscape', size: '2048x1152', quality: 'low' },
      { model: DEFAULT_OPENAI_MODEL, prompt: 'landscape', size: '2048x1152', quality: 'high' },
    ])
  })
  it('forwards false and nested generation fields after the normal request fields', async () => {
    const { ctx, fetch } = setup()
    await generateFromStudio(ctx, { ...relayConfig, openaiCompatQuality: 'high', openaiCompatExtraBody: { watermark: false, prompt_extend: false, vendor: { strength: 0 }, quality: 'low' } }, { mode: 'generate', provider: 'openai-compat', model: 'relay-image', prompt: 'lake', ratio: '16:9', quality: '2K', count: 2 }, signal)
    for (const [, init] of fetch.mock.calls) expect(JSON.parse(String(init?.body))).toMatchObject({ size: '2048x1152', quality: 'low', watermark: false, prompt_extend: false, vendor: { strength: 0 } })
    expect(fetch).toHaveBeenCalledTimes(2)
  })
  it('preserves omission for existing compatible configurations', async () => {
    const { ctx, fetch } = setup()
    await generateFromStudio(ctx, relayConfig, { mode: 'generate', provider: 'openai-compat', model: 'relay-image', prompt: 'lake', ratio: '16:9', quality: '2K' }, signal)
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toEqual({ model: 'relay-image', prompt: 'lake', size: '2048x1152' })
  })
  it('sends a selected configured model and rejects models outside the list', async () => {
    const { ctx, fetch } = setup()
    const config = { ...relayConfig, openaiCompatModels: ['relay-image', 'relay-image-2.5'] }
    await generateFromStudio(ctx, config, { mode: 'generate', provider: 'openai-compat', model: 'relay-image-2.5', prompt: 'lake', ratio: '16:9', quality: '2K' }, signal)
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toMatchObject({ model: 'relay-image-2.5' })
    await expect(generateFromStudio(ctx, config, { mode: 'generate', provider: 'openai-compat', model: 'unlisted-model', prompt: 'lake', ratio: '16:9', quality: '2K' }, signal)).rejects.toThrow('模型配置已变化')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it.each(['multipart', 'formReferenceImages', 'jsonImageUrlArray'] as const)('forwards quality through %s edits without leaking generation extras', async editFormat => {
    const { ctx, fetch } = setup()
    await generateFromStudio(ctx, { ...relayConfig, openaiCompatEditFormat: editFormat, openaiCompatEditSizeMode: 'selected', openaiCompatExtraBody: { watermark: false } }, { mode: 'edit', provider: 'openai-compat', model: 'relay-image', prompt: 'lake', ratio: '16:9', quality: '2K', generationQuality: 'high', reference: { mediaType: 'image/png', data: TINY_PNG } }, signal)
    const body = fetch.mock.calls[0]?.[1]?.body
    const fields = body instanceof FormData ? Object.fromEntries(body.entries()) : JSON.parse(String(body))
    expect(fields).toMatchObject({ quality: 'high', size: '2048x1152' })
    expect(fields).not.toHaveProperty('watermark')
  })
  it('keeps auto sizing for SenseNova JSON edits by default', async () => {
    const { ctx, fetch } = setup()
    await generateFromStudio(ctx, { ...relayConfig, openaiCompatEditFormat: 'jsonImageUrlArray', openaiCompatEditExtra: { watermark: false } }, { mode: 'edit', provider: 'openai-compat', model: 'relay-image', prompt: 'lake', ratio: '16:9', quality: '2K', generationQuality: 'high', reference: { mediaType: 'image/png', data: TINY_PNG } }, signal)
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toMatchObject({ size: 'auto', quality: 'high', watermark: false })
  })
  it('distinguishes default and selected ModelScope edit dimensions and reports each saved result (#271)', async () => {
    const { ctx } = setup()
    const config = {
      openaiCompatModel: 'MiniMax/MiniMax-H3-Image', openaiCompatEditModel: 'Qwen/Qwen-Image-2.1',
      openaiCompatBaseURL: 'https://api-inference.modelscope.cn/v1',
      openaiCompatSizes: { '1:1': { '1K': '1024x1024' }, '4:3': { '1K': '1024x768' } },
    }
    const bodies: Record<string, unknown>[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/images/generations')) {
        bodies.push(JSON.parse(String(init?.body)))
        return Response.json({ task_id: 'id' })
      }
      return Response.json({ task_status: 'SUCCEED', output_images: ['data:image/png;base64,' + TINY_PNG] })
    }))
    let n = 0
    ctx.attachments.saveImage.mockImplementation(async () => ({ attachmentId: 'att-' + String(n), width: 760 + n++, height: 1280 }))
    const request = {
      mode: 'edit' as const, provider: 'openai-compat' as const, model: config.openaiCompatEditModel,
      prompt: 'lake', ratio: '1:1', quality: '1K', reference: { mediaType: 'image/png' as const, data: TINY_PNG },
    }
    const single = await generateFromStudio(ctx, config, request, signal)
    const batch = await generateFromStudio(ctx, config, { ...request, ratio: '4:3', count: 2 }, signal)
    expect(bodies.map(body => body.size)).toEqual([undefined, '1024x768', '1024x768'])
    expect(single.output).toBe('760x1280')
    expect(batch.output).toBe('761x1280')
    expect(batch.items?.map(image => image.output)).toEqual(['761x1280', '762x1280'])
  })
  it('rejects unsupported official dimensions before fetching', async () => {
    const { ctx, fetch } = setup()
    await expect(generateFromStudio(ctx, { openaiSizes: { '1:1': { '4K': '4096x4096' } }, saveToWorkspace: false }, { mode: 'generate', provider: 'openai', model: DEFAULT_OPENAI_MODEL, prompt: 'lake', ratio: '1:1', quality: 'high', resolution: '4K' }, signal)).rejects.toThrow('尺寸')
    expect(fetch).not.toHaveBeenCalled()
  })
  it('uses the lowest custom official tier for legacy requests without resolution', async () => {
    const { ctx, fetch } = setup()
    await generateFromStudio(ctx, { openaiSizes: { '16:9': { '4K': '3840x2160', '2K': '2048x1152' } }, saveToWorkspace: false }, { mode: 'generate', provider: 'openai', model: DEFAULT_OPENAI_MODEL, prompt: 'lake', ratio: '16:9', quality: 'high' }, signal)
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toMatchObject({ size: '2048x1152', quality: 'high' })
  })
  it('parses independent fields while accepting legacy requests', () => {
    const request = { mode: 'generate', provider: 'openai', model: DEFAULT_OPENAI_MODEL, prompt: 'lake', ratio: '16:9', quality: 'high' }
    expect(parseStudioGenerateRequest(request)).not.toHaveProperty('resolution')
    expect(parseStudioGenerateRequest({ ...request, resolution: '2K', generationQuality: 'high' })).toMatchObject({ resolution: '2K', generationQuality: 'high' })
    expect(() => parseStudioGenerateRequest({ ...request, resolution: 2 })).toThrow('分辨率')
  })
  it('shows watermark choices for the known official contract and existing configured fields', () => {
    const official = { openaiCompatBaseURL: 'https://token.sensenova.cn/v1', openaiCompatModel: 'sensenova-u1.5-lite' }
    expect(studioProfile(official, 'openai-compat', false).watermarkOptions?.map(option => option.value)).toEqual(['default', 'off', 'on'])
    expect(studioProfile({ ...relayConfig, openaiCompatModel: 'sensenova-u1.5-lite' }, 'openai-compat', true)).not.toHaveProperty('watermarkOptions')
    expect(studioProfile({ ...relayConfig, openaiCompatExtraBody: { watermark: false } }, 'openai-compat', true).watermarkOptions).toHaveLength(3)
  })
  it('sends an explicit official watermark choice on every image in a batch, without adding it by default', async () => {
    const { ctx, fetch } = setup()
    const config = { openaiCompatBaseURL: 'https://token.sensenova.cn/v1', openaiCompatModel: 'sensenova-u1.5-lite', saveToWorkspace: false }
    const request = { mode: 'generate' as const, provider: 'openai-compat' as const, model: config.openaiCompatModel, prompt: 'lake', ratio: '1:1', quality: 'standard' }
    await generateFromStudio(ctx, config, { ...request, watermark: 'default' }, signal)
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).not.toHaveProperty('watermark')
    fetch.mockClear()
    await generateFromStudio(ctx, config, { ...request, watermark: 'off', count: 2 }, signal)
    expect(fetch).toHaveBeenCalledTimes(2)
    for (const [, init] of fetch.mock.calls) expect(JSON.parse(String(init?.body))).toMatchObject({ watermark: false })
    fetch.mockClear()
    await generateFromStudio(ctx, { ...config, openaiCompatExtraBody: { watermark: false } }, { ...request, watermark: 'on' }, signal)
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toMatchObject({ watermark: true })
  })
  it.each([
    { extra: { watermark: true, prompt_extend: false }, expected: { watermark: false, prompt_extend: false } },
    { extra: { watermark_enabled: true, vendor: { strength: 0 } }, expected: { watermark_enabled: false, vendor: { strength: 0 } } },
    { extra: { parameters: { watermark: true, seed: 0 } }, expected: { parameters: { watermark: false, seed: 0 } } },
  ])('overrides only the configured watermark field: $extra', async ({ extra, expected }) => {
    const { ctx, fetch } = setup()
    const config = { ...relayConfig, openaiCompatExtraBody: extra }
    const request = { mode: 'generate' as const, provider: 'openai-compat' as const, model: 'relay-image', prompt: 'lake', ratio: '16:9', quality: '2K' }
    await generateFromStudio(ctx, config, { ...request, watermark: 'off' }, signal)
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toMatchObject(expected)
    await generateFromStudio(ctx, config, { ...request, watermark: 'default' }, signal)
    expect(JSON.parse(String(fetch.mock.calls[1]?.[1]?.body))).toMatchObject(extra)
    expect(config.openaiCompatExtraBody).toEqual(extra)
  })
  it('rejects unconfigured watermark requests and edit overrides before fetching', async () => {
    const { ctx, fetch } = setup()
    const request = { mode: 'generate' as const, provider: 'openai-compat' as const, model: 'relay-image', prompt: 'lake', ratio: '16:9', quality: '2K', watermark: 'off' as const }
    await expect(generateFromStudio(ctx, relayConfig, request, signal)).rejects.toThrow('水印控制')
    await expect(generateFromStudio(ctx, { ...relayConfig, openaiCompatExtraBody: { watermark: false } }, { ...request, mode: 'edit', reference: { mediaType: 'image/png', data: TINY_PNG } }, signal)).rejects.toThrow('水印控制')
    expect(fetch).not.toHaveBeenCalled()
  })
  it('accepts the three watermark choices and rejects invalid wire values', () => {
    const request = { mode: 'generate', provider: 'openai-compat', model: 'relay', prompt: 'lake', ratio: '1:1', quality: 'standard' }
    for (const watermark of ['default', 'off', 'on']) expect(parseStudioGenerateRequest({ ...request, watermark }).watermark).toBe(watermark)
    for (const watermark of [false, 'false', '', 'unknown']) expect(() => parseStudioGenerateRequest({ ...request, watermark })).toThrow('水印选项')
  })
})

describe('workbench watermark request mapping', () => {
  const signal = new AbortController().signal
  afterEach(() => vi.unstubAllGlobals())
  const channels = [
    { provider: 'seedream' as const, config: { seedreamWatermark: false, seedreamModel: 'doubao-seedream-4-0-250828' }, model: 'doubao-seedream-4-0-250828', field: 'watermark' },
    { provider: 'dashscope' as const, config: {}, model: 'qwen-image-3.0', field: 'parameters.watermark' },
    { provider: 'openai-compat' as const, config: { openaiCompatBaseURL: 'https://token.sensenova.cn/v1', openaiCompatModel: 'sensenova-u1.5-lite' }, model: 'sensenova-u1.5-lite', field: 'watermark' },
    { provider: 'openai-compat' as const, config: { openaiCompatBaseURL: 'https://workspace-123.cn-beijing.maas.aliyuncs.com/compatible-mode/v1', openaiCompatModel: 'qwen-image-3.0' }, model: 'qwen-image-3.0', field: 'watermark' },
  ]
  it.each(channels.flatMap(channel => ['generate', 'edit'].map(mode => ({ ...channel, mode: mode as 'generate' | 'edit' }))))('$provider $model $mode preserves defaults and overrides both boolean values', async channel => {
    const ctx = studioCtx()
    ctx.credentials.resolve.mockResolvedValue({ value: 'test-key' })
    const fetch = vi.fn(async (url: unknown, _init?: RequestInit) => {
      if (String(url) === 'https://result.example/image.png') return new Response(Buffer.from(TINY_PNG, 'base64'), { headers: { 'content-type': 'image/png' } })
      const body = channel.provider === 'dashscope'
        ? { output: { choices: [{ message: { content: [{ image: 'https://result.example/image.png' }] } }] } }
        : { data: [{ b64_json: TINY_PNG }] }
      return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })
    })
    vi.stubGlobal('fetch', fetch)
    const profile = studioProfile(channel.config, channel.provider, true)
    const request = { mode: channel.mode, provider: channel.provider, model: channel.model, prompt: 'lake', ratio: profile.defaultRatio, quality: profile.defaultQuality,
      ...(channel.mode === 'edit' ? { references: [{ mediaType: 'image/png' as const, data: TINY_PNG }, { mediaType: 'image/png' as const, data: TINY_PNG }] } : {}) }
    for (const watermark of ['default', 'off', 'on'] as const) {
      fetch.mockClear()
      await generateFromStudio(ctx, { ...channel.config, saveToWorkspace: false }, { ...request, watermark, count: 2 }, signal)
      const submissions = fetch.mock.calls.filter(([, init]) => init?.method === 'POST')
      expect(submissions).toHaveLength(2)
      for (const [url, init] of submissions) {
        const body = JSON.parse(String(init?.body))
        if (watermark === 'default' && channel.provider !== 'seedream') expect(body).not.toHaveProperty(channel.field)
        else expect(body).toHaveProperty(channel.field, watermark === 'on')
        if (channel.mode === 'edit') {
          const images = channel.provider === 'dashscope' ? body.input.messages[0].content.filter((item: { image?: string }) => item.image)
            : channel.model === 'sensenova-u1.5-lite' ? body.images : body.image
          expect(images).toHaveLength(2)
          expect(String(url)).toContain(channel.model === 'sensenova-u1.5-lite' ? '/images/edits'
            : channel.provider === 'dashscope' ? '/multimodal-generation/generation' : '/images/generations')
        }
      }
    }
  })
  it('keeps JSON edit defaults and unrelated nested fields while overriding a relay watermark', async () => {
    const ctx = studioCtx()
    ctx.credentials.resolve.mockResolvedValue({ value: 'test-key' })
    const fetch = vi.fn(async (_url: unknown, _init?: RequestInit) => new Response(JSON.stringify({ data: [{ b64_json: TINY_PNG }] })))
    vi.stubGlobal('fetch', fetch)
    const config = { openaiCompatBaseURL: 'https://relay.example/v1', openaiCompatModel: 'custom', openaiCompatEditFormat: 'jsonImageUrlArray' as const,
      openaiCompatExtraBody: { watermark: true, generationOnly: 123 }, openaiCompatEditExtra: { parameters: { watermark: true, seed: 0 }, prompt_extend: false } }
    const request = { mode: 'edit' as const, provider: 'openai-compat' as const, model: 'custom', prompt: 'lake', ratio: '1:1', quality: 'standard', reference: { mediaType: 'image/png' as const, data: TINY_PNG } }
    await generateFromStudio(ctx, config, { ...request, watermark: 'off' }, signal)
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toMatchObject({ size: 'auto', parameters: { watermark: false, seed: 0 }, prompt_extend: false })
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).not.toHaveProperty('generationOnly')
    await generateFromStudio(ctx, config, { ...request, watermark: 'default' }, signal)
    expect(JSON.parse(String(fetch.mock.calls[1]?.[1]?.body))).toMatchObject(config.openaiCompatEditExtra)
    expect(config.openaiCompatEditExtra.parameters.watermark).toBe(true)
  })
})

describe('channel-selected GIF', () => {
  it('counts a generation on an OpenAI-compatible channel whose extras select GIF, and nothing else', () => {
    const gifChannel = { id: 'gif-relay', label: 'GIF relay', keyRef: '', baseURL: 'https://gif.example/v1', model: 'gif-model', extraBody: { output_format: 'gif' } }
    const config = { openaiCompatExtraBody: { output_format: 'gif' }, openaiCompatChannels: [gifChannel, { ...gifChannel, id: 'still-relay', extraBody: {} }] }
    expect(channelSelectsGif(config, { provider: 'openai-compat', mode: 'generate' })).toBe(true)
    expect(channelSelectsGif(config, { provider: 'openai-compat', mode: 'generate', channel: 'gif-relay' })).toBe(true)
    expect(channelSelectsGif(config, { provider: 'openai-compat', mode: 'generate', channel: 'still-relay' })).toBe(false)
    // The channel's text-to-image extras never reach an edit, as in the request itself.
    expect(channelSelectsGif(config, { provider: 'openai-compat', mode: 'edit', channel: 'gif-relay' })).toBe(false)
    expect(channelSelectsGif(config, { provider: 'openai', mode: 'generate' })).toBe(false)
    expect(channelSelectsGif({}, { provider: 'openai-compat', mode: 'generate' })).toBe(false)
  })
})

describe('streaming generation heartbeat', () => {
  it.each([
    ...CLOUD_IMAGE_PROVIDERS.map(provider => ({ provider, timeoutMs: 240_000, expectedMs: 240_000 })),
    { provider: 'google' as const, timeoutMs: 5_000, expectedMs: 5_000 },
    { provider: 'google' as const, timeoutMs: undefined, expectedMs: 150_000 },
    ...SUBSCRIPTION_PROVIDERS.map(provider => ({ provider, timeoutMs: 5_000, expectedMs: 300_000 })),
    // A GIF waits longer while the cloud timeout is left at its default; a configured one is kept.
    { provider: 'openai-compat' as const, timeoutMs: undefined, gif: true, expectedMs: 300_000 },
    { provider: 'openai-compat' as const, timeoutMs: 240_000, gif: true, expectedMs: 240_000 },
    // A channel whose extras select GIF counts as a GIF request without `output`.
    { provider: 'openai-compat' as const, timeoutMs: undefined, channelGif: true, expectedMs: 300_000 },
    { provider: 'openai-compat' as const, timeoutMs: 240_000, channelGif: true, expectedMs: 240_000 },
    // ComfyUI brings its own budget (its configured timeout per image), not the cloud one.
    { provider: 'comfyui' as const, timeoutMs: 5_000, providerTimeout: 70_000, expectedMs: 70_000 },
  ])('uses the generation timeout budget for $provider ($timeoutMs, gif: $gif, channel GIF: $channelGif)', async ({ provider, timeoutMs, gif, channelGif, providerTimeout, expectedMs }) => {
    vi.useFakeTimers()
    try {
      const req = Object.assign(Readable.from([JSON.stringify({
        mode: 'generate', provider, model: 'test-model', prompt: 'lake', ratio: '1:1', quality: '1K',
        ...(gif === true ? { output: { format: 'gif' } } : {}),
      })]), { method: 'POST', headers: { 'content-type': 'application/json' } }) as unknown as IncomingMessage
      const res = Object.assign(new EventEmitter(), {
        writeHead: vi.fn(), write: vi.fn(), end: vi.fn(),
        destroyed: false, writableEnded: false,
      })
      let generationSignal!: AbortSignal
      let started!: () => void
      const generating = new Promise<void>(resolve => { started = resolve })
      const serving = serveStudio(req, res as unknown as ServerResponse, {
        describe: async () => ({ providers: [], activeProvider: 'google' }),
        generate: (_input, signal) => {
          generationSignal = signal
          started()
          return new Promise((_, reject) => {
            signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
          })
        },
        maxBodyBytes: 1024,
        ...(timeoutMs === undefined ? {} : { timeoutMs }),
        ...(channelGif === true ? { channelSelectsGif: () => true } : {}),
        ...(providerTimeout === undefined ? {} : { providerTimeoutMs: (input: { provider: string }) => input.provider === 'comfyui' ? providerTimeout : undefined }),
      })
      await generating
      await vi.advanceTimersByTimeAsync(expectedMs - 1)
      expect(generationSignal.aborted).toBe(false)
      expect(res.end).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1)
      expect(generationSignal.aborted).toBe(true)
      await serving
      const budget = SUBSCRIPTION_PROVIDERS.includes(provider as SubscriptionProvider)
        ? `订阅通道 ${String(expectedMs / 1000)}` : String(expectedMs / 1000)
      const error = JSON.parse(res.end.mock.calls[0]![0] as string).error as string
      expect(error).toContain(`（${budget} 秒未返回）`)
      expect(error).toContain('上游可能已扣费或仍在生成，请到服务商后台确认')
    } finally {
      vi.clearAllTimers()
      vi.useRealTimers()
    }
  })

  it('sends headers plus heartbeat newlines while generating, then a parseable JSON body', async () => {
    const server = createServer()
    const url = await new Promise<string>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo
        resolve(`http://127.0.0.1:${addr.port}`)
      })
    })
    try {
      server.on('request', (req, res) => {
        void serveStudio(req, res, {
          describe: async () => ({ providers: [], activeProvider: 'google' }),
          generate: async () => {
            await new Promise(resolve => setTimeout(resolve, 120))
            return {
              attachment: { attachmentId: 'sha256:x' as any, mediaType: 'image/png' as const, bytes: 1, width: 1, height: 1 },
              prompt: 'p', provider: 'google', model: DEFAULT_GOOGLE_MODEL, output: '1:1', createdAt: 1,
            }
          },
          maxBodyBytes: 1024 * 1024,
          heartbeatMs: 30,
        })
      })
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: 'generate', provider: 'google', model: DEFAULT_GOOGLE_MODEL, prompt: 'lake', ratio: '1:1', quality: '1K' }),
      })
      expect(response.headers.get('x-accel-buffering')).toBe('no')
      const text = await response.text()
      expect(text.startsWith('\n')).toBe(true)
      expect('attachment' in (JSON.parse(text) as Record<string, unknown>)).toBe(true)
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  })

  it('reports generation failures as { error } bodies after headers are sent', async () => {
    const server = createServer()
    const url = await new Promise<string>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo
        resolve(`http://127.0.0.1:${addr.port}`)
      })
    })
    try {
      server.on('request', (req, res) => {
        void serveStudio(req, res, {
          describe: async () => ({ providers: [], activeProvider: 'google' }),
          generate: async () => { throw new Error('provider exploded') },
          maxBodyBytes: 1024 * 1024,
          heartbeatMs: 30,
        })
      })
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: 'generate', provider: 'google', model: DEFAULT_GOOGLE_MODEL, prompt: 'lake', ratio: '1:1', quality: '1K' }),
      })
      expect(response.status).toBe(200)
      expect(JSON.parse(await response.text())).toMatchObject({ error: 'provider exploded' })
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  })
})

describe('workbench GIF output and originals', () => {
  const signal = new AbortController().signal
  const dirs: string[] = []
  afterEach(async () => {
    vi.unstubAllGlobals()
    for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true })
  })
  const relay = { openaiCompatModel: 'relay-image', openaiCompatBaseURL: 'https://relay.example/v1', saveToWorkspace: false }
  const request = { mode: 'generate' as const, provider: 'openai-compat' as const, model: 'relay-image', prompt: 'wave', ratio: '1:1', quality: 'standard' }
  const gif = { format: 'gif' as const, frameCount: 8, frameDurationMs: 120 }
  const setup = (body: unknown = { data: [{ b64_json: TINY_PNG }] }) => {
    const ctx = studioCtx()
    ctx.credentials.resolve.mockResolvedValue({ value: 'test-key' })
    ctx.attachments.imageLimits.mediaTypes.push('image/gif')
    const fetch = vi.fn(async (_url: unknown, _init?: RequestInit) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetch)
    return { ctx, fetch }
  }
  const bodyOf = (fetch: ReturnType<typeof vi.fn>, index = 0) => JSON.parse(String((fetch.mock.calls[index] as [unknown, RequestInit] | undefined)?.[1]?.body))

  it('advertises GIF controls only for the relevant relay and operation', () => {
    const config = { ...relay, openaiCompatSupportsGif: true }
    expect(studioProfile(config, 'openai-compat', true)).toMatchObject({ supportsGif: true, supportsGifEditing: true })
    expect(studioProfile({ ...relay, openaiCompatExtraBody: { output_format: 'gif' } }, 'openai-compat', true)).toMatchObject({ supportsGif: true, supportsGifEditing: false })
    expect(studioProfile(relay, 'openai-compat', true).supportsGif).toBeFalsy()
    expect(studioProfile({ ...config, openaiCompatBaseURL: 'https://api.openai.com/v1' }, 'openai-compat', true).supportsGif).toBeFalsy()
    expect(studioProfile(config, 'openai', true).supportsGif).toBeFalsy()
    expect(studioProfile({ ...config, openaiCompatEditFormat: 'modelscopeAsync' }, 'openai-compat', true).supportsGif).toBeFalsy()
  })

  it('keeps a still image returned by a GIF relay and flags it for the workbench', async () => {
    const { ctx } = setup()
    const result = await generateFromStudio(ctx, relay, { ...request, output: gif }, signal)
    expect(result.gifReturnedStill).toBe(true)
    expect(result.attachment).toBeDefined()
  })

  it('parses the GIF output shape and rejects other formats or non-numeric frame parameters', () => {
    expect(parseStudioGenerateRequest({ ...request, output: gif })).toMatchObject({ output: gif })
    expect(parseStudioGenerateRequest({ ...request, output: { format: 'gif' } })).toMatchObject({ output: { format: 'gif' } })
    expect(parseStudioGenerateRequest(request)).not.toHaveProperty('output')
    expect(() => parseStudioGenerateRequest({ ...request, output: { format: 'png' } })).toThrow('gif')
    expect(() => parseStudioGenerateRequest({ ...request, output: { format: 'gif', frameCount: '8' } })).toThrow('帧')
    expect(() => parseStudioGenerateRequest({ ...request, output: 'gif' })).toThrow()
    expect(parseStudioGenerateRequest({ ...request, output: { format: 'gif', size: '512x512' } })).toMatchObject({ output: { format: 'gif', size: '512x512' } })
    expect(() => parseStudioGenerateRequest({ ...request, output: { format: 'gif', size: 512 } })).toThrow('尺寸')
  })

  it('sends the frame size the card or the relay table chose, never the still-image default', async () => {
    const { ctx, fetch } = setup()
    await generateFromStudio(ctx, relay, { ...request, output: { format: 'gif', size: '1024x512' } }, signal)
    expect(bodyOf(fetch)).toEqual({ model: 'relay-image', prompt: 'wave', size: '1024x512', output_format: 'gif' })
    const tabled = { ...relay, openaiCompatSizes: { '1:1': { '512': '512x512' }, '16:9': { '1K': '1024x576' } } }
    const result = await generateFromStudio(ctx, tabled, { ...request, quality: '512', output: { format: 'gif' } }, signal)
    expect(bodyOf(fetch, 1)).toEqual({ model: 'relay-image', prompt: 'wave', size: '512x512', output_format: 'gif' })
    expect(result.output).toBe('512x512')
    // A ratio the table does not list (a card remembering a GIF that had no size) sends none rather than the legacy default.
    await generateFromStudio(ctx, tabled, { ...request, ratio: '3:2', output: { format: 'gif' } }, signal)
    expect(bodyOf(fetch, 2)).toEqual({ model: 'relay-image', prompt: 'wave', output_format: 'gif' })
    const official = (size: string) => generateFromStudio(ctx, { saveToWorkspace: false }, { mode: 'generate', provider: 'openai', model: DEFAULT_OPENAI_MODEL, prompt: 'wave', ratio: '1:1', quality: 'auto', output: { format: 'gif', size } }, signal)
    await expect(official('100x100')).rejects.toThrow('16')
    expect(fetch).toHaveBeenCalledTimes(3)
    await official('512x512')
    expect(bodyOf(fetch, 3)).toEqual({ model: DEFAULT_OPENAI_MODEL, prompt: 'wave', size: '512x512', output_format: 'gif' })
  })

  it('refuses a channel that defaults to SVG before calling the provider, unless the call picks GIF', async () => {
    const { ctx, fetch } = setup()
    await expect(generateFromStudio(ctx, { ...relay, openaiCompatExtraBody: { output_format: 'svg' } }, request, signal)).rejects.toThrow('SVG')
    expect(fetch).not.toHaveBeenCalled()
    await generateFromStudio(ctx, { ...relay, openaiCompatExtraBody: { output_format: 'svg' } }, { ...request, output: gif }, signal)
    expect(bodyOf(fetch)).toMatchObject({ output_format: 'gif' })
  })

  it('sends the GIF fields after the channel extras and leaves the frame size to the provider', async () => {
    const { ctx, fetch } = setup()
    await generateFromStudio(ctx, { ...relay, openaiCompatExtraBody: { watermark: false, frame_count: 4 } }, { ...request, output: gif }, signal)
    expect(bodyOf(fetch)).toEqual({ model: 'relay-image', prompt: 'wave', watermark: false, output_format: 'gif', frame_count: 8, frame_duration_ms: 120 })
    // A channel whose extras already select GIF is a GIF request even without `output`, and a call may tune the frames alone.
    await generateFromStudio(ctx, { ...relay, openaiCompatExtraBody: { output_format: 'gif' } }, request, signal)
    expect(bodyOf(fetch, 1)).toEqual({ model: 'relay-image', prompt: 'wave', output_format: 'gif' })
    await generateFromStudio(ctx, { ...relay, openaiCompatExtraBody: { output_format: 'gif' } }, { ...request, output: { format: 'gif', frameCount: 4 } }, signal)
    expect(bodyOf(fetch, 2)).toEqual({ model: 'relay-image', prompt: 'wave', output_format: 'gif', frame_count: 4 })
    await generateFromStudio(ctx, relay, request, signal)
    expect(bodyOf(fetch, 3)).toEqual({ model: 'relay-image', prompt: 'wave', size: '1024x1024' })
    const official = await generateFromStudio(ctx, { saveToWorkspace: false }, { mode: 'generate', provider: 'openai', model: DEFAULT_OPENAI_MODEL, prompt: 'wave', ratio: '1:1', quality: 'auto', output: { format: 'gif', frameCount: 4 } }, signal)
    expect(bodyOf(fetch, 4)).toEqual({ model: DEFAULT_OPENAI_MODEL, prompt: 'wave', output_format: 'gif', frame_count: 4 })
    expect(official.output).toBe('1:1, auto')
  })

  it('accepts a GIF request on a channel with a size table whatever ratio and tier the card remembered', async () => {
    const { ctx, fetch } = setup()
    const tabled = { ...relay, openaiCompatSizes: { '16:9': { '2K': '2048x1152' } } }
    await generateFromStudio(ctx, tabled, { ...request, output: { format: 'gif' } }, signal)
    expect(bodyOf(fetch)).toEqual({ model: 'relay-image', prompt: 'wave', output_format: 'gif' })
    await expect(generateFromStudio(ctx, tabled, request, signal)).rejects.toThrow('比例')
    expect(fetch).toHaveBeenCalledTimes(1)
    // A channel whose extras select GIF makes the same request a GIF, checked as one.
    await generateFromStudio(ctx, { ...tabled, openaiCompatExtraBody: { output_format: 'gif' } }, request, signal)
    expect(bodyOf(fetch, 1)).toEqual({ model: 'relay-image', prompt: 'wave', output_format: 'gif' })
  })

  it('still checks the OpenAI quality of a GIF request, which is sent as is, before spending it', async () => {
    const { ctx, fetch } = setup()
    const official = (quality: string) => generateFromStudio(ctx, { saveToWorkspace: false }, { mode: 'generate', provider: 'openai', model: DEFAULT_OPENAI_MODEL, prompt: 'wave', ratio: '1:1', quality, output: { format: 'gif' } }, signal)
    await expect(official('ultra')).rejects.toThrow('清晰度')
    expect(fetch).not.toHaveBeenCalled()
    await official('high')
    expect(bodyOf(fetch)).toEqual({ model: DEFAULT_OPENAI_MODEL, prompt: 'wave', quality: 'high', output_format: 'gif' })
  })

  it('sends no frame size when the remembered tier sits below the floor of its ratio, instead of a tier error a GIF card cannot act on', async () => {
    const { ctx, fetch } = setup()
    const tabled = { ...relay, openaiCompatSizes: { '1:1': { '2K': '2048x2048' } } }
    await generateFromStudio(ctx, tabled, { ...request, quality: '1K', output: { format: 'gif' } }, signal)
    expect(bodyOf(fetch)).toEqual({ model: 'relay-image', prompt: 'wave', output_format: 'gif' })
    // The still-image path keeps rejecting the same tier: the table never upscales.
    await expect(generateFromStudio(ctx, tabled, { ...request, quality: '1K' }, signal)).rejects.toThrow('清晰度')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('rejects out-of-range frame parameters and GIF output on providers without the contract before fetching', async () => {
    const { ctx, fetch } = setup()
    await expect(generateFromStudio(ctx, relay, { ...request, output: { format: 'gif', frameCount: 17 } }, signal)).rejects.toThrow('2 到 16')
    await expect(generateFromStudio(ctx, { saveToWorkspace: false }, { mode: 'generate', provider: 'google', model: DEFAULT_GOOGLE_MODEL, prompt: 'wave', ratio: '1:1', quality: '1K', output: { format: 'gif' } }, signal)).rejects.toThrow('GIF')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('keeps the raw GIF when the host normalizes it and reports it at the top level and per item', async () => {
    const bytes = gifBytes(3)
    const { ctx } = setup({ data: [{ b64_json: Buffer.from(bytes).toString('base64') }] })
    const dir = await mkdtemp(join(tmpdir(), 'dsh-studio-vault-'))
    dirs.push(dir)
    const original = { key: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.byteLength, mediaType: 'image/gif' }
    const single = await generateFromStudio(ctx, { ...relay, vaultDir: dir }, { ...request, output: { format: 'gif' } }, signal)
    expect(single.original).toEqual(original)
    expect(single.items?.map(item => item.original)).toEqual([original])
    const batch = await generateFromStudio(ctx, { ...relay, vaultDir: dir }, { ...request, output: { format: 'gif' }, count: 2 }, signal)
    expect(batch.original).toEqual(original)
    expect(batch.items?.map(item => item.original)).toEqual([original, original])
    const off = await generateFromStudio(ctx, { ...relay, vaultDir: dir, vaultEnabled: false }, { ...request, output: { format: 'gif' } }, signal)
    expect(off).not.toHaveProperty('original')
    expect(off.items?.[0]).not.toHaveProperty('original')
  })

  it('keeps a requested Seedream PNG original when the host attachment normalizes it', async () => {
    const { ctx } = setup()
    ctx.attachments.saveImage.mockResolvedValue({ attachmentId: 'att-normalized', mediaType: 'image/jpeg', bytes: 100 })
    const dir = await mkdtemp(join(tmpdir(), 'dsh-studio-vault-'))
    dirs.push(dir)
    const result = await generateFromStudio(ctx, {
      saveToWorkspace: false,
      seedreamBaseURL: 'https://ark.example/v1', seedreamModel: 'doubao-seedream-5-0-pro-260628', seedreamOutputFormat: 'png', vaultDir: dir,
    }, { mode: 'generate', provider: 'seedream', model: 'doubao-seedream-5-0-pro-260628', prompt: 'lossless', ratio: '1:1', quality: '2K' }, signal)
    expect(result.original).toMatchObject({ bytes: 8, mediaType: 'image/png' })
    expect(result.items?.[0]?.original).toEqual(result.original)
  })

  it('logs a Seedream transparent-background fallback in the workbench without adding UI copy', async () => {
    const { ctx, fetch } = setup()
    fetch.mockReset()
      .mockResolvedValueOnce(new Response('transparent background requires a PNG input with transparent pixels', { status: 400 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ b64_json: TINY_PNG }] }), { headers: { 'content-type': 'application/json' } }))
    await generateFromStudio(ctx, {
      saveToWorkspace: false,
      seedreamBaseURL: 'https://ark.example/v1', seedreamModel: 'doubao-seedream-5-0-pro-260628', seedreamBackground: 'transparent',
    }, {
      mode: 'edit', provider: 'seedream', model: 'doubao-seedream-5-0-pro-260628', prompt: 'cut it out', ratio: '1:1', quality: '2K',
      reference: { mediaType: 'image/png', data: TINY_PNG },
    }, signal)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(ctx.logger.warn).toHaveBeenCalledWith('dsh-image-gen: Seedream rejected the transparent background for these reference images; retrying with an opaque background')
  })

  it('takes exactly one reference for a GIF edit and leaves still edits their five', () => {
    const ref = { mediaType: 'image/png' as const, data: TINY_PNG }
    const edit = { ...request, mode: 'edit' as const }
    expect(parseStudioGenerateRequest({ ...edit, output: gif, references: [ref] })).toMatchObject({ mode: 'edit', output: gif, references: [ref] })
    expect(() => parseStudioGenerateRequest({ ...edit, output: gif, references: [ref, ref] })).toThrow('拼图')
    expect(parseStudioGenerateRequest({ ...edit, references: [ref, ref] }).references).toHaveLength(2)
    expect(parseStudioGenerateRequest({ ...request, output: gif, references: [ref, ref] }).references).toHaveLength(2)
  })

  it('sends a GIF edit as the multipart form: the sheet, the regular fields, then each GIF field once', async () => {
    const { ctx, fetch } = setup()
    const sheet = { mediaType: 'image/png' as const, data: TINY_PNG, name: 'gif-frames-sheet.png' }
    const edit = { ...request, mode: 'edit' as const, prompt: 'Re-animate the GIF with these changes.', references: [sheet] }
    // The channel's generation extras (its own frame_count) never enter an edit; the request's output does.
    await generateFromStudio(ctx, { ...relay, openaiCompatExtraBody: { output_format: 'gif', frame_count: 4 } }, { ...edit, output: { ...gif, size: '512x512' } }, signal)
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://relay.example/v1/images/edits')
    const form = init.body as FormData
    expect([...form.keys()]).toEqual(['image', 'prompt', 'model', 'size', 'output_format', 'frame_count', 'frame_duration_ms'])
    expect(form.get('image')).toBeInstanceOf(Blob)
    expect(form.get('prompt')).toBe(edit.prompt)
    expect(form.get('size')).toBe('512x512')
    expect(form.get('output_format')).toBe('gif')
    expect(form.get('frame_count')).toBe('8')
    expect(form.get('frame_duration_ms')).toBe('120')
    // Without a frame size the edit sends none, never the still-image default.
    await generateFromStudio(ctx, relay, { ...edit, output: { format: 'gif' } }, signal)
    const bare = (fetch.mock.calls[1] as unknown as [string, RequestInit])[1].body as FormData
    expect([...bare.keys()]).toEqual(['image', 'prompt', 'model', 'output_format'])
    // A still edit on the same channel is untouched.
    await generateFromStudio(ctx, relay, edit, signal)
    const still = (fetch.mock.calls[2] as unknown as [string, RequestInit])[1].body as FormData
    expect([...still.keys()]).toEqual(['image', 'prompt', 'model', 'size'])
    expect(still.get('size')).toBe('1024x1024')
  })

  it('checks the frame size of an official GIF edit by the GIF rule, not the still-image table', async () => {
    const { ctx, fetch } = setup()
    const official = (size: string) => generateFromStudio(ctx, { saveToWorkspace: false }, { mode: 'edit', provider: 'openai', model: DEFAULT_OPENAI_MODEL, prompt: 'wave', ratio: '1:1', quality: 'auto', output: { format: 'gif', frameCount: 8, size }, reference: { mediaType: 'image/png', data: TINY_PNG } }, signal)
    await expect(official('1000x1000')).rejects.toThrow('16')
    expect(fetch).not.toHaveBeenCalled()
    await official('768x768')
    const form = (fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as FormData
    expect([...form.keys()]).toEqual(['image', 'prompt', 'model', 'size', 'output_format', 'frame_count'])
    expect(form.get('size')).toBe('768x768')
  })

  it('keeps the raw GIF an edit returns, so the new version plays on the card', async () => {
    const bytes = gifBytes(3)
    const { ctx } = setup({ data: [{ b64_json: Buffer.from(bytes).toString('base64') }] })
    const dir = await mkdtemp(join(tmpdir(), 'dsh-studio-vault-'))
    dirs.push(dir)
    const result = await generateFromStudio(ctx, { ...relay, vaultDir: dir }, { ...request, mode: 'edit', output: { format: 'gif' }, references: [{ mediaType: 'image/png', data: TINY_PNG }] }, signal)
    expect(result.original).toEqual({ key: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.byteLength, mediaType: 'image/gif' })
  })
})

describe('isSettingsActionableError', () => {
  it('flags missing key, login, base URL, workflow, and unconfigured errors', () => {
    expect(isSettingsActionableError('xAI Grok 尚未配置 API Key，请先在「图像生成」插件设置中配置')).toBe(true)
    expect(isSettingsActionableError('generate_image requires the Google Gemini API key; configure it in the Image Generation plugin settings.')).toBe(true)
    expect(isSettingsActionableError('Grok 订阅 未登录：请先在「图像生成」插件设置的订阅区完成登录')).toBe(true)
    expect(isSettingsActionableError('OpenAI 兼容 provider requires a base URL; set it in the Image Generation plugin settings.')).toBe(true)
    expect(isSettingsActionableError('ComfyUI image generation requires an imported workflow; import one in the Image Generation plugin settings.')).toBe(true)
    expect(isSettingsActionableError('This provider is not configured. Add its API key in Settings first.')).toBe(true)
  })

  it('ignores non-settings errors', () => {
    expect(isSettingsActionableError('请输入提示词')).toBe(false)
    expect(isSettingsActionableError('请求失败（HTTP 500）')).toBe(false)
    expect(isSettingsActionableError('生成失败')).toBe(false)
  })
})

describe('ComfyUI in the workbench', () => {
  const SIZED = JSON.stringify({
    3: { class_type: 'KSampler', inputs: { seed: '{{seed}}' } },
    5: { class_type: 'EmptyLatentImage', inputs: { width: '{{width}}', height: '{{height}}' } },
    6: { class_type: 'CLIPTextEncode', inputs: { text: '{{prompt}}' } },
  })
  const FIXED = JSON.stringify({ 6: { class_type: 'CLIPTextEncode', inputs: { text: '{{prompt}}', seed: '{{seed}}' } } })
  const TWO_IMAGES = JSON.stringify({
    1: { class_type: 'LoadImage', inputs: { image: '{{image}}' } },
    2: { class_type: 'LoadImage', inputs: { image: '{{image}}' } },
    6: { class_type: 'CLIPTextEncode', inputs: { text: '{{prompt}}' } },
  })
  const SEEDLESS = JSON.stringify({ 6: { class_type: 'CLIPTextEncode', inputs: { text: '{{prompt}}' } } })
  const comfyConfig = {
    comfyuiBaseURL: 'http://127.0.0.1:8188',
    comfyuiWorkflows: [
      { name: 'flux', json: SIZED },
      { name: 'fixed', json: FIXED },
      { name: 'restyle', json: TWO_IMAGES },
      { name: 'broken', json: '{not json' },
    ],
  }
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
  const ref = { attachment: { attachmentId: 'sha256:ref', mediaType: 'image/png' as const, bytes: 8, width: 32, height: 32 } }

  /** A routed stand-in for a ComfyUI server; `reachable: false` fails every request like a stopped server. */
  function fakeComfyUI(options: { reachable?: boolean } = {}) {
    const prompts: Array<Record<string, { inputs: Record<string, unknown> }>> = []
    const uploads: string[] = []
    let jobs = 0
    const fetchMock = vi.fn(async (input: URL | string | Request, init?: RequestInit) => {
      if (options.reachable === false) throw new TypeError('fetch failed')
      const url = new URL(String(input instanceof Request ? input.url : input))
      if (url.pathname === '/system_stats') return new Response('{}', { status: 200 })
      if (url.pathname === '/upload/image') {
        const name = `upload-${uploads.length}.png`
        uploads.push(name)
        return new Response(JSON.stringify({ name }), { status: 200 })
      }
      if (url.pathname === '/prompt') {
        prompts.push(JSON.parse(String(init?.body)).prompt)
        return new Response(JSON.stringify({ prompt_id: `job-${++jobs}` }), { status: 200 })
      }
      if (url.pathname.startsWith('/history/')) {
        const id = decodeURIComponent(url.pathname.slice('/history/'.length))
        return new Response(JSON.stringify({ [id]: {
          status: { status_str: 'success', completed: true },
          outputs: { save: { images: [{ filename: `${id}.png`, subfolder: '', type: 'output' }] } },
        } }), { status: 200 })
      }
      if (url.pathname === '/view') return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } })
      return new Response('not found', { status: 404 })
    })
    vi.stubGlobal('fetch', fetchMock)
    return { prompts, uploads, fetchMock }
  }

  afterEach(() => { vi.unstubAllGlobals() })

  it('adds a ComfyUI row without waiting for the separate connectivity check', async () => {
    const { fetchMock } = fakeComfyUI()
    const config = await describeStudio(studioCtx(), comfyConfig)
    const comfy = config.providers.find(profile => profile.provider === 'comfyui')!
    expect(config.providers.at(-1)).toBe(comfy)
    expect(comfy).toMatchObject({ label: 'ComfyUI', model: 'flux', configured: false, supportsEditing: true, defaultQuality: 'workflow' })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(await comfyUIStudioOnline(comfyConfig)).toBe(true)
    expect(comfy.workflows).toEqual([
      { name: 'flux', images: 0, size: true, seed: true },
      { name: 'fixed', images: 0, size: false, seed: true },
      { name: 'restyle', images: 2, size: false, seed: false },
    ])
    expect(studioModelOptionsForMode(comfy, 'generate').map(option => option.value)).toEqual(['flux', 'fixed'])
    expect(studioModelOptionsForMode(comfy, 'edit').map(option => option.value)).toEqual(['restyle'])
    expect(studioModelForMode(comfy, 'edit')).toBe('restyle')
    expect(comfy.ratioOptions.map(option => option.value)).toContain('16:9')
    expect(studioWatermarkCapability(comfy, 'generate').status).toBe('unavailable')
  })

  it('shows an unreachable ComfyUI as not connected without touching the other rows', async () => {
    fakeComfyUI({ reachable: false })
    const config = await describeStudio(studioCtx(), comfyConfig)
    expect(await comfyUIStudioOnline(comfyConfig)).toBe(false)
    expect(config.providers.find(profile => profile.provider === 'comfyui')).toMatchObject({ configured: false })
    expect(config.providers.filter(profile => profile.provider !== 'comfyui').map(profile => profile.provider))
      .toEqual([...CLOUD_IMAGE_PROVIDERS, ...SUBSCRIPTION_PROVIDERS])
  })

  it('has no ComfyUI row without an imported workflow, and skips the probe when asked to', async () => {
    const { fetchMock } = fakeComfyUI()
    expect((await describeStudio(studioCtx(), {})).providers.some(profile => profile.provider === 'comfyui')).toBe(false)
    expect((await describeStudio(studioCtx(), comfyConfig, undefined, { comfyui: false })).providers.some(profile => profile.provider === 'comfyui')).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('offers workflows up to the five-reference route limit', () => {
    const workflow = (count: number) => ({
      name: String(count),
      json: JSON.stringify({ ...JSON.parse(SEEDLESS), ...Object.fromEntries(Array.from({ length: count }, (_, i) =>
        [i + 10, { class_type: 'LoadImage', inputs: { image: '{{image}}' } }])) }),
    })
    const profile = comfyUIStudioProfile({ comfyuiWorkflows: [workflow(5), workflow(6)] }, true)!
    expect(profile.workflows?.map(item => item.name)).toEqual(['5'])
  })

  it('keeps ComfyUI as the active provider only when its row exists', async () => {
    fakeComfyUI()
    expect((await describeStudio(studioCtx(), { ...comfyConfig, provider: 'comfyui' })).activeProvider).toBe('comfyui')
    expect((await describeStudio(studioCtx(), { provider: 'comfyui' })).activeProvider).toBe('google')
  })

  it('maps the ratio to {{width}}/{{height}} and returns the seed', async () => {
    const server = fakeComfyUI()
    const ctx = studioCtx()
    const result = await generateFromStudio(ctx, comfyConfig, {
      mode: 'generate', provider: 'comfyui', model: 'flux', prompt: 'a lighthouse', ratio: '16:9', quality: 'workflow',
    }, new AbortController().signal)
    expect(server.prompts).toHaveLength(1)
    expect(server.prompts[0]![5]!.inputs).toEqual({ width: 1344, height: 768 })
    expect(server.prompts[0]![6]!.inputs.text).toBe('a lighthouse')
    expect(result).toMatchObject({ provider: 'comfyui', model: 'flux', output: '16:9, 1344x768', requestedCount: 1, failedCount: 0 })
    expect(result.seed).toBe(server.prompts[0]![3]!.inputs.seed)
    expect(result.items?.[0]?.seed).toBe(result.seed)
    expect(ctx.attachments.saveImage).toHaveBeenCalledWith(expect.objectContaining({ mediaType: 'image/png', name: 'studio-image' }))
  })

  it('reuses a fixed seed and ignores the ratio for a workflow without size placeholders', async () => {
    const server = fakeComfyUI()
    const result = await generateFromStudio(studioCtx(), comfyConfig, {
      mode: 'generate', provider: 'comfyui', model: 'fixed', prompt: 'a lighthouse', ratio: '9:16', quality: 'workflow', seed: 1234,
    }, new AbortController().signal)
    expect(server.prompts[0]![6]!.inputs.seed).toBe(1234)
    expect(result).toMatchObject({ seed: 1234, output: '工作流默认尺寸' })
    await expect(generateFromStudio(studioCtx(), comfyConfig, {
      mode: 'generate', provider: 'comfyui', model: 'fixed', prompt: 'x', ratio: '1:1', quality: 'workflow', seed: 1, count: 2,
    }, new AbortController().signal)).rejects.toThrow('固定种子')
  })

  it('reports no seed and refuses a fixed seed for a workflow without {{seed}}', async () => {
    const server = fakeComfyUI()
    const config = { ...comfyConfig, comfyuiWorkflows: [...comfyConfig.comfyuiWorkflows, { name: 'seedless', json: SEEDLESS }] }
    expect((await describeStudio(studioCtx(), config)).providers.find(profile => profile.provider === 'comfyui')?.workflows?.at(-1))
      .toEqual({ name: 'seedless', images: 0, size: false, seed: false })
    const result = await generateFromStudio(studioCtx(), config, {
      mode: 'generate', provider: 'comfyui', model: 'seedless', prompt: 'a lighthouse', ratio: '1:1', quality: 'workflow',
    }, new AbortController().signal)
    expect(result.seed).toBeUndefined()
    expect(result.items?.[0]?.seed).toBeUndefined()
    expect('seed' in result).toBe(false)
    await expect(generateFromStudio(studioCtx(), config, {
      mode: 'generate', provider: 'comfyui', model: 'seedless', prompt: 'x', ratio: '1:1', quality: 'workflow', seed: 7,
    }, new AbortController().signal)).rejects.toThrow('没有 {{seed}} 占位符')
    expect(server.prompts).toHaveLength(1)
  })

  it('runs a batch one image at a time', async () => {
    const server = fakeComfyUI()
    let inFlight = 0
    let peak = 0
    const route = server.fetchMock.getMockImplementation()!
    server.fetchMock.mockImplementation(async (input, init) => {
      const prompt = new URL(String(input)).pathname === '/prompt'
      if (prompt) { inFlight++; peak = Math.max(peak, inFlight) }
      const response = await route(input, init)
      if (new URL(String(input)).pathname === '/view') inFlight--
      return response
    })
    const result = await generateFromStudio(studioCtx(), comfyConfig, {
      mode: 'generate', provider: 'comfyui', model: 'flux', prompt: 'x', ratio: '1:1', quality: 'workflow', count: 3,
    }, new AbortController().signal)
    expect(result.items).toHaveLength(3)
    expect(peak).toBe(1)
  })

  it('edits only with a workflow that has {{image}} inputs, and exactly that many references', async () => {
    const server = fakeComfyUI()
    const result = await generateFromStudio(studioCtx(), comfyConfig, {
      mode: 'edit', provider: 'comfyui', model: 'restyle', prompt: 'restyle', ratio: '1:1', quality: 'workflow', references: [ref, ref],
    }, new AbortController().signal)
    expect(server.uploads).toEqual(['upload-0.png', 'upload-1.png'])
    expect(server.prompts[0]![1]!.inputs.image).toBe('upload-0.png')
    expect(server.prompts[0]![2]!.inputs.image).toBe('upload-1.png')
    expect(result.model).toBe('restyle')
    await expect(generateFromStudio(studioCtx(), comfyConfig, {
      mode: 'edit', provider: 'comfyui', model: 'restyle', prompt: 'x', ratio: '1:1', quality: 'workflow', references: [ref],
    }, new AbortController().signal)).rejects.toThrow('需要正好 2 张参考图')
    await expect(generateFromStudio(studioCtx(), comfyConfig, {
      mode: 'edit', provider: 'comfyui', model: 'flux', prompt: 'x', ratio: '1:1', quality: 'workflow', references: [ref],
    }, new AbortController().signal)).rejects.toThrow('不能用于图生图')
    await expect(generateFromStudio(studioCtx(), comfyConfig, {
      mode: 'generate', provider: 'comfyui', model: 'restyle', prompt: 'x', ratio: '1:1', quality: 'workflow',
    }, new AbortController().signal)).rejects.toThrow('请切换到图生图')
    await expect(generateFromStudio(studioCtx(), comfyConfig, {
      mode: 'generate', provider: 'comfyui', model: 'gone', prompt: 'x', ratio: '1:1', quality: 'workflow',
    }, new AbortController().signal)).rejects.toThrow('模型配置已变化')
  })

  it('reports an unreachable server as not connected', async () => {
    fakeComfyUI({ reachable: false })
    await expect(generateFromStudio(studioCtx(), comfyConfig, {
      mode: 'generate', provider: 'comfyui', model: 'flux', prompt: 'x', ratio: '1:1', quality: 'workflow',
    }, new AbortController().signal)).rejects.toThrow('ComfyUI 未连接')
  })

  it('gives the route watchdog the ComfyUI timeout for each image in the batch', () => {
    expect(comfyUIStudioTimeoutMs({ comfyuiTimeoutMs: 60_000 }, { count: 2 })).toBe(130_000)
    expect(comfyUIStudioTimeoutMs({}, {})).toBe(310_000)
  })

  it('compares each ComfyUI workflow as its own target and maps the shared settings', () => {
    const comfy = comfyUIStudioProfile(comfyConfig, true)!
    const google = studioProfile({}, 'google', true)
    const rows = expandComparisonProfiles([google, comfy], 'generate')
    expect(rows.map(comparisonTargetKey)).toEqual(['google', 'comfyui:flux', 'comfyui:fixed'])
    expect(expandComparisonProfiles([comfy], 'edit').map(comparisonTargetKey)).toEqual(['comfyui:restyle'])
    const targets = buildComparisonTargets(rows, ['google', 'comfyui:flux', 'comfyui:fixed'], '16:9', '2K', { resolution: '2K', generationQuality: PROVIDER_DEFAULT_QUALITY })
    expect(targets.map(target => [comparisonTargetKey(target.profile), target.ratio, target.quality, target.adjusted])).toEqual([
      ['google', '16:9', '2K', false],
      ['comfyui:flux', '16:9', 'workflow', false],
      ['comfyui:fixed', '16:9', 'workflow', true],
    ])
    expect(comparisonOptionUnion(rows, 'qualityOptions').map(option => option.value)).not.toContain('workflow')
    expect(comparisonReferenceLimit(expandComparisonProfiles([comfy], 'edit'))).toBe(2)
    expect(initialComparisonProviders([comfy, google], 'comfyui')).toEqual(['comfyui:flux', 'google'])
    expect(initialComparisonProviders(rows, 'comfyui', undefined, 'generate', 'fixed')).toEqual(['comfyui:fixed', 'google'])
  })

  it('keeps the current workflow and skips targets that cannot share its references', () => {
    const comfy = comfyUIStudioProfile(comfyConfig, true)!
    const rows = expandComparisonProfiles([{ ...comfy, workflows: [
      { name: 'single', size: false, images: 1 },
      { name: 'pair', size: false, images: 2 },
      { name: 'single-alt', size: false, images: 1 },
      { name: 'four', size: false, images: 4 },
    ] }], 'edit')
    const dashscope = studioProfile({}, 'dashscope', true)
    expect(comparisonReferencesCompatible([rows[3]!, dashscope])).toBe(false)
    expect(comparisonReferencesCompatible([rows[0]!, rows[1]!])).toBe(false)
    expect(initialComparisonProviders(rows, 'comfyui', undefined, 'edit', 'single-alt'))
      .toEqual(['comfyui:single-alt', 'comfyui:single'])
    const editOnly = { ...studioProfile({}, 'google', true), configured: false, configuredForEdit: true }
    expect(initialComparisonProviders([...rows, editOnly], 'comfyui', undefined, 'edit', 'pair'))
      .toEqual(['comfyui:pair', 'google'])
  })

  it('runs ComfyUI comparison jobs one at a time while cloud jobs start together', async () => {
    const started: string[] = []
    const releases = new Map<string, () => void>()
    const job = (key: string) => new Promise<string>(resolve => {
      started.push(key)
      releases.set(key, () => resolve(key))
    })
    const targets = [
      { key: 'comfyui:a', profile: { provider: 'comfyui' as const } },
      { key: 'google', profile: { provider: 'google' as const } },
      { key: 'comfyui:b', profile: { provider: 'comfyui' as const } },
      { key: 'openai', profile: { provider: 'openai' as const } },
    ]
    const settled = runComparisonJobs(targets, target => job(target.key))
    await new Promise(resolve => setTimeout(resolve, 0))
    // The second ComfyUI job waits for the first; both cloud jobs are already running.
    expect([...started].sort()).toEqual(['comfyui:a', 'google', 'openai'])
    releases.get('comfyui:a')!()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(started.at(-1)).toBe('comfyui:b')
    for (const key of ['google', 'openai', 'comfyui:b']) releases.get(key)!()
    expect((await settled).map(result => result.status)).toEqual(['fulfilled', 'fulfilled', 'fulfilled', 'fulfilled'])
  })

  it('keeps a failed ComfyUI comparison job from blocking the next one', async () => {
    const order: string[] = []
    const settled = await runComparisonJobs([
      { profile: { provider: 'comfyui' as const }, key: 'a' },
      { profile: { provider: 'comfyui' as const }, key: 'b' },
    ], async target => {
      order.push(target.key)
      if (target.key === 'a') throw new Error('ComfyUI 未连接')
      return target.key
    })
    expect(order).toEqual(['a', 'b'])
    expect(settled.map(result => result.status)).toEqual(['rejected', 'fulfilled'])
  })

  it('leaves ComfyUI results out of the prompt-only conversation rerun', () => {
    expect(canRegenerateProvider('comfyui')).toBe(false)
  })

  it('picks mode-aware ComfyUI status messages across all supported Studio locales', () => {
    expect(comfyUIStatusKey(true, undefined, 'generate')).toBe('comfyuiChecking')
    expect(comfyUIStatusKey(true, true, 'edit')).toBe('comfyuiChecking')
    expect(comfyUIStatusKey(false, false, 'generate')).toBe('comfyuiNotConnected')
    expect(comfyUIStatusKey(false, undefined, 'edit')).toBe('comfyuiNotConnected')
    expect(comfyUIStatusKey(false, true, 'generate')).toBe('comfyuiNoGenerateWorkflow')
    expect(comfyUIStatusKey(false, true, 'edit')).toBe('comfyuiNoEditWorkflow')

    for (const lang of ['zh', 'en', 'fr', 'ru'] as const) {
      const msg = studioT(lang)('comfyuiNoEditWorkflow')
      expect(msg.length).toBeGreaterThan(0)
      expect(msg).not.toBe(studioT(lang)('comfyuiNoGenerateWorkflow'))
    }
  })
})
