import type { Context } from '@deepseek-ai/cordis'
import { randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FilePathSource, Input, MP4 } from 'mediabunny'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { videoDefinition, videoProgressText, VideoResultNode, VideoToolRow, watchVideoJob } from '../src/client/video-view.js'
import { mergeVideos } from '../src/video-film.js'
import { readVideo, saveVideoBytes, storeVideo } from '../src/video-store.js'
import type { VideoAsset } from '../src/shared.js'

function clip(extra: Partial<VideoAsset> = {}): VideoAsset {
  return { id: randomUUID(), model: 'video', prompt: 'scene', width: 720, height: 1280, seconds: 6, createdAt: 1, bytes: 42, warnings: [], ...extra }
}
const result = (seq: number, turn: number, meta: object) => ({ type: 'tool/result', seq, data: { turn, meta } })

describe('chat video cards', () => {
  it('follows only the submitted job in the current session and releases it on unmount', () => {
    let progress = 'Video clips: 1/6'
    const update = vi.fn()
    const stop = vi.fn()
    const off = vi.fn()
    let refresh!: () => void
    const jobs = {
      watchRows: vi.fn(() => stop),
      state: {
        getSnapshot: () => ({ rows: { chat: [
          { id: 'another', kind: 'video', status: 'running', progress: 'Video clips: 4/6' },
          { id: 'mine', kind: 'video', status: 'running', progress },
        ] } }),
        subscribe: (listener: () => void) => { refresh = listener; return off },
      },
    }
    const release = watchVideoJob(jobs, 'chat')!('mine', update)
    expect(jobs.watchRows).toHaveBeenCalledWith('chat')
    expect(update).toHaveBeenCalledWith('Video clips: 1/6')
    progress = 'Quota exhausted · Video clips: 2/6'
    refresh()
    expect(update).toHaveBeenLastCalledWith(progress)
    expect(videoProgressText(progress, true)).toBe('额度不足，已停止提交 · 已完成 2/6')
    expect(videoProgressText('Joining video clips', true)).toBe('正在合并成片')
    release()
    expect(off).toHaveBeenCalledOnce()
    expect(stop).toHaveBeenCalledOnce()
  })

  it('summarizes submissions, waiting and failures without an expanded tool dump', () => {
    const row = (name: string, data: object) => renderToStaticMarkup(createElement(VideoToolRow, {
      phase: 'result', toolName: name, block: { call: { argsRaw: 'details' }, content: [{ type: 'text', text: JSON.stringify(data) }] },
    } as never))
    const start = row('generate_video', { shot_count: 11, model: 'gemini-omni-1.2-flash' })
    expect(start).toContain('gemini-omni-1.2-flash')
    expect(row('video_result', { videos: [{ model: 'muse/muse-video', status: 'failed', error: '近 7 天的视频额度已用完', finished_shots: 1, shot_count: 6 }] }))
      .toContain('额度不足')
    expect(row('video_result', { videos: [{ status: 'processing', finished_shots: 2, shot_count: 6 }] })).toContain('2/6')
    expect(start).toContain('<summary')
    expect(start).toContain('已提交短片 · 11 个分镜')
    expect(start).not.toContain(' open=""')
    expect(row('video_result', { videos: [{ status: 'processing' }] })).toContain('视频生成中')
    expect(row('video_result', { videos: [{ status: 'failed', error: 'oops' }] })).toContain('视频任务失败')
    expect(row('video_result', { videos: [{ status: 'completed', shot_count: 11, asset: {} }] })).toContain('成片已交付')
  })

  it('keeps every clip delivered in a turn in one card, including later replacements', () => {
    const [a, b, c] = [clip(), clip(), clip()]
    const first = result(10, 2, { kind: 'dsh-video', assets: [a, b] })
    const match = videoDefinition.match(first)!
    expect(match).toEqual({ id: 'turn:2', role: 'start' })
    const context = { id: match.id, key: 'videos', matches: [] }
    let state = videoDefinition.start(context, { event: first, location: {} }, undefined)
    const replacement = result(20, 2, { kind: 'dsh-video', assets: [b, c] })
    expect(videoDefinition.match(replacement)).toEqual(match)
    state = videoDefinition.update({ ...context, state }, { event: replacement, location: {} })
    expect(state.assets.map(item => item.id)).toEqual([a.id, b.id, c.id])
    expect(state.seq).toBe(10)
    expect(videoDefinition.match(result(30, 2, { kind: 'dsh-video', assets: [] }))).toBeNull()
    expect(videoDefinition.match(result(30, 2, { kind: 'dsh-video-status' }))).toBeNull()
    const html = renderToStaticMarkup(createElement(VideoResultNode, { node: { data: state } }))
    expect(html.match(/<video /g)).toHaveLength(1)
    expect(html).toContain('1 / 3')
  })

  it('shows a merged film in its own card after the clip card', () => {
    const clips = [clip(), clip()]
    const film = clip({ prompt: 'Red scarf', seconds: 12 })
    const event = result(40, 2, { kind: 'dsh-video-film', film, clips })
    const match = videoDefinition.match(event)!
    expect(match).toEqual({ id: 'film:' + film.id, role: 'start' })
    const state = videoDefinition.start({ id: match.id, key: 'film', matches: [] }, { event, location: {} }, undefined)
    expect(state).toMatchObject({ film, assets: clips, seq: 40 })
    const html = renderToStaticMarkup(createElement(VideoResultNode, { node: { data: state } }))
    expect(html).toContain(film.id)
    expect(html).toContain('Red scarf')
    expect(html).toContain('查看原片 · 2 段')
    expect(videoDefinition.match(result(41, 2, { kind: 'dsh-video-film', film, clips: [] }))).toBeNull()
  })

  it('reads deliveries from programmatic tool calls', () => {
    const [a, b] = [clip(), clip()]
    const dispatch = (name: string, value: object) => ({ type: 'tool/ptc-dispatch', seq: 5, data: { name, rootCallId: 'r1', content: [{ type: 'text', text: JSON.stringify(value) }] } })
    expect(videoDefinition.match(dispatch('video_result', { videos: [{ task_id: a.id, asset: a }, { task_id: 'x', status: 'processing' }], message: '' })))
      .toEqual({ id: 'ptc:r1', role: 'start' })
    const film = clip()
    expect(videoDefinition.match(dispatch('merge_videos', { film, clips: [a, b], message: '' }))).toEqual({ id: 'film:' + film.id, role: 'start' })
  })

  it('still replays films recorded with shot numbers', () => {
    const filmId = randomUUID()
    const [a, b] = [clip({ filmId, shotIndex: 1 }), clip({ filmId, shotIndex: 2 })]
    const film = clip({ id: filmId })
    const event = result(50, 1, { kind: 'dsh-video', asset: b, film, clips: [a, b] })
    expect(videoDefinition.match(event)).toEqual({ id: 'film:' + filmId, role: 'start' })
    expect(videoDefinition.start({ id: 'film:' + filmId, key: 'f', matches: [] }, { event, location: {} }, undefined)).toMatchObject({ film, assets: [a, b] })
  })
})

describe('merging clips', () => {
  it('explains an incompatible or missing clip without losing the originals', async () => {
    const ctx = {} as Context
    const clips = [clip(), clip()]
    await expect(mergeVideos(ctx, { id: randomUUID(), title: 'Story' }, 'chat', clips, new AbortController().signal))
      .rejects.toThrow(/Could not join the clips/)
    await expect(mergeVideos(ctx, { id: randomUUID(), title: 'Story' }, 'chat', clips, new AbortController().signal, undefined, { mute: true }))
      .rejects.toThrow(/matching H\.264 video dimensions and codec/)
    await expect(mergeVideos(ctx, { id: randomUUID(), title: 'Story' }, 'chat', [clip({ bytes: 200 * 1024 * 1024 }), clip({ bytes: 100 * 1024 * 1024 })], new AbortController().signal))
      .rejects.toThrow('Combined clips exceed 256 MB.')
  })

  const list = process.env.DSH_FILM_TEST_LIST
  it.runIf(list)('merges real ordered MP4s via the verified store and restores the resulting record', async () => {
    // The MP4 movie duration can include AAC padding. Cuts follow the picture track.
    async function picture(path: string) {
      using input = new Input({ formats: [MP4], source: new FilePathSource(path) })
      const video = (await input.getPrimaryVideoTrack())!
      return { seconds: await video.computeDuration(), packets: (await video.computePacketStats()).packetCount }
    }
    const files = (await readFile(list!, 'utf8')).trim().split(/\r?\n/).map(line => /^file '(.+)'$/.exec(line)![1]!)
    const home = await mkdtemp(join(tmpdir(), 'dsh-film-test-'))
    const ctx = {} as Context
    const signal = new AbortController().signal
    vi.stubEnv('DSH_HOME', home)
    vi.stubEnv('PATH', '')
    try {
      const clips: VideoAsset[] = []
      const sources = await Promise.all(files.map(picture))
      for (const [i, path] of files.entries()) {
        const { info, source } = await saveVideoBytes(ctx, createReadStream(path), signal, { root: home, path: 'shots/' + i + '.mp4' })
        const asset = { ...clip(), ...info, workspaceId: 'test', provider: 'google' as const, size: '9:16' }
        await storeVideo({ ...source, owner: 'chat', asset, elapsed: 0 })
        clips.push(asset)
      }
      const id = randomUUID()
      const storyboard = { prompt: 'Full prompt', shots: clips.map(clip => clip.prompt), shotSeconds: sources.map(s => Math.round(s.seconds)) }
      await mergeVideos(ctx, { id, title: 'Story', storyboard }, 'chat', clips, signal, { root: home, path: 'out/film.mp4' })
      const record = await readVideo(id)
      expect(record?.asset).toMatchObject({ workspaceId: 'test', provider: 'google', size: '9:16' })
      expect(record?.storyboard).toEqual(storyboard)
      const output = await picture(join(home, 'out/film.mp4'))
      const seconds = sources.reduce((n, item) => n + item.seconds, 0)
      expect(record?.asset.seconds).toBeCloseTo(seconds, 2)
      expect(output.seconds).toBeCloseTo(seconds, 2)
      expect(output.packets).toBe(sources.reduce((n, item) => n + item.packets, 0))
      expect(record?.clipIds).toEqual(clips.map(item => item.id))
    } finally {
      vi.unstubAllEnvs()
      await rm(home, { recursive: true, force: true })
    }
  }, 60_000)
})
