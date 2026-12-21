import { describe, expect, it } from 'vitest'
import { formatCardMeta, galleryRows, toggleGalleryRow, getItemRatio } from '../src/client/gallery-format.js'
import { studioEntries, studioSelection, videoInputFromAsset, visibleStudioVideos } from '../src/client/video-studio-state.js'
import { videoGalleryRecords } from '../src/client/video-view.js'
import type { GalleryItem } from '../src/client/gallery-store.js'

function imported(width: number, height: number): GalleryItem {
  return { id: 'import-photo', provider: 'import', model: '', prompt: '', createdAt: 1,
    attachment: { attachmentId: 'sha256:photo', mediaType: 'image/jpeg', bytes: 10, width, height } }
}

describe('gallery video groups', () => {
  const clip = (id: string, clipGroup: string, clipIndex: number) => ({
    id, clipGroup, clipIndex, sessionId: 'session', prompt: '', model: 'muse', createdAt: 1,
    width: 720, height: 1280, seconds: 6, bytes: 4, warnings: [],
  })
  const items = [clip('b', 'first', 1), imported(24, 24), clip('c', 'second', 0), clip('a', 'first', 0)]
  const film = { id: 'film', createdAt: 3, model: 'muse', prompt: 'dance', seconds: 12,
    bytes: 8, width: 720, height: 1280, warnings: [], sessionId: 'session' }

  it('shows a legacy 12s film only once across the library and recent history, even after a failed shot was replaced', () => {
    const second = { ...clip('b', film.id, 1), filmId: 'failed', shotIndex: 2 }
    const first = { ...clip('a', film.id, 0), filmId: film.id, shotIndex: 1 }
    const other = { ...film, id: 'unrelated' }
    const library = [film, second, first, other]
    for (const list of [library, [...library].reverse()]) {
      const { rows, films } = galleryRows(list, false)
      expect(rows.map(row => row.item)).toEqual(list.filter(v => v === film || v === other))
      expect(films.get(film.id)).toEqual([first, second])
      expect(toggleGalleryRow(new Set(), rows, rows.findIndex(r => r.item === film), null)).toEqual(new Set([film.id]))
      expect(studioEntries(list, [])).toHaveLength(2)
      expect(studioEntries(list, []).find(row => row.id === film.id)).toMatchObject({ asset: film, parts: [first, second] })
    }
  })

  it('keeps a large batch in one slot, whether or not it has a finished film', () => {
    const assets = Array.from({ length: 16 }, (_, i) => ({ ...film, id: 'shot' + i, seconds: 6 }))
    const shots = videoGalleryRecords(assets, undefined, 'session')
    const reversed = [...shots].reverse()
    const { rows, films } = galleryRows(reversed, false)
    expect(films.size).toBe(0)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.clips).toEqual(shots)
    expect(studioEntries(reversed, [])).toMatchObject([{ id: 'shot0', parts: shots }])
    const cut = { ...film, clipIds: shots.map(c => c.id) }
    expect(videoGalleryRecords(assets, film, 'session')).toEqual([...assets, cut])
    expect(galleryRows([...reversed, cut], false).rows).toEqual([{ item: cut, originals: shots }])
    expect(studioEntries([cut, ...reversed], [])).toMatchObject([{ asset: cut, parts: shots }])
    expect(galleryRows(shots, true).rows).toHaveLength(16)
  })

  it('respects the edit order and only shows surviving sources, including a shared first shot', () => {
    const a = { ...film, id: 'a', filmId: 'earlier', shotIndex: 1 }
    const b = { ...film, id: 'b', filmId: 'earlier', shotIndex: 2 }
    const c = { ...film, id: 'c', filmId: 'later', shotIndex: 2 }
    const earlier = { ...film, id: 'earlier' }
    const later = { ...film, id: 'later', clipIds: ['a', 'deleted', 'c'] }
    expect(videoGalleryRecords([a, c], { ...film, id: 'later' }, 'session')).toEqual([a, c, { ...later, clipIds: ['a', 'c'] }])
    expect(galleryRows([later, earlier, c, b, a], false).rows)
      .toEqual([{ item: later, originals: [a, c] }, { item: earlier, originals: [a, b] }])
    expect(galleryRows([later, c], false).rows).toEqual([{ item: later, originals: [c] }])
    expect(galleryRows([later], false).rows).toEqual([{ item: later }])
    expect(galleryRows([b, a], false).rows).toEqual([{ item: b, clips: [a, b] }])
    expect(galleryRows([b], false).rows).toEqual([{ item: b }])
  })

  it('uses one slot for an in-progress or failed job, its partial results and the final cut', () => {
    const a = { ...film, id: 'a', filmId: film.id, shotIndex: 1 }
    const b = { ...film, id: 'b', filmId: film.id, shotIndex: 2 }
    const job = { ...film, task_id: film.id, size: '9:16', elapsed_seconds: 5, status: 'processing' as const }
    expect(studioEntries([b], [job])).toMatchObject([{ id: film.id, task: job, parts: [b] }])
    expect(studioEntries([b, a], [{ ...job, status: 'failed' }])).toMatchObject([{ task: { status: 'failed' }, parts: [a, b] }])
    expect(studioEntries([b, a], [{ ...job, status: 'completed', asset: film }])).toMatchObject([{ asset: film, parts: [a, b] }])
    expect(studioEntries([film, b, a], [job])).toMatchObject([{ asset: film, parts: [a, b] }])
  })

  it('keeps different turns separate, using chat order inside a group', () => {
    const { rows } = galleryRows(items, false)
    expect(rows.map(row => row.item.id)).toEqual(['b', 'import-photo', 'c'])
    expect(rows[0]?.clips?.map(item => item.id)).toEqual(['a', 'b'])
    expect(rows[2]?.clips).toBeUndefined()
    expect(items[0]?.id).toBe('b')
  })

  it('selects and deselects a collapsed group in one click, leaving unrelated choices intact', () => {
    const { rows } = galleryRows(items, false)
    const before = new Set(['c'])
    const selected = toggleGalleryRow(before, rows, 0, null)
    expect(selected).toEqual(new Set(['a', 'b', 'c']))
    expect(toggleGalleryRow(selected, rows, 0, null)).toEqual(before)
    expect(toggleGalleryRow(new Set(), rows, 1, 0)).toEqual(new Set(['a', 'b', 'import-photo']))
    expect(toggleGalleryRow(new Set(), rows, 0, 1)).toEqual(new Set(['a', 'b', 'import-photo']))
  })

  it('shows only matching clips and exposes each item inside a group', () => {
    expect(galleryRows(items.slice(1), false).rows.every(row => !row.clips)).toBe(true)
    expect(galleryRows(items, true).rows.map(row => row.item)).toEqual(items)
  })

  it('drops stale workbench records while keeping conversation videos', () => {
    const conversation = { id: 'conversation', sessionId: 'session', createdAt: 3, model: 'muse', prompt: '', seconds: 6, bytes: 4, width: 720, height: 1280, warnings: [] }
    const current = { id: 'current', createdAt: 2, model: 'gemini', prompt: '', seconds: 6, bytes: 4, width: 720, height: 1280, warnings: [] }
    const currentClip = { id: 'current-clip', filmId: 'current', createdAt: 2, model: 'gemini', prompt: '', seconds: 6, bytes: 4, width: 720, height: 1280, warnings: [] }
    const stale = { id: 'stale', createdAt: 1, model: 'gemini', prompt: '', seconds: 6, bytes: 4, width: 720, height: 1280, warnings: [] }

    expect(visibleStudioVideos([conversation, current, currentClip, stale], new Set(['conversation', 'current']))).toEqual([conversation, current, currentClip])
  })
})

describe('video asset workbench handoff', () => {
  const asset = {
    id: 'video', model: 'wan', prompt: '  rooftop dance  ', createdAt: 1,
    width: 720, height: 1280, seconds: 12.4, bytes: 10, warnings: [],
    provider: 'openai-compat' as const, channel: 'wan-video', size: '16:9',
  }

  it('restores the reusable generation settings and normalizes duration', () => {
    expect(videoInputFromAsset(asset)).toEqual({
      prompt: '  rooftop dance  ', size: '16:9', provider: 'openai-compat', channel: 'wan-video', seconds: '12',
    })
    expect(videoInputFromAsset({ ...asset, provider: 'dashscope', requestedSeconds: '10' }))
      .toEqual({ prompt: asset.prompt, size: '16:9', provider: 'dashscope', seconds: '10' })
  })

  it('restores a retried chat film as a fresh storyboard and a chosen original as a single clip', () => {
    const input = { provider: 'google' as const, prompt: 'Full shared prompt', size: '9:16',
      workspaceId: 'original', shots: ['Footwork', 'Final pose'], shotSeconds: [7, 5] }
    const film = { id: 'cut', prompt: 'Short title', model: 'gemini-omni-1.2-flash', createdAt: 1,
      width: 720, height: 1280, seconds: 12, bytes: 20, warnings: [] }
    const clips = input.shots.map((shot, i) => ({ ...film, id: 'shot' + i, prompt: input.prompt + '\n' + shot,
      shotIndex: i + 1, filmId: i ? 'failed' : film.id, seconds: i ? 5.035 : 7.04 }))
    const records = videoGalleryRecords(clips, film, 'session', input)
    const { workspaceId, ...expected } = input
    expect(videoInputFromAsset(records[2]!)).toEqual(expected)
    expect(videoInputFromAsset(records[1]!)).toEqual({
      prompt: clips[1]!.prompt, size: input.size, provider: 'google', seconds: '5',
    })
    const entries = studioEntries([asset, ...records], [])
    expect(studioSelection(entries, film.id, '')).toMatchObject({ entry: { id: film.id }, partIndex: -1 })
    expect(studioSelection(entries, film.id, 'shot1')).toMatchObject({ entry: { id: film.id }, partIndex: 1 })
    expect(studioSelection(entries, 'shot0', '')).toMatchObject({ entry: { id: film.id }, partIndex: 0 })
    expect(studioSelection(entries, asset.id, '')).toMatchObject({ entry: { id: asset.id }, partIndex: -1 })
  })

  it('keeps legacy assets usable with safe defaults', () => {
    const { provider, channel, size, ...legacy } = asset
    expect(videoInputFromAsset({ ...legacy, seconds: 0 }))
      .toEqual({ prompt: asset.prompt, size: '9:16' })
    expect(videoInputFromAsset({ ...legacy, size: '1280x720', width: 1280, height: 720 }))
      .toEqual({ prompt: asset.prompt, size: '16:9', seconds: '12' })
    expect(videoInputFromAsset({ ...legacy, width: 0, height: 0, seconds: 0 }))
      .toEqual({ prompt: asset.prompt, size: '9:16' })
    expect(videoInputFromAsset({ ...asset, seconds: Number.NaN })).toEqual({
      prompt: asset.prompt, size: asset.size, provider: asset.provider, channel: asset.channel,
    })
  })
})

describe('gallery ratios and metadata for imported images', () => {
  it('filters video by delivered dimensions', () => {
    const video = { id: 'clip', createdAt: 1, model: 'muse', prompt: '', seconds: 6, bytes: 4, warnings: [] }
    expect(getItemRatio({ ...video, width: 720, height: 1280 })).toBe('9:16')
    expect(getItemRatio({ ...video, width: 1280, height: 720 })).toBe('16:9')
  })

  it.each([
    [1200, 1800, '2:3'], [1800, 1200, '3:2'], [1080, 1920, '9:16'],
    [1920, 1080, '16:9'], [1200, 1600, '3:4'], [1600, 1200, '4:3'],
    [1024, 1024, '1:1'], [2000, 1100, '16:9'], [10000, 100, 'custom'],
  ] as const)('filters %i by %i by its actual %s ratio', (width, height, ratio) => {
    expect(getItemRatio(imported(width, height))).toBe(ratio)
    expect(formatCardMeta(imported(width, height))).toBe(`${width}×${height}`)
  })

  it('uses actual imported dimensions even if old requested metadata says square', () => {
    const image = { ...imported(1200, 1800), aspectRatio: '1:1', output: '1024x1024' }
    expect(getItemRatio(image)).toBe('2:3')
    expect(formatCardMeta(image)).toBe('1200×1800')
  })

  it.each([[0, 1800], [1200, 0], [-1, 1800], [NaN, 1800], [1200, Infinity]])('keeps the legacy metadata fallback for invalid dimensions (%s, %s)', (width, height) => {
    const image = { ...imported(width, height), aspectRatio: '3:2' }
    expect(getItemRatio(image)).toBe('3:2')
    expect(formatCardMeta(image)).toBe('3:2')
  })

  it('preserves declared ratios for other providers', () => {
    const image = { ...imported(1200, 1800), provider: 'google' as const, aspectRatio: '1:1' }
    expect(getItemRatio(image)).toBe('1:1')
    expect(formatCardMeta(image)).toBe('1:1')
  })

  it('preserves actual-dimension filtering for ChatGPT subscription outputs', () => {
    expect(getItemRatio({ ...imported(1536, 1024), provider: 'chatgpt-sub', aspectRatio: '1:1' })).toBe('3:2')
  })
})
