import type { Context } from '@deepseek-ai/cordis'
import { defineTool, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { mediaFolder, type Config } from './config.js'
import { getDshWorkspacesFull } from './workspace-save.js'
import { redactSecrets } from './redact.js'
import { type VideoStudioInput, VIDEO_PROVIDERS, videoQuotaExhausted, type VideoAsset, type VideoProvider, type VideoStudioTask } from './shared.js'
import { connectFailure, transientFailure, videoRatio, VideoTaskFailed, type VideoApi, type VideoRequest } from './video-api.js'
import { mergeVideos } from './video-film.js'
import { readVideoFrames, type VideoImages } from './video-reference.js'
import { conversationFrame, findReferenceImage } from './reference-image.js'
import { durationRange, validateTimings } from './video-plan.js'
import { parameterWarnings } from './video-mp4.js'
import { providerTransport } from './provider-transport.js'
import { pendingWork, removePending, savePending, type PendingFilm, type PendingWork } from './video-pending.js'
import { selectVideoSource, videoKey, VIDEO_TIMEOUT_MS, type VideoSource } from './video-sources.js'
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
  reference?: VideoStudioInput['reference']
  firstFrame?: VideoStudioInput['firstFrame']
  lastFrame?: VideoStudioInput['lastFrame']
  jobId?: string
  quotaFailure?: PromiseWithResolvers<void>
  clips?: VideoAsset[]
  shotCount?: number
  shot?: { filmId: string; shotIndex: number; shotCount: number }
  workspaceId?: string
  provider?: VideoProvider
  channel?: string
  size?: string
  id: string
  owner: string
  model: string
  /** Captured source identity. It is never recomputed from mutable settings while a task runs. */
  sourceEndpoint?: string
  sourceKeyRef?: string
  /** Video plan that owns this task. */
  planId?: string
  /** The provider accepted work that can still be finished without a new paid request. */
  resumable?: boolean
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
    ...(task.resumable && task.finishedAt ? { resumable: true } : {}),
    ...(task.savedTo ? { saved_to: task.savedTo } : {}),
    ...(task.shotCount ? { shot_count: task.shotCount, finished_shots: task.clips?.length ?? 0 } : {}),
    ...(task.clips?.length ? { clips: task.clips } : {}),
    ...(completed && task.asset ? { asset: task.asset } : {}),
  }
}

type Result = ReturnType<typeof snapshot>

const warningsSchema = { type: 'array', items: { type: 'string' }, required: true } as const
const videoSchema = { type: 'object', additionalProperties: false, properties: {
  filmId: { type: 'string' }, shotIndex: { type: 'integer' }, shotCount: { type: 'integer' },
  workspaceId: { type: 'string' }, provider: { type: 'string' }, channel: { type: 'string' }, size: { type: 'string' },
  requestedSeconds: { type: 'string' },
  id: { type: 'string', required: true }, prompt: { type: 'string', required: true },
  model: { type: 'string', required: true }, createdAt: { type: 'number', required: true },
  seconds: { type: 'number', required: true }, width: { type: 'integer', required: true },
  height: { type: 'integer', required: true }, bytes: { type: 'integer', required: true }, warnings: warningsSchema,
} } as const
const statusSchema = { type: 'object', additionalProperties: false, properties: {
  task_id: { type: 'string', required: true }, status: { type: 'string', required: true },
  elapsed_seconds: { type: 'integer', required: true }, model: { type: 'string', required: true },
  progress: { type: 'number' }, downloaded_bytes: { type: 'integer' }, error: { type: 'string' }, resumable: { type: 'boolean' }, saved_to: { type: 'string' },
  warnings: warningsSchema, asset: videoSchema,
  shot_count: { type: 'integer' }, finished_shots: { type: 'integer' }, clips: { type: 'array', items: videoSchema },
} } as const

const NO_EDITING = 'Do not edit, add music, narration or subtitles yourself unless the user asks.'

function submittedOutput() {
  return {
    schema: { ...statusSchema, properties: { ...statusSchema.properties, job_id: { type: 'string', required: true } } },
    render: (_args: unknown, { job_id: _id, ...value }: Result & { job_id: string }) => [{ type: 'text' as const, text: JSON.stringify({
      ...value, ...(value.error ? {} : { message: 'Submitted. Now call video_result once with every task_id in task_ids. It waits for completion. Do not regenerate, poll, inspect files or run shell commands.' }),
    }) }],
    presentationMeta: (_args: unknown, value: Result & { job_id: string }) => ({ kind: 'dsh-video-status', jobId: value.job_id }),
  } as const
}

interface Delivery { videos: Result[]; message: string }

function deliveryOutput() {
  return {
    schema: { type: 'object', additionalProperties: false, properties: {
      videos: { type: 'array', items: statusSchema, required: true }, message: { type: 'string', required: true },
    } },
    // Keep shot prompts in the presentation payload, out of the next model turn.
    render: (_args: unknown, value: Delivery) => [{ type: 'text' as const, text: JSON.stringify({
      message: value.message,
      videos: value.videos.map(({ clips, ...video }) => clips && !video.asset
        ? { ...video, originals: clips.map(clip => ({ id: clip.id, shot: clip.shotIndex })) }
        : video),
    }) }],
    presentationMeta: (_args: unknown, value: Delivery) => {
      const [only] = value.videos
      if (value.videos.length === 1 && only?.asset && only.clips?.length) {
        return { kind: 'dsh-video-film', film: { ...only.asset }, clips: only.clips.map(clip => ({ ...clip })) }
      }
      const assets = value.videos.flatMap(video => video.asset ? [{ ...video.asset }] : (video.clips ?? []).map(clip => ({ ...clip })))
      return assets.length ? { kind: 'dsh-video', assets } : { kind: 'dsh-video-status' }
    },
  } as const
}

function deliveryMessage(videos: Result[]): string {
  const count = (status: string[]) => videos.filter(video => status.includes(video.status)).length
  const running = count(['submitting', 'processing', 'downloading'])
  const resumable = videos.filter(video => video.resumable).length
  const failed = count(['failed', 'timeout']) - resumable
  const done = count(['completed'])
  const parts: string[] = []
  if (videos.length === 1 && videos[0]?.asset && videos[0].clips?.length) {
    return 'Finished film and original clips delivered in one player and Gallery. Report warnings and finish. Do not merge, inspect or present again. ' + NO_EDITING
  }
  if (done) parts.push(done === 1 ? 'One video delivered in the chat player and Gallery.' : `${done} videos delivered together in one chat card and Gallery.`)
  if (running) parts.push(`${running} still generating. Call video_result again with only those task_ids and wait_seconds=600. Do not resubmit them.`)
  if (resumable) parts.push(`${resumable} stopped being tracked, but the provider accepted the request and may still finish it. Ask the user whether to keep waiting. If yes, call video_result again with the same task_ids. That only tracks the accepted task. It never resubmits or charges again.`)
  if (failed) parts.push(`${failed} failed. Report the error and stop. Finished clips are preserved. Do not resubmit a paid task without the user asking, or try shell commands or other tools.`)
  if (done > 1 && !running && !failed && !videos.some(video => video.clips)) parts.push('If these clips tell one story, call merge_videos once with every clip task_id in story order.')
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

/** What a stored clip records about its request. */
interface ClipRequest { prompt: string; size?: string; seconds?: string }

// Submit one paid task and record its upstream ID before tracking it, so a
// restart or a tracking failure can follow the same task instead of paying again.
async function generate(ctx: Context, config: Config, api: VideoApi, task: VideoTask, request: VideoRequest,
  signal: AbortSignal, cancel: AbortSignal, progress: (line: string) => void, root?: string, path?: string): Promise<void> {
  const target = videoTarget(config, task.id, root, path)
  const submitted = await submit(api, request, signal, progress)
  if (!submitted.ephemeral) {
    await savePending({
      kind: 'clip', id: task.id, owner: task.owner, remoteId: submitted.id, provider: task.provider!, model: task.model,
      endpoint: task.sourceEndpoint ?? '', prompt: request.prompt, createdAt: task.createdAt,
      ...(task.channel ? { channel: task.channel } : {}), ...(task.sourceKeyRef ? { keyRef: task.sourceKeyRef } : {}),
      ...(request.size ? { size: request.size } : {}), ...(request.seconds ? { seconds: request.seconds } : {}),
      ...(task.reference ? { reference: task.reference } : {}), ...(task.workspaceId ? { workspaceId: task.workspaceId } : {}),
      ...(task.firstFrame ? { firstFrame: task.firstFrame } : {}), ...(task.lastFrame ? { lastFrame: task.lastFrame } : {}),
      ...(task.shot ? { shot: task.shot } : {}), ...(target ? { target } : {}), ...(task.planId ? { planId: task.planId } : {}),
    }).catch(() => {
      // The paid task is already running upstream. Keep tracking it in this process.
      task.warnings.push('Could not save the recovery record. This task cannot be tracked again after DSH restarts.')
    })
  }
  await track(ctx, config, api, task, submitted.id, submitted, request, signal, cancel, progress, target)
}

// Follow an accepted upstream task to a stored video. It never submits. The
// generation timeout ends polling. Downloading follows its own limits and only stops on cancel.
async function track(ctx: Context, config: Config, api: VideoApi, task: VideoTask, remoteId: string,
  first: Awaited<ReturnType<typeof api.poll>> | undefined, request: ClipRequest,
  signal: AbortSignal, cancel: AbortSignal, progress: (line: string) => void, target?: { root: string; path: string }): Promise<void> {
  try {
    let state = first
    let url: string | undefined
    let interval = 5000
    let retries = 0
    while (true) {
      signal.throwIfAborted()
      if (state) {
        for (const warning of state.warnings) if (!task.warnings.includes(warning)) task.warnings.push(warning)
        if (state.status === 'completed') {
          url = state.url
          break
        }
        task.status = 'processing'
        if (typeof state.progress === 'number' && state.progress >= 0 && state.progress <= 100) task.progress = state.progress
        progress(task.progress === undefined ? state.status : state.status + ' ' + task.progress + '%')
        await delay(interval, undefined, { signal })
        interval = Math.min(10000, interval * 1.5)
      }
      try {
        state = await api.poll(remoteId, AbortSignal.any([signal, AbortSignal.timeout(30_000)]))
        retries = 0
      } catch (cause) {
        if (++retries > 3 || !transientFailure(cause) || videoQuotaExhausted((cause as Error).message)) throw cause
        if (!state) await delay(interval, undefined, { signal })
      }
    }
    task.status = 'downloading'
    delete task.progress
    progress('Downloading MP4')
    const { source, info, warning } = await download(ctx, api, task, remoteId, url, cancel, progress, target)
    if (warning) task.warnings.push(warning)
    if (!target && config.saveVideoToWorkspace !== false) task.warnings.push('No active workspace. The video was saved in DSH attachments.')
    if (source.savedTo) task.savedTo = source.savedTo
    task.warnings.push(...parameterWarnings(info, request.size, request.seconds))
    const asset = { ...task.shot, ...(task.workspaceId ? { workspaceId: task.workspaceId } : {}),
      ...(task.provider ? { provider: task.provider } : {}), ...(task.channel ? { channel: task.channel } : {}),
      ...(task.size ? { size: task.size } : {}), ...(request.seconds ? { requestedSeconds: request.seconds } : {}),
      id: task.id, model: task.model, prompt: request.prompt,
      createdAt: task.createdAt, ...info, warnings: task.warnings }
    await storeVideo({ owner: task.owner, ...(task.reference ? { reference: task.reference } : {}), asset, ...source, elapsed: snapshot(task).elapsed_seconds })
    task.asset = asset
    task.status = 'completed'
    task.progress = 100
  } catch (cause) {
    // A task the provider failed or no longer knows cannot be tracked again.
    const status = (cause as { status?: number }).status
    if (cause instanceof VideoTaskFailed || status === 404 || status === 410) await removePending(task.id).catch(() => {})
    throw cause
  }
  await removePending(task.id).catch(() => {})
}

async function restored(record: StoredVideo): Promise<Result> {
  const { asset, savedTo } = record
  const clips: VideoAsset[] = []
  for (const id of record.clipIds ?? []) {
    const clip = await readVideo(id)
    if (clip?.owner === record.owner) clips.push(clip.asset)
  }
  return { ...(clips.length ? { clips, shot_count: record.clipIds!.length, finished_shots: clips.length } : {}),
    task_id: asset.id, model: asset.model, status: 'completed', asset, progress: 100,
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
  reference?: VideoStudioInput['reference']
  firstFrame?: VideoStudioInput['firstFrame']
  lastFrame?: VideoStudioInput['lastFrame']
  shotFrames?: VideoStudioInput['shotFrames']
  shotSeconds?: number[]
  reuse?: ReadonlyMap<number, VideoAsset>
  workspaceId?: string
  prompt: string
  shots?: string[]
  provider?: VideoProvider
  channel?: string
  model?: string
  seconds?: string
  size?: string
  /** Video plan that owns this work. */
  planId?: string
  /** Persist a paid shot before another shot can be submitted. */
  persist?: () => Promise<void>
}

export async function prepareVideo(ctx: Context, config: Config, owner: string, args: VideoInput) {
  if (!args.prompt.trim()) throw new Error('Video prompt cannot be blank')
  if (args.seconds !== undefined && !/^[1-9]\d*$/.test(args.seconds)) throw new Error('seconds must be a positive integer string')
  if (args.size !== undefined && !args.size.trim()) throw new Error('size cannot be blank')
  const source = selectVideoSource(config, args.provider, args.channel)
  const model = (args.model ?? source.model).trim()
  validateTimings(durationRange(source.provider, model), args.shots, args.shotSeconds, args.seconds)
  if (source.provider === 'google') {
    const ratio = videoRatio(args.size)
    if (ratio !== undefined && ratio !== '16:9' && ratio !== '9:16') {
      throw new Error('Gemini Omni video supports 16:9 or 9:16 only.')
    }
  }
  if (!model || !source.ready) throw new Error(`Set the ${source.label} video model and address in the Video Generation plugin settings first.`)
  // Seedance and Wan deliver every result from a CDN link. Strict downloads
  // cannot pin that link through a proxy, so refuse before paying for a video
  // that could never be downloaded.
  if (config.strictImageDownloads === true && (source.provider === 'seedream' || source.provider === 'dashscope')
    && providerTransport(config.providerProxies, source.provider)?.proxied) {
    throw new Error(`Strict downloads cannot fetch ${source.label} results through a provider proxy. Set this provider's proxy to Direct or Inherit, or turn off strict downloads.`)
  }
  if (!ctx.attachments.saveFileStream || !ctx.attachments.fileHostPath) throw new Error('Video generation needs DSH local file attachments')
  const stored = await videoKey(ctx, source)
  if (stored === undefined) throw new Error(`generate_video requires the ${source.label} API key; configure it in the Video Generation plugin settings.`)
  const frames = await readVideoFrames(ctx, args, source.provider, model, source.customProtocol)
  return videoRunner(ctx, config, owner, source, stored, model, args, frames)
}

/**
 * Finish a task the provider already accepted: poll and download its upstream
 * tasks, and join a film once every clip is stored. Nothing is submitted, so
 * this cannot charge again. The channel must still use the endpoint captured
 * at submission, so the key is never sent anywhere else. The channel's current
 * key is used, so a rotated key keeps working.
 * @param persist - called after each recovered shot, like {@link VideoInput.persist}.
 * @returns undefined when the task has nothing left that can be finished this way.
 */
export async function resumeVideo(ctx: Context, config: Config, owner: string, id: string, persist?: () => Promise<void>) {
  const work = await pendingWork(owner, id)
  if (!work) return undefined
  const head = work.film ?? work.clips[0]!
  const source = selectVideoSource(config, head.provider, head.channel)
  if (source.baseURL !== head.endpoint) {
    throw new Error(`The ${source.label} video channel changed after this task was submitted. Restore its endpoint to finish the upstream task without paying again.`)
  }
  if (!ctx.attachments.saveFileStream || !ctx.attachments.fileHostPath) throw new Error('Video generation needs DSH local file attachments')
  const key = await videoKey(ctx, source)
  if (key === undefined) throw new Error(`Tracking this video requires the ${source.label} API key; configure it in the Video Generation plugin settings.`)
  return videoRunner(ctx, config, owner, source, key, head.model, {
    prompt: head.prompt, provider: head.provider, model: head.model,
    ...(head.channel ? { channel: head.channel } : {}), ...(head.size ? { size: head.size } : {}),
    ...(head.seconds ? { seconds: head.seconds } : {}), ...(head.reference ? { reference: head.reference } : {}),
    ...(head.workspaceId ? { workspaceId: head.workspaceId } : {}), ...(head.planId ? { planId: head.planId } : {}),
    ...(work.film ? { shots: work.film.shots, ...(work.film.shotSeconds ? { shotSeconds: work.film.shotSeconds } : {}) } : {}),
    ...(persist ? { persist } : {}),
  }, { shotFrames: [] }, work)
}

// One runner serves a fresh submission and a resumed task. With `resume`, every
// step tracks recorded upstream tasks and no request is submitted.
function videoRunner(ctx: Context, config: Config, owner: string, source: VideoSource, key: string, model: string,
  args: VideoInput, frames: VideoImages, resume?: PendingWork) {
  const shots = args.shots
  const makeTask = (known?: { id: string; createdAt: number }): VideoTask => ({
    ...(args.reference ? { reference: args.reference } : {}),
    ...(args.firstFrame ? { firstFrame: args.firstFrame } : {}),
    ...(args.lastFrame ? { lastFrame: args.lastFrame } : {}),
    ...(args.workspaceId ? { workspaceId: args.workspaceId } : {}), provider: source.provider,
    ...(source.channel ? { channel: source.channel } : {}), ...(args.size ? { size: args.size.trim() } : {}),
    ...(args.planId ? { planId: args.planId } : {}),
    id: known?.id ?? randomUUID(), owner, model, sourceEndpoint: source.baseURL, ...(source.keyRef ? { sourceKeyRef: source.keyRef } : {}),
    createdAt: known?.createdAt ?? Date.now(), status: resume ? 'processing' : 'submitting', controller: new AbortController(), warnings: [],
  })
  const task = makeTask(resume?.film ?? resume?.clips[0])
  if (shots) {
    task.shotCount = shots.length
    task.quotaFailure = Promise.withResolvers<void>()
  }
  const request: VideoRequest | undefined = resume ? undefined
    : { ...(frames.reference ? { reference: frames.reference } : {}), ...(frames.firstFrame ? { firstFrame: frames.firstFrame } : {}),
      ...(frames.lastFrame ? { lastFrame: frames.lastFrame } : {}),
      prompt: source.prompt(args.prompt, model), model, extra: source.extra, ...(args.size ? { size: args.size.trim() } : {}), ...(args.seconds ? { seconds: args.seconds } : {}) }
  return { task, run }

  // One DSH job owns the whole story. Only the provider sees a request per shot.
  async function story(plan: string[], progress: (line: string) => void, root?: string, path?: string) {
    const cancel = task.controller.signal
    task.status = 'processing'
    const completed: VideoAsset[] = []
    let checkpoint = Promise.resolve()
    for (const [index, asset] of args.reuse ?? []) completed[index] = asset
    for (const [index, id] of Object.entries(resume?.film?.done ?? {})) {
      const record = await readVideo(id)
      if (record?.owner === owner) completed[Number(index)] = record.asset
    }
    task.clips = completed.filter(Boolean)
    const tracked = new Map(resume?.clips.map(clip => [clip.shot!.shotIndex - 1, clip]))
    const filmTarget = resume?.film ? resume.film.target : videoTarget(config, task.id, root, path)
    // The film record names every stored clip, so an interrupted film can be
    // tracked or joined later without regenerating a shot.
    const film: PendingFilm = resume?.film ?? {
      kind: 'film', id: task.id, owner, provider: source.provider, model, endpoint: source.baseURL, prompt: args.prompt,
      shots: plan, done: {}, createdAt: task.createdAt,
      ...(source.channel ? { channel: source.channel } : {}), ...(source.keyRef ? { keyRef: source.keyRef } : {}),
      ...(args.size ? { size: args.size.trim() } : {}), ...(args.seconds ? { seconds: args.seconds } : {}),
      ...(args.shotSeconds ? { shotSeconds: args.shotSeconds } : {}), ...(args.reference ? { reference: args.reference } : {}),
      ...(args.workspaceId ? { workspaceId: args.workspaceId } : {}), ...(filmTarget ? { target: filmTarget } : {}),
      ...(args.planId ? { planId: args.planId } : {}),
    }
    completed.forEach((asset, index) => { film.done[String(index)] = asset.id })
    if (!resume) {
      await savePending(film).catch(() => {
        task.warnings.push('Could not save the recovery record. This film cannot be tracked again after DSH restarts.')
      })
    }
    let next = 0
    let failure: Error | undefined
    let timeoutFailure = false
    let quotaTimer: ReturnType<typeof setTimeout> | undefined
    const missing: number[] = []
    const report = () => progress((task.error ? 'Quota exhausted · ' : '') + `Video clips: ${task.clips?.length ?? 0}/${plan.length}`)
    async function worker() {
      while (!failure && next < plan.length && !cancel.aborted) {
        const index = next++
        if (completed[index]) continue
        const known = tracked.get(index)
        if (resume && !known) {
          missing.push(index + 1)
          continue
        }
        const clip = makeTask(known)
        clip.shot = { filmId: task.id, shotIndex: index + 1, shotCount: plan.length }
        const shotFrame = args.shotFrames?.[index] ?? args.firstFrame
        if (shotFrame) clip.firstFrame = shotFrame
        const timeout = AbortSignal.timeout(source.timeoutMs)
        const signal = AbortSignal.any([timeout, cancel])
        try {
          if (known) {
            await track(ctx, config, source.api(key, model, signal), clip, known.remoteId, undefined, known, signal, cancel, () => {}, known.target)
          } else {
            const prompt = source.prompt(args.prompt.trim() + '\n' + plan[index]!.trim(), model)
            const seconds = args.shotSeconds?.[index]
            const frame = frames.shotFrames[index]
            await generate(ctx, config, source.api(key, model, signal), clip, { ...request!, prompt,
              ...(frame ? { firstFrame: frame } : {}), ...(seconds ? { seconds: String(seconds) } : {}) }, signal, cancel,
              () => {}, root)
          }
          completed[index] = clip.asset!
          task.clips = completed.filter(Boolean)
          task.progress = Math.floor(99 * task.clips.length / plan.length)
          // A stored clip is already paid for. Record it before the next
          // submission so a restart can reuse it without charging again. The
          // clip itself is safe on disk, so a failed record never fails the shot.
          film.done[String(index)] = clip.asset!.id
          checkpoint = checkpoint.then(() => savePending(film)).then(() => args.persist?.()).catch(() => {})
          await checkpoint
          report()
        } catch (cause) {
          if (!failure) {
            const timedOut = timeout.aborted && clip.status !== 'downloading'
            timeoutFailure = timedOut
            const reason = timedOut ? 'timed out' : (cause as Error).message ?? String(cause)
            failure = new Error(`Shot ${index + 1} of ${plan.length}: ${reason}`)
            if (videoQuotaExhausted(reason)) {
              task.status = 'failed'
              task.error = redactSecrets(failure.message, key).slice(0, 800)
              report()
              // Give simultaneous completions a moment to join the reply. Already billed
              // shots keep saving under the original job, even after video_result returns.
              quotaTimer = setTimeout(() => task.quotaFailure?.resolve(), 1200)
            }
          }
        }
      }
    }
    report()
    try {
      await Promise.all(Array.from({ length: Math.min(3, plan.length) }, worker))
    } finally { clearTimeout(quotaTimer) }
    cancel.throwIfAborted()
    for (const [index, clip] of completed.entries()) {
      for (const warning of clip?.warnings ?? []) task.warnings.push(`Shot ${index + 1}: ${warning}`)
    }
    if (!failure && missing.length) {
      failure = new Error(`Shots ${missing.sort((a, b) => a - b).join(', ')} of ${plan.length} were never submitted. Generate only the missing shots to finish the film.`)
    }
    if (failure) {
      if (timeoutFailure) task.status = 'timeout'
      throw failure
    }
    progress('Joining video clips')
    const title = args.prompt.trim().split('\n')[0]!.slice(0, 150)
    const cut = { id: task.id, title, ...(args.reference ? { reference: args.reference } : {}), ...(args.shotSeconds
      ? { storyboard: { prompt: args.prompt, shots: plan, shotSeconds: args.shotSeconds } } : {}) }
    const merged = await mergeVideos(ctx, cut, owner, completed, cancel, filmTarget)
    await removePending(task.id).catch(() => {})
    task.asset = merged.asset
    if (merged.savedTo) task.savedTo = merged.savedTo
    task.warnings.push(...merged.asset.warnings)
    task.status = 'completed'
    task.progress = 100
  }

  function run(progress: (line: string) => void, root?: string, path?: string) {
    const timeout = AbortSignal.timeout(source.timeoutMs)
    const signal = AbortSignal.any([timeout, task.controller.signal])
    const single = resume?.clips[0]
    const done = Promise.resolve().then(() => shots ? story(shots, progress, root, path)
      : single ? track(ctx, config, source.api(key, model, signal), task, single.remoteId, undefined, single, signal, task.controller.signal, progress, single.target)
      : generate(ctx, config, source.api(key, model, signal), task, request!, signal, task.controller.signal, progress, root, path))
      .then(() => ({ status: 'completed' as const, result: `If not yet delivered, call video_result once with task_ids ["${task.id}"].` }))
      .catch(async (cause: unknown) => {
        const timedOut = !shots && timeout.aborted && task.status !== 'downloading'
        delete task.progress
        task.status = timedOut || task.status === 'timeout' ? 'timeout' : 'failed'
        task.error = timedOut ? `Video task timed out after ${Math.round(source.timeoutMs / 60_000)} minutes` : task.controller.signal.aborted
          ? 'Local tracking stopped. The upstream task may still run.' : redactSecrets((cause as Error).message ?? String(cause), key).slice(0, 800)
        if ((args.seconds && /\bseconds\b/i.test(task.error)) || (args.size && /\bsize\b/i.test(task.error))) {
          task.warnings.push('The provider reported a problem with the requested video parameters. No automatic resubmission was made.')
        }
        // Say whether the accepted upstream work can still be finished for free.
        // A film record with nothing left to track or join is no longer needed.
        const work = await pendingWork(owner, task.id).catch(() => undefined)
        if (work) task.resumable = true
        else if (shots) await removePending(task.id).catch(() => {})
        return { status: task.controller.signal.aborted ? 'killed' as const : 'failed' as const, detail: task.error }
      }).finally(() => { task.finishedAt = Date.now() })
    task.done = done
    return { cancel: () => task.controller.abort(), done }
  }
}
export function registerVideoTools(ctx: Context, current: () => Config, hasPlanner = () => false): void {
  const jobs = ctx.get('jobs') as Jobs
  const tasks = videoTasks(ctx)

  ctx.tools.register(defineTool({
    name: 'generate_video',
    description: 'Generate one video on explicit request. Prefer a single clip when the duration fits. For a story or a video longer than one clip use plan_video when available. Only on clients without plan_video use ordered shots here. Each shot is a separate paid generation. Call video_result once to wait and deliver.',
    parameters: {
      prompt: { type: 'string', required: true, description: 'Single video prompt, or a short film title followed by shared characters and style for all shots.' },
      shots: { type: 'array', items: { type: 'string' }, description: 'For ONE story only, 2–32 ordered scene prompts. Use the fewest shots needed. Do not combine independent alternatives.' },
      provider: { type: 'string', enum: [...VIDEO_PROVIDERS], description: 'OMIT unless the user names a video provider. Omission uses the saved video selection, independent of the image provider.' },
      channel: { type: 'string', description: 'Configured OpenAI-compatible channel ID. Only meaningful with provider=openai-compat. Omit to use the saved video selection or the only matching video channel.' },
      model: { type: 'string', description: 'Optional video model override. With provider=comfyui, the name of an imported workflow.' },
      size: { type: 'string', description: 'Aspect ratio or dimensions, e.g. 9:16. Use the same value for clips that will be joined.' },
      seconds: { type: 'string', description: 'Duration per clip in seconds, e.g. 8. For shots this applies to EACH clip, not the total.' },
      reference: { type: 'object', additionalProperties: true, description: 'Soft visual reference for a channel supporting reference images. Use the host attachment of the supplied conversation image. Do not combine with first_frame or last_frame.' },
      first_frame_index: { type: 'integer', description: 'Preferred for animating a chat image. Count distinct pictures in this conversation in chronological order from 1, including uploads. Use 1 for the first picture or -1 for the latest distinct picture. Omit first_frame and reference. No file lookup needed.' },
      first_frame: { type: 'object', additionalProperties: true, description: 'If the user supplies a picture, accept its chat attachmentId alone or the full host image attachment. Prefer first_frame_index for an earlier picture. Never look up files or guess metadata.' },
      last_frame: { type: 'object', additionalProperties: true, description: 'Exact last frame, with first_frame. Only a single clip can end on one.' },
      path: { type: 'string', description: 'Optional relative .mp4 export path inside the workspace.' },
    },
    output: submittedOutput(),
    async execute(args, exec): Promise<Result & { job_id: string }> {
      const owner = ownerOf(exec)
      if (args.shots && hasPlanner()) throw new Error('Use plan_video with shots and total_seconds first. No paid request was made.')
      if (args.path !== undefined) {
        checkVideoPath(args.path)
        if (!exec.agent?.session.header.cwd) throw new Error('Cannot save path without a session workspace')
      }
      const session = exec.agent?.session.header
      const workspace = session?.id && (await getDshWorkspacesFull(ctx)).find(ws => ws.sessionIds.includes(session.id))
      const { first_frame_index: index, first_frame: supplied, last_frame: lastFrame, reference, ...rest } = args
      if (index !== undefined && supplied !== undefined) throw new Error('Choose only first_frame_index or first_frame.')
      let firstFrame: unknown = supplied
      if (index !== undefined) {
        firstFrame = conversationFrame(exec.agent?.session.deriveMessages() ?? [], index)
      } else if (supplied && 'attachmentId' in supplied && typeof supplied.attachmentId === 'string' && Object.keys(supplied).length === 1) {
        firstFrame = findReferenceImage(exec.agent?.session.deriveMessages() ?? [], supplied.attachmentId)
        if (!firstFrame) throw new Error('Image not found in this chat. Ask the user to select the picture. Do not search files or run commands.')
      }
      const { task, run } = await prepareVideo(ctx, current(), owner, {
        // All image slots are validated by readVideoFrames before submitting.
        ...rest, ...(reference !== undefined ? { reference: reference as unknown as VideoStudioInput['reference'] } : {}),
        ...(firstFrame !== undefined ? { firstFrame: firstFrame as unknown as VideoStudioInput['firstFrame'] } : {}),
        ...(lastFrame !== undefined ? { lastFrame: lastFrame as unknown as VideoStudioInput['lastFrame'] } : {}),
        ...(workspace ? { workspaceId: workspace.workspaceId } : {}),
      })
      exec.signal.throwIfAborted()
      for (const [id, item] of tasks) if (item.finishedAt && task.createdAt - item.finishedAt > VIDEO_TIMEOUT_MS) tasks.delete(id)
      const root = session?.cwd
      task.jobId = jobs.start({
        owner, kind: 'video', label: args.shots ? `Video · ${args.shots.length} shots` : 'Video ' + task.id, toolCall: { callId: exec.callId, rootCallId: exec.rootCallId },
        run(job) {
          // A tool signal ends with its call. Only the job owns the long-running HTTP requests.
          return run(line => job.updateProgress(line), root, args.path)
        },
      })
      tasks.set(task.id, task)
      return { ...snapshot(task), job_id: task.jobId }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'video_result',
    description: 'Wait for completion and deliver the film or clips in one player and Gallery. Call once with task_ids from generate_video. No polling, merging or shell commands needed for a story.',
    parameters: {
      task_ids: { type: 'array', items: { type: 'string' }, required: true, description: 'task_ids returned by generate_video (1-32).' },
      wait_seconds: { type: 'integer', description: `Wait up to ${MAX_WAIT_SECONDS} seconds for all listed tasks to finish. Defaults to 600. Set 0 only when the user asks for current progress.` },
    },
    output: deliveryOutput(),
    async execute(args, exec): Promise<Delivery> {
      const owner = ownerOf(exec)
      const ids = [...new Set(args.task_ids.map(id => id.trim()))]
      if (ids.length < 1 || ids.length > 32) throw new Error('task_ids must list 1 to 32 tasks')
      const wait = args.wait_seconds ?? MAX_WAIT_SECONDS
      if (!Number.isInteger(wait) || wait < 0 || wait > MAX_WAIT_SECONDS) throw new Error(`wait_seconds must be between 0 and ${MAX_WAIT_SECONDS}`)
      const live: VideoTask[] = []
      const stored = new Map<string, StoredVideo>()
      for (const id of ids) {
        const known = tasks.get(id)
        const task = known?.owner === owner ? known : undefined
        if (task && !(task.finishedAt && task.resumable)) { live.push(task); continue }
        const record = task ? undefined : await readVideo(id)
        if (record?.owner === owner) { stored.set(id, record); continue }
        // A task that stopped being tracked, here or before a restart, is
        // followed again. This only polls and downloads the accepted task.
        let resumed: Awaited<ReturnType<typeof resumeVideo>>
        try {
          resumed = await resumeVideo(ctx, current(), owner, id)
        } catch (cause) {
          if (!task) throw cause
          const reason = 'Tracking was not resumed: ' + redactSecrets((cause as Error).message).slice(0, 300)
          if (!task.warnings.includes(reason)) task.warnings.push(reason)
        }
        if (!resumed) {
          if (!task) throw new Error(`Unknown video task in this session: ${id}`)
          live.push(task)
          continue
        }
        const { run } = resumed
        resumed.task.jobId = jobs.start({
          owner, kind: 'video', label: 'Video ' + id, toolCall: { callId: exec.callId, rootCallId: exec.rootCallId },
          run: job => run(line => job.updateProgress(line)),
        })
        tasks.set(id, resumed.task)
        live.push(resumed.task)
      }
      const pending = live.filter(task => !task.finishedAt)
      if (wait && pending.length) {
        const stop = new AbortController()
        const signal = AbortSignal.any([exec.signal, stop.signal])
        const settled = (task: VideoTask) => {
          const done = task.jobId && jobs.wait
            ? jobs.wait(task.jobId, wait * 1000, owner, signal).catch(() => task.done)
            : task.done
          return task.quotaFailure ? Promise.race([done, task.quotaFailure.promise]) : done
        }
        try {
          await Promise.race([Promise.all(pending.map(settled)), delay(wait * 1000, undefined, { signal })])
        } finally { stop.abort() }
      }
      const results = new Map(live.map(task => [task.id, snapshot(task)]))
      const videos = await Promise.all(ids.map(id => results.get(id) ?? restored(stored.get(id)!)))
      return { videos, message: deliveryMessage(videos) }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'merge_videos',
    description: 'Join finished clips from this session into one MP4 film with their original audio, shown as a separate film card at the end of the chat. Use for existing independent clips on request. Stories submitted with shots are already merged.',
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
