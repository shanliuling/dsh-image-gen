import type { Context } from '@deepseek-ai/cordis'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import type { VideoStudioTask } from '../src/shared.js'
import { createServer, type ServerResponse } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mergeVideos } from '../src/video-film.js'
import { listPending, pendingWork, readPending, savePending } from '../src/video-pending.js'
import { readVideo, storeVideo } from '../src/video-store.js'
import { videoStudioHandler } from '../src/video-studio-route.js'
import { prepareVideo, registerVideoTools, resumeVideo, snapshot } from '../src/video-tools.js'
import { listen } from './fixtures/listen.js'

// The poll loop waits five seconds or more between requests.
const hooks = vi.hoisted(() => ({ delay: async (_ms: number) => {} }))
vi.mock('node:timers/promises', () => ({ setTimeout: (ms: number) => hooks.delay(ms) }))
// Joining needs real H.264 clips. The join itself is covered by video-film.spec.ts.
vi.mock('../src/video-film.js', () => ({ mergeVideos: vi.fn() }))

function box(type: string, ...parts: Buffer[]): Buffer {
  const body = Buffer.concat(parts)
  const head = Buffer.alloc(8)
  head.writeUInt32BE(body.length + 8)
  head.write(type, 4, 'ascii')
  return Buffer.concat([head, body])
}

/** The smallest file the plugin's MP4 reader accepts. */
function mp4(): Buffer {
  const mvhd = Buffer.alloc(32)
  mvhd.writeUInt32BE(1000, 12)
  mvhd.writeUInt32BE(5000, 16)
  const tkhd = Buffer.alloc(84)
  tkhd.writeUInt32BE(0x10000, 40)
  tkhd.writeUInt16BE(1280, 76)
  tkhd.writeUInt16BE(720, 80)
  const hdlr = Buffer.alloc(12)
  hdlr.write('vide', 8, 'ascii')
  return Buffer.concat([
    box('ftyp', Buffer.from('isom\0\0\0\0')),
    box('moov', box('mvhd', mvhd), box('trak', box('tkhd', tkhd), box('mdia', box('hdlr', hdlr)))),
    box('mdat', Buffer.from('frames')),
  ])
}

describe('finishing accepted video work without a new paid request', () => {
  const file = mp4()
  const servers: Array<{ close(): void }> = []
  const keys: Record<string, string> = {}
  const ctx = {
    credentials: { resolve: async (ref: unknown) => { const value = keys[JSON.stringify(ref)]; return value ? { value } : undefined } },
    attachments: {
      fileHostPath: () => undefined,
      saveFileStream: async ({ data }: { data: AsyncIterable<Buffer> }) => {
        for await (const _ of data) { /* drain */ }
        return { kind: 'file', attachmentId: 'sha256:test' }
      },
    },
  } as unknown as Context
  let home: string
  /** Upstream task state by remote ID. Missing means still running. */
  let ready: Set<string>
  let failed: Set<string>
  let posts: number
  let rejectPost: ((n: number) => boolean) | undefined
  let relay: string

  async function serve() {
    const server = createServer((req, res: ServerResponse) => {
      req.resume()
      req.on('end', () => {
        const reply = (status: number, value: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)) }
        if (req.method === 'POST') {
          const n = ++posts
          return rejectPost?.(n) ? reply(500, { error: { message: 'upstream exploded' } }) : reply(200, { id: 'task_' + n, status: 'queued' })
        }
        const id = /videos\/([^/]+)/.exec(req.url!)![1]!
        if (req.url!.endsWith('/content')) { res.writeHead(200, { 'content-type': 'video/mp4' }); res.end(file); return }
        if (failed.has(id)) return reply(200, { id, status: 'failed', error: { message: 'content policy' } })
        reply(200, { id, status: ready.has(id) ? 'completed' : 'in_progress' })
      })
    })
    servers.push(server)
    return listen(server)
  }

  const config = () => ({ openaiCompatBaseURL: relay + '/v1', openaiCompatVideoModel: 'sora-2', saveVideoToWorkspace: false })

  beforeEach(async () => {
    // Poll quickly, but never let the ten-minute result wait elapse.
    hooks.delay = ms => ms >= 600_000 ? new Promise(() => {}) : new Promise(resolve => setTimeout(resolve, 3))
    home = await mkdtemp(join(tmpdir(), 'dsh-video-resume-'))
    vi.stubEnv('DSH_HOME', home)
    ready = new Set()
    failed = new Set()
    posts = 0
    rejectPost = undefined
    relay = await serve()
    const { credentialRef } = await import('@deepseek-ai/dsh-credentials')
    keys[JSON.stringify(credentialRef('DSH_IMAGE_GEN_OPENAI_COMPAT_KEY'))] = 'relay-key-0123456789'
    vi.mocked(mergeVideos).mockReset().mockImplementation(async (_ctx, film, owner, clips) => {
      const record = { owner, asset: { ...clips[0]!, id: film.id, prompt: film.title }, ref: { kind: 'file', attachmentId: 'sha256:film' },
        elapsed: 0, clipIds: clips.map(clip => clip.id) }
      await storeVideo(record as never)
      return record as never
    })
  })
  afterEach(async () => {
    for (const server of servers.splice(0)) { server.close(); (server as { closeAllConnections?: () => void }).closeAllConnections?.() }
    vi.unstubAllEnvs()
    await rm(home, { recursive: true, force: true })
  })

  const recorded = async () => (await listPending()).some(entry => entry.kind === 'clip')

  /** Submit, wait until the upstream task is recorded, then stop tracking as a restart would. */
  async function interrupted(args: Parameters<typeof prepareVideo>[3], until: () => Promise<boolean>, owner = 'session') {
    const { task, run } = await prepareVideo(ctx, config(), owner, args)
    const handle = run(() => {})
    await vi.waitFor(async () => { expect(await until()).toBe(true) }, { timeout: 4000 })
    handle.cancel()
    await handle.done
    return task
  }

  it('records the upstream task at submission and finishes it later under the same task ID', async () => {
    const task = await interrupted({ prompt: 'a cat', size: '9:16', seconds: '8' }, recorded)
    expect(await readPending(task.id)).toMatchObject({
      kind: 'clip', remoteId: 'task_1', owner: 'session', provider: 'openai-compat', model: 'sora-2',
      endpoint: relay + '/v1', keyRef: 'DSH_IMAGE_GEN_OPENAI_COMPAT_KEY', prompt: 'a cat', size: '9:16', seconds: '8',
    })
    expect(task).toMatchObject({ status: 'failed', resumable: true })
    expect(snapshot(task)).toMatchObject({ resumable: true, error: expect.stringContaining('upstream task may still run') })

    ready.add('task_1')
    const resumed = await resumeVideo(ctx, config(), 'session', task.id)
    expect(resumed!.task.id).toBe(task.id)
    expect(await resumed!.run(() => {}).done).toMatchObject({ status: 'completed' })
    expect(posts).toBe(1)
    expect(await readVideo(task.id)).toMatchObject({ owner: 'session', asset: { id: task.id, prompt: 'a cat', requestedSeconds: '8', bytes: file.length } })
    expect(await readPending(task.id)).toBeUndefined()
    expect(await resumeVideo(ctx, config(), 'session', task.id)).toBeUndefined()
  })

  it('lets video_result follow the accepted task again after a restart', async () => {
    const task = await interrupted({ prompt: 'a cat' }, recorded)
    ready.add('task_1')
    // A fresh registry has no live task, as after a restart.
    const tools: ToolDefinition[] = []
    const jobs = { start: (spec: { run(job: { updateProgress(): void }): { done: Promise<unknown> } }) => { void spec.run({ updateProgress() {} }).done; return 'job-0' } }
    registerVideoTools({ ...ctx, effect() {}, get: (name: string) => name === 'jobs' ? jobs : undefined,
      tools: { register: (tool: ToolDefinition) => { tools.push(tool) } } } as unknown as Context, config)
    const exec = { agent: { id: 'session', session: { header: { id: 's', cwd: home } } }, callId: 'c', rootCallId: 'c', signal: new AbortController().signal } as never
    const result = tools.find(tool => tool.name === 'video_result')!
    const delivery = await result.execute({ task_ids: [task.id] }, exec) as { videos: Array<{ status: string; task_id: string }>; message: string }
    expect(delivery.videos).toMatchObject([{ status: 'completed', task_id: task.id }])
    expect(posts).toBe(1)
    await expect(result.execute({ task_ids: [task.id] }, { ...(exec as object), agent: { id: 'other', session: { header: { id: 'o' } } } } as never))
      .rejects.toThrow(/Unknown video task/)
  })

  it('tells the model that a stopped task can be followed for free instead of calling it failed', async () => {
    const tools: ToolDefinition[] = []
    const handles: Array<{ cancel(): void; done: Promise<unknown> }> = []
    const jobs = { start: (spec: { run(job: { updateProgress(): void }): { cancel(): void; done: Promise<unknown> } }) => { handles.push(spec.run({ updateProgress() {} })); return 'job-' + handles.length } }
    registerVideoTools({ ...ctx, effect() {}, get: (name: string) => name === 'jobs' ? jobs : undefined,
      tools: { register: (tool: ToolDefinition) => { tools.push(tool) } } } as unknown as Context, config)
    const exec = { agent: { id: 'session', session: { header: { id: 's', cwd: home } } }, callId: 'c', rootCallId: 'c', signal: new AbortController().signal } as never
    const start = await tools.find(tool => tool.name === 'generate_video')!.execute({ prompt: 'a cat' }, exec) as { task_id: string }
    await vi.waitFor(async () => { expect(await recorded()).toBe(true) }, { timeout: 4000 })
    handles[0]!.cancel()
    await handles[0]!.done
    const result = tools.find(tool => tool.name === 'video_result')!
    const stopped = await result.execute({ task_ids: [start.task_id], wait_seconds: 0 }, exec) as { videos: Array<{ status: string; resumable?: boolean }>; message: string }
    // Asking for the result again is the resume. The upstream task is still running.
    expect(stopped.videos).toMatchObject([{ status: 'processing' }])
    expect(handles).toHaveLength(2)
    handles[1]!.cancel()
    await handles[1]!.done
    expect(posts).toBe(1)
  })

  it('picks accepted workbench clips up again when the Studio first loads after a restart', async () => {
    const task = await interrupted({ prompt: 'a cat', size: '9:16', provider: 'openai-compat', channel: 'default' }, recorded, 'video-studio')
    const server = createServer(videoStudioHandler({ ...ctx, effect() {} } as unknown as Context, config))
    servers.push(server)
    const studio = await listen(server)
    const poll = async () => (await (await fetch(studio + '/?poll')).json() as { tasks: VideoStudioTask[] }).tasks
    expect(await poll()).toMatchObject([{ task_id: task.id, status: 'processing', prompt: 'a cat', size: '9:16' }])
    ready.add('task_1')
    await vi.waitFor(async () => { expect(await poll()).toMatchObject([{ task_id: task.id, status: 'completed', asset: { id: task.id } }]) }, { timeout: 4000 })
    expect(posts).toBe(1)
    expect((await fetch(studio + '/?resume=' + task.id, { method: 'POST' })).status).toBe(404)
    expect(posts).toBe(1)
  })

  it('refuses to follow a task once its channel points somewhere else', async () => {
    const task = await interrupted({ prompt: 'a cat' }, recorded)
    await expect(resumeVideo(ctx, { ...config(), openaiCompatBaseURL: 'https://other.example/v1' }, 'session', task.id))
      .rejects.toThrow(/changed after this task was submitted/)
    expect(await resumeVideo(ctx, config(), 'other-owner', task.id)).toBeUndefined()
    expect(posts).toBe(1)
  })

  it('forgets a task the provider reports as failed', async () => {
    failed.add('task_1')
    const { task, run } = await prepareVideo(ctx, config(), 'session', { prompt: 'a cat' })
    expect(await run(() => {}).done).toMatchObject({ status: 'failed', detail: expect.stringContaining('content policy') })
    expect(task.resumable).toBeUndefined()
    expect(await listPending()).toEqual([])
  })

  it('finishes an interrupted film by tracking its running shot and joining, without resubmitting', async () => {
    ready.add('task_1')
    // Shot one is stored and shot two is still running upstream when tracking stops.
    const task = await interrupted({ prompt: 'Story', shots: ['one', 'two'], shotSeconds: [5, 5] }, async () => {
      const list = await listPending()
      const film = list.find(entry => entry.kind === 'film')
      return list.length === 2 && film?.kind === 'film' && Object.keys(film.done).length === 1
    })
    expect(posts).toBe(2)
    expect(task).toMatchObject({ status: 'failed', resumable: true, clips: [{ shotIndex: 1 }] })
    const work = await pendingWork('session', task.id)
    expect(work).toMatchObject({ film: { kind: 'film', shots: ['one', 'two'], shotSeconds: [5, 5] }, clips: [{ remoteId: 'task_2', shot: { shotIndex: 2 } }] })

    ready.add('task_2')
    const persist = vi.fn(async () => {})
    const resumed = await resumeVideo(ctx, config(), 'session', task.id, persist)
    expect(resumed!.task).toMatchObject({ id: task.id, shotCount: 2 })
    expect(await resumed!.run(() => {}).done).toMatchObject({ status: 'completed' })
    expect(posts).toBe(2)
    expect(persist).toHaveBeenCalledTimes(1)
    const [, film, , clips] = vi.mocked(mergeVideos).mock.calls.at(-1)!
    expect(film).toMatchObject({ id: task.id, storyboard: { shots: ['one', 'two'], shotSeconds: [5, 5] } })
    expect(clips.map(clip => clip.shotIndex)).toEqual([1, 2])
    expect(await listPending()).toEqual([])
    expect((await readVideo(task.id))?.clipIds).toHaveLength(2)
  })

  it('joins again for free when every clip is stored and only the join failed', async () => {
    ready.add('task_1').add('task_2')
    vi.mocked(mergeVideos).mockRejectedValueOnce(new Error('Could not join the clips.'))
    const { task, run } = await prepareVideo(ctx, config(), 'session', { prompt: 'Story', shots: ['one', 'two'], shotSeconds: [5, 5] })
    expect(await run(() => {}).done).toMatchObject({ status: 'failed', detail: 'Could not join the clips.' })
    expect(task).toMatchObject({ resumable: true })
    expect(await pendingWork('session', task.id)).toMatchObject({ clips: [], film: { done: { 0: expect.any(String), 1: expect.any(String) } } })
    const resumed = await resumeVideo(ctx, config(), 'session', task.id)
    expect(await resumed!.run(() => {}).done).toMatchObject({ status: 'completed' })
    expect(posts).toBe(2)
    expect(await listPending()).toEqual([])
  })

  it('ignores expired, malformed and foreign records', async () => {
    const task = await interrupted({ prompt: 'a cat' }, recorded)
    const record = (await readPending(task.id))!
    await savePending({ ...record, createdAt: Date.now() - 8 * 24 * 60 * 60 * 1000 })
    expect(await pendingWork('session', task.id)).toBeUndefined()
    expect(await listPending()).toEqual([])
    await savePending({ ...record, remoteId: '' } as never)
    expect(await readPending(task.id)).toBeUndefined()
    expect(await readPending('../escape')).toBeUndefined()
  })

  it('offers no free finish when a shot was never accepted, and names the missing shot if asked anyway', async () => {
    ready.add('task_1')
    rejectPost = n => n === 2
    const { task, run } = await prepareVideo(ctx, config(), 'session', { prompt: 'Story', shots: ['one', 'two'], shotSeconds: [5, 5] })
    expect(await run(() => {}).done).toMatchObject({ status: 'failed', detail: expect.stringContaining('Shot 2 of 2') })
    expect(task.resumable).toBeUndefined()
    expect(task.clips).toHaveLength(1)
    expect(await listPending()).toEqual([])
    expect(await resumeVideo(ctx, config(), 'session', task.id)).toBeUndefined()
  })
})
