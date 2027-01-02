import { createHash, randomUUID } from 'node:crypto'
import { lstat, open, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { projectScope, projectHome } from './project.js'
import { relativeOutput } from './storage.js'
import { setTimeout as wait } from 'node:timers/promises'
import { z } from 'zod'
import * as engine from './engine.js'
import { channelId, cleanError, key, load, select, workflow, type VideoChannel } from './channels.js'
import { atomicJson, controlledDir, home, optionalText, parseJson } from './files.js'
import { workbench } from './workbench.js'
import { readVideo, storeVideo } from '../../src/video-store.js'
import { asset, prompt } from './images.js'

export const videoInput = z.strictObject({
  channel: z.string().min(1).max(180).optional(), prompt, size: z.string().max(32).optional(),
  seconds: z.int().min(1).max(99).optional(),
  firstFrame: asset.optional(), lastFrame: asset.optional(), reference: asset.optional(),
})
export const resultInput = z.strictObject({ taskId: z.uuid() })
const taskSchema = z.strictObject({
  taskId: z.uuid(), root: z.string(), channel: channelId, model: z.string(),
  binding: z.string(), remote: z.string().optional(), ephemeral: z.boolean().optional(),
  size: z.string().optional(), seconds: z.string().optional(), prompt: prompt.optional(),
  output: z.string().optional(), internal: z.boolean().optional(),
})
type Task = z.infer<typeof taskSchema>
const taskFile = (id: string) => join(home, 'tasks', id + '.json')
const binding = ({ label: _, ...channel }: VideoChannel) => createHash('sha256').update(JSON.stringify(channel)).digest('hex')

async function adapter(c: VideoChannel, secret: string, signal: AbortSignal): Promise<engine.VideoApi> {
  const params = { base: c.baseURL, key: secret, strictDownloads: true }
  switch (c.provider) {
    case 'openai-compat': {
      const protocol = engine.validateCustomVideoProtocol(c.protocol)
      return protocol ? engine.customVideoApi({ ...params, protocol }) : engine.openaiVideoApi(params)
    }
    case 'seedream': return engine.seedanceApi(params)
    case 'dashscope': return engine.wanApi(params)
    case 'kling': return engine.klingApi(params)
    case 'google': return engine.omniApi({ ...params, signal })
    case 'comfyui': return engine.comfyVideoApi({ ...params, workflowJson: await workflow(c) })
  }
}

async function videoRequest(c: VideoChannel, input: z.infer<typeof videoInput>, root: string) {
  const protocol = engine.validateCustomVideoProtocol(c.protocol)
  const cap = engine.videoCapability(c.provider, c.model, protocol)
  const reason = engine.frameProblem(c.provider, c.model, {
    first: !!input.firstFrame, last: !!input.lastFrame, reference: !!input.reference,
  }, protocol)
  if (reason) throw new Error(reason)
  engine.checkVideoDuration(c.provider, c.model, input.seconds)
  const request: engine.VideoRequest = { model: c.model, prompt: input.prompt }
  if (input.size) request.size = input.size
  if (input.seconds) request.seconds = String(input.seconds)
  for (const field of ['firstFrame', 'lastFrame', 'reference'] as const) {
    const name = input[field]
    if (!name) continue
    const { data, mediaType } = await (await workbench(root)).inputImage(name)
    if (!cap?.imageTypes.includes(mediaType)) throw new Error('Unsupported frame type for this model.')
    request[field] = { data: data.toString('base64'), mediaType }
  }
  return request
}

const videoPath = (dir: string, task: Task) => join(dir, task.taskId + '.mp4')

async function finished(task: Task, path: string, warnings: string[] = [], sha256?: string) {
  const stat = await lstat(path)
  if (!stat.isFile()) throw new Error('Expected a saved video file.')
  const info = await engine.videoInfo(path)
  const notes = [...warnings, ...engine.parameterWarnings(info, task.size, task.seconds)]
  const { workspace } = await workbench(task.root)
  // Share the original DSH video history and verified range reader, without
  // copying a potentially large clip or accepting a caller-supplied path.
  let asset
  if (sha256) {
    const clip = { ...info, id: task.taskId, workspaceId: workspace.workspaceId, model: task.model,
      prompt: task.prompt ?? '', bytes: stat.size, createdAt: Date.now(), warnings: notes }
    try {
      await storeVideo({ asset: clip, owner: workspace.workspaceId, savedTo: path, sha256, elapsed: 0 })
      asset = clip
    } catch { notes.push('视频已保存，预览登记失败，请打开本地文件。') }
  } else {
    const record = await readVideo(task.taskId).catch(() => undefined)
    if (record?.owner === workspace.workspaceId && record.savedTo === path && record.asset.id === task.taskId)
      asset = record.asset
  }
  return {
    taskId: task.taskId, status: 'completed', ...(task.internal ? {} : { path, ...relativeOutput(task.root, path) }),
    channel: task.channel, model: task.model, mediaType: 'video/mp4', bytes: stat.size, info,
    warnings: notes, ...(asset ? { asset } : {}),
  }
}

async function deliver(task: Task, dir: string, api: engine.VideoApi, state: engine.VideoState, signal: AbortSignal) {
  if (!task.remote) throw new Error('Missing upstream task ID.')
  if (state.status !== 'completed') {
    return { taskId: task.taskId, channel: task.channel, model: task.model,
      status: state.status, progress: state.progress, warnings: state.warnings }
  }
  const path = videoPath(dir, task)
  const partial = path + '.' + randomUUID() + '.part'
  const file = await open(partial, 'wx', 0o600)
  const digest = createHash('sha256')
  try {
    let total = 0
    try {
      for await (const chunk of await api.download(task.remote, signal, state.url)) {
        signal.throwIfAborted()
        total += chunk.byteLength
        if (total > engine.MAX_VIDEO_BYTES) throw new Error('Video exceeds the download limit.')
        digest.update(chunk)
        await file.writeFile(chunk)
      }
    } finally { await file.close() }
    await engine.videoInfo(partial)
    await rename(partial, path)
  } finally { await rm(partial, { force: true }) }
  return finished(task, path, state.warnings, digest.digest('hex'))
}

export async function submit(input: z.infer<typeof videoInput>, root: string, parent: AbortSignal) {
  const signal = AbortSignal.any([parent, AbortSignal.timeout(900_000)])
  const c = select(await load(), 'video', input.channel)
  const secret = await key(c)
  const request = await videoRequest(c, input, root)
  const api = await adapter(c, secret, signal)
  const scope = projectScope.getStore()
  const internal = scope?.config?.saveVideoToWorkspace === false
  const output = internal ? projectHome(root) : scope?.output ?? join(root, 'image-gen')
  const dir = await controlledDir(output, 'videos')
  const task: Task = { taskId: randomUUID(), root, output, internal, channel: c.id, model: c.model,
    size: request.size, seconds: request.seconds, prompt: input.prompt, binding: binding(c) }
  // Persist the intent before the only paid call. Never turn an unknown outcome into a retry.
  await atomicJson(taskFile(task.taskId), task)
  try {
    signal.throwIfAborted()
    const created = await api.submit(request, signal)
    task.remote = created.id
    task.ephemeral = created.ephemeral === true
    await atomicJson(taskFile(task.taskId), task)
    let state: engine.VideoState = created
    while (task.ephemeral && state.status !== 'completed') {
      await wait(2000, undefined, { signal })
      state = await api.poll(created.id, signal)
    }
    return await deliver(task, dir, api, state, signal)
  } catch (e) {
    throw new Error('Task ' + task.taskId + '. Do not resubmit. ' +
      (task.remote && !task.ephemeral ? 'Use video_result. ' : 'Check the provider for the outcome. ') + cleanError(e, secret))
  }
}

export async function result({ taskId }: z.infer<typeof resultInput>, root: string, parent: AbortSignal) {
  const raw = await optionalText(taskFile(taskId))
  if (!raw) throw new Error('Unknown task.')
  const task = taskSchema.parse(parseJson(raw))
  if (task.taskId !== taskId || task.root !== root) throw new Error('Task belongs to another workspace.')
  const dir = task.output ? await controlledDir(task.output, 'videos') : await controlledDir(root, 'image-gen', 'videos')
  try { return await finished(task, videoPath(dir, task)) }
  catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e }
  if (!task.remote || task.ephemeral) throw new Error('Cannot resume this task. Check the provider before any new submission.')
  const c = select(await load(), 'video', task.channel)
  if (binding(c) !== task.binding) throw new Error('Restore the original video channel configuration to resume.')
  const signal = AbortSignal.any([parent, AbortSignal.timeout(300_000)])
  const secret = await key(c)
  try {
    const api = await adapter(c, secret, signal)
    return await deliver(task, dir, api, await api.poll(task.remote, signal), signal)
  } catch (e) { throw new Error(cleanError(e, secret)) }
}
