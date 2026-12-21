import { afterEach, describe, expect, it, vi } from 'vitest'
import { arkOutputBody, seedreamGeneratesTransparent, seedreamSupportsOutputFormat } from '../src/shared.js'
import { generateOpenAICompatibleImage } from '../src/openai-compatible.js'
import { editSeedreamImage } from '../src/seedream.js'

const signal = new AbortController().signal

afterEach(() => { vi.unstubAllGlobals() })

/** A fetch mock that answers any image request with one base64 image. */
function stubImageFetch() {
  const image = Buffer.from('image bytes').toString('base64')
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: [{ b64_json: image }] }), { headers: { 'content-type': 'application/json' } }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function bodyOf(fetchMock: ReturnType<typeof vi.fn>): Record<string, unknown> {
  const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
  return JSON.parse(init.body as string)
}

const SEEDREAM = { baseURL: 'https://ark.cn-beijing.volces.com/api/v3', model: 'doubao-seedream-5-0-260128' }

describe('arkOutputBody', () => {
  it('emits nothing when no options are configured', () => {
    expect(arkOutputBody(undefined)).toEqual({})
  })

  it('always forwards output format and watermark, because both have an Ark default', () => {
    expect(arkOutputBody({ outputFormat: 'png', watermark: false }))
      .toEqual({ output_format: 'png', watermark: false })
  })

  it('forwards the Ark defaults verbatim, so an untouched config changes no request', () => {
    expect(arkOutputBody({ outputFormat: 'jpeg', watermark: true, background: 'opaque' }))
      .toEqual({ output_format: 'jpeg', watermark: true })
  })

  // Before Seedream 5.5, Ark restricts `background: transparent` to
  // image-to-image with an alpha-bearing reference. Forwarding the inert
  // default would only create a way for text-to-image calls to fail.
  it('sends background only when it asks for transparency', () => {
    expect(arkOutputBody({ background: 'transparent' })).toEqual({ background: 'transparent' })
    expect(arkOutputBody({ background: 'opaque' })).toEqual({})
  })
})

describe('Ark output options reach the request body', () => {
  it('adds them to the Seedream text-to-image call', async () => {
    const fetchMock = stubImageFetch()
    await generateOpenAICompatibleImage({
      provider: 'seedream', apiKey: 'ark-key', ...SEEDREAM,
      prompt: 'a sword', size: '1536x1536', maxBytes: 1024, signal,
      arkOptions: { outputFormat: 'png', watermark: false, background: 'opaque' },
    })
    expect(bodyOf(fetchMock)).toMatchObject({
      model: 'doubao-seedream-5-0-260128',
      size: '1536x1536',
      response_format: 'url',
      output_format: 'png',
      watermark: false,
    })
    expect(bodyOf(fetchMock).background).toBeUndefined()
  })

  it('adds them to the Seedream edit call, including a transparent background', async () => {
    const fetchMock = stubImageFetch()
    await editSeedreamImage({
      apiKey: 'ark-key', ...SEEDREAM, prompt: 'cut it out',
      sourceImages: [{ data: new Uint8Array([1]), mediaType: 'image/png' }],
      size: '2K', maxBytes: 1024, signal,
      arkOptions: { outputFormat: 'png', watermark: false, background: 'transparent' },
    })
    expect(bodyOf(fetchMock)).toMatchObject({
      response_format: 'b64_json',
      output_format: 'png',
      watermark: false,
      background: 'transparent',
    })
  })

  it('leaves a non-Seedream provider untouched', async () => {
    const fetchMock = stubImageFetch()
    await generateOpenAICompatibleImage({
      provider: 'openai', apiKey: 'key', baseURL: 'https://api.openai.com/v1', model: 'gpt-image-2',
      prompt: 'a cat', size: '1024x1024', maxBytes: 1024, signal,
      arkOptions: { outputFormat: 'png', watermark: false },
    })
    const body = bodyOf(fetchMock)
    expect(body.output_format).toBeUndefined()
    expect(body.watermark).toBeUndefined()
    expect(body.response_format).toBeUndefined()
  })

  it('omits the Ark fields entirely when no options are passed', async () => {
    const fetchMock = stubImageFetch()
    await generateOpenAICompatibleImage({
      provider: 'seedream', apiKey: 'ark-key', ...SEEDREAM,
      prompt: 'a sword', size: '2K', maxBytes: 1024, signal,
    })
    const body = bodyOf(fetchMock)
    expect(body.output_format).toBeUndefined()
    expect(body.watermark).toBeUndefined()
    expect(body.background).toBeUndefined()
  })
})

// Before Seedream 5.5, Ark rejects `transparent` on images/generations:
//   400 InvalidParameter "transparent background requires exactly one input image"
describe('Ark transparent background on text-to-image', () => {
  it('sends background on a Seedream 5.5 generation request', async () => {
    for (const model of ['doubao-seedream-5-5-261028', 'doubao-seedream-5-5']) {
      const fetchMock = stubImageFetch()
      await generateOpenAICompatibleImage({
        provider: 'seedream', apiKey: 'ark-key', ...SEEDREAM, model,
        prompt: 'a sword', size: '1024x1024', maxBytes: 1024, signal,
        arkOptions: { outputFormat: 'png', watermark: false, background: 'transparent' },
      })
      expect(bodyOf(fetchMock)).toMatchObject({ background: 'transparent', output_format: 'png' })
    }
  })

  it('requests opaque PNG from Seedream 5.5 for both generation and editing', async () => {
    const input = {
      ...SEEDREAM, model: 'doubao-seedream-5-5-261028', apiKey: 'ark-key', prompt: 'a sword',
      maxBytes: 1024, signal, arkOptions: { outputFormat: 'png', background: 'opaque' } as const,
    }
    let fetchMock = stubImageFetch()
    await generateOpenAICompatibleImage({ ...input, provider: 'seedream' })
    expect(bodyOf(fetchMock)).toMatchObject({ background: 'opaque', output_format: 'png' })
    fetchMock = stubImageFetch()
    await editSeedreamImage({ ...input, sourceImages: [{ data: new Uint8Array([1]), mediaType: 'image/png' }] })
    expect(bodyOf(fetchMock)).toMatchObject({ background: 'opaque', output_format: 'png' })
  })

  it('recognises only the released Seedream 5.5 model for text-to-image transparency', () => {
    expect(seedreamGeneratesTransparent('doubao-seedream-5-5-261028')).toBe(true)
    expect(seedreamGeneratesTransparent('doubao-seedream-5-5')).toBe(true)
    expect(seedreamGeneratesTransparent('doubao-seedream-5-0-pro-260628')).toBe(false)
    expect(seedreamGeneratesTransparent('doubao-seedream-5-0-flash-260915')).toBe(false)
    expect(seedreamGeneratesTransparent('doubao-seedream-5-5-lite-270101')).toBe(false)
    expect(seedreamGeneratesTransparent('doubao-seedream-5-5-261028-lite')).toBe(false)
  })

  it('drops background from a generation request that asks for transparency', async () => {
    const fetchMock = stubImageFetch()
    await generateOpenAICompatibleImage({
      provider: 'seedream', apiKey: 'ark-key', ...SEEDREAM,
      prompt: 'a sword', size: '1024x1024', maxBytes: 1024, signal,
      arkOptions: { outputFormat: 'png', watermark: false, background: 'transparent' },
    })
    const body = bodyOf(fetchMock)
    expect(body.background).toBeUndefined()
    // The other two controls still travel; only background is endpoint-specific.
    expect(body.output_format).toBe('png')
    expect(body.watermark).toBe(false)
  })

  it('omits background when the caller opts out', () => {
    expect(arkOutputBody({ background: 'transparent' }, { background: false })).toEqual({})
    expect(arkOutputBody({ outputFormat: 'png', background: 'transparent' }, { background: false }))
      .toEqual({ output_format: 'png' })
  })

  it('sends output_format only to model families Ark documents it for', () => {
    for (const model of ['doubao-seedream-4-0-250828', 'doubao-seedream-4-0-260415', 'seedream-4.0', 'doubao-seedream-4-5-251128', 'doubao-seedream-3-0-t2i-250415', 'doubao-seededit-3-0-i2i-250628']) {
      expect(seedreamSupportsOutputFormat(model), model).toBe(false)
    }
    for (const model of ['doubao-seedream-5-5-261028', 'doubao-seedream-5-0-pro-260628', 'doubao-seedream-5-0-flash-260915', 'ep-20261201123456-abcde']) {
      expect(seedreamSupportsOutputFormat(model), model).toBe(true)
    }
    expect(arkOutputBody({ outputFormat: 'png', watermark: false }, { outputFormat: false }))
      .toEqual({ watermark: false })
  })

  const rejection = JSON.stringify({ error: { code: 'InvalidParameter', param: 'output_format', message: 'The parameter `output_format` specified in the request is not valid: the parameter `output_format` is not supported by the current model.' } })

  it('retries an inference endpoint once without output_format when Ark refuses only that field', async () => {
    const image = Buffer.from('image bytes').toString('base64')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(rejection, { status: 400, headers: { 'content-type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ b64_json: image }] }), { headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    await generateOpenAICompatibleImage({
      provider: 'seedream', apiKey: 'ark-key', ...SEEDREAM, model: 'ep-20261201123456-abcde',
      prompt: 'a sword', size: '2K', maxBytes: 1024, signal, arkOptions: { outputFormat: 'jpeg', watermark: true },
    })
    const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string))
    expect(bodies).toHaveLength(2)
    expect(bodies[0].output_format).toBe('jpeg')
    expect(bodies[1].output_format).toBeUndefined()
    expect(bodies[1].watermark).toBe(true)
  })

  it('reports any other 400 without a second paid request', async () => {
    const fetchMock = vi.fn(async () => new Response('{"error":{"message":"The parameter `size` is invalid"}}', { status: 400 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(generateOpenAICompatibleImage({
      provider: 'seedream', apiKey: 'ark-key', ...SEEDREAM, model: 'ep-20261201123456-abcde',
      prompt: 'a sword', size: '9K', maxBytes: 1024, signal, arkOptions: { outputFormat: 'jpeg' },
    })).rejects.toThrow(/\(400\).*size/)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('retries a Seedream edit once without output_format when Ark refuses only that field', async () => {
    const image = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString('base64')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(rejection, { status: 400 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ b64_json: image }] }), { headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    await editSeedreamImage({
      apiKey: 'ark-key', ...SEEDREAM, model: 'ep-20261201123456-abcde', prompt: 'cut it out',
      sourceImages: [{ data: new Uint8Array([1]), mediaType: 'image/png' }], maxBytes: 1024, signal,
      arkOptions: { outputFormat: 'png', watermark: false },
    })
    const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string))
    expect(bodies.map(body => body.output_format)).toEqual(['png', undefined])
  })

  it('does not send output_format on a Seedream 4.0 generation request', async () => {
    const fetchMock = stubImageFetch()
    await generateOpenAICompatibleImage({
      provider: 'seedream', apiKey: 'ark-key', ...SEEDREAM, model: 'doubao-seedream-4-0-250828',
      prompt: 'a sword', size: '2K', maxBytes: 1024, signal,
      arkOptions: { outputFormat: 'png', watermark: false, background: 'opaque' },
    })
    const body = bodyOf(fetchMock)
    expect(body.output_format).toBeUndefined()
    expect(body.watermark).toBe(false)
  })
})
