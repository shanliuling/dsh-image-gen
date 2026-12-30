import type { Context } from '@deepseek-ai/cordis'
import { createServer, type ServerResponse } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { prepareVideo, registerVideoTools, snapshot, VIDEO_DOWNLOAD, type VideoTask } from '../src/video-tools.js'
import { videoDefinition } from '../src/client/video-view.js'
import { readVideo } from '../src/video-store.js'
import { listen } from './fixtures/listen.js'

// The poll loop waits five seconds or more between requests.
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
async function serve(reply: (method: string, path: string, headers: Record<string, unknown>, res: ServerResponse) => unknown) {
  const server = createServer((req, res) => {
    req.resume()
    req.on('end', () => {
      const value = reply(req.method!, req.url!, req.headers, res)
      if (res.writableEnded || res.headersSent) return
      res.writeHead(value === undefined ? 404 : 200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(value ?? { error: { message: 'not found' } }))
    })
  })
  servers.push(server)
  return listen(server)
}

describe('video generation from a configured source', () => {
  let home: string
  const file = mp4(1280, 720, 5)
  const sendFile = (res: ServerResponse) => { res.writeHead(200, { 'content-type': 'video/mp4' }); res.end(file) }
  const saved: Buffer[] = []
  const keys: Record<string, string> = {}
  const ctx = {
    credentials: { resolve: async (ref: unknown) => { const value = keys[JSON.stringify(ref)]; return value ? { value } : undefined } },
    attachments: {
      fileHostPath: () => undefined,
      saveFileStream: async ({ data }: { data: AsyncIterable<Buffer> }) => {
        const parts: Buffer[] = []
        for await (const part of data) parts.push(part)
        saved.push(Buffer.concat(parts))
        return { kind: 'file', attachmentId: 'sha256:test' }
      },
    },
  } as unknown as Context

  beforeEach(async () => {
    hooks.delay = async () => {}
    home = await mkdtemp(join(tmpdir(), 'dsh-video-generate-'))
    vi.stubEnv('DSH_HOME', home)
    saved.length = 0
    for (const name of Object.keys(keys)) delete keys[name]
  })
  afterEach(async () => {
    Object.assign(VIDEO_DOWNLOAD, { idleMs: 60_000, timeoutMs: 600_000, attempts: 3 })
    for (const server of servers.splice(0)) { server.close(); (server as { closeAllConnections?: () => void }).closeAllConnections?.() }
    vi.unstubAllEnvs()
    await rm(home, { recursive: true, force: true })
  })

  async function credential(name: string, value: string) {
    const { credentialRef } = await import('@deepseek-ai/dsh-credentials')
    keys[JSON.stringify(credentialRef(name))] = value
  }

  it('resolves an image for Omni, sends it with the prompt and persists only the reference', async () => {
    // Unlike a provider with a remote job id, Omni's local poll must yield for the HTTP body.
    hooks.delay = () => new Promise(resolve => setTimeout(resolve, 5))
    await credential('GEMINI_API_KEY', 'test-google-key-123')
    const reference = { attachmentId: 'sha256:frame', bytes: 5, width: 32, height: 48, mediaType: 'image/jpeg' as const }
    const readImage = vi.fn().mockResolvedValue({ ref: reference, data: Buffer.from('frame') })
    const host = { ...ctx, attachments: { ...ctx.attachments, readImage, imageLimits: { maxImageBytes: 1024 } } } as unknown as Context
    const calls: unknown[] = []
    const server = createServer(async (req, res) => {
      let text = ''
      for await (const chunk of req) text += chunk
      calls.push(JSON.parse(text))
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ status: 'completed', steps: [{ type: 'model_output',
        content: [{ type: 'video', mime_type: 'video/mp4', data: file.toString('base64') }] }] }))
    })
    servers.push(server)
    const config = { googleEndpoint: await listen(server), googleVideoModel: 'gemini-omni-1.2-flash', saveVideoToWorkspace: false }
    const { task, run } = await prepareVideo(host, config, 'session', { prompt: 'a dancer', reference, provider: 'google' })
    expect(calls).toHaveLength(0)
    expect(await run(() => {}).done).toMatchObject({ status: 'completed' })
    expect(readImage).toHaveBeenCalledTimes(1)
    expect(calls).toMatchObject([{ input: [{ type: 'text', text: 'a dancer' }, { type: 'image', mime_type: 'image/jpeg', data: 'ZnJhbWU=' }] }])
    const record = await readVideo(task.id)
    expect(record?.reference).toEqual(reference)
    expect(JSON.stringify(record)).not.toContain('ZnJhbWU=')
  })

  it('delivers a Seedance video with the image row credentials and reports parameter differences', async () => {
    await credential('ARK_API_KEY', 'ark-key-0123456789')
    const cdn = await serve((_method, _path, headers, res) => { expect(headers.authorization).toBeUndefined(); sendFile(res) })
    let polls = 0
    const ark = await serve((method, _path, headers) => {
      expect(headers.authorization).toBe('Bearer ark-key-0123456789')
      if (method === 'POST') return { id: 'cgt-1' }
      return ++polls < 3 ? { status: polls === 1 ? 'queued' : 'running' } : { status: 'succeeded', content: { video_url: cdn + '/v.mp4' } }
    })
    const config = { seedreamBaseURL: ark + '/api/v3', seedreamVideoModel: 'doubao-seedance-2-0-260128', saveVideoToWorkspace: false }
    const { task, run } = await prepareVideo(ctx, config, 'session', { prompt: 'a cat', size: '9:16', seconds: '8' })
    const progress: string[] = []
    expect(await run(line => progress.push(line)).done).toMatchObject({ status: 'completed' })
    expect(polls).toBe(3)
    expect(progress).toEqual(['queued', 'queued', 'processing', 'Downloading MP4'])
    expect(task).toMatchObject({ status: 'completed', model: 'doubao-seedance-2-0-260128', progress: 100 })
    expect(task.asset).toMatchObject({ width: 1280, height: 720, seconds: 5, bytes: file.length, prompt: 'a cat' })
    expect(task.warnings).toEqual(['Requested 8s, received 5s.', 'Requested 9:16, received 1280x720.'])
    expect(saved).toHaveLength(1)
    expect(saved[0]!.equals(file)).toBe(true)
    expect(await readVideo(task.id)).toMatchObject({ owner: 'session',
      asset: { provider: 'seedream', size: '9:16', requestedSeconds: '8', seconds: 5 } })
  })

  it('delivers from a relay that answers succeeded with a link instead of /content', async () => {
    const cdn = await serve((_method, _path, _headers, res) => sendFile(res))
    const relay = await serve((method, path) => path.endsWith('/content') ? undefined
      : { id: 'task_1', status: method === 'POST' ? 'processing' : 'succeeded', progress: method === 'POST' ? 0 : 100, url: cdn + '/v.mp4' })
    await credential('DSH_IMAGE_GEN_OPENAI_COMPAT_KEY', 'relay-key-0123456789')
    const config = { openaiCompatBaseURL: relay + '/v1', openaiCompatVideoModel: 'sora-2', saveVideoToWorkspace: false }
    const { task, run } = await prepareVideo(ctx, config, 'session', { prompt: 'a cat' })
    expect(await run(() => {}).done).toMatchObject({ status: 'completed' })
    expect(task.asset).toMatchObject({ width: 1280, height: 720, model: 'sora-2' })
    expect(task.warnings).toEqual([])
  })

  it('refuses a strict-download CDN provider behind a proxy before any paid request', async () => {
    await credential('ARK_API_KEY', 'ark-key-0123456789')
    let requests = 0
    const ark = await serve(() => { requests++; return { id: 'cgt-1' } })
    const config = { seedreamBaseURL: ark + '/api/v3', seedreamVideoModel: 'doubao-seedance-2-0-260128', saveVideoToWorkspace: false,
      strictImageDownloads: true, providerProxies: { seedream: { mode: 'proxy' as const, url: 'http://127.0.0.1:9' } } }
    await expect(prepareVideo(ctx, config, 'session', { prompt: 'a cat' })).rejects.toThrow(/Strict downloads cannot fetch Seedance results through a provider proxy/)
    expect(requests).toBe(0)
  })

  it('resubmits only when the relay could not be reached', async () => {
    await credential('DSH_IMAGE_GEN_OPENAI_COMPAT_KEY', 'relay-key-0123456789')
    let posts = 0
    const handler = (method: string, path: string, _headers: unknown, res: ServerResponse) => {
      if (method === 'POST') { posts++; return { id: 'task_1', status: 'queued' } }
      if (path.endsWith('/content')) return sendFile(res)
      return { id: 'task_1', status: 'completed' }
    }
    // Reserve a port, release it so the first attempt is refused, then serve on it before the retry.
    const base = await serve(() => undefined)
    servers.pop()!.close()
    await new Promise(resolve => setTimeout(resolve, 50))
    const port = Number(new URL(base).port)
    hooks.delay = async () => {
      if (servers.length) return
      const server = createServer((req, res) => {
        req.resume()
        req.on('end', () => {
          const value = handler(req.method!, req.url!, req.headers, res)
          if (!res.writableEnded) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)) }
        })
      })
      servers.push(server)
      await new Promise<void>(resolve => server.listen(port, '127.0.0.1', resolve))
    }
    const config = { openaiCompatBaseURL: base + '/v1', openaiCompatVideoModel: 'sora-2', saveVideoToWorkspace: false }
    const { task, run } = await prepareVideo(ctx, config, 'session', { prompt: 'a cat' })
    const progress: string[] = []
    expect(await run(line => progress.push(line)).done).toMatchObject({ status: 'completed' })
    expect(progress[0]).toBe('Connection failed, retrying (2/3)')
    expect(posts).toBe(1)
    expect(task.status).toBe('completed')
  })

  it('does not resubmit after the relay answered', async () => {
    await credential('DSH_IMAGE_GEN_OPENAI_COMPAT_KEY', 'relay-key-0123456789')
    let posts = 0
    const relay = await serve((method, _path, _headers, res) => {
      posts++
      res.writeHead(502, { 'content-type': 'application/json' })
      res.end('{"error":{"message":"bad gateway"}}')
      return method
    })
    const config = { openaiCompatBaseURL: relay + '/v1', openaiCompatVideoModel: 'sora-2', saveVideoToWorkspace: false }
    const { task, run } = await prepareVideo(ctx, config, 'session', { prompt: 'a cat' })
    expect(await run(() => {}).done).toMatchObject({ status: 'failed' })
    expect(posts).toBe(1)
    expect(task.error).toBe('Submit video HTTP 502: bad gateway')
  })

  it('downloads a finished video again after a stall instead of generating it again', async () => {
    await credential('DSH_IMAGE_GEN_OPENAI_COMPAT_KEY', 'relay-key-0123456789')
    VIDEO_DOWNLOAD.idleMs = 300
    let posts = 0, downloads = 0
    const relay = await serve((method, path, _headers, res) => {
      if (method === 'POST') { posts++; return { id: 'task_1', status: 'queued' } }
      if (!path.endsWith('/content')) return { id: 'task_1', status: 'completed' }
      if (++downloads > 1) return sendFile(res)
      res.writeHead(200, { 'content-type': 'video/mp4' })
      res.write(file.subarray(0, 20))
      return 'stalled'
    })
    const config = { openaiCompatBaseURL: relay + '/v1', openaiCompatVideoModel: 'sora-2', saveVideoToWorkspace: false }
    const { task, run } = await prepareVideo(ctx, config, 'session', { prompt: 'a cat' })
    const progress: string[] = []
    expect(await run(line => progress.push(line)).done).toMatchObject({ status: 'completed' })
    expect([posts, downloads]).toEqual([1, 2])
    expect(progress).toContain('Download stalled, retrying (2/3)')
    expect(saved).toHaveLength(1)
    expect(saved[0]!.equals(file)).toBe(true)
    expect(task.asset).toMatchObject({ bytes: file.length })
  })

  it('reports a download that keeps stalling as a failure, not a generation timeout', async () => {
    await credential('DSH_IMAGE_GEN_OPENAI_COMPAT_KEY', 'relay-key-0123456789')
    Object.assign(VIDEO_DOWNLOAD, { idleMs: 200, attempts: 2 })
    let downloads = 0
    const relay = await serve((method, path, _headers, res) => {
      if (method === 'POST') return { id: 'task_1', status: 'queued' }
      if (!path.endsWith('/content')) return { id: 'task_1', status: 'completed' }
      downloads++
      res.writeHead(200, { 'content-type': 'video/mp4' })
      res.write(file.subarray(0, 20))
      return 'stalled'
    })
    const config = { openaiCompatBaseURL: relay + '/v1', openaiCompatVideoModel: 'sora-2', saveVideoToWorkspace: false }
    const { task, run } = await prepareVideo(ctx, config, 'session', { prompt: 'a cat' })
    expect(await run(() => {}).done).toMatchObject({ status: 'failed' })
    expect(downloads).toBe(2)
    expect(task).toMatchObject({ status: 'failed', error: 'Video download stalled with no data for 0.2s in 2 attempts. The video was generated upstream.' })
    expect(saved).toHaveLength(0)
  })

  it('reports downloaded bytes only while downloading', () => {
    const task = { id: 't', model: 'm', createdAt: Date.now(), status: 'downloading', downloadedBytes: 5_000_000, warnings: [] } as unknown as VideoTask
    expect(snapshot(task).downloaded_bytes).toBe(5_000_000)
    expect('downloaded_bytes' in snapshot({ ...task, status: 'completed' })).toBe(false)
  })

  it('validates a chat reference against the host before scheduling the video tool', async () => {
    await credential('GEMINI_API_KEY', 'google-test-key-123')
    const tools: ToolDefinition[] = []
    const start = vi.fn(() => 'job-test')
    const ref = { attachmentId: 'sha256:frame', bytes: 5, width: 32, height: 48, mediaType: 'image/jpeg' }
    const readImage = vi.fn(async () => ({ ref, data: Buffer.from('frame') }))
    const host = { ...ctx, effect() {}, get: (name: string) => name === 'jobs' ? { start } : undefined,
      attachments: { ...ctx.attachments, readImage, imageLimits: { maxImageBytes: 1024 } },
      tools: { register: (t: ToolDefinition) => tools.push(t) } } as unknown as Context
    registerVideoTools(host, () => ({ googleVideoModel: 'gemini-omni-1.2-flash' }))
    const tool = tools.find(t => t.name === 'generate_video')!
    const exec = { agent: { id: 'session', session: { header: { id: 's-test', cwd: home },
      deriveMessages: () => [{ content: [{ type: 'image', attachment: ref }] }] } },
      callId: 'c', rootCallId: 'c', signal: new AbortController().signal } as never
    const args = { provider: 'google', prompt: 'move', reference: ref }
    await expect(tool.execute({ ...args, first_frame: ref }, exec)).rejects.toThrow(/cannot be combined/)
    await expect(tool.execute({ ...args, reference: { path: 'camera.jpg' } }, exec)).rejects.toThrow(/Invalid video reference/)
    expect(start).not.toHaveBeenCalled()
    for (const reference of [{ attachmentId: 'other' }, { ...ref, width: 80 }, { ...ref, attachmentId: 'another-chat' }]) {
      await expect(tool.execute({ ...args, reference }, exec)).rejects.toThrow(/select the picture/)
    }
    expect(start).not.toHaveBeenCalled()
    for (const reference of [ref, { attachmentId: ref.attachmentId }, { attachmentId: ref.attachmentId, width: ref.width, height: ref.height }]) {
      await expect(tool.execute({ ...args, reference }, exec)).resolves.toMatchObject({ job_id: 'job-test' })
    }
    expect(readImage).toHaveBeenCalledTimes(3)
    expect(start).toHaveBeenCalledTimes(3)
  })

  it('selects distinct frames from this session in order and rejects a missing choice before starting a job', async () => {
    await credential('DASHSCOPE_API_KEY', 'wan-test-key-123')
    const tools: ToolDefinition[] = []
    const start = vi.fn(() => 'job-test')
    const frames = ['a', 'b', 'c'].map(id => ({ attachmentId: 'sha256:' + id, bytes: 5, width: 32, height: 48, mediaType: 'image/jpeg' }))
    const readImage = vi.fn(async (ref: typeof frames[number]) => ({ ref, data: Buffer.from('frame') }))
    const host = { ...ctx, effect() {}, get: (name: string) => name === 'jobs' ? { start } : undefined,
      attachments: { ...ctx.attachments, readImage, imageLimits: { maxImageBytes: 1024 } },
      tools: { register: (t: ToolDefinition) => tools.push(t) } } as unknown as Context
    registerVideoTools(host, () => ({ dashscopeVideoModel: 'wan3.0-video' }))
    const tool = tools.find(t => t.name === 'generate_video')!
    const messages = [frames[0], frames[0], frames[1], frames[2]].map(attachment => ({
      content: [{ type: 'tool_result', content: [{ type: 'image', attachment }] }],
    }))
    const exec = { agent: { id: 'session', session: { header: { id: 's-test', cwd: home }, deriveMessages: () => messages } },
      callId: 'c', rootCallId: 'c', signal: new AbortController().signal } as never
    const args = { provider: 'dashscope', seconds: '2', prompt: 'blink', first_frame_index: 1 }
    await expect(tool.execute({ ...args, first_frame_index: 4 }, exec)).rejects.toThrow(/image/i)
    await expect(tool.execute({ ...args, first_frame_index: 0 }, exec)).rejects.toThrow(/image/i)
    await expect(tool.execute({ ...args, first_frame: frames[2] }, exec)).rejects.toThrow(/first_frame/)
    const { first_frame_index: _, ...clip } = args
    await expect(tool.execute({ ...clip, first_frame: { attachmentId: 'sha256:other-session' } }, exec)).rejects.toThrow(/image/i)
    expect(start).not.toHaveBeenCalled()
    await tool.execute(args, exec)
    await tool.execute({ ...args, first_frame_index: 2 }, exec)
    await tool.execute({ ...args, first_frame_index: -1 }, exec)
    await tool.execute({ ...clip, first_frame: { attachmentId: frames[0]!.attachmentId } }, exec)
    expect(readImage.mock.calls.map(([ref]) => ref.attachmentId)).toEqual(['sha256:a', 'sha256:b', 'sha256:c', 'sha256:a'])
    expect(start).toHaveBeenCalledTimes(4)
    await tool.execute({ ...args, last_frame: { attachmentId: 'sha256:b', width: 32 } }, exec)
    expect(readImage.mock.calls.at(-1)?.[0].attachmentId).toBe('sha256:b')
    messages.push({ content: [{ type: 'tool_result', content: [{ type: 'image', attachment: { ...frames[0]!, bytes: 99 } }] }] })
    await expect(tool.execute(args, exec)).rejects.toThrow(/ambiguous/)
    expect(start).toHaveBeenCalledTimes(5)
  })

  function chat(relay: string) {
    const tools: ToolDefinition[] = []
    const waits: string[] = []
    const done = new Map<string, Promise<unknown>>()
    const jobs = {
      start(spec: { run(job: { updateProgress(): void }): { done: Promise<unknown> } }) {
        const id = 'job-' + done.size
        done.set(id, spec.run({ updateProgress() {} }).done)
        return id
      },
      async wait(id: string, _ms: number, caller: string) { waits.push(id + ':' + caller); return done.get(id) },
    }
    const toolCtx = { ...ctx, effect() {}, get: (name: string) => name === 'jobs' ? jobs : undefined, tools: { register: (tool: ToolDefinition) => { tools.push(tool) } } } as unknown as Context
    registerVideoTools(toolCtx, () => ({ openaiCompatBaseURL: relay + '/v1', openaiCompatVideoModel: 'sora-2' }))
    const tool = (name: string) => tools.find(item => item.name === name)!
    const exec = { agent: { id: 'session', session: { header: { id: 's-test', cwd: home } } }, callId: 'c', rootCallId: 'c', signal: new AbortController().signal } as never
    return { tool, exec, waits, done, tools }
  }

  const list = process.env.DSH_FILM_TEST_LIST
  it.runIf(list)('delivers a whole film in two tool calls and one job, without per-shot notifications or polling', async () => {
    const files = (await readFile(list!, 'utf8')).trim().split(/\r?\n/).map(line => /^file '(.+)'$/.exec(line)![1]!)
    const sources = await Promise.all(files.map(file => readFile(file)))
    await credential('DSH_IMAGE_GEN_OPENAI_COMPAT_KEY', 'relay-key-0123456789')
    hooks.delay = ms => ms >= 600_000 ? new Promise(() => {}) : Promise.resolve()
    let submitted = 0
    const relay = await serve((method, path, _headers, res) => {
      if (method === 'POST') return { id: 'task_' + submitted++, status: 'queued' }
      const id = /videos\/([^/]+)/.exec(path)![1]!
      if (!path.endsWith('/content')) return { id, status: 'completed' }
      res.writeHead(200, { 'content-type': 'video/mp4' })
      res.end(sources[Number(id.slice(5))])
    })
    const { tool, exec, waits, done } = chat(relay)
    const shots = files.map((_, i) => 'scene ' + i)
    const start = await tool('generate_video').execute({ prompt: 'A story', shots, path: 'film/story.mp4' }, exec) as { task_id: string }
    const result = tool('video_result')
    const args = { task_ids: [start.task_id] }
    const delivery = await result.execute(args, exec) as { videos: Array<{ status: string; error?: string; warnings: string[]; asset: { id: string }; clips: Array<{ prompt: string }> }> }
    expect(waits).toEqual(['job-0:session'])
    expect(done.size).toBe(1)
    expect(submitted).toBe(shots.length)
    const film = delivery.videos[0]!
    expect(film.status, film.error).toBe('completed')
    expect(film.clips.map(clip => clip.prompt.split('\n').at(-1))).toEqual(shots)
    const meta = result.output.presentationMeta!({}, delivery as never)
    expect(meta).toMatchObject({ kind: 'dsh-video-film', film: { id: start.task_id },
      clips: shots.map((_, index) => ({ filmId: start.task_id, shotIndex: index + 1 })) })
    const content = result.output.render({}, delivery as never)
    expect(JSON.stringify(content)).not.toContain('scene 0')
    const dispatch = { type: 'tool/ptc-dispatch', seq: 2, data: { name: 'video_result', content, meta } }
    expect(videoDefinition.match(dispatch)?.id).toBe('film:' + start.task_id)
    const event = { type: 'tool/result', seq: 1, data: { meta } }
    expect(videoDefinition.match(event)?.id).toBe('film:' + start.task_id)
    expect((await readVideo(start.task_id))?.clipIds).toHaveLength(shots.length)
    const again = await result.execute(args, exec)
    expect(again).toEqual(delivery)
    const restart = chat(relay)
    expect(await restart.tool('video_result').execute(args, restart.exec)).toMatchObject({ videos: [{ asset: film.asset, clips: film.clips }] })
    expect(submitted).toBe(shots.length)
  }, 60_000)

  it('waits by default, keeps explicit progress checks and never advises billing another attempt on failure', async () => {
    await credential('DSH_IMAGE_GEN_OPENAI_COMPAT_KEY', 'relay-key-0123456789')
    hooks.delay = ms => ms >= 600_000 ? new Promise(() => {}) : Promise.resolve()
    const relay = await serve(method => method === 'POST' ? { id: 'task_1', status: 'queued' }
      : { id: 'task_1', status: 'failed', error: { message: 'server busy' } })
    const { tool, exec, waits } = chat(relay)
    const start = await tool('generate_video').execute({ prompt: 'Cat' }, exec) as { task_id: string }
    const args = { task_ids: [start.task_id] }
    const result = tool('video_result')
    await result.execute({ ...args, wait_seconds: 0 }, exec)
    expect(waits).toEqual([])
    const delivery = await result.execute(args, exec) as { message: string }
    expect(waits).toEqual(['job-0:session'])
    expect(delivery.message).not.toContain('resubmit only those clips')
  })

  it('reports quota exhaustion before slow siblings finish and keeps their clips without resubmitting', async () => {
    await credential('DSH_IMAGE_GEN_OPENAI_COMPAT_KEY', 'test')
    hooks.delay = ms => ms >= 600_000 ? new Promise(() => {}) : Promise.resolve()
    let submits = 0
    const stalled: ServerResponse[] = []
    const relay = await serve((method, path, _headers, res) => {
      if (method === 'POST') return { id: 'task_' + ++submits, status: 'queued' }
      if (path.endsWith('/content')) return sendFile(res)
      if (path.endsWith('/task_2')) return { status: 'failed', error: { message: '近 7 天的视频额度已用完' } }
      res.writeHead(200, { 'content-type': 'application/json' })
      stalled.push(res)
    })
    const { tool, exec, done } = chat(relay)
    const start = await tool('generate_video').execute({ prompt: 'Story', shots: ['a', 'b', 'c', 'd'] }, exec) as { task_id: string }
    expect(tool('generate_video').output.presentationMeta!({}, start as never)).toMatchObject({ jobId: 'job-0' })
    expect(JSON.stringify(tool('generate_video').output.render({}, start as never))).not.toContain('job-0')
    const result = tool('video_result')
    const args = { task_ids: [start.task_id] }
    const early = await result.execute(args, exec)
    expect(early).toMatchObject({ videos: [{ status: 'failed', error: expect.stringContaining('额度已用完'), finished_shots: 0 }] })
    expect(submits).toBe(3)
    expect(stalled).toHaveLength(2)
    for (const res of stalled) res.end(JSON.stringify({ status: 'completed' }))
    await Promise.all(done.values())
    expect(await result.execute(args, exec)).toMatchObject({ videos: [{ status: 'failed', finished_shots: 2 }] })
    expect(submits).toBe(3)
  }, 4500)

  it('rejects incomplete shot plans before billing and stops scheduling after a failure', async () => {
    await credential('DSH_IMAGE_GEN_OPENAI_COMPAT_KEY', 'relay-key-0123456789')
    hooks.delay = ms => ms >= 600_000 ? new Promise(() => {}) : Promise.resolve()
    let submits = 0
    const relay = await serve((method, path, _headers, res) => {
      if (method === 'POST') return { id: 'task_' + ++submits, status: 'queued' }
      if (path.endsWith('/content')) return sendFile(res)
      const id = /videos\/([^/]+)/.exec(path)![1]!
      return id === 'task_1' ? { id, status: 'failed', error: { message: 'quota exhausted' } } : { id, status: 'completed' }
    })
    const { tool, exec, done } = chat(relay)
    const submit = (shots: string[]) => tool('generate_video').execute({ prompt: 'Story', shots }, exec) as Promise<{ task_id: string }>
    for (const invalid of [[], ['only'], ['first', ' '], Array(33).fill('x')]) {
      await expect(submit(invalid)).rejects.toThrow(/shots/)
    }
    expect(done.size).toBe(0)
    const start = await submit(Array.from({ length: 11 }, (_, i) => 'shot ' + i))
    const result = tool('video_result')
    const args = { task_ids: [start.task_id] }
    const delivery = await result.execute(args, exec) as { videos: Array<{ clips: unknown[]; error: string }> }
    expect(delivery.videos[0]!.error).toContain('quota exhausted')
    expect(submits).toBeLessThan(11)
    expect(delivery.videos[0]!.clips.length).toBe(submits - 1)
    expect(result.output.presentationMeta!({}, delivery as never)).toMatchObject({ kind: 'dsh-video' })
    expect(await readVideo(start.task_id)).toBeUndefined()
    await expect(result.execute(args, { ...exec as object, agent: { id: 'other' } } as never)).rejects.toThrow('Unknown video task')
  })

  it('waits for every clip in one call, delivers them together and leaves joining to merge_videos', async () => {
    await credential('DSH_IMAGE_GEN_OPENAI_COMPAT_KEY', 'relay-key-0123456789')
    let next = 0
    const failing = new Set<string>()
    const relay = await serve((method, path, _headers, res) => {
      if (method === 'POST') return { id: 'task_' + ++next, status: 'queued' }
      const id = /videos\/([^/]+)/.exec(path)?.[1] ?? ''
      if (path.endsWith('/content')) return sendFile(res)
      return failing.has(id) ? { id, status: 'failed', error: { message: 'content policy' } } : { id, status: 'completed' }
    })
    // Only the video_result wait bound stays pending, so the clips must settle it.
    hooks.delay = ms => ms >= 600_000 ? new Promise(() => {}) : Promise.resolve()
    const { tool, exec, waits, tools } = chat(relay)
    expect(tools.map(tool => tool.name)).toEqual(['generate_video', 'video_result', 'merge_videos'])
    const submitted = [] as Array<{ task_id: string }>
    for (const prompt of ['shot one', 'shot two']) submitted.push(await tool('generate_video').execute({ prompt, size: '9:16' }, exec) as { task_id: string })
    expect(JSON.parse((tool('generate_video').output.render({}, submitted[0] as never)[0] as { text: string }).text).message).toContain('call video_result once with every task_id')
    const ids = submitted.map(item => item.task_id)
    const delivery = await tool('video_result').execute({ task_ids: ids, wait_seconds: 600 }, exec) as { videos: Array<{ status: string; asset?: { id: string } }>; message: string }
    expect(waits).toEqual(['job-0:session', 'job-1:session'])
    expect(delivery.videos.map(video => [video.status, video.asset?.id])).toEqual([['completed', ids[0]], ['completed', ids[1]]])
    expect(delivery.message).toContain('2 videos delivered together in one chat card')
    expect(delivery.message).toContain('call merge_videos once')
    expect(tool('video_result').output.presentationMeta!({}, delivery as never)).toMatchObject({ kind: 'dsh-video', assets: [{ id: ids[0] }, { id: ids[1] }] })
    failing.add('task_3')
    const retry = await tool('generate_video').execute({ prompt: 'shot two again' }, exec) as { task_id: string }
    const failed = await tool('video_result').execute({ task_ids: [retry.task_id], wait_seconds: 600 }, exec) as { message: string; videos: Array<{ error?: string }> }
    expect(failed.videos[0]!.error).toBe('Video generation failed: content policy')
    expect(failed.message).toContain('Do not resubmit')
    expect(failed.message).toContain('Report the error')
    expect(failed.message).not.toContain('merge_videos')
    await expect(tool('video_result').execute({ task_ids: ['nope'] }, exec)).rejects.toThrow('Unknown video task in this session: nope')
    await expect(tool('merge_videos').execute({ task_ids: [ids[0], retry.task_id], title: 'Story' }, exec)).rejects.toThrow(`no finished video in this session: ${retry.task_id}`)
    await expect(tool('merge_videos').execute({ task_ids: [ids[0], ids[0]], title: 'Story' }, exec)).rejects.toThrow(/2 to 32 different clips/)
    await expect(tool('merge_videos').execute({ task_ids: ids, title: 'Story' }, exec)).rejects.toThrow(/Could not join the clips/)
  })

  it('names the missing credential and keeps a provider failure on the task', async () => {
    const config = { klingVideoModel: 'kling-4.0', klingBaseURL: await serve(() => ({ code: 1102, message: 'Account balance not enough' })) }
    await expect(prepareVideo(ctx, config, 'session', { prompt: 'a cat' })).rejects.toThrow('generate_video requires the Kling API key')
    await credential('KLING_API_KEY', 'kling-key-0123456789')
    await expect(prepareVideo(ctx, config, 'session', { prompt: 'a cat', provider: 'seedream' })).rejects.toThrow(/Seedance video is not configured/)
    const { task, run } = await prepareVideo(ctx, config, 'session', { prompt: 'a cat', provider: 'kling' })
    expect(await run(() => {}).done).toMatchObject({ status: 'failed' })
    expect(task).toMatchObject({ status: 'failed', error: 'Kling API error 1102: Account balance not enough' })
    expect(saved).toHaveLength(0)
  })
})
