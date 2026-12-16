import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { withOpenAICompatChannel } from '../src/config.js'
import { openAICompatKeyRef, resolveOpenAICompatChannel } from '../src/shared.js'
import { parameterWarnings, videoInfo } from '../src/video-mp4.js'
import { checkVideoPath, exportVideo, readVideo, videoRange, type StoredVideo } from '../src/video-store.js'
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

  // Opt in with the manifest of a real job that exported to the workspace.
  const manifest = process.env.DSH_VIDEO_TEST_RECORD
  it.runIf(manifest)('verifies a delivered DSH attachment against its export and chat identity', async () => {
    const { ref, asset, savedTo } = JSON.parse(await readFile(manifest!, 'utf8')) as StoredVideo
    const bytes = await readFile(savedTo!)
    expect('sha256:' + createHash('sha256').update(bytes).digest('hex')).toBe(ref.attachmentId)
    expect(asset.bytes).toBe(bytes.length)
    expect(asset).toMatchObject(await videoInfo(savedTo!))
    const meta = { kind: 'dsh-video', asset }
    const match = videoDefinition.match({ type: 'tool/result', seq: 1, data: { meta } })
    expect(match).toEqual({ id: asset.id, role: 'start' })
    const content = [{ type: 'text', text: JSON.stringify({ asset }) }]
    expect(videoDefinition.match({ type: 'tool/ptc-dispatch', seq: 2, data: { name: 'video_result', content } })).toEqual(match)
  })
})
