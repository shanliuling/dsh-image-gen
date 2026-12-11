import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { downloadPublicImage } from '../src/public-image-download.js'
import { generateGoogleImage } from '../src/google.js'

// The pinned downloader has its own offline coverage; here it stands in for the
// real HTTPS transport so strict-mode routing and header scoping stay observable.
vi.mock('../src/public-image-download.js', () => ({ downloadPublicImage: vi.fn() }))

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64')
const signal = new AbortController().signal
const endpoint = 'https://relay.example/v1beta'

function native(fileUri: string): Response {
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ fileData: { fileUri, mimeType: 'image/jpeg' } }] } }] }), {
    status: 200, headers: { 'content-type': 'application/json' },
  })
}

function run(): ReturnType<typeof generateGoogleImage> {
  return generateGoogleImage({
    apiKey: 'key', endpoint, native: true, model: 'gemini', prompt: 'cat', aspectRatio: '1:1', imageSize: '1K', maxBytes: 4096, signal, strictImageDownloads: true,
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.mocked(downloadPublicImage).mockReset()
})

beforeEach(() => {
  vi.mocked(downloadPublicImage).mockResolvedValue({ data: new Uint8Array(png), contentType: 'image/jpeg' })
})

describe('strict Google file downloads', () => {
  it('downloads a same-origin fileData reference with the pinned transport and the API key', async () => {
    const fetchMock = vi.fn(async () => native('https://relay.example/media/abc'))
    vi.stubGlobal('fetch', fetchMock)
    // JPEG contentType + PNG bytes: the bytes still decide the media type.
    await expect(run()).resolves.toEqual({ data: new Uint8Array(png), mediaType: 'image/png' })
    // The ordinary fetch only sent the generateContent request.
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(vi.mocked(downloadPublicImage).mock.calls[0]?.[0]).toBe('https://relay.example/media/abc')
    expect(vi.mocked(downloadPublicImage).mock.calls[0]?.[1]).toMatchObject({ maxBytes: 4096, signal, headers: { 'x-goog-api-key': 'key' } })
  })

  it('never sends the API key to a third-party fileData origin', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => native('https://obj.example/media/abc')))
    await expect(run()).resolves.toMatchObject({ mediaType: 'image/png' })
    const options = vi.mocked(downloadPublicImage).mock.calls[0]?.[1]
    expect(options).not.toHaveProperty('headers')
  })

  it('rejects an empty strict download instead of saving zero bytes', async () => {
    vi.mocked(downloadPublicImage).mockResolvedValue({ data: new Uint8Array(0), contentType: 'image/png' })
    vi.stubGlobal('fetch', vi.fn(async () => native('https://relay.example/media/empty')))
    await expect(run()).rejects.toThrow('Google image generation returned an empty image')
  })
})
