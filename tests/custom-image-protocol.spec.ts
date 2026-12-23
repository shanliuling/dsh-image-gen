import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  customImageEndpoint,
  customImageProtocolSupportsEditing,
  customImageProtocolUsesToken,
  extractCustomImage,
  parseImageDimensions,
  renderCustomImageBody,
  validateCustomImageProtocol,
} from '../src/custom-image-protocol.js'
import { validateCustomChannelProposalInput } from '../src/custom-channel-tool.js'
import { editOpenAICompatibleImage, generateOpenAICompatibleImage } from '../src/openai-compatible.js'
import { studioProfile } from '../src/studio.js'
import { forgetDiscoveredChannelModels, primeChannelModels, widenProfileModels, withCachedChannelModels } from '../src/channel-model-discovery.js'
import type { Config } from '../src/config.js'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  forgetDiscoveredChannelModels()
})

const agnesProtocol = {
  generatePath: 'images/generations',
  generateBody: {
    model: '{{model}}',
    prompt: '{{prompt}}',
    size: '{{size}}',
    extra_body: { response_format: 'url' },
  },
  editPath: 'images/generations',
  editBody: {
    model: '{{model}}',
    prompt: '{{prompt}}',
    size: '{{size}}',
    extra_body: {
      image: '{{images}}',
      response_format: 'url',
    },
  },
}

const togetherProtocol = {
  generatePath: 'images/generations',
  generateBody: {
    model: '{{model}}',
    prompt: '{{prompt}}',
    width: '{{width}}',
    height: '{{height}}',
  },
}

describe('custom-image-protocol', () => {
  it('validates Agnes AI and Together AI templates and rejects unsafe configs', () => {
    expect(validateCustomImageProtocol(agnesProtocol)).toEqual(agnesProtocol)
    expect(validateCustomImageProtocol(togetherProtocol)).toEqual(togetherProtocol)
    expect(validateCustomImageProtocol({})).toBeUndefined()
    expect(validateCustomImageProtocol(undefined)).toBeUndefined()

    expect(() => validateCustomImageProtocol({ generatePath: '../secret' })).toThrow()
    expect(() => validateCustomImageProtocol({ generatePath: 'https://evil.example/v1' })).toThrow()
    expect(() => validateCustomImageProtocol({ unknownKey: true })).toThrow()
    expect(() => validateCustomImageProtocol(JSON.parse('{"generateBody":{"__proto__":{"polluted":true}}}'))).toThrow()
    expect(() => validateCustomImageProtocol({ responseUrlPath: 'data.__proto__.url' })).toThrow()
    expect(() => validateCustomImageProtocol({ generateBody: { blob: 'x'.repeat(20_000) } })).toThrow()
  })

  it('keeps custom endpoints on the same origin and enforces HTTPS', () => {
    expect(customImageEndpoint('https://api.agnes-ai.cn/v1', '/images/generations'))
      .toBe('https://api.agnes-ai.cn/v1/images/generations')
    expect(customImageEndpoint('http://127.0.0.1:8000/v1', 'images/generations'))
      .toBe('http://127.0.0.1:8000/v1/images/generations')
    expect(() => customImageEndpoint('http://api.agnes-ai.cn/v1', 'images/generations')).toThrow()
    expect(() => customImageEndpoint('https://api.agnes-ai.cn/v1', '//evil.example/steal')).not.toThrow()
    expect(customImageEndpoint('https://api.agnes-ai.cn/v1', '//evil.example/steal'))
      .toBe('https://api.agnes-ai.cn/v1/evil.example/steal')
  })

  it('renders typed placeholders, omits missing optional values, and interpolates scalars', () => {
    const dims = parseImageDimensions('1536x1024')
    expect(dims).toEqual({ width: 1536, height: 1024, ratio: '3:2' })

    expect(renderCustomImageBody(togetherProtocol.generateBody, {
      model: 'black-forest-labs/FLUX.1-schnell',
      prompt: 'a red circle',
      ...dims,
    })).toEqual({
      model: 'black-forest-labs/FLUX.1-schnell',
      prompt: 'a red circle',
      width: 1536,
      height: 1024,
    })

    expect(renderCustomImageBody(agnesProtocol.editBody, {
      model: 'agnes-image-2.5-flash',
      prompt: 'relight',
      quality: undefined,
      images: ['data:image/png;base64,AA=='],
      image: 'data:image/png;base64,AA==',
    })).toEqual({
      model: 'agnes-image-2.5-flash',
      prompt: 'relight',
      extra_body: {
        image: ['data:image/png;base64,AA=='],
        response_format: 'url',
      },
    })

    expect(renderCustomImageBody({ dims: '{{width}}x{{height}}' }, {
      model: 'm',
      prompt: 'p',
      width: 800,
      height: 600,
    })).toEqual({ dims: '800x600' })
  })

  it('extracts custom URL and base64 paths safely and blocks prototype keys', () => {
    expect(extractCustomImage({ result: { images: [{ url: 'https://cdn.example/a.png' }] } }, {
      responseUrlPath: 'result.images.0.url',
    })).toEqual({ url: 'https://cdn.example/a.png' })

    expect(extractCustomImage({ out: { b64: 'data:image/webp;base64,QUJD' } }, {
      responseB64Path: 'out.b64',
    })).toEqual({ b64_json: 'QUJD', mime_type: 'image/webp' })

    expect(extractCustomImage({}, { responseUrlPath: '__proto__.toString' })).toBeUndefined()
  })

  it('sends Agnes AI edit requests with extra_body.image and Together AI generate requests with integer width/height', async () => {
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).startsWith('https://cdn.example/')) {
        return new Response(pngBytes, { headers: { 'content-type': 'image/png' } })
      }
      return Response.json({ data: [{ url: 'https://cdn.example/result.png' }] })
    })

    const signal = new AbortController().signal
    await editOpenAICompatibleImage({
      apiKey: 'secret-key',
      baseURL: 'https://api.agnes-ai.cn/v1',
      model: 'agnes-image-2.5-flash',
      prompt: 'make it blue',
      sourceImages: [{ data: new Uint8Array([1, 2, 3]), mediaType: 'image/png' }],
      size: '1024x768',
      maxBytes: 1024,
      signal,
      customProtocol: agnesProtocol,
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.agnes-ai.cn/v1/images/generations')
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      model: 'agnes-image-2.5-flash',
      prompt: 'make it blue',
      size: '1024x768',
      extra_body: {
        image: ['data:image/png;base64,AQID'],
        response_format: 'url',
      },
    })

    fetchMock.mockClear()
    await generateOpenAICompatibleImage({
      provider: 'openai-compat',
      apiKey: 'secret-key',
      baseURL: 'https://api.together.xyz/v1',
      model: 'black-forest-labs/FLUX.1-schnell',
      prompt: 'a mountain lake',
      size: '1024x768',
      maxBytes: 1024,
      signal,
      customProtocol: togetherProtocol,
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.together.xyz/v1/images/generations')
    const togetherBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))
    expect(togetherBody).toEqual({
      model: 'black-forest-labs/FLUX.1-schnell',
      prompt: 'a mountain lake',
      width: 1024,
      height: 768,
    })
    expect(togetherBody).not.toHaveProperty('size')
  })

  it('validates propose_custom_channel inputs and rejects reserved ids or insecure URLs', () => {
    const valid = validateCustomChannelProposalInput({
      channel_id: 'agnes-ai',
      label: 'Agnes AI',
      base_url: 'https://api.agnes-ai.cn/v1/',
      model: 'agnes-image-2.5-flash',
      models: ['agnes-image-2.5-flash', 'agnes-image-2.1-flash'],
      api_key_url: 'https://platform.agnes-ai.cn',
      custom_protocol: agnesProtocol,
      notes: 'Free trial tier',
    })
    expect(valid.baseURL).toBe('https://api.agnes-ai.cn/v1')
    expect(valid.channelId).toBe('agnes-ai')
    expect(valid.customProtocol).toEqual(agnesProtocol)

    expect(() => validateCustomChannelProposalInput({
      channel_id: 'default', label: 'Bad', base_url: 'https://example.com/v1', model: 'm',
    })).toThrow()
    expect(() => validateCustomChannelProposalInput({
      channel_id: 'modelgo', label: 'Bad', base_url: 'https://example.com/v1', model: 'm',
    })).toThrow()
    expect(() => validateCustomChannelProposalInput({
      channel_id: 'bad-http', label: 'Bad', base_url: 'http://example.com/v1', model: 'm',
    })).toThrow()
    expect(() => validateCustomChannelProposalInput({
      channel_id: 'bad-proto', label: 'Bad', base_url: 'https://example.com/v1', model: 'm',
      custom_protocol: { generatePath: '../escape' },
    })).toThrow()
  })

  it('validates optional sizes table and derives studio capabilities for custom-protocol image channels', async () => {
    expect(customImageProtocolSupportsEditing(undefined)).toBe(false)
    expect(customImageProtocolSupportsEditing(togetherProtocol)).toBe(false)
    expect(customImageProtocolSupportsEditing(agnesProtocol)).toBe(true)
    expect(customImageProtocolUsesToken(agnesProtocol.generateBody, '{{quality}}')).toBe(false)
    expect(customImageProtocolUsesToken({ quality: '{{quality}}' }, '{{quality}}')).toBe(true)

    const proposal = validateCustomChannelProposalInput({
      channel_id: 'agnes-ai',
      label: 'Agnes AI',
      base_url: 'https://api.agnes-ai.cn/v1',
      model: 'agnes-image-2.5-flash',
      sizes: {
        '1:1': { '2K': '2048x2048' },
        '16:9': { '2k': '2048X1152' },
      },
      custom_protocol: togetherProtocol,
    })
    expect(proposal.sizes).toEqual({
      '1:1': { '2K': '2048x2048' },
      '16:9': { '2K': '2048x1152' },
    })
    expect(() => validateCustomChannelProposalInput({
      channel_id: 'bad-sizes',
      label: 'Bad',
      base_url: 'https://api.example.com/v1',
      model: 'm',
      sizes: { 'wide': { '2K': '2048x1152' } },
    })).toThrow()
    expect(() => validateCustomChannelProposalInput({
      channel_id: 'bad-pixel',
      label: 'Bad',
      base_url: 'https://api.example.com/v1',
      model: 'm',
      sizes: { '16:9': { '2K': 'large' } },
    })).toThrow()

    const config: Config = {
      openaiCompatChannels: [
        {
          id: 'custom-no-edit',
          label: 'Custom No Edit',
          keyRef: 'DSH_IMAGE_GEN_OPENAI_COMPAT_KEY_CUSTOM_NO_EDIT',
          baseURL: 'https://api.together.xyz/v1',
          model: 'flux',
          sizes: proposal.sizes,
          customProtocol: togetherProtocol,
        },
        {
          id: 'custom-path-only',
          label: 'Custom Path Only',
          keyRef: 'DSH_IMAGE_GEN_OPENAI_COMPAT_KEY_CUSTOM_PATH_ONLY',
          baseURL: 'https://path-only.example.com/v1',
          model: 'gpt-image-1.5',
          customProtocol: { generatePath: 'v2/images/generations' },
        },
        {
          id: 'plain-relay',
          label: 'Plain Relay',
          keyRef: 'DSH_IMAGE_GEN_OPENAI_COMPAT_KEY_PLAIN_RELAY',
          baseURL: 'https://relay.example.com/v1',
          model: 'gpt-image-1.5',
        },
      ],
    }

    const customProfile = studioProfile(config, 'openai-compat', true, 'custom-no-edit')
    expect(customProfile.supportsEditing).toBe(false)
    expect(customProfile.generationQualityOptions).toBeUndefined()
    expect(customProfile.ratioOptions.map(opt => opt.value)).toEqual(['1:1', '16:9'])
    expect(customProfile.resolutionOptions?.['16:9']?.map(opt => opt.value)).toEqual(['2K'])
    expect(customProfile.watermarkCapabilities?.generate).toEqual({ status: 'unavailable', reason: 'no-api-control' })

    const pathOnlyProfile = studioProfile(config, 'openai-compat', true, 'custom-path-only')
    expect(pathOnlyProfile.supportsEditing).toBe(false)
    expect(pathOnlyProfile.generationQualityOptions).toBeDefined()

    const plainProfile = studioProfile(config, 'openai-compat', true, 'plain-relay')
    expect(plainProfile.supportsEditing).toBe(true)
    expect(plainProfile.generationQualityOptions).toBeDefined()
    expect(plainProfile.watermarkCapabilities?.generate).toEqual({ status: 'unknown', reason: 'channel-unconfirmed' })

    const cached = withCachedChannelModels(config)
    expect(cached.pending.map(ch => ch.id)).toEqual(['plain-relay'])
    expect(widenProfileModels(customProfile, config).refresh).toBe(false)
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ data: [{ id: 'gpt-image-1.5' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }))
    vi.stubGlobal('fetch', fetchSpy)
    const ctxStub = {
      credentials: {
        resolve: vi.fn(async () => ({ value: 'sk-fixture' })),
      },
    } as unknown as Parameters<typeof primeChannelModels>[0]
    expect(await primeChannelModels(ctxStub, config, config.openaiCompatChannels![0]!)).toEqual([])
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(await primeChannelModels(ctxStub, config, config.openaiCompatChannels![2]!)).toEqual(['gpt-image-1.5'])
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })
})
