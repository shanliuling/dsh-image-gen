import type { Context } from '@deepseek-ai/cordis'
import { defineTool, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { mediaFolder, type Config } from './config.js'
import { getDshWorkspacesFull } from './workspace-save.js'
import { redactSecrets } from './redact.js'
import { VIDEO_PROVIDERS, type VideoAsset, type VideoProvider, type VideoStudioTask } from './shared.js'
import { connectFailure, transientFailure, type VideoApi, type VideoRequest } from './video-api.js'
import { mergeVideos } from './video-film.js'
import { parameterWarnings } from './video-mp4.js'
import { selectVideoSource, videoKey, VIDEO_TIMEOUT_MS } from './video-sources.js'
import { checkVideoPath, saveVideoBytes, readVideo, storeVideo, type StoredVideo } from './video-store.js'

const SUBMIT_ATTEMPTS = 3
const MAX_WAIT_SECONDS = 600

/** A finished upstream video is fetched again on its own, never generated again. */
export const VIDEO_DOWNLOAD = { idleMs: 60_000, timeoutMs: 600_000, attempts: 3 }

// DSH Jobs is optional on older hosts. Keep its runtime face local so image
// generation continues to load without a hard dependency on the 0.3 SDK.
interface Jobs {
  start(spec: {
    owner: string
    kind: string
    label: string
    toolCall: { callId: string; rootCallId: string }
    run(job: { updateProgress(line: string): void }): {
      cancel(): void
      done: Promise<{ status: 'completed' | 'failed' | 'killed'; detail?: string; result?: string }>
    }
  }): string
  /** Waiting through Jobs marks the settlement as collected, so no completion notice repeats it. */
  wait?(id: string, timeoutMs: number, caller?: string, signal?: AbortSignal): Promise<unknown>
}

export interface VideoTask {
  jobId?: string
  workspaceId?: string
  id: string
  owner: string
  model: string
  createdAt: number
  finishedAt?: number
  status: VideoStudioTask['status']
  progress?: number
  downloadedBytes?: number
  error?: string
  savedTo?: string
  asset?: VideoAsset
  warnings: string[]
  done?: Promise<unknown>
  controller: AbortController
}

export function snapshot(task: VideoTask) {
  const completed = task.status === 'completed'
  return {
    task_id: task.id, status: task.status, model: task.model, warnings: [...task.warnings],
    elapsed_seconds: Math.max(0, Math.floor(((task.finishedAt ?? Date.now()) - task.createdAt) / 1000)),
    ...(task.progress === undefined ? {} : { progress: task.progress }),
    ...(task.status === 'downloading' && task.downloadedBytes ? { downloaded_bytes: task.downloadedBytes } : {}),
    ...(task.error ? { error: task.error } : {}),
    ...(task.savedTo ? { saved_to: task.savedTo } : {}),
    ...(completed && task.asset ? { asset: task.asset } : {}),
  }
}

type Result = ReturnType<typeof snapshot>

const warningsSchema = { type: 'array', items: { type: 'string' }, required: true } as const
const videoSchema = { type: 'object', additionalProperties: false, properties: {
  filmId: { type: 'string' }, shotIndex: { type: 'integer' }, shotCount: { type: 'integer' },
  workspaceId: { type: 'string' },
  id: { type: 'string', required: true }, prompt: { type: 'string', required: true },
  model: { type: 'string', required: true }, createdAt: { type: 'number', required: true },
  seconds: { type: 'number', required: true }, width: { type: 'integer', required: true },
  height: { type: 'integer', required: true }, bytes: { type: 'integer', required: true }, warnings: warningsSchema,
} } as const
const statusSchema = { type: 'object', additionalProperties: false, properties: {
  task_id: { type: 'string', required: true }, status: { type: 'string', required: true },
  elapsed_seconds: { type: 'integer', required: true }, model: { type: 'string', required: true },
  progress: { type: 'number' }, downloaded_bytes: { type: 'integer' }, error: { type: 'string' }, saved_to: { type: 'string' },
  warnings: warningsSchema, asset: videoSchema,
} } as const

const NO_EDITING = 'Do not edit, add music, narration or subtitles yourself unless the user asks.'

function submittedOutput() {
  return {
    schema: statusSchema,
    render: (_args: unknown, value: Result) => [{ type: 'text' as const, text: JSON.stringify({
      ...value, ...(value.error ? {} : { message: 'Submitted. Do not regenerate. Submit any other clips now, then call video_result once with every task_id and wait_seconds=600. Do not poll with job_output or sleep.' }),
    }) }],
    presentationMeta: () => ({ kind: 'dsh-video-status' }),
  } as const
}

interface Delivery { videos: Result[]; message: string }

function deliveryOutput() {
  return {
    schema: { type: 'object', additionalProperties: false, properties: {
      videos: { type: 'array', items: statusSchema, required: true }, message: { type: 'string', required: true },
    } },
    render: (_args: unknown, value: Delivery) => [{ type: 'text' as const, text: JSON.stringify(value) }],
    presentationMeta: (_args: unknown, value: Delivery) => {
      const assets = value.videos.flatMap(video => video.asset ? [{ ...video.asset }] : [])
      return assets.length ? { kind: 'dsh-video', assets } : { kind: 'dsh-video-status' }
    },
  } as const
}

function deliveryMessage(videos: Result[]): string {
  const count = (status: string[]) => videos.filter(video => status.includes(video.status)).length
  const running = count(['submitting', 'processing', 'downloading'])
  const failed = count(['failed', 'timeout'])
  const done = count(['completed'])
  const parts: string[] = []
  if (done) parts.push(done === 1 ? 'One video delivered in the chat player and Gallery.' : `${done} videos delivered together in one chat card and Gallery.`)
  if (running) parts.push(`${running} still generating. Call video_result again with only those task_ids and wait_seconds=600. Do not resubmit them.`)
  if (failed) parts.push(`${failed} failed. If the error looks temporary (network, busy server or timeout), resubmit only those clips with generate_video, then call video_result with their new task_ids. If the provider reports a quota, billing or content-policy limit, stop and tell the user; do not look for other tools, settings or source code to work around it.`)
  if (done > 1 && !running && !failed) parts.push('If these clips tell one story, call merge_videos once with every clip task_id in story order.')
  parts.push('Report warnings. ' + NO_EDITING)
  return parts.join(' ')
}

interface MergeResult { film: VideoAsset; clips: VideoAsset[]; saved_to?: string; message: string }

function mergeOutput() {
  return {
    schema: { type: 'object', additionalProperties: false, properties: {
      film: { ...videoSchema, required: true }, clips: { type: 'array', items: videoSchema, required: true },
      saved_to: { type: 'string' }, message: { type: 'string', required: true },
    } },
    render: (_args: unknown, value: MergeResult) => [{ type: 'text' as const, text: JSON.stringify(value) }],
    presentationMeta: (_args: unknown, value: MergeResult) => ({ kind: 'dsh-video-film', film: { ...value.film }, clips: value.clips.map(clip => ({ ...clip })) }),
  } as const
}

export function videoTarget(config: Config, id: string, root?: string, path?: string) {
  if (!root || (!path && config.saveVideoToWorkspace === false)) return undefined
  return { root, path: path ?? mediaFolder(config.workspaceFolder, 'videos') + '/video-' + id + '.mp4' }
}

// Only a request that never connected is sent again, so a retry cannot start a second paid task.
async function submit(api: VideoApi, request: VideoRequest, signal: AbortSignal, progress: (line: string) => void) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await api.submit(request, AbortSignal.any([signal, AbortSignal.timeout(30_000)]))
    } catch (cause) {
      if (attempt >= SUBMIT_ATTEMPTS || signal.aborted || !connectFailure(cause)) throw cause
      progress(`Connection failed, retrying (${attempt + 1}/${SUBMIT_ATTEMPTS})`)
      await delay(2000 * attempt, undefined, { signal })
    }
  }
}

async function download(ctx: Context, api: VideoApi, task: VideoTask, id: string, url: string | undefined, cancel: AbortSignal,
  progress: (line: string) => void, target?: { root: string; path: string }) {
  const deadline = AbortSignal.timeout(VIDEO_DOWNLOAD.timeoutMs)
  for (let attempt = 1; ; attempt++) {
    const idle = new AbortController()
    let timer = setTimeout(() => idle.abort(), VIDEO_DOWNLOAD.idleMs)
    const signal = AbortSignal.any([cancel, deadline, idle.signal])
    task.downloadedBytes = 0
    try {
      const data = await api.download(id, signal, url)
      let reported = 0
      async function* tracked() {
        for await (const chunk of data) {
          clearTimeout(timer)
          timer = setTimeout(() => idle.abort(), VIDEO_DOWNLOAD.idleMs)
          const bytes = task.downloadedBytes = (task.downloadedBytes ?? 0) + chunk.byteLength
          if (bytes - reported >= 1024 * 1024) {
            reported = bytes
            progress('Downloading MP4 ' + (bytes / 1048576).toFixed(1) + ' MB')
          }
          yield chunk
        }
        clearTimeout(timer)
      }
      return await saveVideoBytes(ctx, tracked(), signal, target)
    } catch (cause) {
      cancel.throwIfAborted()
      if (deadline.aborted) throw new Error(`Video download did not finish within ${VIDEO_DOWNLOAD.timeoutMs / 60_000} minutes. The video was generated upstream.`)
      const stalled = idle.signal.aborted
      if (attempt >= VIDEO_DOWNLOAD.attempts || !(stalled || transientFailure(cause))) {
        if (stalled) throw new Error(`Video download stalled with no data for ${VIDEO_DOWNLOAD.idleMs / 1000}s in ${attempt} attempts. The video was generated upstream.`)
        throw cause
      }
      progress(`Download ${stalled ? 'stalled' : 'failed'}, retrying (${attempt + 1}/${VIDEO_DOWNLOAD.attempts})`)
    } finally {
      clearTimeout(timer)
    }
  }
}

// The generation timeout ends polling. Downloading and merging follow their own limits and only stop on cancel.
async function generate(ctx: Context, config: Config, api: VideoApi, task: VideoTask, request: VideoRequest,
  signal: AbortSignal, cancel: AbortSignal, progress: (line: string) => void, root?: string, path?: string): Promise<void> {
  const submitted = await submit(api, request, signal, progress)
  let state: Awaited<ReturnType<typeof api.poll>> = submitted
  let interval = 5000
  let retries = 0
  while (true) {
    signal.throwIfAborted()
    for (const warning of state.warnings) if (!task.warnings.includes(warning)) task.warnings.push(warning)
    if (state.status === 'completed') break
    task.status = 'processing'
    if (typeof state.progress === 'number' && state.progress >= 0 && state.progress <= 100) task.progress = state.progress
    progress(task.progress === undefined ? state.status : state.status + ' ' + task.progress + '%')
    await delay(interval, undefined, { signal })
    interval = Math.min(10000, interval * 1.5)
    try {
      state = await api.poll(submitted.id, AbortSignal.any([signal, AbortSignal.timeout(30_000)]))
      retries = 0
    } catch (cause) {
      if (++retries > 3 || !transientFailure(cause)) throw cause
    }
  }
  task.status = 'downloading'
  delete task.progress
  progress('Downloading MP4')
  const { source, info, warning } = await download(ctx, api, task, submitted.id, state.url, cancel, progress, videoTarget(config, task.id, root, path))
  if (warning) task.warnings.push(warning)
  if (!root && config.saveVideoToWorkspace !== false) task.warnings.push('No active workspace. The video was saved in DSH attachments.')
  if (source.savedTo) task.savedTo = source.savedTo
  task.warnings.push(...parameterWarnings(info, request.size, request.seconds))
  const asset = { ...(task.workspaceId ? { workspaceId: task.workspaceId } : {}), id: task.id, model: task.model, prompt: request.prompt, createdAt: task.createdAt, ...info, warnings: task.warnings }
  await storeVideo({ owner: task.owner, asset, ...source, elapsed: snapshot(task).elapsed_seconds })
  task.asset = asset
  task.status = 'completed'
  task.progress = 100
}

function restored(record: StoredVideo): Result {
  const { asset, savedTo } = record
  return { task_id: asset.id, model: asset.model, status: 'completed', asset, progress: 100,
    warnings: asset.warnings, elapsed_seconds: record.elapsed, ...(savedTo ? { saved_to: savedTo } : {}) }
}

function ownerOf(exec: ToolRunContext): string {
  if (!exec.agent?.id) throw new Error('Video tools require a live DSH session')
  return exec.agent.id
}

export function videoTasks<T extends VideoTask = VideoTask>(ctx: Context) {
  const tasks = new Map<string, T>()
  ctx.effect(() => async () => {
    for (const task of tasks.values()) if (!task.finishedAt) task.controller.abort()
    await Promise.allSettled([...tasks.values()].map(task => task.done))
  }, 'dsh-image-gen: video tasks')

  return tasks
}

interface VideoInput {
  workspaceId?: string
  prompt: string
  provider?: VideoProvider
  channel?: string
  model?: string
  seconds?: string
  size?: string
}

export async function prepareVideo(ctx: Context, config: Config, owner: string, args: VideoInput) {
  if (!args.prompt.trim()) throw new Error('Video prompt cannot be blank')
  if (args.seconds !== undefined && !/^[1-9]\d*$/.test(args.seconds)) throw new Error('seconds must be a positive integer string')
  if (args.size !== undefined && !args.size.trim()) throw new Error('size cannot be blank')
  const source = selectVideoSource(config, args.provider, args.channel)
  const model = (args.model ?? source.model).trim()
  if (!model || !source.ready) throw new Error(`Set the ${source.label} video model and address in Settings > Plugins > Image generation first.`)
  if (!ctx.attachments.saveFileStream || !ctx.attachments.fileHostPath) throw new Error('Video generation needs DSH local file attachments')
  const stored = await videoKey(ctx, source)
  if (stored === undefined) throw new Error(`generate_video requires the ${source.label} API key; configure it in Settings > Plugins > Image generation.`)
  const key: string = stored
  const createdAt = Date.now()
  const task: VideoTask = { ...(args.workspaceId ? { workspaceId: args.workspaceId } : {}), id: randomUUID(), owner, model, createdAt, status: 'submitting', controller: new AbortController(), warnings: [] }
  const request = { prompt: source.prompt(args.prompt, model), model, extra: source.extra, ...(args.size ? { size: args.size.trim() } : {}), ...(args.seconds ? { seconds: args.seconds } : {}) }
  return { task, run }

  function run(progress: (line: string) => void, root?: string, path?: string) {
    const timeout = AbortSignal.timeout(source.timeoutMs)
    const signal = AbortSignal.any([timeout, task.controller.signal])
    const done = Promise.resolve().then(() => generate(ctx, config, source.api(key, model, signal), task, request, signal, task.controller.signal, progress, root, path))
      .then(() => ({ status: 'completed' as const, result: `Call video_result with task_ids ["${task.id}"] to deliver the video.` }))
      .catch((cause: unknown) => {
        const timedOut = timeout.aborted && task.status !== 'downloading'
        delete task.progress
        task.status = timedOut ? 'timeout' : 'failed'
        task.error = timedOut ? `Video task timed out after ${Math.round(source.timeoutMs / 60_000)} minutes` : task.controller.signal.aborted
          ? 'Local tracking stopped. The upstream task may still run.' : redactSecrets((cause as Error).message ?? String(cause), key).slice(0, 800)
        if ((request.seconds && /\bseconds\b/i.test(task.error)) || (request.size && /\bsize\b/i.test(task.error))) {
          task.warnings.push('The provider reported a problem with the requested video parameters. No automatic resubmission was made.')
        }
        return { status: task.controller.signal.aborted ? 'killed' as const : 'failed' as const, detail: task.error }
      }).finally(() => { task.finishedAt = Date.now() })
    task.done = done
    return { cancel: () => task.controller.abort(), done }
  }
}

export function registerVideoTools(ctx: Context, current: () => Config): void {
  const jobs = ctx.get('jobs') as Jobs
  const tasks = videoTasks(ctx)

  ctx.tools.register(defineTool({
    name: 'generate_video',
    description: 'Generate one MP4 clip only on an explicit video request. This may incur charges and takes several minutes. Generate directly from the user request; do not inspect the workspace or earlier projects first. Returns a task_id immediately. For a story, submit every clip first, then call video_result once with all task_ids and wait_seconds=600; the clips appear together in one chat card. Then call merge_videos once to join them. Never submit again to check progress.',
    parameters: {
      prompt: { type: 'string', required: true, description: 'Describe the video and motion.' },
      provider: { type: 'string', enum: [...VIDEO_PROVIDERS], description: 'OMIT unless the user names a video provider. Omission uses the active relay channel or the only configured video source.' },
      channel: { type: 'string', description: 'Configured OpenAI-compatible channel ID. Only meaningful with provider=openai-compat. Omit to choose the active or only video channel.' },
      model: { type: 'string', description: 'Optional video model override. With provider=comfyui, the name of an imported workflow.' },
      size: { type: 'string', description: 'Aspect ratio or dimensions, e.g. 9:16. Use the same value for clips that will be joined.' },
      seconds: { type: 'string', description: 'Requested duration in seconds, e.g. 8.' },
      path: { type: 'string', description: 'Optional relative .mp4 export path inside the workspace.' },
    },
    output: submittedOutput(),
    async execute(args, exec): Promise<Result> {
      const owner = ownerOf(exec)
      if (args.path !== undefined) {
        checkVideoPath(args.path)
        if (!exec.agent?.session.header.cwd) throw new Error('Cannot save path without a session workspace')
      }
      const session = exec.agent?.session.header
      const workspace = session?.id && (await getDshWorkspacesFull()).find(ws => ws.sessionIds.includes(session.id))
      const { task, run } = await prepareVideo(ctx, current(), owner, {
        ...args, ...(workspace ? { workspaceId: workspace.workspaceId } : {}),
      })
      exec.signal.throwIfAborted()
      for (const [id, item] of tasks) if (item.finishedAt && task.createdAt - item.finishedAt > VIDEO_TIMEOUT_MS) tasks.delete(id)
      const root = session?.cwd
      task.jobId = jobs.start({
        owner, kind: 'video', label: 'Video ' + task.id, toolCall: { callId: exec.callId, rootCallId: exec.rootCallId },
        run(job) {
          // A tool signal ends with its call. Only the job owns the long-running HTTP requests.
          return run(line => job.updateProgress(line), root, args.path)
        },
      })
      tasks.set(task.id, task)
      return snapshot(task)
    },
  }))

  ctx.tools.register(defineTool({
    name: 'video_result',
    description: 'Wait for video tasks in this session and deliver every finished clip together in one chat card and Gallery. Pass all pending task_ids in one call with wait_seconds=600 instead of polling. Never resubmits a generation request.',
    parameters: {
      task_ids: { type: 'array', items: { type: 'string' }, required: true, description: 'task_ids returned by generate_video (1-32).' },
      wait_seconds: { type: 'integer', description: `Wait up to ${MAX_WAIT_SECONDS} seconds for all listed tasks to finish. Omit for an immediate status check.` },
    },
    output: deliveryOutput(),
    async execute(args, exec): Promise<Delivery> {
      const owner = ownerOf(exec)
      const ids = [...new Set(args.task_ids.map(id => id.trim()))]
      if (ids.length < 1 || ids.length > 32) throw new Error('task_ids must list 1 to 32 tasks')
      const wait = args.wait_seconds ?? 0
      if (!Number.isInteger(wait) || wait < 0 || wait > MAX_WAIT_SECONDS) throw new Error(`wait_seconds must be between 0 and ${MAX_WAIT_SECONDS}`)
      const live: VideoTask[] = []
      const stored = new Map<string, StoredVideo>()
      for (const id of ids) {
        const task = tasks.get(id)
        if (task?.owner === owner) { live.push(task); continue }
        const record = await readVideo(id)
        if (record?.owner !== owner) throw new Error(`Unknown video task in this session: ${id}`)
        stored.set(id, record)
      }
      const pending = live.filter(task => !task.finishedAt)
      if (wait && pending.length) {
        const stop = new AbortController()
        const signal = AbortSignal.any([exec.signal, stop.signal])
        const settled = (task: VideoTask) => task.jobId && jobs.wait
          ? jobs.wait(task.jobId, wait * 1000, owner, signal).catch(() => task.done)
          : task.done
        try {
          await Promise.race([Promise.all(pending.map(settled)), delay(wait * 1000, undefined, { signal })])
        } finally { stop.abort() }
      }
      const videos = ids.map(id => stored.has(id) ? restored(stored.get(id)!) : snapshot(tasks.get(id)!))
      return { videos, message: deliveryMessage(videos) }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'merge_videos',
    description: 'Join finished clips from this session into one MP4 film with their original audio, shown as a separate film card at the end of the chat. Call once after video_result has delivered every clip.',
    parameters: {
      task_ids: { type: 'array', items: { type: 'string' }, required: true, description: 'Finished clip task_ids in story order (2-32). Use the replacement task_id for any regenerated clip.' },
      title: { type: 'string', required: true, description: 'Short film title.' },
    },
    output: mergeOutput(),
    async execute(args, exec): Promise<MergeResult> {
      const owner = ownerOf(exec)
      const ids = args.task_ids.map(id => id.trim())
      const title = args.title.trim()
      if (ids.length < 2 || ids.length > 32 || new Set(ids).size !== ids.length) throw new Error('task_ids must list 2 to 32 different clips')
      if (!title || title.length > 150) throw new Error('title must be 1 to 150 characters')
      const clips: VideoAsset[] = []
      const missing: string[] = []
      for (const id of ids) {
        const task = tasks.get(id)
        const asset = task?.owner === owner ? task.asset : await readVideo(id).then(record => record?.owner === owner ? record.asset : undefined)
        if (asset) clips.push(asset)
        else missing.push(id)
      }
      if (missing.length) throw new Error('These task_ids have no finished video in this session: ' + missing.join(', ') + '. Wait for them with video_result first.')
      const id = randomUUID()
      const record = await mergeVideos(ctx, { id, title }, owner, clips, exec.signal, videoTarget(current(), id, exec.agent?.session.header.cwd))
      return {
        film: record.asset, clips, ...(record.savedTo ? { saved_to: record.savedTo } : {}),
        message: 'The film is shown at the end of the chat and saved to Gallery with its original audio. Do not merge it again. Report warnings. ' + NO_EDITING,
      }
    },
  }))
}
