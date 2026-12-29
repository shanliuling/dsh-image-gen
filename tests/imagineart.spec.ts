import { afterEach, describe, expect, it, vi } from 'vitest'
import { editImagineArtImage, generateImagineArtImage, imagineArtAspectRatio } from '../src/imagineart.js'
import { parseImagineArtImageModelIds } from '../src/test-route.js'
import { resolveOfficialModelSelection } from '../src/shared.js'

const signal = new AbortController().signal
const baseURL = 'https://api.imagine.art/v1'
const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])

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

describe('generateImagineArtImage', () => {
  it('submits an async task, polls it, and downloads the result', async () => {
    let polls = 0
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const urlStr = String(url)
      if (urlStr === `${baseURL}/image/generate`) {
        return jsonResponse({ status: 'success', data: { id: 'gen-1', status: 'pending' } }, { status: 202 })
      }
      if (urlStr === `${baseURL}/generations/gen-1/status`) {
        polls += 1
        return polls < 2
          ? jsonResponse({ status: 'success', data: { id: 'gen-1', status: 'processing' } })
          : jsonResponse({ status: 'success', data: { id: 'gen-1', status: 'completed', images: [{ url: 'https://cdn.example/result.png' }] } })
      }
      if (urlStr === 'https://cdn.example/result.png') {
        return new Response(pngBytes, { headers: { 'content-type': 'application/octet-stream' } })
      }
      throw new Error(`Unexpected URL: ${urlStr}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await generateImagineArtImage({
      apiKey: 'test-key',
      baseURL,
      model: 'imagineart-2.0',
      prompt: 'a lighthouse at dusk',
      aspectRatio: '16:9',
      maxBytes: 1024 * 1024,
      signal,
      pollIntervalMs: 0,
    })

    expect(result.mediaType).toBe('image/png')
    expect(result.data).toEqual(new Uint8Array(pngBytes))
    const [submitUrl, submitInit] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(submitUrl).toBe(`${baseURL}/image/generate`)
    expect(submitInit.headers).toMatchObject({ authorization: 'Bearer test-key' })
    expect(JSON.parse(submitInit.body as string)).toEqual({
      model: 'imagineart-2.0',
      input: { prompt: 'a lighthouse at dusk', aspect_ratio: '16:9' },
    })
    expect(polls).toBe(2)
  })

  it('omits aspect_ratio for auto and surfaces a failed task', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const urlStr = String(url)
      if (urlStr.endsWith('/image/generate')) {
        return jsonResponse({ status: 'success', data: { id: 'gen-2', status: 'pending' } }, { status: 202 })
      }
      return jsonResponse({ status: 'success', data: { id: 'gen-2', status: 'failed', error: { message: 'content rejected' } } })
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(generateImagineArtImage({
      apiKey: 'test-key', baseURL, model: 'imagineart-2.0', prompt: 'x', aspectRatio: 'auto',
      maxBytes: 1024, signal, pollIntervalMs: 0,
    })).rejects.toThrow('ImagineArt generation failed: content rejected')
    const [, submitInit] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(submitInit.body as string).input).toEqual({ prompt: 'x' })
  })

  it('rejects an edit model and an over-long prompt before submitting', async () => {
    const fetchMock = vi.fn(async () => { throw new Error('must not be called') })
    vi.stubGlobal('fetch', fetchMock)
    await expect(generateImagineArtImage({
      apiKey: 'test-key', baseURL, model: 'imagineart-2.0-edit', prompt: 'x',
      maxBytes: 1024, signal, pollIntervalMs: 0,
    })).rejects.toThrow('editing model')
    await expect(generateImagineArtImage({
      apiKey: 'test-key', baseURL, model: 'imagineart-2.0', prompt: 'x'.repeat(2001),
      maxBytes: 1024, signal, pollIntervalMs: 0,
    })).rejects.toThrow('at most 2000')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rides out a transient 5xx while polling an accepted generation', async () => {
    let polls = 0
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const urlStr = String(url)
      if (urlStr.endsWith('/image/generate')) {
        return jsonResponse({ status: 'success', data: { id: 'gen-5', status: 'pending' } }, { status: 202 })
      }
      if (urlStr.endsWith('/generations/gen-5/status')) {
        polls += 1
        if (polls === 1) return new Response('upstream hiccup', { status: 502 })
        return jsonResponse({ status: 'success', data: { id: 'gen-5', status: 'completed', images: [{ url: 'https://cdn.example/ok.png' }] } })
      }
      return new Response(pngBytes, { headers: { 'content-type': 'image/png' } })
    })
    vi.stubGlobal('fetch', fetchMock)
    const result = await generateImagineArtImage({
      apiKey: 'test-key', baseURL, model: 'imagineart-2.0', prompt: 'x',
      maxBytes: 1024, signal, pollIntervalMs: 0,
    })
    expect(result.mediaType).toBe('image/png')
    expect(polls).toBe(2)
  })

  it('rejects a download larger than maxBytes without buffering it whole', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const urlStr = String(url)
      if (urlStr.endsWith('/image/generate')) {
        return jsonResponse({ status: 'success', data: { id: 'gen-6', status: 'pending' } }, { status: 202 })
      }
      if (urlStr.endsWith('/generations/gen-6/status')) {
        return jsonResponse({ status: 'success', data: { id: 'gen-6', status: 'completed', images: [{ url: 'https://cdn.example/big.png' }] } })
      }
      return new Response(new Uint8Array(4096), { headers: { 'content-type': 'image/png' } })
    })
    vi.stubGlobal('fetch', fetchMock)
    await expect(generateImagineArtImage({
      apiKey: 'test-key', baseURL, model: 'imagineart-2.0', prompt: 'x',
      maxBytes: 1024, signal, pollIntervalMs: 0,
    })).rejects.toThrow('exceeds the 1024 byte limit')
  })

  it('cancels the download body when the declared length exceeds maxBytes', async () => {
    let cancelled = false
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const urlStr = String(url)
      if (urlStr.endsWith('/image/generate')) {
        return jsonResponse({ status: 'success', data: { id: 'gen-7', status: 'pending' } }, { status: 202 })
      }
      if (urlStr.endsWith('/generations/gen-7/status')) {
        return jsonResponse({ status: 'success', data: { id: 'gen-7', status: 'completed', images: [{ url: 'https://cdn.example/big.png' }] } })
      }
      const body = new ReadableStream<Uint8Array>({
        cancel() { cancelled = true },
      })
      return new Response(body, { headers: { 'content-type': 'image/png', 'content-length': '4096' } })
    })
    vi.stubGlobal('fetch', fetchMock)
    await expect(generateImagineArtImage({
      apiKey: 'test-key',
      baseURL, model: 'imagineart-2.0', prompt: 'x',
      maxBytes: 1024, signal, pollIntervalMs: 0,
    })).rejects.toThrow('exceeds the 1024 byte limit')
    expect(cancelled).toBe(true)
  })

  it('names the download phase when the body stream drops mid-read', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const urlStr = String(url)
      if (urlStr.endsWith('/image/generate')) {
        return jsonResponse({ status: 'success', data: { id: 'gen-8', status: 'pending' } }, { status: 202 })
      }
      if (urlStr.endsWith('/generations/gen-8/status')) {
        return jsonResponse({ status: 'success', data: { id: 'gen-8', status: 'completed', images: [{ url: 'https://cdn.example/drop.png' }] } })
      }
      const body = new ReadableStream<Uint8Array>({
        pull(controller) { controller.error(new TypeError('terminated')) },
      })
      return new Response(body, { headers: { 'content-type': 'image/png' } })
    })
    vi.stubGlobal('fetch', fetchMock)
    await expect(generateImagineArtImage({
      apiKey: 'test-key',
      baseURL, model: 'imagineart-2.0', prompt: 'x',
      maxBytes: 1024, signal, pollIntervalMs: 0,
    })).rejects.toThrow(/ImagineArt image download failed after .*terminated/)
  })

  it('rejects a ratio the selected model does not declare', async () => {
    const fetchMock = vi.fn(async () => { throw new Error('must not be called') })
    vi.stubGlobal('fetch', fetchMock)
    await expect(generateImagineArtImage({
      apiKey: 'test-key', baseURL, model: 'z-image-turbo', prompt: 'x', aspectRatio: '4:5',
      maxBytes: 1024, signal, pollIntervalMs: 0,
    })).rejects.toThrow('does not declare aspect ratio 4:5')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('editImagineArtImage', () => {
  it('uploads references through the assets API and runs the -edit twin', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = String(url)
      if (urlStr === `${baseURL}/assets/files/uploads`) {
        return jsonResponse({ status: 'success', data: { id: 'asset-1', upload_url: 'https://storage.example/upload-1' } })
      }
      if (urlStr === 'https://storage.example/upload-1') {
        expect(init?.method).toBe('PUT')
        expect(init?.headers).not.toHaveProperty('authorization')
        return new Response(null, { status: 200 })
      }
      if (urlStr === `${baseURL}/assets/files/asset-1/status`) {
        return jsonResponse({ status: 'success', data: { id: 'asset-1', status: 'finished' } })
      }
      if (urlStr === `${baseURL}/image/generate`) {
        return jsonResponse({ status: 'success', data: { id: 'gen-3', status: 'pending' } }, { status: 202 })
      }
      if (urlStr === `${baseURL}/generations/gen-3/status`) {
        return jsonResponse({ status: 'success', data: { id: 'gen-3', status: 'completed', images: [{ url: 'https://cdn.example/edited.png' }] } })
      }
      if (urlStr === 'https://cdn.example/edited.png') {
        return new Response(pngBytes, { headers: { 'content-type': 'image/png' } })
      }
      throw new Error(`Unexpected URL: ${urlStr}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await editImagineArtImage({
      apiKey: 'test-key', baseURL, model: 'imagineart-2.0', prompt: 'make it night',
      sourceImages: [{ data: new Uint8Array(pngBytes), mediaType: 'image/png' }],
      maxBytes: 1024 * 1024, signal, pollIntervalMs: 0,
    })
    expect(result.mediaType).toBe('image/png')
    const submit = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/image/generate')) as unknown as [string, RequestInit]
    expect(JSON.parse(submit[1].body as string)).toEqual({
      model: 'imagineart-2.0-edit',
      input: { prompt: 'make it night', image_urls: ['https://asset.imagine.art/processed/asset-1'] },
    })
  })

  it('runs a partner model edit twin the catalog lists', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const urlStr = String(url)
      if (urlStr === `${baseURL}/assets/files/uploads`) {
        return jsonResponse({ status: 'success', data: { id: 'asset-2', upload_url: 'https://storage.example/upload-2' } })
      }
      if (urlStr === 'https://storage.example/upload-2') return new Response(null, { status: 200 })
      if (urlStr === `${baseURL}/assets/files/asset-2/status`) {
        return jsonResponse({ status: 'success', data: { id: 'asset-2', status: 'finished' } })
      }
      if (urlStr === `${baseURL}/image/generate`) {
        return jsonResponse({ status: 'success', data: { id: 'gen-4', status: 'pending' } }, { status: 202 })
      }
      if (urlStr === `${baseURL}/generations/gen-4/status`) {
        return jsonResponse({ status: 'success', data: { id: 'gen-4', status: 'completed', images: [{ url: 'https://cdn.example/edited.png' }] } })
      }
      if (urlStr === 'https://cdn.example/edited.png') {
        return new Response(pngBytes, { headers: { 'content-type': 'image/png' } })
      }
      throw new Error(`Unexpected URL: ${urlStr}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    await editImagineArtImage({
      apiKey: 'test-key', baseURL, model: 'nano-banana-2.0', prompt: 'make it night',
      sourceImages: [{ data: new Uint8Array(pngBytes), mediaType: 'image/png' }],
      maxBytes: 1024 * 1024, signal, pollIntervalMs: 0,
    })
    const submit = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/image/generate')) as unknown as [string, RequestInit]
    expect(JSON.parse(submit[1].body as string).model).toBe('nano-banana-2.0-edit')
  })

  it('rejects more than 3 references and GIF references before uploading', async () => {
    const fetchMock = vi.fn(async () => { throw new Error('must not be called') })
    vi.stubGlobal('fetch', fetchMock)
    const source = { data: new Uint8Array(pngBytes), mediaType: 'image/png' as const }
    await expect(editImagineArtImage({
      apiKey: 'test-key', baseURL, model: 'imagineart-2.0', prompt: 'x',
      sourceImages: [source, source, source, source], maxBytes: 1024, signal, pollIntervalMs: 0,
    })).rejects.toThrow('at most 3 reference images')
    await expect(editImagineArtImage({
      apiKey: 'test-key', baseURL, model: 'imagineart-2.0', prompt: 'x',
      sourceImages: [{ data: new Uint8Array(pngBytes), mediaType: 'image/gif' }], maxBytes: 1024, signal, pollIntervalMs: 0,
    })).rejects.toThrow('PNG, JPEG, or WebP')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects a model with no edit twin and an over-long prompt before uploading', async () => {
    const fetchMock = vi.fn(async () => { throw new Error('must not be called') })
    vi.stubGlobal('fetch', fetchMock)
    const source = { data: new Uint8Array(pngBytes), mediaType: 'image/png' as const }
    await expect(editImagineArtImage({
      apiKey: 'test-key', baseURL, model: 'z-image-turbo', prompt: 'x',
      sourceImages: [source], maxBytes: 1024, signal, pollIntervalMs: 0,
    })).rejects.toThrow('has no edit twin')
    await expect(editImagineArtImage({
      apiKey: 'test-key', baseURL, model: 'imagineart-2.0', prompt: 'x'.repeat(2001),
      sourceImages: [source], maxBytes: 1024, signal, pollIntervalMs: 0,
    })).rejects.toThrow('at most 2000')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('imagineArtAspectRatio', () => {
  it('prefers an explicit ratio, maps pixel sizes to the nearest ratio, omits auto', () => {
    expect(imagineArtAspectRatio('4:5', '1024x1024')).toBe('4:5')
    expect(imagineArtAspectRatio(undefined, '1536x864')).toBe('16:9')
    expect(imagineArtAspectRatio(undefined, '864x1536')).toBe('9:16')
    expect(imagineArtAspectRatio('auto', undefined)).toBeUndefined()
    expect(imagineArtAspectRatio(undefined, 'auto')).toBeUndefined()
  })

  it('maps pixel sizes within the ratios the model declares', () => {
    // 4:5-ish pixels on z-image-turbo (no 4:5) land on the nearest declared ratio.
    expect(imagineArtAspectRatio(undefined, '800x1000', 'z-image-turbo')).toBe('3:4')
    expect(() => imagineArtAspectRatio('21:9', undefined, 'imagineart-1.5')).toThrow('does not declare')
    // The 1.5 models and z-image-turbo declare the 1:3 / 3:1 strips that
    // imagineart-2.0 does not, so they must be offered and accepted there.
    expect(imagineArtAspectRatio('1:3', undefined, 'imagineart-1.5')).toBe('1:3')
    expect(imagineArtAspectRatio('3:1', undefined, 'imagineart-1.5-pro')).toBe('3:1')
    expect(imagineArtAspectRatio('1:3', undefined, 'z-image-turbo')).toBe('1:3')
    expect(imagineArtAspectRatio('3:1', undefined, 'z-image-turbo')).toBe('3:1')
    expect(() => imagineArtAspectRatio('1:3', undefined, 'imagineart-2.0')).toThrow('does not declare')
    // Partner models declare narrower lists than imagineart-2.0.
    expect(() => imagineArtAspectRatio('5:4', undefined, 'gpt-image-2.0')).toThrow('does not declare')
    expect(() => imagineArtAspectRatio('4:5', undefined, 'seedream-5.5')).toThrow('does not declare')
    expect(() => imagineArtAspectRatio('21:9', undefined, 'grok-imagine-2.0')).toThrow('does not declare')
    expect(imagineArtAspectRatio('4:5', undefined, 'nano-banana-2.0')).toBe('4:5')
  })
})

describe('parseImagineArtImageModelIds', () => {
  it('keeps generation models and drops edit twins, utilities, and video models', () => {
    expect(parseImagineArtImageModelIds({
      status: 'success',
      data: [
        { id: 'imagineart-2.0', type: 'image', inputs: [{ name: 'prompt', required: true }, { name: 'aspect_ratio' }] },
        { id: 'imagineart-2.0-edit', type: 'image', inputs: [{ name: 'prompt', required: true }, { name: 'image_urls', required: true }] },
        { id: 'imagineart-image-enhance', type: 'image', inputs: [{ name: 'image_url', required: true }] },
        { id: 'imagineart-frame-1.0', type: 'video', inputs: [{ name: 'prompt' }] },
        { id: 'z-image-turbo', type: 'image', inputs: [{ name: 'prompt', required: true }] },
      ],
    })).toEqual(['imagineart-2.0', 'z-image-turbo'])
  })
})

describe('resolveOfficialModelSelection for imagineart', () => {
  it('reads the stored model and applies the selected/excluded lists', () => {
    expect(resolveOfficialModelSelection({
      imagineartModel: 'imagineart-1.5',
      imageModels: { imagineart: ['imagineart-1.5', 'z-image-turbo'] },
      imageModelsExcluded: { imagineart: ['z-image-turbo'] },
    }, 'imagineart')).toEqual({
      model: 'imagineart-1.5',
      models: ['imagineart-1.5'],
      excluded: ['z-image-turbo'],
    })
    // No stored field keeps the built-in default selectable.
    expect(resolveOfficialModelSelection({}, 'imagineart').model).toBe('imagineart-2.0')
  })
})
