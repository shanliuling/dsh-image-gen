import { afterEach, describe, expect, it, vi } from 'vitest'
import { editDashScopeImage, generateDashScopeImage } from '../src/dashscope.js'

const signal = new AbortController().signal
const endpoint = 'https://dashscope.aliyuncs.com/api/v1'
const imagePngBytes = Buffer.from('fake-dashscope-png-bytes')

afterEach(() => {
  vi.unstubAllGlobals()
})

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  })
}

function imageResponse(bytes: Buffer, contentType = 'image/png'): Response {
  return new Response(bytes, {
    status: 200,
    headers: { 'content-type': contentType },
  })
}

describe('generateDashScopeImage', () => {
  it('uses the synchronous Qwen Image multimodal endpoint without async headers', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const urlStr = String(url)
      if (urlStr.includes('/services/aigc/multimodal-generation/generation')) {
        return jsonResponse({
          output: {
            choices: [{ message: { content: [{ image: 'https://dashscope-result.oss.aliyuncs.com/qwen.png' }] } }],
          },
        })
      }
      if (urlStr === 'https://dashscope-result.oss.aliyuncs.com/qwen.png') {
        return imageResponse(imagePngBytes, 'image/png')
      }
      throw new Error(`Unexpected URL: ${urlStr}`)
    })

    vi.stubGlobal('fetch', fetchMock)

    const result = await generateDashScopeImage({
      apiKey: 'sk-dashscope-test',
      endpoint,
      model: 'qwen-image-3.0',
      prompt: 'cyberpunk city',
      size: '1024x1024',
      maxBytes: 1024 * 1024,
      signal,
    })

    expect(result.mediaType).toBe('image/png')
    expect(result.data).toEqual(new Uint8Array(imagePngBytes))

    const [submitUrl, submitInit] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(submitUrl).toBe('https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation')
    expect(submitInit.headers).toMatchObject({
      'content-type': 'application/json',
      authorization: 'Bearer sk-dashscope-test',
    })
    expect(submitInit.headers).not.toHaveProperty('X-DashScope-Async')
    expect(JSON.parse(submitInit.body as string)).toEqual({
      model: 'qwen-image-3.0',
      input: { messages: [{ role: 'user', content: [{ text: 'cyberpunk city' }] }] },
      parameters: { size: '1024*1024' },
    })
  })

  // The OSS CDN can answer a generic content-type while the bytes stay PNG;
  // the declared mediaType must come from the bytes (#61).
  it('sniffs the media type when the DashScope CDN returns a generic content-type', async () => {
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const urlStr = String(url)
      if (urlStr.includes('/services/aigc/multimodal-generation/generation')) {
        return jsonResponse({
          output: { choices: [{ message: { content: [{ image: 'https://dashscope-result.oss.aliyuncs.com/qwen.png' }] } }] },
        })
      }
      return imageResponse(pngBytes, 'application/octet-stream')
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await generateDashScopeImage({
      apiKey: 'sk-dashscope-test', endpoint, model: 'qwen-image-3.0', prompt: 'cyberpunk city', maxBytes: 1024 * 1024, signal,
    })
    expect(result.mediaType).toBe('image/png')
    expect(result.data).toEqual(new Uint8Array(pngBytes))
  })

  it('rejects a DashScope image download with an unrecognizable format', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const urlStr = String(url)
      if (urlStr.includes('/services/aigc/multimodal-generation/generation')) {
        return jsonResponse({
          output: { choices: [{ message: { content: [{ image: 'https://dashscope-result.oss.aliyuncs.com/qwen.png' }] } }] },
        })
      }
      return imageResponse(Buffer.from('not-an-image'), 'application/octet-stream')
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(generateDashScopeImage({
      apiKey: 'sk-dashscope-test', endpoint, model: 'qwen-image-3.0', prompt: 'cyberpunk city', maxBytes: 1024 * 1024, signal,
    })).rejects.toThrow('unsupported content type: application/octet-stream')
  })

  it('rejects non-Qwen DashScope image models before making a request', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(generateDashScopeImage({
      apiKey: 'sk-dashscope-test',
      endpoint,
      model: 'wanx2.1-t2i-turbo',
      prompt: 'test',
      maxBytes: 1024 * 1024,
      signal,
    })).rejects.toThrow('Unsupported DashScope image model wanx2.1-t2i-turbo. Configure a qwen-image or wan2.7-image model.')

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('accepts wan2.7-image generation on the synchronous multimodal endpoint', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const urlStr = String(url)
      if (urlStr.includes('/services/aigc/multimodal-generation/generation')) {
        return jsonResponse({ output: { choices: [{ message: { content: [{ image: 'https://dashscope-result.oss.aliyuncs.com/wan.png' }] } }] } })
      }
      return imageResponse(imagePngBytes, 'image/png')
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await generateDashScopeImage({
      apiKey: 'sk-dashscope-test', endpoint, model: 'wan2.7-image', prompt: 'mountain river', size: '1664x928', maxBytes: 1024 * 1024, signal,
    })

    expect(result.mediaType).toBe('image/png')
    expect(result.data).toEqual(new Uint8Array(imagePngBytes))
    const [, submitInit] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(submitInit.body as string).model).toBe('wan2.7-image')
  })

  it('throws upstream error on submit failure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('Invalid API key', { status: 401 })))

    await expect(generateDashScopeImage({
      apiKey: 'invalid-key',
      endpoint,
      model: 'qwen-image-3.0',
      prompt: 'test',
      maxBytes: 1024 * 1024,
      signal,
    })).rejects.toThrow('DashScope image generation failed (401): Invalid API key')
  })

  it('throws when the synchronous response contains no image URL', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ output: { choices: [{ message: { content: [{ text: 'done' }] } }] } })))

    await expect(generateDashScopeImage({
      apiKey: 'sk-dashscope-test',
      endpoint,
      model: 'qwen-image-3.0',
      prompt: 'test',
      maxBytes: 1024 * 1024,
      signal,
    })).rejects.toThrow('DashScope image generation returned no image URL')
  })
})

describe('editDashScopeImage Wan 2.7', () => {
  it('accepts wan2.7-image-pro edits and parses the returned image', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ output: { choices: [{ message: { content: [{ image: 'https://dashscope-result.oss.aliyuncs.com/wan-edit.png' }] } }] } }))
      .mockResolvedValueOnce(imageResponse(imagePngBytes, 'image/png'))
    vi.stubGlobal('fetch', fetchMock)

    const result = await editDashScopeImage({
      apiKey: 'sk-dashscope-test', endpoint, model: 'wan2.7-image-pro', prompt: 'make it sunset',
      sourceImages: [{ data: new Uint8Array(Buffer.from('source')), mediaType: 'image/png' }],
      size: '1024x1024', maxBytes: 1024 * 1024, signal,
    })

    expect(result.mediaType).toBe('image/png')
    expect(result.data).toEqual(new Uint8Array(imagePngBytes))
    const [, submitInit] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    const body = JSON.parse(submitInit.body as string)
    expect(body.model).toBe('wan2.7-image-pro')
    expect(body.input.messages[0].content[0].image).toMatch(/^data:image\/png;base64,/)
    expect(body.input.messages[0].content[1]).toEqual({ text: 'make it sunset' })
  })
})
