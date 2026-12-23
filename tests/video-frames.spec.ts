import type { Context } from '@deepseek-ai/cordis'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { createServer, type ServerResponse } from 'node:http'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { frameProblem, supportsVideoFrames, supportsVideoReference, videoCapability } from '../src/video-capabilities.js'
import { lintStoryboard } from '../src/video-lint.js'
import { pendingWork, readPending } from '../src/video-pending.js'
import { durationRange } from '../src/video-plan.js'
import { checkVideoFrames, readVideoFrames } from '../src/video-reference.js'
import { prepareVideo } from '../src/video-tools.js'
import { listen } from './fixtures/listen.js'

const hooks = vi.hoisted(() => ({ delay: async (_ms: number) => {} }))
vi.mock('node:timers/promises', () => ({ setTimeout: (ms: number) => hooks.delay(ms) }))

function box(type: string, ...parts: Buffer[]): Buffer {
  const body = Buffer.concat(parts)
  const head = Buffer.alloc(8)
  head.writeUInt32BE(body.length + 8)
  head.write(type, 4, 'ascii')
  return Buffer.concat([head, body])
}

/** The smallest file the plugin's MP4 reader accepts: one video track with a size and a duration. */
function mp4(width: number, height: number, seconds: number): Buffer {
  const mvhd = Buffer.alloc(32)
  mvhd.writeUInt32BE(1000, 12)
  mvhd.writeUInt32BE(seconds * 1000, 16)
  const mdhd = Buffer.alloc(20)
  mdhd.writeUInt32BE(1000, 12)
  mdhd.writeUInt32BE(seconds * 1000, 16)
  const tkhd = Buffer.alloc(84)
  tkhd.writeUInt32BE(0x10000, 40)
  tkhd.writeUInt16BE(width, 76)
  tkhd.writeUInt16BE(height, 80)
  const hdlr = Buffer.alloc(12)
  hdlr.write('vide', 8, 'ascii')
  return Buffer.concat([
    box('ftyp', Buffer.from('isom\0\0\0\0')),
    box('moov', box('mvhd', mvhd), box('trak', box('tkhd', tkhd), box('mdia', box('mdhd', mdhd), box('hdlr', hdlr)))),
    box('mdat', Buffer.from('frames')),
  ])
}

const servers: Array<{ close(): void }> = []
async function serve(reply: (method: string, path: string, body: any, res: ServerResponse) => unknown) {
  const server = createServer((req, res) => {
    const parts: Buffer[] = []
    req.on('data', part => parts.push(part as Buffer))
    req.on('end', () => {
      const text = Buffer.concat(parts).toString()
      const value = reply(req.method!, req.url!, text ? JSON.parse(text) : undefined, res)
      if (res.writableEnded || res.headersSent) return
      res.writeHead(value === undefined ? 404 : 200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(value ?? { error: { message: 'not found' } }))
    })
  })
  servers.push(server)
  return listen(server)
}

function image(id: string, mediaType: ImageAttachmentRef['mediaType'] = 'image/png') {
  const data = Buffer.from('frame-' + id)
  return { ref: { attachmentId: id, bytes: data.length, width: 32, height: 48, mediaType }, data }
}

describe('video model capabilities', () => {
  it('declares frames, reference and duration per provider and model', () => {
    expect(videoCapability('seedream', 'doubao-seedance-2-0-260128')).toMatchObject({ frames: 'first-last', reference: false, duration: { min: 4, max: 15 } })
    expect(videoCapability('dashscope', 'wan2.7-i2v')).toMatchObject({ frames: 'first-last', duration: { min: 2, max: 15 } })
    expect(videoCapability('dashscope', 'wan2.7-t2v')).toMatchObject({ frames: 'none' })
    expect(videoCapability('kling', 'kling-4.0')).toMatchObject({ frames: 'first-last', imageTypes: ['image/jpeg', 'image/png'] })
    expect(videoCapability('google', 'gemini-omni-1.2-flash')).toMatchObject({ frames: 'none', reference: true })
    expect(videoCapability('seedream', 'doubao-seedance-9-9-260128')).toBeUndefined()
    expect(videoCapability('openai-compat', 'sora-2')).toBeUndefined()
    expect(videoCapability('comfyui', 'wan-t2v')).toBeUndefined()
    expect(videoCapability(undefined, '')).toBeUndefined()
  })

  it('keeps the old reference rule and adds the frame rule', () => {
    expect(supportsVideoReference('google', 'gemini-omni-1.2-flash')).toBe(true)
    expect(supportsVideoReference('seedream', 'doubao-seedance-2-0-260128')).toBe(false)
    expect(supportsVideoReference('openai-compat', 'sora-2')).toBe(false)
    expect(supportsVideoFrames('seedream', 'doubao-seedance-2-0-260128')).toBe(true)
    expect(supportsVideoFrames('dashscope', 'wan2.7-t2v')).toBe(false)
    expect(supportsVideoFrames('openai-compat', 'sora-2')).toBe(false)
  })

  it('refuses every unsupported frame combination', () => {
    const seedance = ['seedream', 'doubao-seedance-2-0-260128'] as const
    expect(frameProblem(...seedance, {})).toBeUndefined()
    expect(frameProblem(...seedance, { first: true })).toBeUndefined()
    expect(frameProblem(...seedance, { first: true, last: true })).toBeUndefined()
    expect(frameProblem(...seedance, { shotFrames: true, shotCount: 3 })).toBeUndefined()
    expect(frameProblem(...seedance, { last: true })).toMatch(/needs a first frame/)
    expect(frameProblem(...seedance, { first: true, last: true, shotCount: 2 })).toMatch(/single clip/)
    expect(frameProblem(...seedance, { reference: true })).toMatch(/reference images/)
    expect(frameProblem('google', 'gemini-omni-1.2-flash', { reference: true, first: true })).toMatch(/cannot be combined/)
    expect(frameProblem('google', 'gemini-omni-1.2-flash', { first: true })).toMatch(/does not support first or last frame/)
    expect(frameProblem('openai-compat', 'sora-2', { first: true })).toMatch(/does not support first or last frame/)
    expect(frameProblem(undefined, '', { shotFrames: true })).toMatch(/does not support first or last frame/)
  })
})

describe('storyboard lint', () => {
  const range = { min: 4, max: 15, step: 1, known: true }

  it('advises without ever blocking', () => {
    expect(lintStoryboard({ prompt: 'a cat', size: '9:16', seconds: '10' }, range)).toEqual([])
    expect(lintStoryboard({ prompt: '他说「今天下雨了，我们改天再去海边吧」', size: '9:16', seconds: '3' }, range))
      .toEqual([{ code: 'dialogue', spoken: 4, seconds: 3 }])
    expect(lintStoryboard({ prompt: 'a cat', size: '9:16', seconds: '15' }, range)).toEqual([{ code: 'limit', seconds: 15 }])
    expect(lintStoryboard({ prompt: 'a cat', size: '9:16' }, { min: 1, max: 99, step: 1, known: false })).toEqual([])
  })

  it('reports short shots, long dialogue, bare hard cuts and the model limit', () => {
    const input = {
      prompt: 'story', size: '9:16', shots: ['全景交代环境，镜头缓慢推近。', '短', '硬切到主角特写，他喊「快跑」', '收尾镜头'],
      shotSeconds: [5, 5, 5, 15],
    }
    expect(lintStoryboard(input, range)).toEqual([
      { shot: 1, code: 'short' },
      { shot: 2, code: 'cut' },
      { shot: 3, code: 'short' },
      { shot: 3, code: 'limit', seconds: 15 },
    ])
    const framed = { ...input, shotFrames: [null, null, image('a').ref, null] }
    expect(lintStoryboard(framed, range)).toEqual([
      { shot: 1, code: 'short' },
      { shot: 3, code: 'short' },
      { shot: 3, code: 'limit', seconds: 15 },
    ])
    const talk = { ...input, shots: ['他说「今天下雨了，我们改天再去海边吧」'], shotSeconds: [3, 5, 5, 15] }
    expect(lintStoryboard(talk, range)).toEqual([{ shot: 0, code: 'dialogue', spoken: 4, seconds: 3 }])
  })

  it('ignores unquoted narration when estimating spoken time', () => {
    expect(lintStoryboard({ prompt: '一个人说了很多很多话，足足讲了三十秒', size: '9:16', seconds: '5' }, range)).toEqual([])
  })
})

describe('video frames before any paid request', () => {
  let home: string
  const file = mp4(1280, 720, 5)
  const keys: Record<string, string> = {}
  const readImage = vi.fn(async (ref: ImageAttachmentRef) => {
    const found = image(ref.attachmentId, ref.mediaType)
    return { ref: found.ref, data: found.data }
  })
  const ctx = {
    credentials: { resolve: async (ref: unknown) => { const value = keys[JSON.stringify(ref)]; return value ? { value } : undefined } },
    attachments: {
      fileHostPath: () => undefined,
      imageLimits: { maxImageBytes: 1024 },
      readImage,
      saveFileStream: async () => ({ kind: 'file', attachmentId: 'sha256:test' }),
    },
  } as unknown as Context

  beforeEach(async () => {
    hooks.delay = async () => {}
    home = await mkdtemp(join(tmpdir(), 'dsh-video-frames-'))
    vi.stubEnv('DSH_HOME', home)
    readImage.mockClear()
    for (const name of Object.keys(keys)) delete keys[name]
  })
  afterEach(async () => {
    for (const server of servers.splice(0)) { server.close(); (server as { closeAllConnections?: () => void }).closeAllConnections?.() }
    vi.unstubAllEnvs()
    await rm(home, { recursive: true, force: true })
  })

  async function credential(name: string, value: string) {
    const { credentialRef } = await import('@deepseek-ai/dsh-credentials')
    keys[JSON.stringify(credentialRef(name))] = value
  }

  it('rejects every unsupported combination before anything is sent', () => {
    const seedance = ['seedream', 'doubao-seedance-2-0-260128'] as const
    const first = image('a').ref
    const last = image('b').ref
    const frame = (input: Parameters<typeof checkVideoFrames>[0]) => () => checkVideoFrames(input, ...seedance)
    expect(frame({ firstFrame: first, lastFrame: last })).not.toThrow()
    expect(frame({ shotFrames: [first, null], shots: ['a', 'b'] })).not.toThrow()
    expect(frame({ lastFrame: last })).toThrow(/needs a first frame/)
    expect(frame({ firstFrame: first, lastFrame: last, shots: ['a', 'b'] })).toThrow(/single clip/)
    expect(frame({ reference: first, firstFrame: first })).toThrow(/reference images/)
    expect(() => checkVideoFrames({ reference: first, firstFrame: first }, 'google', 'gemini-omni-1.2-flash')).toThrow(/cannot be combined/)
    expect(frame({ shotFrames: [first], shots: ['a', 'b'] })).toThrow(/exactly one first frame slot/)
    expect(() => checkVideoFrames({ firstFrame: first }, 'kling', 'kling-4.0')).not.toThrow()
    expect(() => checkVideoFrames({ firstFrame: image('w', 'image/webp').ref }, 'kling', 'kling-4.0')).toThrow(/Invalid video first frame image/)
    expect(() => checkVideoFrames({ firstFrame: first }, 'google', 'gemini-omni-1.2-flash')).toThrow(/does not support first or last frame/)
    expect(() => checkVideoFrames({ firstFrame: { attachmentId: 'a', mediaType: 'image/png', bytes: 1, width: 1, height: 1 } }, ...seedance)).not.toThrow()
  })

  it('reads every image once, before the first request', async () => {
    const a = image('a').ref
    const b = image('b').ref
    const frames = await readVideoFrames(ctx, { firstFrame: a, shotFrames: [a, null, b], shots: ['x', 'y', 'z'] }, 'seedream', 'doubao-seedance-2-0-260128')
    expect(readImage).toHaveBeenCalledTimes(2)
    expect(frames.shotFrames).toHaveLength(3)
    expect(frames.shotFrames[0]).toEqual(frames.firstFrame)
    expect(frames.shotFrames[1]).toBeUndefined()
    expect(frames.shotFrames[2]).toMatchObject({ mediaType: 'image/png' })
    await expect(readVideoFrames(ctx, { firstFrame: { ...a, bytes: a.bytes + 1 } }, 'seedream', 'doubao-seedance-2-0-260128')).rejects.toThrow(/image changed/)
  })

  it('never opens a connection when the channel cannot take frames', async () => {
    let requests = 0
    const google = await serve(() => { requests++; return { id: 'v1', status: 'in_progress' } })
    await credential('GEMINI_API_KEY', 'test-google-key-123')
    const config = { googleEndpoint: google, googleVideoModel: 'gemini-omni-1.2-flash', saveVideoToWorkspace: false }
    await expect(prepareVideo(ctx, config, 'session', { prompt: 'a cat', size: '9:16', firstFrame: image('a').ref }))
      .rejects.toThrow(/does not support first or last frame/)
    expect(requests).toBe(0)
    expect(readImage).not.toHaveBeenCalled()
  })

  it('still loads recovery records written before frame fields', async () => {
    const dir = join(home, 'image-gen', 'video-pending')
    await mkdir(dir, { recursive: true })
    const clip = randomUUID()
    const film = randomUUID()
    await writeFile(join(dir, clip + '.json'), JSON.stringify({ kind: 'clip', id: clip, owner: 'session', provider: 'seedream',
      model: 'doubao-seedance-2-0-260128', endpoint: 'https://ark.example/api/v3', prompt: 'a cat', createdAt: Date.now(), remoteId: 'cgt-1' }))
    await writeFile(join(dir, film + '.json'), JSON.stringify({ kind: 'film', id: film, owner: 'session', provider: 'seedream',
      model: 'doubao-seedance-2-0-260128', endpoint: 'https://ark.example/api/v3', prompt: 'A story', createdAt: Date.now(),
      shots: ['one', 'two'], done: { 0: clip, 1: randomUUID() } }))
    expect(await readPending(clip)).toMatchObject({ remoteId: 'cgt-1' })
    expect(await pendingWork('session', clip)).toMatchObject({ clips: [{ remoteId: 'cgt-1' }] })
    expect(await pendingWork('session', film)).toMatchObject({ film: { shots: ['one', 'two'] } })
    expect(await pendingWork('other', clip)).toBeUndefined()
  })

  it('sends each shot its own first frame and falls back to the shared one', async () => {
    await credential('ARK_API_KEY', 'ark-key-0123456789')
    const cdn = await serve((_method, _path, _body, res) => { res.writeHead(200, { 'content-type': 'video/mp4' }); res.end(file); return undefined })
    const posts: any[] = []
    const ark = await serve((method, path, body) => {
      if (method === 'POST') { posts.push(body); return { id: 'cgt-' + posts.length } }
      return { id: path.split('/').at(-1), status: 'succeeded', content: { video_url: cdn + '/out.mp4' } }
    })
    const config = { seedreamBaseURL: ark + '/api/v3', seedreamVideoModel: 'doubao-seedance-2-0-260128', saveVideoToWorkspace: false }
    const { task, run } = await prepareVideo(ctx, config, 'session', {
      prompt: 'A story', size: '16:9', shots: ['first shot', 'second shot'], shotSeconds: [4, 4],
      firstFrame: image('shared').ref, shotFrames: [image('own').ref, null],
    })
    expect(readImage).toHaveBeenCalledTimes(2)
    await run(() => {}).done
    const byShot = Object.fromEntries(posts.map(body => [String(body.content[0].text).trim().split('\n').at(-1), body]))
    expect(Object.keys(byShot).sort()).toEqual(['first shot', 'second shot'])
    expect(byShot['first shot']!.content).toEqual([
      { type: 'text', text: 'A story\nfirst shot' },
      { type: 'image_url', image_url: { url: 'data:image/png;base64,' + image('own').data.toString('base64') }, role: 'first_frame' },
    ])
    expect(byShot['second shot']!.content).toEqual([
      { type: 'text', text: 'A story\nsecond shot' },
      { type: 'image_url', image_url: { url: 'data:image/png;base64,' + image('shared').data.toString('base64') }, role: 'first_frame' },
    ])
    expect(posts.every(body => body.duration === 4 && body.ratio === '16:9')).toBe(true)
    expect(task.clips?.map(clip => clip.shotIndex)).toEqual([1, 2])
  }, 20_000)
})

describe('video duration ranges stay compatible', () => {
  it('keeps known ranges and treats an unknown model as unknown', () => {
    expect(durationRange('seedream', 'doubao-seedance-2-0-260128')).toEqual({ min: 4, max: 15, step: 1, known: true })
    expect(durationRange('dashscope', 'wan2.7-i2v')).toEqual({ min: 2, max: 15, step: 1, known: true })
    expect(durationRange('openai-compat', 'sora-2')).toEqual({ min: 1, max: 99, step: 1, known: false })
    expect(durationRange(undefined, '')).toEqual({ min: 1, max: 99, step: 1, known: false })
  })
})
