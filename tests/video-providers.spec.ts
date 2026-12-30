import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { afterEach, describe, expect, it } from 'vitest'
import { listen } from './fixtures/listen.js'
import { assertSecureVideoEndpoint, connectFailure, openaiVideoApi, transientFailure, videoHttp, videoRatio, type VideoApi } from '../src/video-api.js'
import { comfyVideoApi, comfyVideoFrame } from '../src/video-comfyui.js'
import { klingApi } from '../src/video-kling.js'
import { omniApi } from '../src/video-omni.js'
import { seedanceApi } from '../src/video-seedance.js'
import { selectVideoSource, videoSources } from '../src/video-sources.js'
import { releasableVideoSlot, videoCredentialRefForWrite, videoRows } from '../src/video-config.js'
import { wanApi } from '../src/video-wan.js'

interface Seen { method: string; path: string; headers: IncomingMessage['headers']; body: any }
type Reply = (seen: Seen, res: ServerResponse) => unknown

const PENDING = Symbol('pending')
const servers: Array<{ close(): void }> = []
afterEach(() => { for (const server of servers.splice(0)) server.close() })

/** Reply with JSON when the handler returns a value, or let it write the response itself. */
async function serve(reply: Reply) {
  const seen: Seen[] = []
  const server = createServer((req, res) => void (async () => {
    const parts: Buffer[] = []
    for await (const part of req) parts.push(part as Buffer)
    const text = Buffer.concat(parts).toString()
    const entry = { method: req.method!, path: req.url!, headers: req.headers, body: text ? JSON.parse(text) : undefined }
    seen.push(entry)
    const value = reply(entry, res)
    if (value === PENDING || res.writableEnded || res.headersSent) return
    if (value === undefined) { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"error":{"message":"not found"}}'); return }
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify(value))
  })())
  servers.push(server)
  return { url: await listen(server), seen }
}

const MP4 = Buffer.from('not really an mp4, only bytes to carry')
const sendFile = (res: ServerResponse) => { res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': MP4.length }); res.end(MP4) }
const signal = new AbortController().signal
const key = 'sk-test-secret-0123456789'
const input = { prompt: 'a cat', model: 'm', size: '1280x720', seconds: '5' }

async function bytes(api: VideoApi, id: string, url?: string) {
  const parts: Uint8Array[] = []
  for await (const part of await api.download(id, signal, url)) parts.push(part)
  return Buffer.concat(parts)
}

describe('OpenAI-compatible video dialects', () => {
  it('keeps /content first and sends the key only to the relay', async () => {
    const relay = await serve((seen, res) => {
      if (seen.method === 'POST') return { id: 'v1', status: 'queued' }
      if (seen.path.endsWith('/content')) return sendFile(res)
      return { id: 'v1', status: 'completed', progress: 100, url: 'https://cdn.invalid/never.mp4' }
    })
    const api = openaiVideoApi({ base: relay.url + '/v1/', key })
    expect(await api.submit({ ...input, extra: { metadata: { resolution: '720p' }, seconds: '6' } }, signal)).toMatchObject({ id: 'v1', status: 'queued' })
    expect(relay.seen[0]).toMatchObject({ path: '/v1/videos', body: { prompt: 'a cat', model: 'm', size: '1280x720', seconds: '6', metadata: { resolution: '720p' } } })
    const state = await api.poll('v1', signal)
    expect(state).toEqual({ status: 'completed', progress: 100, warnings: [], url: 'https://cdn.invalid/never.mp4' })
    expect((await bytes(api, 'v1', state.url)).equals(MP4)).toBe(true)
    expect(relay.seen.every(seen => seen.headers.authorization === 'Bearer ' + key)).toBe(true)
  })

  it('accepts succeeded and falls back to the reported link without the key', async () => {
    const cdn = await serve((_seen, res) => sendFile(res))
    for (const body of [{ url: cdn.url + '/a.mp4' }, { video_url: cdn.url + '/a.mp4' }, { metadata: { url: cdn.url + '/a.mp4' } },
      { content: { video_url: cdn.url + '/a.mp4' } }, { unsigned_urls: [cdn.url + '/a.mp4'] }]) {
      const relay = await serve(seen => seen.path.endsWith('/content') ? undefined : { id: 'v1', status: 'SUCCEEDED', error: null, ...body })
      const api = openaiVideoApi({ base: relay.url + '/v1', key })
      const state = await api.poll('v1', signal)
      expect(state.status).toBe('completed')
      expect((await bytes(api, 'v1', state.url)).equals(MP4)).toBe(true)
    }
    expect(cdn.seen).toHaveLength(5)
    expect(cdn.seen.some(seen => seen.headers.authorization)).toBe(false)
  })

  it('authenticates a link on the relay itself and reports a missing file', async () => {
    const relay = await serve((seen, res) => seen.path === '/files/a.mp4' ? sendFile(res) : seen.path.endsWith('/content') ? undefined
      : { id: 'v1', status: 'completed', url: '/files/a.mp4' })
    const api = openaiVideoApi({ base: relay.url + '/v1', key })
    expect((await bytes(api, 'v1', (await api.poll('v1', signal)).url)).equals(MP4)).toBe(true)
    expect(relay.seen.at(-1)).toMatchObject({ path: '/files/a.mp4', headers: { authorization: 'Bearer ' + key } })
    await expect(api.download('v1', signal)).rejects.toThrow(/Download video HTTP 404/)
    await expect(api.download('v1', signal, 'ftp://relay/a.mp4')).rejects.toThrow(/invalid video URL/)
  })

  it('pins cross-origin links in strict mode', async () => {
    const relay = await serve(() => undefined)
    const api = openaiVideoApi({ base: relay.url + '/v1', key, strictDownloads: true })
    await expect(api.download('v1', signal, 'http://127.0.0.1:9/a.mp4')).rejects.toThrow(/public HTTPS/)
  })

  it('fails on failure and unknown states without leaking the key', async () => {
    let body: object = { id: 'v1', status: 'failed', error: { message: 'blocked for ' + key } }
    const relay = await serve(() => body)
    const api = openaiVideoApi({ base: relay.url + '/v1', key })
    await expect(api.poll('v1', signal)).rejects.toThrow('Video generation failed: blocked for [REDACTED]')
    body = { id: 'v1', status: 'mystery' }
    await expect(api.poll('v1', signal)).rejects.toThrow('Unexpected video status: mystery')
    body = { status: 'queued' }
    await expect(api.submit(input, signal)).rejects.toThrow(/usable id/)
    expect(() => openaiVideoApi({ base: 'https://user:pass@relay.example/v1', key })).toThrow(/Invalid video endpoint/)
  })
})

describe('native video providers', () => {
  it('speaks the Ark task contract for Seedance', async () => {
    const cdn = await serve((_seen, res) => sendFile(res))
    let status = 'running'
    const ark = await serve(seen => seen.method === 'POST' ? { id: 'cgt-1' }
      : { id: 'cgt-1', status, content: { video_url: cdn.url + '/out.mp4' }, error: { code: 'Sensitive', message: 'rejected' } })
    const api = seedanceApi({ base: ark.url + '/api/v3', key })
    expect(await api.submit({ ...input, extra: { resolution: '1080p', watermark: false } }, signal)).toEqual({ id: 'cgt-1', status: 'queued', warnings: [] })
    expect(ark.seen[0]).toMatchObject({
      path: '/api/v3/contents/generations/tasks', headers: { authorization: 'Bearer ' + key },
      body: { model: 'm', content: [{ type: 'text', text: 'a cat' }], ratio: '16:9', duration: 5, resolution: '1080p', watermark: false },
    })
    expect(await api.poll('cgt-1', signal)).toEqual({ status: 'processing', warnings: [] })
    expect(ark.seen[1]!.path).toBe('/api/v3/contents/generations/tasks/cgt-1')
    status = 'succeeded'
    const state = await api.poll('cgt-1', signal)
    expect((await bytes(api, 'cgt-1', state.url)).equals(MP4)).toBe(true)
    expect(cdn.seen[0]!.headers.authorization).toBeUndefined()
    status = 'failed'
    await expect(api.poll('cgt-1', signal)).rejects.toThrow('Video generation failed: rejected')
    await api.submit({ prompt: 'p', model: 'm' }, signal)
    expect(ark.seen.at(-1)!.body).toEqual({ model: 'm', content: [{ type: 'text', text: 'p' }] })
  })

  it('speaks the DashScope asynchronous task contract for Wan', async () => {
    let output: object = { task_id: 't1', task_status: 'PENDING' }
    const dashscope = await serve(() => ({ request_id: 'r', output }))
    const api = wanApi({ base: dashscope.url + '/api/v1', key })
    expect((await api.submit({ ...input, size: '9:16', extra: { resolution: '720P' } }, signal)).id).toBe('t1')
    expect(dashscope.seen[0]).toMatchObject({
      path: '/api/v1/services/aigc/video-generation/video-synthesis', headers: { 'x-dashscope-async': 'enable', authorization: 'Bearer ' + key },
      body: { model: 'm', input: { prompt: 'a cat' }, parameters: { ratio: '9:16', duration: 5, resolution: '720P' } },
    })
    expect((await api.poll('t1', signal)).status).toBe('queued')
    expect(dashscope.seen[1]!.path).toBe('/api/v1/tasks/t1')
    output = { task_status: 'RUNNING' }
    expect((await api.poll('t1', signal)).status).toBe('processing')
    output = { task_status: 'SUCCEEDED', video_url: 'https://oss.invalid/v.mp4' }
    expect(await api.poll('t1', signal)).toEqual({ status: 'completed', warnings: [], url: 'https://oss.invalid/v.mp4' })
    output = { task_status: 'FAILED', code: 'InvalidParameter', message: 'bad ratio' }
    await expect(api.poll('t1', signal)).rejects.toThrow('Video generation failed: bad ratio')
    output = { task_status: 'UNKNOWN' }
    await expect(api.poll('t1', signal)).rejects.toThrow('Unexpected video status: UNKNOWN')
  })

  it('speaks the Kling contract with the model in the path', async () => {
    let reply: object = { code: 0, message: 'ok', data: { id: 'k1', status: 'submitted' } }
    const kling = await serve(() => reply)
    const api = klingApi({ base: kling.url, key })
    expect((await api.submit({ ...input, model: 'kling-4.0', extra: { settings: { resolution: '1080p' }, options: { watermark_info: { enabled: false } } } }, signal)).id).toBe('k1')
    expect(kling.seen[0]).toMatchObject({
      path: '/text-to-video/kling-4.0', headers: { authorization: 'Bearer ' + key },
      body: { prompt: 'a cat', settings: { aspect_ratio: '16:9', duration: 5, resolution: '1080p' }, options: { watermark_info: { enabled: false } } },
    })
    await api.submit({ prompt: 'p', model: 'kling-4.0' }, signal)
    expect(kling.seen[1]!.body).toEqual({ prompt: 'p' })
    await expect(api.submit({ ...input, model: '../tasks' }, signal)).rejects.toThrow(/Invalid Kling model/)
    reply = { code: 0, data: [{ id: 'k1', status: 'processing' }] }
    expect((await api.poll('k1', signal)).status).toBe('processing')
    expect(kling.seen.at(-1)!.path).toBe('/tasks?task_ids=k1')
    reply = { code: 0, data: [{ id: 'k1', status: 'succeeded', outputs: [{ type: 'image', url: 'https://x.invalid/a.png' }, { type: 'video', url: 'https://x.invalid/a.mp4' }] }] }
    expect((await api.poll('k1', signal)).url).toBe('https://x.invalid/a.mp4')
    reply = { code: 0, data: [{ id: 'k1', status: 'failed', message: 'risk control' }] }
    await expect(api.poll('k1', signal)).rejects.toThrow('Video generation failed: risk control')
    reply = { code: 1201, message: 'Invalid parameter: prompt' }
    await expect(api.poll('k1', signal)).rejects.toThrow('Kling API error 1201: Invalid parameter: prompt')
  })

  const omniVideo = { id: 'v1_x', status: 'completed', steps: [
    { type: 'thought', content: [{ type: 'thought', text: 'planning' }] },
    { type: 'model_output', content: [{ type: 'video', mime_type: 'video/mp4', data: MP4.toString('base64') }] },
  ] }

  it('runs Gemini Omni as a background interaction that another process can follow', async () => {
    let status = 'in_progress'
    const google = await serve(seen => {
      if (seen.method === 'POST') return { id: 'v1_x', status: 'in_progress' }
      return status === 'completed' ? omniVideo : status === 'failed'
        ? { id: 'v1_x', status: 'failed', errors: [{ code: 'RESOURCE_EXHAUSTED', message: 'quota exceeded' }] } : { id: 'v1_x', status }
    })
    const api = omniApi({ base: google.url + '/v1beta/interactions', key, signal })
    const submitted = await api.submit({ ...input, model: 'gemini-omni-1.2-flash', size: '9:16', extra: { resolution: '1080p' } }, signal)
    expect(submitted).toMatchObject({ id: 'v1_x', status: 'processing' })
    expect(submitted.ephemeral).toBeUndefined()
    expect(google.seen[0]).toMatchObject({
      path: '/v1beta/interactions', headers: { 'x-goog-api-key': key },
      body: {
        model: 'gemini-omni-1.2-flash', input: 'a cat', background: true,
        generation_config: { video_config: { task: 'text_to_video' } },
        response_format: { type: 'video', aspect_ratio: '9:16', duration: '5s', resolution: '1080p' },
      },
    })
    expect((await api.poll('v1_x', signal)).status).toBe('processing')
    status = 'completed'
    expect((await api.poll('v1_x', signal)).status).toBe('completed')
    const polls = google.seen.length
    expect((await bytes(api, 'v1_x')).equals(MP4)).toBe(true)
    // The poll that saw completion already carried the video.
    expect(google.seen).toHaveLength(polls)
    expect(google.seen.at(-1)).toMatchObject({ method: 'GET', path: '/v1beta/interactions/v1_x', headers: { 'x-goog-api-key': key } })
    // A fresh adapter, as after a restart, finishes the same interaction from its ID alone.
    const later = omniApi({ base: google.url + '/v1beta/interactions', key, signal })
    expect((await bytes(later, 'v1_x')).equals(MP4)).toBe(true)
    expect(google.seen.filter(seen => seen.method === 'POST')).toHaveLength(1)
    status = 'failed'
    await expect(later.poll('v1_x', signal)).rejects.toThrow(/quota exceeded/)
    await expect(api.submit({ ...input, size: '1:1' }, signal)).rejects.toThrow(/supports aspect_ratio 16:9 or 9:16/)
  })

  it('falls back to one synchronous Omni request when the endpoint refuses background', async () => {
    let release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    let failure: object | undefined
    const google = await serve((seen, res) => {
      if (seen.body?.background === true) {
        res.writeHead(400, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: { message: 'Unknown name "background": Cannot find field.' } }))
        return PENDING
      }
      void gate.then(() => {
        res.writeHead(failure ? 400 : 200, { 'content-type': 'application/json' })
        res.end(JSON.stringify(failure ?? omniVideo))
      })
      return PENDING
    })
    const api = omniApi({ base: google.url + '/v1beta/interactions', key, signal })
    const submitted = await api.submit({ ...input, model: 'gemini-omni-1.2-flash', size: '9:16' }, signal)
    expect(submitted).toMatchObject({ id: 'interaction', ephemeral: true })
    expect((await api.poll(submitted.id, signal)).status).toBe('processing')
    release()
    expect((await bytes(api, submitted.id)).equals(MP4)).toBe(true)
    expect((await api.poll(submitted.id, signal)).status).toBe('completed')
    expect(google.seen.map(seen => seen.body?.background)).toEqual([true, undefined])
    failure = { error: { message: 'quota exceeded' } }
    const native = omniApi({ base: google.url + '/v1beta/models/x:generateContent?alt=sse', key, signal })
    await native.submit({ ...input, reference: { mediaType: 'image/jpeg', data: 'YWJj' } }, signal)
    await expect(native.download('interaction', signal)).rejects.toThrow('Generate video HTTP 400: quota exceeded')
    expect(google.seen.at(-1)?.body).toMatchObject({ input: [
      { type: 'text', text: 'a cat' }, { type: 'image', mime_type: 'image/jpeg', data: 'YWJj' },
    ], generation_config: { video_config: { task: 'image_to_video' } } })
    await expect(native.poll('interaction', signal)).rejects.toThrow(/quota exceeded/)
    expect(google.seen.at(-1)!.path).toBe('/v1beta/interactions')
  })

  it('runs a ComfyUI video workflow and fetches the saved MP4', async () => {
    let history: object = {}
    const comfy = await serve((seen, res) => seen.method === 'POST' ? { prompt_id: 'p1' } : seen.path.startsWith('/view') ? sendFile(res) : history)
    const workflowJson = JSON.stringify({
      1: { class_type: 'CLIPTextEncode', inputs: { text: 'cinematic, {{prompt}}' } },
      2: { class_type: 'EmptyLatentVideo', inputs: { width: '{{width}}', height: '{{height}}', seconds: '{{seconds}}', note: '{{seconds}}s' } },
    })
    const api = comfyVideoApi({ base: comfy.url, workflowJson })
    expect((await api.submit({ ...input, size: '9:16' }, signal)).id).toBe('p1')
    expect(comfy.seen[0]).toMatchObject({ path: '/prompt', body: { prompt: {
      1: { inputs: { text: 'cinematic, a cat' } }, 2: { inputs: { width: 720, height: 1280, seconds: 5, note: '5s' } },
    } } })
    expect((await api.poll('p1', signal)).status).toBe('queued')
    history = { p1: { status: { completed: false }, outputs: {} } }
    expect((await api.poll('p1', signal)).status).toBe('processing')
    for (const outputs of [
      { 9: { gifs: [{ filename: 'clip 1.mp4', subfolder: 'video', type: 'output', format: 'video/h264-mp4' }] } },
      { 9: { images: [{ filename: 'in.mp4', type: 'input' }, { filename: 'clip 1.mp4', subfolder: 'video', type: 'output' }], animated: [true] } },
    ]) {
      history = { p1: { status: { completed: true, status_str: 'success' }, outputs } }
      const state = await api.poll('p1', signal)
      expect(state.status).toBe('completed')
      expect((await bytes(api, 'p1', state.url)).equals(MP4)).toBe(true)
      expect(comfy.seen.at(-1)!.path).toBe('/view?filename=clip+1.mp4&subfolder=video&type=output')
    }
    history = { p1: { status: { completed: true }, outputs: { 9: { images: [{ filename: 'clip.webm', type: 'output' }] } } } }
    await expect(api.poll('p1', signal)).rejects.toThrow(/without an MP4 output \(found clip.webm\)/)
    history = { p1: { status: { status_str: 'error', messages: [['execution_error', { exception_message: 'CUDA out of memory' }]] } } }
    await expect(api.poll('p1', signal)).rejects.toThrow(/CUDA out of memory/)
    expect(comfyVideoFrame()).toEqual({ width: 1280, height: 720 })
    expect(comfyVideoFrame('832x480')).toEqual({ width: 832, height: 480 })
    expect(() => comfyVideoFrame('21:9')).toThrow(/not supported/)
  })
})

describe('video frame requests', () => {
  const first = { data: 'YWJj', mediaType: 'image/png' }
  const last = { data: 'ZGVm', mediaType: 'image/jpeg' }
  const firstUrl = 'data:image/png;base64,YWJj'
  const lastUrl = 'data:image/jpeg;base64,ZGVm'

  it('names both frame roles in the Seedance content list', async () => {
    const ark = await serve(seen => seen.method === 'POST' ? { id: 'cgt-1' } : undefined)
    const api = seedanceApi({ base: ark.url + '/api/v3', key })
    await api.submit(input, signal)
    await api.submit({ ...input, firstFrame: first }, signal)
    await api.submit({ ...input, firstFrame: first, lastFrame: last }, signal)
    expect(ark.seen.map(seen => seen.path)).toEqual(Array(3).fill('/api/v3/contents/generations/tasks'))
    expect(ark.seen.map(seen => seen.body.content)).toEqual([
      [{ type: 'text', text: 'a cat' }],
      [{ type: 'text', text: 'a cat' }, { type: 'image_url', image_url: { url: firstUrl }, role: 'first_frame' }],
      [{ type: 'text', text: 'a cat' }, { type: 'image_url', image_url: { url: firstUrl }, role: 'first_frame' },
        { type: 'image_url', image_url: { url: lastUrl }, role: 'last_frame' }],
    ])
  })

  it('switches Kling to image-to-video and drops aspect_ratio', async () => {
    const kling = await serve(() => ({ code: 0, message: 'ok', data: { id: 'k1', status: 'submitted' } }))
    const api = klingApi({ base: kling.url, key })
    const model = { ...input, model: 'kling-4.0' }
    await api.submit(model, signal)
    await api.submit({ ...model, firstFrame: first }, signal)
    await api.submit({ ...model, firstFrame: first, lastFrame: last }, signal)
    expect(kling.seen.map(seen => seen.path)).toEqual(['/text-to-video/kling-4.0', '/image-to-video/kling-4.0', '/image-to-video/kling-4.0'])
    expect(kling.seen[0]!.body).toEqual({ prompt: 'a cat', settings: { aspect_ratio: '16:9', duration: 5 } })
    expect(kling.seen[1]!.body).toEqual({ contents: [{ type: 'prompt', text: 'a cat' }, { type: 'first_frame', url: firstUrl }], settings: { duration: 5 } })
    expect(kling.seen[2]!.body).toEqual({ contents: [{ type: 'prompt', text: 'a cat' }, { type: 'first_frame', url: firstUrl },
      { type: 'last_frame', url: lastUrl }], settings: { duration: 5 } })
  })

  it.each(['doubao-seedance-2-0', 'doubao-seedance-2-5-260628', 'seedance-2.6'])('allows automatic duration for %s only without an explicit clip length', async model => {
    const ark = await serve(() => ({ id: 'job' }))
    const api = seedanceApi({ base: ark.url + '/api/v3', key })
    const automatic = { prompt: input.prompt, model, extra: { duration: -1 } }
    await api.submit(automatic, signal)
    await expect(api.submit({ ...automatic, seconds: '5' }, signal)).rejects.toThrow('duration')
    await expect(api.submit({ ...automatic, model: 'seedance-1.5' }, signal)).rejects.toThrow('duration')
    expect(ark.seen.map(request => request.body.duration)).toEqual([-1])
  })

  it.each(['doubao-seedance-2-5-260628', 'seedance-2.6'])('follows the first frame and rejects conflicting extras for %s', async model => {
    const ark = await serve(() => ({ id: 'job' }))
    const api = seedanceApi({ base: ark.url + '/api/v3', key })
    const framed = { ...input, model, firstFrame: first }
    await api.submit({ ...input, model }, signal)
    await api.submit(framed, signal)
    await api.submit({ ...framed, lastFrame: last }, signal)
    await expect(api.submit({ ...framed, extra: { ratio: '1:1' } }, signal)).rejects.toThrow('adaptive')
    await expect(api.submit({ ...framed, extra: { duration: 99 } }, signal)).rejects.toThrow('duration')
    expect(ark.seen.map(seen => seen.body.ratio)).toEqual(['16:9', 'adaptive', 'adaptive'])
  })

  it('requires a starting image for Wan 2.7 i2v and retains ratio for Wan 3.0', async () => {
    const dashscope = await serve(() => ({ output: { task_id: 't1', task_status: 'PENDING' } }))
    const api = wanApi({ base: dashscope.url + '/api/v1', key })
    const model = { ...input, model: 'wan2.7-i2v' }
    await expect(api.submit(model, signal)).rejects.toThrow('first frame')
    await expect(api.submit({ ...model, firstFrame: first, extra: { duration: 12 } }, signal)).rejects.toThrow('duration')
    await api.submit({ ...model, firstFrame: first }, signal)
    await api.submit({ ...model, firstFrame: first, lastFrame: last }, signal)
    await api.submit({ ...model, model: 'wan3.0-video', firstFrame: first }, signal)
    expect(dashscope.seen.map(seen => seen.body)).toEqual([
      { model: 'wan2.7-i2v', input: { prompt: 'a cat', media: [{ type: 'first_frame', url: firstUrl }] }, parameters: { duration: 5 } },
      { model: 'wan2.7-i2v', input: { prompt: 'a cat', media: [{ type: 'first_frame', url: firstUrl }, { type: 'last_frame', url: lastUrl }] }, parameters: { duration: 5 } },
      { model: 'wan3.0-video', input: { prompt: 'a cat', media: [{ type: 'first_frame', url: firstUrl }] }, parameters: { ratio: '16:9', duration: 5 } },
    ])
  })
})

describe('video retry classification', () => {
  const wrap = (code: string) => new Error('Submit video failed after 10.7s', { cause: Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('x'), { code }) }) })

  it('treats only failures before a connection as safe to resubmit', () => {
    for (const code of ['UND_ERR_CONNECT_TIMEOUT', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN']) expect(connectFailure(wrap(code))).toBe(true)
    for (const code of ['ECONNRESET', 'UND_ERR_SOCKET', 'UND_ERR_HEADERS_TIMEOUT']) expect(connectFailure(wrap(code))).toBe(false)
    expect(connectFailure(Object.assign(new Error('Submit video HTTP 502'), { status: 502 }))).toBe(false)
    expect(connectFailure(undefined)).toBe(false)
  })

  it('retries reads on transport, rate-limit and server failures only', () => {
    expect(transientFailure(wrap('ECONNRESET'))).toBe(true)
    expect([429, 500, 503, 400, 404].map(status => transientFailure(Object.assign(new Error('x'), { status })))).toEqual([true, true, true, false, false])
    expect(transientFailure(new Error('Video generation failed'))).toBe(false)
  })
})

describe('video source selection', () => {
  it('rejects credential-bearing remote HTTP endpoints while allowing loopback development services', () => {
    expect(() => assertSecureVideoEndpoint('http://relay.example/v1')).toThrow(/HTTPS endpoint/i)
    expect(() => openaiVideoApi({ base: 'http://relay.example/v1', key: 'secret' })).toThrow(/HTTPS endpoint/i)
    expect(() => assertSecureVideoEndpoint('http://127.0.0.1:8188/v1')).not.toThrow()
    expect(() => assertSecureVideoEndpoint('https://relay.example/v1')).not.toThrow()
    expect(() => assertSecureVideoEndpoint('http://video.example/v1', false)).not.toThrow()
  })

  it('pins provider-chosen links under strict downloads but keeps the configured origin reachable', async () => {
    const http = videoHttp({ base: 'https://relay.example/v1', key: 'secret', strictDownloads: true })
    await expect(http.fetchUrl('http://cdn.example/v.mp4', signal)).rejects.toThrow(/public HTTPS/i)
    // A local ComfyUI server or loopback relay serves its own results on the configured origin.
    const local = await serve(({ path }, res) => path === '/view?filename=out.mp4' ? sendFile(res) : undefined)
    const comfy = comfyVideoApi({ base: local.url, strictDownloads: true, workflowJson: '{}' })
    const parts: Buffer[] = []
    for await (const part of await comfy.download('p1', signal, local.url + '/view?filename=out.mp4')) parts.push(Buffer.from(part))
    expect(Buffer.concat(parts).equals(MP4)).toBe(true)
    // The same-origin request refuses redirects, so it cannot be bounced to another host.
    const bounce = await serve((_seen, res) => { res.writeHead(302, { location: 'http://169.254.169.254/' }); res.end() })
    const relay = videoHttp({ base: bounce.url + '/v1', key: 'secret', strictDownloads: true })
    await expect(relay.fetchUrl(bounce.url + '/v1/files/v.mp4', signal)).rejects.toThrow()
  })

  it('allocates a fresh video credential slot when replacing an active one', () => {
    const next = videoCredentialRefForWrite('google', undefined, 'DSH_VIDEO_GEN_GOOGLE_KEY', true)
    expect(next).toMatch(/^DSH_VIDEO_GEN_GOOGLE_KEY_[A-Z0-9]{24}$/)
    expect(videoCredentialRefForWrite('google', undefined, 'GEMINI_API_KEY', true)).toBe('DSH_VIDEO_GEN_GOOGLE_KEY')
  })

  it('releases only video-owned slots that no video row refers to', () => {
    const rows = videoRows({ videoChannels: {
      google: { model: 'omni', baseURL: 'https://g.example', keyRef: 'DSH_VIDEO_GEN_GOOGLE_KEY_NEW' },
      kling: { model: '', baseURL: 'https://kling.example', keyRef: undefined },
    } })
    expect(releasableVideoSlot('DSH_VIDEO_GEN_GOOGLE_KEY', rows)).toBe(true)
    expect(releasableVideoSlot('DSH_VIDEO_GEN_GOOGLE_KEY_NEW', rows)).toBe(false)
    // A row without an explicit reference still reads its default slot.
    expect(releasableVideoSlot('DSH_VIDEO_GEN_KLING_KEY', rows)).toBe(false)
    expect(releasableVideoSlot('GEMINI_API_KEY', rows)).toBe(false)
    expect(releasableVideoSlot('DSH_IMAGE_GEN_OPENAI_COMPAT_KEY', rows)).toBe(false)
    expect(releasableVideoSlot(undefined, rows)).toBe(false)
  })

  it('blocks only the video channels that share a credential reference', () => {
    const config = { videoChannels: {
      'openai-compat:a': { model: 'one', baseURL: 'https://a.example', keyRef: 'DSH_VIDEO_GEN_OPENAI_COMPAT_KEY_SHARED' },
      'openai-compat:b': { model: 'two', baseURL: 'https://b.example', keyRef: 'DSH_VIDEO_GEN_OPENAI_COMPAT_KEY_SHARED' },
      kling: { model: 'kling-4.0', baseURL: 'https://kling.example', keyRef: 'DSH_VIDEO_GEN_KLING_KEY' },
    } }
    expect(videoSources(config).map(source => [source.id, source.ready, Boolean(source.blocked)])).toEqual([
      ['openai-compat:a', false, true], ['openai-compat:b', false, true], ['kling', true, false],
    ])
    expect(() => selectVideoSource(config, 'openai-compat', 'b')).toThrow(/shares credential slot/i)
    expect(selectVideoSource(config, 'kling').id).toBe('kling')
  })
  const workflow = { name: 'wan-t2v', json: '{"1":{"inputs":{"text":"{{prompt}}"}},"2":{"class_type":"SaveVideo","inputs":{}}}', presetPrompt: 'film grain' }

  it('keeps a still-only graph out of video sources, including workflow overrides', () => {
    const still = { name: 'still', json: workflow.json.replace('SaveVideo', 'SaveImage') }
    const saved = { baseURL: 'http://localhost:8188', model: 'still', workflows: [still, workflow] }
    expect(videoSources({ videoChannels: { comfyui: saved } })).toEqual([])
    expect(videoSources({ comfyuiWorkflows: [still], comfyuiVideoWorkflow: 'still' })).toEqual([])
    const [source] = videoSources({ videoChannels: { comfyui: { ...saved, model: workflow.name } } })
    expect(() => source!.api('', 'still', signal)).toThrow(/MP4/)
  })

  it('distinguishes legacy video labels without changing ids or stored labels', () => {
    const settings = { label: 'Same', baseURL: 'https://relay.example', model: 'same-model' }
    const config = { videoChannels: { 'openai-compat:default': settings, 'openai-compat:b': { ...settings } } }
    expect(videoSources(config).map(s => [s.id, s.label])).toEqual([['openai-compat:default', '#1 · Same'], ['openai-compat:b', '#2 · Same']])
    expect(settings.label).toBe('Same')
  })
  const relay = { id: 'muse', label: 'Muse', keyRef: 'K', baseURL: 'https://relay.example/v1', model: '', videoModel: 'muse/muse-video', videoExtraBody: { metadata: {} } }

  it('reduces exact pixels to a ratio and leaves other values to the provider', () => {
    expect([videoRatio('1280x720'), videoRatio('1080*1920'), videoRatio(' 9:16 '), videoRatio('adaptive'), videoRatio(''), videoRatio()])
      .toEqual(['16:9', '9:16', '9:16', 'adaptive', undefined, undefined])
  })

  it('lists only sources with a video model and keeps provider settings attached', () => {
    expect(videoSources({})).toEqual([])
    const sources = videoSources({
      openaiCompatChannels: [relay], seedreamVideoModel: ' doubao-seedance-2-0-260128 ', klingVideoModel: 'kling-4.0', googleVideoModel: 'gemini-omni-1.2-flash',
      dashscopeVideoModel: 'wan3.0-video', comfyuiWorkflows: [workflow], comfyuiVideoWorkflow: 'wan-t2v', comfyuiTimeoutMs: 1_800_000,
      videoExtraBody: { seedream: { resolution: '1080p' } },
    })
    expect(sources.map(source => source.id)).toEqual(['openai-compat:muse', 'seedream', 'dashscope', 'kling', 'google', 'comfyui'])
    expect(sources[0]).toMatchObject({ channel: 'muse', keyRef: 'DSH_IMAGE_GEN_OPENAI_COMPAT_KEY_MUSE', model: 'muse/muse-video', extra: { metadata: {} }, timeoutMs: 600_000 })
    expect(sources[1]).toMatchObject({ label: 'Seedance', keyRef: 'ARK_API_KEY', model: 'doubao-seedance-2-0-260128', extra: { resolution: '1080p' }, ready: true })
    expect(sources[3]).toMatchObject({ keyRef: 'KLING_API_KEY', extra: {} })
    const comfy = sources[5]!
    expect(comfy).toMatchObject({ model: 'wan-t2v', timeoutMs: 1_800_000 })
    expect(comfy.keyRef).toBeUndefined()
    expect(comfy.prompt('a cat', 'wan-t2v')).toBe('film grain, a cat')
    expect(() => comfy.prompt('a cat', 'missing')).toThrow(/No ComfyUI workflow named "missing"/)
    expect(sources[1]!.prompt('a cat', 'm')).toBe('a cat')
  })

  it('does not expose a source until its endpoint is configured', () => {
    expect(videoSources({ videoChannels: { google: { model: 'gemini-omni-1.2-flash', baseURL: '' } } })).toEqual([])
    expect(videoSources({ videoChannels: { google: { model: 'gemini-omni-1.2-flash', baseURL: 'https://video.example' } } }).map(source => source.id)).toEqual(['google'])
  })

  it('keeps the selected video source independent of the image provider and relay', () => {
    const config = {
      provider: 'google' as const, googleVideoModel: 'gemini-omni-1.2-flash', videoSource: 'google',
      openaiCompatChannels: [relay], openaiCompatActiveChannel: 'muse',
    }
    expect(selectVideoSource(config).model).toBe('gemini-omni-1.2-flash')
    expect(selectVideoSource({ ...config, provider: 'openai' }).id).toBe('google')
    expect(selectVideoSource(config, undefined, 'muse').id).toBe('openai-compat:muse')
    const pinned = { ...config, videoSource: 'openai-compat:muse', openaiCompatActiveChannel: 'default', openaiCompatVideoModel: 'other' }
    expect(selectVideoSource(pinned).id).toBe('openai-compat:muse')
    expect(selectVideoSource(pinned, 'google').id).toBe('google')
    expect(selectVideoSource(pinned, 'openai-compat').id).toBe('openai-compat:muse')
    expect(() => selectVideoSource({ ...config, googleVideoModel: '' })).toThrow(/selected video source/i)
  })

  it('never lets an image selection resolve an ambiguous video request', () => {
    const videoChannels = {
      'openai-compat:alpha': { model: 'one', baseURL: 'https://alpha.example', keyRef: 'DSH_VIDEO_GEN_OPENAI_COMPAT_KEY_ALPHA' },
      'openai-compat:beta': { model: 'two', baseURL: 'https://beta.example', keyRef: 'DSH_VIDEO_GEN_OPENAI_COMPAT_KEY_BETA' },
    }
    for (const openaiCompatActiveChannel of ['alpha', 'beta']) {
      const config = { videoChannels, openaiCompatActiveChannel }
      expect(() => selectVideoSource(config)).toThrow(/Several video sources/)
      expect(() => selectVideoSource(config, 'openai-compat')).toThrow(/Several video sources/)
      expect(selectVideoSource({ ...config, videoSource: 'openai-compat:beta' }).model).toBe('two')
      expect(selectVideoSource(config, 'openai-compat', 'alpha').model).toBe('one')
    }
  })

  it('prefers an explicit choice and otherwise requires a unique video source', () => {
    const one = { seedreamVideoModel: 'seedance' }
    expect(selectVideoSource(one).id).toBe('seedream')
    expect(() => selectVideoSource({})).toThrow(/Set a video model/)
    expect(() => selectVideoSource(one, 'kling')).toThrow(/Kling video is not configured/)
    expect(() => selectVideoSource(one, 'seedream', 'muse')).toThrow(/only valid with provider=openai-compat/)
    expect(() => selectVideoSource(one, 'openai-compat')).toThrow(/OpenAI-compatible channel settings/)
    const many = { ...one, openaiCompatChannels: [relay], klingVideoModel: 'kling-4.0' }
    expect(() => selectVideoSource(many)).toThrow('Select one: provider=openai-compat channel=muse, provider=seedream, provider=kling')
    expect(selectVideoSource(many, 'openai-compat').id).toBe('openai-compat:muse')
    expect(selectVideoSource(many, undefined, 'muse').id).toBe('openai-compat:muse')
    expect(selectVideoSource(many, 'kling').id).toBe('kling')
    expect(() => selectVideoSource(many, undefined, 'default')).toThrow(/OpenAI-compatible channel settings/)
    expect(() => selectVideoSource(many, undefined, 'nope')).toThrow(/Unknown OpenAI-compatible channel/)
    expect(() => selectVideoSource({ ...many, openaiCompatActiveChannel: 'muse' })).toThrow(/Several video sources/)
    expect(() => selectVideoSource({ ...many, openaiCompatVideoModel: 'default-video', openaiCompatBaseURL: 'https://a.example/v1' })).toThrow(/Several video sources/)
  })

  it('uses independent credentials and endpoints for new video channels', () => {
    const sources = videoSources({
      googleEndpoint: 'https://image.example/google',
      googleVideoModel: 'legacy-google',
      videoChannels: {
        google: { model: 'gemini-omni-1.2-flash', baseURL: 'https://video.example/google', keyRef: 'DSH_VIDEO_GEN_GOOGLE_KEY' },
        'openai-compat:default': { model: 'relay/video', baseURL: 'https://video.example/relay', keyRef: 'DSH_VIDEO_GEN_OPENAI_COMPAT_KEY' },
      },
      openaiCompatBaseURL: 'https://image.example/relay',
      openaiCompatVideoModel: 'legacy-relay',
    })
    expect(sources.find(source => source.id === 'google')).toMatchObject({ model: 'gemini-omni-1.2-flash', keyRef: 'DSH_VIDEO_GEN_GOOGLE_KEY' })
    expect(videoRows({ videoChannels: { google: { model: 'gemini-omni-1.2-flash', baseURL: 'https://video.example/google', keyRef: 'DSH_VIDEO_GEN_GOOGLE_KEY' } }, googleEndpoint: 'https://image.example/google' }).find(row => row.id === 'google')).toMatchObject({ baseURL: 'https://video.example/google' })
    expect(sources.find(source => source.id === 'google')?.api).toBeTypeOf('function')
    expect(sources.find(source => source.id === 'openai-compat:default')).toMatchObject({ model: 'relay/video', keyRef: 'DSH_VIDEO_GEN_OPENAI_COMPAT_KEY' })
    expect(sources.find(source => source.id === 'google')?.ready).toBe(true)
    expect(videoSources({
      videoChannels: { comfyui: { model: 'wan-t2v', baseURL: 'http://localhost:8188', workflows: [workflow] } },
      comfyuiBaseURL: 'http://image.example/comfy',
    }).find(source => source.id === 'comfyui')).toMatchObject({ ready: true })
    expect(videoRows({ comfyuiVideoWorkflow: 'legacy', comfyuiBaseURL: 'http://legacy.example/comfy' }).find(row => row.id === 'comfyui')).toMatchObject({ baseURL: 'http://legacy.example/comfy' })
  })
})
