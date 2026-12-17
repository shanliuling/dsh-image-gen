import type { Context } from '@deepseek-ai/cordis'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { withOpenAICompatChannel } from '../src/config.js'
import { openAICompatKeyRef, resolveOpenAICompatChannel } from '../src/shared.js'
import { parameterWarnings, videoInfo } from '../src/video-mp4.js'
import { videoTarget } from '../src/video-tools.js'
import { videoInWorkspace } from '../src/client/gallery-store.js'
import { saveVideoBytes, serveVideo, storeVideo, readVideoForZip, checkVideoPath, exportVideo, readVideo, videoRange, type StoredVideo } from '../src/video-store.js'
import { videoDefinition } from '../src/client/video-view.js'

describe('OpenAI-compatible video', () => {
  it('keeps the video model and credential on the selected channel', () => {
    const baseURL = 'https://relay.example/v1'
    const keyRef = openAICompatKeyRef('muse')
    const config = {
      openaiCompatVideoModel: 'default-video',
      openaiCompatChannels: [{ id: 'muse', label: 'Muse', model: 'image', videoModel: ' video ', baseURL, keyRef }],
    }
    expect(resolveOpenAICompatChannel(config).videoModel).toBe('default-video')
    expect(resolveOpenAICompatChannel(config, 'muse')).toMatchObject({ keyRef, videoModel: 'video' })
    expect(withOpenAICompatChannel(config, 'muse')).toMatchObject({
      openaiCompatBaseURL: baseURL, openaiCompatModel: 'image', openaiCompatVideoModel: 'video',
    })
    expect(() => resolveOpenAICompatChannel(config, 'missing')).toThrow(/Unknown/)
  })

  it('compares the delivered duration, ratio and exact pixel dimensions separately', () => {
    const info = { seconds: 6, width: 720, height: 1280 }
    expect(parameterWarnings(info)).toEqual([])
    expect(parameterWarnings(info, '9:16', '8')).toEqual(['Requested 8s, received 6s.'])
    expect(parameterWarnings(info, '720x1280', '6')).toEqual([])
    expect(parameterWarnings(info, '1080x1920', '8')).toHaveLength(2)
    expect(parameterWarnings(info, '16:9')[0]).toContain('720x1280')
    expect(parameterWarnings(info, 'portrait')[0]).toContain('verify')
    expect(parameterWarnings({ ...info, seconds: 0 }, undefined, '8')[0]).toContain('verified')
  })

  it('supports bounded, open and suffix byte ranges for seeking', () => {
    expect(videoRange('bytes=0-0', 100)).toEqual([0, 0])
    expect(videoRange('bytes=75-150', 100)).toEqual([75, 99])
    expect(videoRange('bytes=50-', 100)).toEqual([50, 99])
    expect(videoRange('bytes=-10', 100)).toEqual([90, 99])
    for (const range of ['bytes=-', 'bytes=-0', 'bytes=100-', 'bytes=4-3', 'bytes=0-2,4-6', 'pages=1-2']) {
      expect(videoRange(range, 100)).toBeUndefined()
    }
  })

  it('rejects invalid record ids, paths and non-MP4 content', async () => {
    await expect(readVideo('../secrets')).resolves.toBeUndefined()
    for (const path of ['../out.mp4', '/out.mp4', 'D:\\out.mp4', 'dir\\..\\out.mp4', 'file:out.mp4', 'out.png']) {
      expect(() => checkVideoPath(path)).toThrow(/relative/)
    }
    expect(() => checkVideoPath('dir/视频.mp4')).not.toThrow()
    await expect(videoInfo('package.json')).rejects.toThrow(/MP4/)
  })

  it('does not overwrite an existing workspace file', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-video-'))
    try {
      const target = join(root, 'out.mp4')
      await writeFile(target, 'keep')
      await expect(exportVideo(root, 'out.mp4', 'package.json', new AbortController().signal)).rejects.toMatchObject({ code: 'EEXIST' })
      expect(await readFile(target, 'utf8')).toBe('keep')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('groups an entire turn at its first result and keeps a separate card for the next turn', () => {
    const result = (seq: number, turn: number, id: number) => {
      const asset = { id: String(id).padStart(36, '0'), prompt: 'scene', model: 'video', createdAt: seq,
        width: 1280, height: 720, seconds: 6, bytes: 1234, warnings: [] }
      return { type: 'tool/result', seq, data: { turn, meta: { kind: 'dsh-video', asset } } }
    }
    const event = result(190, 2, 1)
    const match = videoDefinition.match(event)!
    expect(match).toEqual({ id: 'turn:2', role: 'start' })
    expect(videoDefinition.match({ type: 'assistant/text', seq: 191, data: { turn: 2 } })).toBeNull()
    expect(videoDefinition.match(result(540, 3, 1))?.id).not.toBe(match.id)
    const context = { id: match.id, key: 'videos', matches: [] }
    const first = videoDefinition.start(context, { event, location: {} }, undefined)
    let state = first
    for (let i = 2; i <= 11; i++) {
      const next = result(190 + i * 10, 2, i)
      expect(videoDefinition.match(next)).toEqual(match)
      state = videoDefinition.update({ ...context, state }, { event: next, location: {} })
    }
    expect(first.assets).toHaveLength(1)
    expect(state.assets.map(asset => Number(asset.id))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
    expect(videoDefinition.update({ ...context, state }, { event: result(499, 2, 5), location: {} })).toBe(state)
    expect(videoDefinition.buildViewNode({ ...context, state })).toMatchObject({ anchorSeq: 190, data: state })
  })

  // Opt in with the manifest of a real job that exported to the workspace.
  it('keeps workspace attribution independent from storage, including old unassigned videos', () => {
    const ws = { workspaceId: 'a', sessionIds: ['chat'] }
    expect(videoInWorkspace({}, ws)).toBe(false)
    expect(videoInWorkspace({ workspaceId: 'a' }, undefined)).toBe(false)
    expect(videoInWorkspace({ workspaceId: 'a' }, ws)).toBe(true)
    expect(videoInWorkspace({ workspaceId: 'b', sessionId: 'chat' }, ws)).toBe(false)
    expect(videoInWorkspace({ sessionId: 'chat' }, ws)).toBe(true)
    expect(videoInWorkspace({ sessionId: 'other' }, ws)).toBe(false)
  })

  it('defaults video saving on independently of the image toggle and respects explicit paths', () => {
    expect(videoTarget({ saveToWorkspace: false }, 'id', 'root')?.path).toBe('dsh-image-gen/videos/video-id.mp4')
    expect(videoTarget({ workspaceFolder: '' }, 'id', 'root')?.path).toBe('videos/video-id.mp4')
    expect(videoTarget({ workspaceFolder: 'media/' }, 'id', 'root')?.path).toBe('media/videos/video-id.mp4')
    expect(videoTarget({ saveVideoToWorkspace: false }, 'id', 'root')).toBeUndefined()
    expect(videoTarget({ saveVideoToWorkspace: false }, 'id', 'root', 'a.mp4')?.path).toBe('a.mp4')
    expect(videoTarget({}, 'id')).toBeUndefined()
  })

  const manifest = process.env.DSH_VIDEO_TEST_RECORD
  it.runIf(manifest)('serves a workspace-only video, refuses replacements and falls back without overwriting', async () => {
    const home = await mkdtemp(join(tmpdir(), 'dsh-video-test-'))
    const original = JSON.parse(await readFile(manifest!, 'utf8')) as StoredVideo
    const bytes = await readFile(original.savedTo!)
    const id = randomUUID()
    async function* parts() { yield bytes.subarray(0, 512); yield bytes.subarray(512) }
    const saveFileStream = vi.fn(async ({ data }: { data: AsyncIterable<Buffer> }) => {
      const saved: Buffer[] = []
      for await (const chunk of data) saved.push(chunk)
      expect(Buffer.concat(saved).equals(bytes)).toBe(true)
      return original.ref
    })
    const ctx = { attachments: { saveFileStream, fileHostPath: () => original.savedTo } } as unknown as Context
    const server = createServer((req, res) => void serveVideo(ctx, req, res))
    vi.stubEnv('DSH_HOME', home)
    try {
      const signal = new AbortController().signal
      const target = { root: home, path: 'videos/test.mp4' }
      const { info, source } = await saveVideoBytes(ctx, parts(), signal, target)
      expect(source.savedTo).toBeTruthy()
      expect(saveFileStream).not.toHaveBeenCalled()
      const asset = { ...original.asset, ...info, id }
      await storeVideo({ asset, elapsed: 0, owner: 'test', ...source })
      expect((await readVideoForZip(ctx, id)).equals(bytes)).toBe(true)
      server.listen(0, '127.0.0.1')
      await once(server, 'listening')
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('Missing test port')
      const url = 'http://127.0.0.1:' + address.port + '/?id=' + id
      const partial = await fetch(url, { headers: { range: 'bytes=55-199' } })
      expect(partial.status).toBe(206)
      expect(Buffer.from(await partial.arrayBuffer())).toEqual(bytes.subarray(55, 200))
      const download = await fetch(url + '&download=1')
      expect(Buffer.from(await download.arrayBuffer()).equals(bytes)).toBe(true)
      await writeFile(source.savedTo!, Buffer.alloc(bytes.length))
      expect((await fetch(url)).status).toBe(404)
      await expect(readVideoForZip(ctx, id)).rejects.toThrow()
      const fallback = await saveVideoBytes(ctx, parts(), signal, target)
      expect(fallback.warning).toContain('DSH')
      expect(fallback.source.ref).toEqual(original.ref)
      expect(saveFileStream).toHaveBeenCalledOnce()
      expect((await readFile(source.savedTo!))[0]).toBe(0)
      expect(await readdir(join(home, 'image-gen', 'videos'))).toEqual([id + '.json'])
    } finally {
      server.close()
      vi.unstubAllEnvs()
      await rm(home, { recursive: true, force: true })
    }
  })

  it.runIf(manifest)('verifies a delivered DSH attachment against its export and chat identity', async () => {
    const { ref, asset, savedTo } = JSON.parse(await readFile(manifest!, 'utf8')) as StoredVideo
    const bytes = await readFile(savedTo!)
    expect('sha256:' + createHash('sha256').update(bytes).digest('hex')).toBe(ref?.attachmentId)
    expect(asset.bytes).toBe(bytes.length)
    expect(asset).toMatchObject(await videoInfo(savedTo!))
    const meta = { kind: 'dsh-video', asset }
    const match = videoDefinition.match({ type: 'tool/result', seq: 1, data: { meta } })
    expect(match).toEqual({ id: asset.id, role: 'start' })
    const content = [{ type: 'text', text: JSON.stringify({ asset }) }]
    const dispatch = { type: 'tool/ptc-dispatch', seq: 2, data: { name: 'video_result', content } }
    expect(videoDefinition.match(dispatch)).toEqual(match)
    expect(videoDefinition.match({ ...dispatch, data: { ...dispatch.data, rootCallId: 'r1' } })?.id).toBe('ptc:r1')
    expect(videoDefinition.match({ ...dispatch, data: { ...dispatch.data, isError: true } })).toBeNull()
  })
})
