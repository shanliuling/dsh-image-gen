import { afterEach, expect, it, vi } from 'vitest'
import { canvasImageResult, storeImageReceipt, unverifiedLocalBatch } from '../src/client/canvas/canvas-image-job.js'
import { getGalleryItems, saveGalleryItem } from '../src/client/gallery-store.js'

vi.mock('../src/client/gallery-store.js', () => ({ getGalleryItems: vi.fn(async () => []), saveGalleryItem: vi.fn(async () => true) }))

afterEach(() => {
  vi.mocked(getGalleryItems).mockReset().mockResolvedValue([])
  vi.mocked(saveGalleryItem).mockClear()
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
  const initial = canvasImageResult(id, () => false, '{}')
  const remounted = canvasImageResult(id, () => true)
  expect(fetch).toHaveBeenCalledOnce()
  const payload = { attachment: { attachmentId: 'poster' } }
  complete(Response.json(payload))
  await initial
  expect(await remounted).toEqual({ payload })
  expect(await canvasImageResult(id, () => true)).toEqual({ payload })
  expect(fetch).toHaveBeenCalledOnce()
})

it('restores a completed job from gallery by exact id even after a host restart', async () => {
  const id = 'd'.repeat(32)
  vi.useFakeTimers()
  const fetch = vi.fn(async () => Response.json({ error: 'unknown-canvas-job' }, { status: 404 }))
  vi.stubGlobal('fetch', fetch)
  vi.mocked(getGalleryItems).mockResolvedValueOnce(['other', id].map(key => ({
    id: 'canvas-' + key + '-0', provider: 'google', model: 'test', createdAt: 2, prompt: 'poster',
    attachment: { attachmentId: key } as never,
  })))
  const restored = canvasImageResult(id, () => true)
  await vi.advanceTimersByTimeAsync(5000)
  expect(await restored).toMatchObject({ payload: { attachment: { attachmentId: id } } })
  expect(fetch).toHaveBeenCalledTimes(4)
})

it('only reads after a page reload, and never sends another paid POST', async () => {
  vi.useFakeTimers()
  const payload = { attachment: { attachmentId: 'poster' } }
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ pending: true })).mockResolvedValueOnce(Response.json(payload))
  vi.stubGlobal('fetch', fetch)
  const pending = canvasImageResult('c'.repeat(32), () => true)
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
  const result = canvasImageResult('e'.repeat(32), () => true, '{}')
  await vi.advanceTimersByTimeAsync(1600)
  expect(await result).toEqual({ error: 'rejected upstream' })
  expect(fetch.mock.calls.map(([, init]) => init.method ?? 'GET')).toEqual(['POST', 'GET'])
})

it('prefers the whole receipt to the first gallery write, including partial channel success', async () => {
  const id = 'f'.repeat(32)
  const items = ['cat', 'hat'].map(attachmentId => ({ attachment: { attachmentId } }))
  vi.mocked(getGalleryItems).mockResolvedValue([{ ...items[0], id: 'canvas-' + id + '-0', provider: 'google' } as never])
  const payload = { ...items[0], items, requestedCount: 4, failedCount: 2 }
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(payload)))
  for (let i = 0; i < 2; i++) expect(await canvasImageResult(id, () => true)).toEqual({ payload })
  expect(getGalleryItems).not.toHaveBeenCalled()
})

it('keeps sparse local ids in numeric order without mixing workspaces or similar keys', async () => {
  vi.useFakeTimers()
  const id = 'a'.repeat(32)
  const prefix = 'canvas-' + id + '-'
  vi.mocked(getGalleryItems).mockResolvedValueOnce(['10', '2', '0-backup', '0', '00', '1'].map(index => ({
    id: prefix + index, workspaceId: index === '1' ? 'other' : 'ws', provider: 'google', model: 'test',
    createdAt: 2, prompt: 'cat', attachment: { attachmentId: index } as never,
  })))
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
  const restored = canvasImageResult(id, () => true, undefined, 'ws')
  await vi.advanceTimersByTimeAsync(5000)
  expect(await restored).toMatchObject({ localIds: [prefix + '0', prefix + '2', prefix + '10'] })
})

it('uncaches unknown results after four lost lookups and rechecks the original id without a POST', async () => {
  vi.useFakeTimers()
  const id = '1'.repeat(32)
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ pending: true }))
    .mockRejectedValueOnce(new DOMException('timeout', 'TimeoutError'))
    .mockResolvedValueOnce(Response.json({ error: 'unknown-canvas-job' }, { status: 404 }))
    .mockResolvedValueOnce(Response.json({ error: 'proxy' }, { status: 502 }))
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(Response.json({ attachment: { attachmentId: 'cat' } }))
  vi.stubGlobal('fetch', fetch)
  const initial = canvasImageResult(id, () => true, '{}')
  await vi.advanceTimersByTimeAsync(8000)
  expect(await initial).toEqual({ unknown: 'unreachable' })
  expect(await canvasImageResult(id, () => true)).toMatchObject({ payload: { attachment: { attachmentId: 'cat' } } })
  expect(fetch.mock.calls.map(([, init]) => init.method ?? 'GET')).toEqual(['POST', 'GET', 'GET', 'GET', 'GET', 'GET'])
  expect(fetch.mock.calls.every(([, init]) => init.headers['x-canvas-job'] === id)).toBe(true)
})

it('stores a completed submission in its original workspace after losing the observer', async () => {
  const id = '5'.repeat(32)
  const items = ['cat', 'hat'].map(attachmentId => ({ attachment: { attachmentId } }))
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ...items[0], items })))
  const result = await canvasImageResult(id, () => false, '{}', 'original')
  if (!result || !('payload' in result)) throw new Error('missing receipt')
  await storeImageReceipt(id, result, { workspaceId: 'original', provider: 'google', model: 'test', prompt: 'cat' })
  expect(vi.mocked(saveGalleryItem).mock.calls.map(([item]) => [item.workspaceId, item.id])).toEqual([
    ['original', 'canvas-' + id + '-0'], ['original', 'canvas-' + id + '-1'],
  ])
})

it('keeps a partial local batch recheckable until the actual server successes arrive', async () => {
  vi.useFakeTimers()
  const id = '6'.repeat(32)
  const items = ['cat', 'hat'].map(attachmentId => ({ attachment: { attachmentId } }))
  const first = 'canvas-' + id + '-0'
  vi.mocked(getGalleryItems).mockResolvedValue([{ ...items[0], id: first, provider: 'google' } as never])
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ pending: true }))
  for (let i = 0; i < 4; i++) fetch.mockRejectedValueOnce(new Error('offline'))
  fetch.mockResolvedValueOnce(Response.json({ items, requestedCount: 4, failedCount: 2 }))
  vi.stubGlobal('fetch', fetch)
  const submission = canvasImageResult(id, () => true, '{}')
  await vi.advanceTimersByTimeAsync(8000)
  const local = await submission
  if (!local || !('payload' in local)) throw new Error('missing local fallback')
  expect(unverifiedLocalBatch(id, local.localIds, 4)).toBe(true)
  expect(unverifiedLocalBatch(id, [first], 1)).toBe(false)
  expect(unverifiedLocalBatch(id, ['canvas-' + id + '-1'], 1)).toBe(true)
  await storeImageReceipt(id, local, { provider: 'google', model: 'test', prompt: 'cat' })
  expect(saveGalleryItem).not.toHaveBeenCalled()
  const full = await canvasImageResult(id, () => true)
  if (!full || !('payload' in full)) throw new Error('missing full receipt')
  expect(unverifiedLocalBatch(id, full.localIds, 4)).toBe(false)
  expect(full.payload.items).toEqual(items)
  expect(fetch.mock.calls.map(([, init]) => init.method ?? 'GET')).toEqual(['POST', 'GET', 'GET', 'GET', 'GET', 'GET'])
})

it('stops observing a deleted node, distinguishes expired receipts and definite rejections', async () => {
  vi.useFakeTimers()
  const fetch = vi.fn(async () => Response.json({ error: 'unknown-canvas-job' }, { status: 404 }))
  vi.stubGlobal('fetch', fetch)
  let current = true
  const pending = canvasImageResult('2'.repeat(32), () => current)
  current = false
  await vi.advanceTimersByTimeAsync(5000)
  expect(await pending).toBeUndefined()
  expect(fetch).toHaveBeenCalledOnce()
  const expired = canvasImageResult('3'.repeat(32), () => true)
  await vi.advanceTimersByTimeAsync(5000)
  expect(await expired).toEqual({ unknown: 'missing' })
  fetch.mockResolvedValueOnce(Response.json({ error: 'bad input' }, { status: 400 }))
  expect(await canvasImageResult('4'.repeat(32), () => true, '{}')).toEqual({ error: 'bad input' })
})
