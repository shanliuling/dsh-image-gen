import type { Context } from '@deepseek-ai/cordis'
import { defineTool, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { DEFAULT_WORKSPACE_FOLDER, withOpenAICompatChannel, type Config } from './config.js'
import { requireApiKey } from './credentials.js'
import { providerTransport } from './provider-transport.js'
import { redactSecrets } from './redact.js'
import { resolveOpenAICompatChannel, resolveOpenAICompatChannels, type VideoAsset } from './shared.js'
import { videoApi, type VideoRequest } from './video-api.js'
import { videoInfo, parameterWarnings } from './video-mp4.js'
import { checkVideoPath, exportVideo, readVideo, storeVideo, type StoredVideo } from './video-store.js'

const TIMEOUT_MS = 600_000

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
}

interface Task {
  id: string
  owner: string
  model: string
  createdAt: number
  finishedAt?: number
  status: 'submitting' | 'processing' | 'downloading' | 'completed' | 'failed' | 'timeout'
  progress?: number
  error?: string
  savedTo?: string
  asset?: VideoAsset
  warnings: string[]
  done?: Promise<unknown>
  controller: AbortController
}

function snapshot(task: Task) {
  return {
    task_id: task.id, status: task.status, model: task.model, warnings: [...task.warnings],
    elapsed_seconds: Math.max(0, Math.floor(((task.finishedAt ?? Date.now()) - task.createdAt) / 1000)),
    ...(task.progress === undefined ? {} : { progress: task.progress }),
    ...(task.error ? { error: task.error } : {}),
    ...(task.savedTo ? { saved_to: task.savedTo } : {}),
    ...(task.asset ? { asset: task.asset } : {}),
  }
}

type Result = ReturnType<typeof snapshot>

function resultOutput() {
  const warnings = { type: 'array', items: { type: 'string' }, required: true } as const
  return {
    schema: { type: 'object', additionalProperties: false, properties: {
      task_id: { type: 'string', required: true }, status: { type: 'string', required: true },
      elapsed_seconds: { type: 'integer', required: true }, model: { type: 'string', required: true },
      progress: { type: 'number' }, error: { type: 'string' }, saved_to: { type: 'string' }, warnings,
      asset: { type: 'object', additionalProperties: false, properties: {
        id: { type: 'string', required: true }, prompt: { type: 'string', required: true },
        model: { type: 'string', required: true }, createdAt: { type: 'number', required: true },
        seconds: { type: 'number', required: true }, width: { type: 'integer', required: true },
        height: { type: 'integer', required: true }, bytes: { type: 'integer', required: true }, warnings,
      } },
    } },
    render: (_args: unknown, value: Result) => {
      const { asset, ...status } = value
      return [{ type: 'text' as const, text: JSON.stringify({
        ...status, ...(asset ? { asset, media_type: 'video/mp4', message: 'Video delivered in the chat player and Gallery. Report any warnings.' }
          : value.error ? {} : { message: 'Already submitted. Do not regenerate. Call video_result with this task_id on job completion. For progress checks use wait_seconds=20.' }),
      }) }]
    },
    presentationMeta: (_args: unknown, value: Result) => value.asset ? { kind: 'dsh-video', asset: { ...value.asset } } : { kind: 'dsh-video-status' },
  } as const
}

async function generate(ctx: Context, config: Config, task: Task, request: VideoRequest, key: string,
  signal: AbortSignal, progress: (line: string) => void, root?: string, path?: string): Promise<void> {
  const api = videoApi(config.openaiCompatBaseURL!, key, providerTransport(config.providerProxies, 'openai-compat'))
  const submitted = await api.submit(request, AbortSignal.any([signal, AbortSignal.timeout(30_000)]))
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
      const { status, cause: transport } = cause as { status?: number; cause?: unknown }
      if (++retries > 3 || !(transport || status === 429 || (status && status >= 500))) throw cause
    }
  }
  task.status = 'downloading'
  delete task.progress
  progress('Downloading MP4')
  const data = await api.download(submitted.id, signal)
  const ref = await ctx.attachments.saveFileStream({ name: 'generated-video.mp4', data, signal })
  const source = ctx.attachments.fileHostPath(ref)
  if (!source) throw new Error('DSH did not provide a local video attachment')
  const info = await videoInfo(source)
  task.warnings.push(...parameterWarnings(info, request.size, request.seconds))
  if (root && (path || config.saveToWorkspace !== false)) {
    const target = path ?? join(config.workspaceFolder ?? DEFAULT_WORKSPACE_FOLDER, 'video-' + task.id + '.mp4')
    try {
      task.savedTo = await exportVideo(root, target, source, signal)
    } catch (cause) {
      task.warnings.push('Workspace export failed: ' + (cause as Error).message)
    }
  }
  signal.throwIfAborted()
  const asset = { id: task.id, model: task.model, prompt: request.prompt, createdAt: task.createdAt, ...info, bytes: ref.bytes, warnings: task.warnings }
  await storeVideo({ owner: task.owner, asset, ref, elapsed: snapshot(task).elapsed_seconds, ...(task.savedTo ? { savedTo: task.savedTo } : {}) })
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

export function registerVideoTools(ctx: Context, current: () => Config): void {
  const jobs = ctx.get('jobs') as Jobs
  const tasks = new Map<string, Task>()
  ctx.effect(() => async () => {
    for (const task of tasks.values()) if (!task.finishedAt) task.controller.abort()
    await Promise.allSettled([...tasks.values()].map(task => task.done))
  }, 'dsh-image-gen: video tasks')

  ctx.tools.register(defineTool({
    name: 'generate_video',
    description: 'Generate one MP4 only on an explicit video request. This may incur charges and takes several minutes. Returns a task_id immediately. Use video_result to check progress and once on completion to display it. Never submit again to poll.',
    parameters: {
      prompt: { type: 'string', required: true, description: 'Describe the video and motion.' },
      channel: { type: 'string', description: 'Configured OpenAI-compatible channel ID. Omit to choose the active or only video channel.' },
      model: { type: 'string', description: 'Optional video model override.' },
      size: { type: 'string', description: 'Aspect ratio or dimensions, e.g. 9:16.' },
      seconds: { type: 'string', description: 'Requested duration in seconds, e.g. 8.' },
      path: { type: 'string', description: 'Optional relative .mp4 export path inside the workspace.' },
    },
    output: resultOutput(),
    async execute(args, exec): Promise<Result> {
      const owner = ownerOf(exec)
      if (!args.prompt.trim()) throw new Error('Video prompt cannot be blank')
      if (args.path !== undefined) {
        checkVideoPath(args.path)
        if (!exec.agent?.session.header.cwd) throw new Error('Cannot save path without a session workspace')
      }
      if (args.seconds !== undefined && !/^[1-9]\d*$/.test(args.seconds)) throw new Error('seconds must be a positive integer string')
      if (args.size !== undefined && !args.size.trim()) throw new Error('size cannot be blank')
      const config = current()
      let channel = resolveOpenAICompatChannel(config, args.channel)
      if (!args.channel && !channel.videoModel) {
        const enabled = resolveOpenAICompatChannels(config).filter(entry => entry.videoModel)
        if (enabled.length === 1) channel = enabled[0]!
        else if (enabled.length > 1) throw new Error('Select a video channel: ' + enabled.map(entry => entry.id).join(', '))
      }
      const wired = withOpenAICompatChannel(config, channel.id)
      const model = (args.model ?? channel.videoModel)?.trim()
      if (!channel.videoModel || !model || !wired.openaiCompatBaseURL?.trim()) throw new Error('Set the video model and base URL in the OpenAI-compatible channel settings first.')
      if (!ctx.attachments.saveFileStream || !ctx.attachments.fileHostPath) throw new Error('Video generation needs DSH local file attachments')
      const key = await requireApiKey(ctx, 'openai-compat', 'generate_video', channel.keyRef)
      exec.signal.throwIfAborted()
      const createdAt = Date.now()
      for (const [id, task] of tasks) if (task.finishedAt && createdAt - task.finishedAt > TIMEOUT_MS) tasks.delete(id)
      const task: Task = { id: randomUUID(), owner, model, createdAt, status: 'submitting', controller: new AbortController(), warnings: [] }
      const request = { prompt: args.prompt, model, ...(args.size ? { size: args.size.trim() } : {}), ...(args.seconds ? { seconds: args.seconds } : {}) }
      const root = exec.agent?.session.header.cwd
      jobs.start({
        owner, kind: 'video', label: 'Video ' + task.id, toolCall: { callId: exec.callId, rootCallId: exec.rootCallId },
        run(job) {
          // A tool signal ends with its call. Only the job owns the long-running HTTP requests.
          const timeout = AbortSignal.timeout(TIMEOUT_MS)
          const signal = AbortSignal.any([timeout, task.controller.signal])
          const done = generate(ctx, wired, task, request, key, signal, line => job.updateProgress(line), root, args.path)
            .then(() => ({ status: 'completed' as const, result: `Call video_result with task_id "${task.id}" to deliver the video.` }))
            .catch((cause: unknown) => {
              delete task.progress
              task.status = timeout.aborted ? 'timeout' : 'failed'
              task.error = timeout.aborted ? 'Video task timed out after 10 minutes' : task.controller.signal.aborted
                ? 'Local tracking stopped. The upstream task may still run.' : redactSecrets((cause as Error).message ?? String(cause), key).slice(0, 800)
              if ((request.seconds && /\bseconds\b/i.test(task.error)) || (request.size && /\bsize\b/i.test(task.error))) {
                task.warnings.push('The provider reported a problem with the requested video parameters. No automatic resubmission was made.')
              }
              return { status: task.controller.signal.aborted ? 'killed' as const : 'failed' as const, detail: task.error }
            }).finally(() => { task.finishedAt = Date.now() })
          task.done = done
          return { cancel: () => task.controller.abort(), done }
        },
      })
      tasks.set(task.id, task)
      return snapshot(task)
    },
  }))

  ctx.tools.register(defineTool({
    name: 'video_result',
    description: 'Check one video task in this session or deliver the finished video to chat and Gallery. Safe to repeat. Never resubmits a generation request.',
    parameters: {
      task_id: { type: 'string', required: true, description: 'The task_id returned by generate_video.' },
      wait_seconds: { type: 'integer', description: 'Wait up to 20 seconds for completion. Omit for an immediate status check.' },
    },
    output: resultOutput(),
    async execute(args, exec): Promise<Result> {
      const owner = ownerOf(exec)
      const wait = args.wait_seconds ?? 0
      if (wait < 0 || wait > 20) throw new Error('wait_seconds must be between 0 and 20')
      const task = tasks.get(args.task_id)
      if (!task) {
        const record = await readVideo(args.task_id)
        if (record?.owner === owner) return restored(record)
      }
      if (!task || task.owner !== owner) throw new Error('Unknown video task in this session')
      if (wait && !task.finishedAt) {
        const stop = new AbortController()
        try {
          await Promise.race([task.done, delay(wait * 1000, undefined, { signal: AbortSignal.any([exec.signal, stop.signal]) })])
        } finally { stop.abort() }
      }
      return snapshot(task)
    },
  }))
}
