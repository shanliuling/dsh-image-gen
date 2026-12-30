import { afterEach, expect, it, vi } from 'vitest'
import { canvasImageResult } from '../src/client/canvas/canvas-image-job.js'
import { getGalleryItems } from '../src/client/gallery-store.js'

vi.mock('../src/client/gallery-store.js', () => ({ getGalleryItems: vi.fn(async () => []) }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('rejoins the original image after a canvas remount, including when the host still serves the previous route', async () => {
  vi.useFakeTimers()
  let complete!: (response: Response) => void
  const post = new Promise<Response>(resolve => { complete = resolve })
  const fetch = vi.fn().mockReturnValueOnce(post).mockResolvedValue(Response.json({ providers: [] }))
  vi.stubGlobal('fetch', fetch)
  const id = 'b'.repeat(32)
  const initial = canvasImageResult(id, () => false, true, '{}')
  const remounted = canvasImageResult(id, () => true, true)
  expect(fetch).toHaveBeenCalledOnce()
  const payload = { attachment: { attachmentId: 'poster' } }
  complete(Response.json(payload))
  await initial
  expect(await remounted).toEqual({ payload })
  expect(await canvasImageResult(id, () => true, true)).toEqual({ payload })
  expect(fetch).toHaveBeenCalledOnce()
})

it('restores a completed job from gallery by exact id even after a host restart', async () => {
  const id = 'd'.repeat(32)
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  vi.mocked(getGalleryItems).mockResolvedValueOnce(['other', id].map(key => ({
    id: 'canvas-' + key + '-0', provider: 'google', model: 'test', createdAt: 2, prompt: 'poster',
    attachment: { attachmentId: key } as never,
  })))
  expect(await canvasImageResult(id, () => true, true)).toMatchObject({ payload: { attachment: { attachmentId: id } } })
  expect(fetch).not.toHaveBeenCalled()
})

it('only reads after a page reload, and never sends another paid POST', async () => {
  vi.useFakeTimers()
  const payload = { attachment: { attachmentId: 'poster' } }
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ pending: true })).mockResolvedValueOnce(Response.json(payload))
  vi.stubGlobal('fetch', fetch)
  const pending = canvasImageResult('c'.repeat(32), () => true, true)
  await vi.advanceTimersByTimeAsync(1600)
  expect(await pending).toEqual({ payload })
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(fetch.mock.calls.every(([, init]) => !init.method || init.method === 'GET')).toBe(true)
})

it('does not pay twice if the original POST response is lost', async () => {
  vi.useFakeTimers()
  const fetch = vi.fn().mockRejectedValueOnce(new Error('disconnected'))
    .mockResolvedValueOnce(Response.json({ error: 'rejected upstream' }))
  vi.stubGlobal('fetch', fetch)
  const result = canvasImageResult('e'.repeat(32), () => true, true, '{}')
  await vi.advanceTimersByTimeAsync(1600)
  expect(await result).toEqual({ error: 'rejected upstream' })
  expect(fetch.mock.calls.map(([, init]) => init.method ?? 'GET')).toEqual(['POST', 'GET'])
})
