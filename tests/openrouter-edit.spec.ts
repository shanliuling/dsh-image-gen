import { describe, expect, it } from 'vitest'
import { Config } from '../src/config.js'
import { editOpenAICompatibleImage, type CompatibleReferenceImage } from '../src/openai-compatible.js'
import { compatEditFormat } from '../src/watermark.js'

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const REF_PNG: CompatibleReferenceImage = { data: PNG_BYTES, mediaType: 'image/png' }
const REF_WEBP: CompatibleReferenceImage = { data: new Uint8Array([0x52, 0x49, 0x46, 0x46]), mediaType: 'image/webp' }

describe('openrouter unified images API editing (#231)', () => {
  it('auto-detects only the official https://openrouter.ai/api/v1 endpoint', () => {
    expect(compatEditFormat({ openaiCompatBaseURL: 'https://openrouter.ai/api/v1' })).toBe('openrouterJson')
    expect(compatEditFormat({ openaiCompatBaseURL: 'https://openrouter.ai/api/v1/' })).toBe('openrouterJson')
    expect(compatEditFormat({ openaiCompatBaseURL: 'http://openrouter.ai/api/v1' })).toBe('multipart')
    expect(compatEditFormat({ openaiCompatBaseURL: 'https://openrouter.ai/v1' })).toBe('multipart')
    expect(compatEditFormat({ openaiCompatBaseURL: 'https://openrouter.ai:8443/api/v1' })).toBe('multipart')
    expect(compatEditFormat({ openaiCompatBaseURL: 'https://openrouter.ai/api/v1?x=1' })).toBe('multipart')
    expect(compatEditFormat({ openaiCompatBaseURL: 'https://evil-openrouter.ai/api/v1' })).toBe('multipart')
  })

  it('posts JSON input_references to /images/generations for single and multi-image edits', async () => {
    const calls: Array<{ url: string; method?: string; contentType: string | null; body: Record<string, unknown> }> = []
    const transport = {
      fetch: async (input: string | URL | Request, init?: RequestInit) => {
        const headers = new Headers(init?.headers)
        calls.push({
          url: String(input),
          method: init?.method,
          contentType: headers.get('content-type'),
          body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
        })
        return new Response(JSON.stringify({
          data: [{ b64_json: Buffer.from(PNG_BYTES).toString('base64') }],
        }), { status: 200, headers: { 'content-type': 'application/json' } })
      },
    }

    const result = await editOpenAICompatibleImage({
      apiKey: 'sk-or-test',
      baseURL: 'https://openrouter.ai/api/v1',
      model: 'google/gemini-3.1-flash-image',
      prompt: 'make the sky bluer',
      sourceImages: [REF_PNG, REF_WEBP],
      size: '1024x1024',
      quality: 'high',
      editFormat: 'openrouterJson',
      editExtra: { provider: { sort: 'throughput' } },
      extraBody: { seed: 42 },
      maxBytes: 1024 * 1024,
      signal: new AbortController().signal,
      transport,
    })

    expect(result.mediaType).toBe('image/png')
    expect(result.data).toEqual(PNG_BYTES)
    expect(calls).toHaveLength(1)
    expect(calls[0]).toEqual({
      url: 'https://openrouter.ai/api/v1/images/generations',
      method: 'POST',
      contentType: 'application/json',
      body: {
        model: 'google/gemini-3.1-flash-image',
        prompt: 'make the sky bluer',
        input_references: [
          { type: 'image_url', image_url: { url: `data:image/png;base64,${Buffer.from(PNG_BYTES).toString('base64')}` } },
          { type: 'image_url', image_url: { url: `data:image/webp;base64,${Buffer.from(REF_WEBP.data).toString('base64')}` } },
        ],
        size: '1024x1024',
        quality: 'high',
        provider: { sort: 'throughput' },
        seed: 42,
      },
    })
  })

  it('gives customProtocol.editBody precedence over editFormat openrouterJson', async () => {
    let capturedUrl = ''
    let capturedBody: Record<string, unknown> = {}
    await editOpenAICompatibleImage({
      apiKey: 'sk-or-test',
      baseURL: 'https://openrouter.ai/api/v1',
      model: 'google/gemini-3.1-flash-image',
      prompt: 'override test',
      sourceImages: [REF_PNG],
      editFormat: 'openrouterJson',
      customProtocol: {
        editPath: 'custom/edit',
        editBody: { prompt: '{{prompt}}', ref: '{{image}}' },
      },
      maxBytes: 1024 * 1024,
      signal: new AbortController().signal,
      transport: {
        fetch: async (input, init) => {
          capturedUrl = String(input)
          capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
          return new Response(JSON.stringify({
            data: [{ b64_json: Buffer.from(PNG_BYTES).toString('base64') }],
          }), { status: 200, headers: { 'content-type': 'application/json' } })
        },
      },
    })

    expect(capturedUrl).toBe('https://openrouter.ai/api/v1/custom/edit')
    expect(capturedBody).toEqual({
      prompt: 'override test',
      ref: `data:image/png;base64,${Buffer.from(PNG_BYTES).toString('base64')}`,
    })
  })

  it('accepts openrouterJson in the plugin config schema', () => {
    const parsed = Config({
      openaiCompatEditFormat: 'openrouterJson',
      openaiCompatChannels: [
        {
          id: 'openrouter',
          label: 'OpenRouter',
          keyRef: 'DSH_IMAGE_GEN_OPENAI_COMPAT_KEY_OPENROUTER',
          baseURL: 'https://openrouter.ai/api/v1',
          model: 'google/gemini-3.1-flash-image',
          editFormat: 'openrouterJson',
        },
      ],
    })
    expect((parsed.openaiCompatEditFormat as unknown as { get(): string }).get()).toBe('openrouterJson')
    expect((parsed.openaiCompatChannels as unknown as { get(): Array<{ editFormat?: string }> }).get()[0]?.editFormat).toBe('openrouterJson')
  })
})
