import type { Context } from '@deepseek-ai/cordis'
import { randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { videoDefinition, VideoResultNode } from '../src/client/video-view.js'
import { mergeFilm, shotPlan, VideoFilm } from '../src/video-film.js'
import { readVideo, saveVideoBytes, storeVideo } from '../src/video-store.js'
import { snapshot, type VideoTask } from '../src/video-tools.js'

function shot(film: VideoFilm, index: number): VideoTask {
  const task: VideoTask = { id: randomUUID(), model: 'video', owner: 'chat', createdAt: 1, controller: new AbortController(),
    status: 'processing', warnings: [] }
  return film.add(task, { title: film.title, index, count: film.count })
}

function complete(task: VideoTask) {
  task.status = 'completed'
  task.asset = { id: task.id, model: task.model, prompt: 'scene', width: 1280, height: 720, seconds: 6,
    createdAt: 1, bytes: 42, filmId: task.shot!.film.id, shotIndex: task.shot!.index, warnings: [] }
  return task.asset
}

describe('multi-shot video delivery', () => {
  it('leaves standalone clips alone and catches partial or invalid plans before submission', () => {
    expect(shotPlan({})).toBeUndefined()
    expect(() => shotPlan({ film_title: 'film' })).toThrow()
    expect(() => shotPlan({ film_title: 'film', shot_count: 3, shot_index: 4 })).toThrow()
    expect(shotPlan({ film_title: ' film ', shot_count: 3, shot_index: 2 })).toEqual({ title: 'film', count: 3, index: 2 })
  })

  it('waits for every shot, keeps story order and upgrades one chat player on replay', async () => {
    const film = new VideoFilm('Story', 2)
    const second = shot(film, 2)
    const first = shot(film, 1)
    expect(shot(film, 1)).toBe(first)
    const b = complete(second)
    const asset = { ...b, id: film.id, prompt: film.title, seconds: 12 }
    const merge = vi.fn(async () => ({ asset, savedTo: 'out.mp4', sha256: 'digest', owner: 'chat', elapsed: 1 }))
    await film.finish(merge)
    expect(merge).not.toHaveBeenCalled()
    const event = (task: VideoTask) => ({ type: 'tool/result', seq: 1, data: { meta: { kind: 'dsh-video', ...snapshot(task) } } })
    const initial = event(second)
    const match = videoDefinition.match(initial)!
    const ctx = { id: match.id, key: 'film', matches: [] }
    const state = videoDefinition.start(ctx, { event: initial, location: {} }, undefined)
    const a = complete(first)
    await Promise.all([film.finish(merge), film.finish(merge)])
    expect(merge).toHaveBeenCalledExactlyOnceWith([a, b])
    expect(videoDefinition.match(event(first))).toEqual(match)
    const data = videoDefinition.update({ ...ctx, state }, { event: event(second), location: {} })
    expect(data.assets).toEqual([a, b])
    const html = renderToStaticMarkup(createElement(VideoResultNode, { node: { data } }))
    expect(html.match(/<video /g)).toHaveLength(1)
    expect(html).toContain(film.id)
    expect(html).toContain('查看原片')
    expect(snapshot(first).film_saved_to).toBe('out.mp4')
  })

  it('keeps the original clips available on merge failure', async () => {
    const film = new VideoFilm('Story', 2)
    const first = shot(film, 1)
    complete(first)
    complete(shot(film, 2))
    await film.finish(async () => { throw new Error('incompatible') })
    expect(snapshot(first)).toMatchObject({ status: 'completed', asset: first.asset, warnings: [expect.stringContaining('Original clips')] })
  })

  const list = process.env.DSH_FILM_TEST_LIST
  it.runIf(list)('merges real ordered MP4s via the verified store and restores the resulting record', async () => {
    const files = (await readFile(list!, 'utf8')).trim().split(/\r?\n/).map(line => /^file '(.+)'$/.exec(line)![1]!)
    const home = await mkdtemp(join(tmpdir(), 'dsh-film-test-'))
    const ctx = {} as Context
    const signal = new AbortController().signal
    vi.stubEnv('DSH_HOME', home)
    vi.stubEnv('PATH', '')
    try {
      const film = new VideoFilm('Story', files.length)
      for (const [i, path] of files.entries()) {
        const task = shot(film, i + 1)
        const { info, source } = await saveVideoBytes(ctx, createReadStream(path), signal, { root: home, path: 'shots/' + i + '.mp4' })
        task.asset = { ...complete(task), ...info, workspaceId: 'test' }
        await storeVideo({ ...source, owner: task.owner, asset: task.asset, elapsed: 0 })
        await film.finish(clips => mergeFilm(ctx, film, task.owner, clips, signal, { root: home, path: 'out/film.mp4' }))
      }
      expect(film.warning).toBeUndefined()
      const record = await readVideo(film.id)
      expect(record?.asset.workspaceId).toBe('test')
      expect(record?.asset.seconds).toBeCloseTo(film.clips.reduce((n, clip) => n + clip.seconds, 0), 1)
      expect(record?.clipIds).toEqual(film.clips.map(clip => clip.id))
    } finally {
      vi.unstubAllEnvs()
      await rm(home, { recursive: true, force: true })
    }
  }, 60_000)
})
