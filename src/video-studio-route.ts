import type { Context } from '@deepseek-ai/cordis'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Config } from './config.js'
import { resolveApiKey } from './credentials.js'
import { redactSecrets } from './redact.js'
import { resolveOpenAICompatChannels, VIDEO_RATIOS, type VideoStudioInput, type VideoStudioTask } from './shared.js'
import { json, jsonError, readBody, sameOrigin } from './studio-route.js'
import { getDshWorkspacesFull } from './workspace-save.js'
import { videoHistory } from './video-store.js'
import { prepareVideo, snapshot, videoTasks, type VideoTask } from './video-tools.js'

const OWNER = 'video-studio'

export function parseVideoStudioRequest(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid video request')
  const { requestId, prompt, channel, size, seconds, workspaceId } = value as Record<string, unknown>
  if (Object.keys(value).some(key => !['requestId', 'prompt', 'channel', 'size', 'seconds', 'workspaceId'].includes(key))) throw new Error('Unsupported video parameter')
  if (typeof requestId !== 'string' || !/^[a-f0-9-]{36}$/.test(requestId)) throw new Error('Invalid request ID')
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 8000) throw new Error('Invalid video prompt')
  if (typeof channel !== 'string' || !channel.trim() || channel.length > 100) throw new Error('Invalid video channel')
  if (typeof seconds !== 'string' || !/^[1-9]\d?$/.test(seconds)) throw new Error('Invalid video duration')
  if (typeof size !== 'string' || !VIDEO_RATIOS.some(ratio => ratio === size)) throw new Error('Invalid video ratio')
  if (workspaceId !== undefined && (typeof workspaceId !== 'string' || workspaceId.length > 512)) throw new Error('Invalid workspace')
  return { requestId, input: { prompt: prompt.trim(), channel, size, seconds, ...(workspaceId ? { workspaceId } : {}) } }
}

interface StudioJob extends VideoTask { input: VideoStudioInput }

function describe(task: StudioJob): VideoStudioTask {
  return { ...task.input, ...snapshot(task), createdAt: task.createdAt,
    ...(task.status === 'downloading' && task.downloadedBytes ? { downloadedBytes: task.downloadedBytes } : {}) }
}

// Standalone workbench requests have no agent session. The plugin owns their
// lifetime so a page refresh or a closed HTTP connection cannot cancel a job.
export function videoStudioHandler(ctx: Context, current: () => Config) {
  const jobs = videoTasks<StudioJob>(ctx)
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    if (!sameOrigin(req) || req.headers['sec-fetch-site'] === 'cross-site') return jsonError(res, 403, 'origin-rejected')
    for (const [id, job] of jobs) {
      if (job.finishedAt && Date.now() - job.finishedAt > 3_600_000) jobs.delete(id)
    }
    if (req.method === 'GET') {
      try {
        const poll = new URL(req.url ?? '/', 'http://localhost').searchParams.has('poll')
        const tasks = [...jobs.values()].map(describe)
        if (poll) return json(res, 200, { tasks })
        const enabled = resolveOpenAICompatChannels(current()).filter(channel => channel.videoModel)
        const channels = await Promise.all(enabled.map(async channel => ({
          id: channel.id, label: channel.label, model: channel.videoModel!,
          configured: Boolean(channel.baseURL && await resolveApiKey(ctx, 'openai-compat', channel.keyRef)),
        })))
        return json(res, 200, { channels, tasks, history: await videoHistory(OWNER) })
      } catch {
        return jsonError(res, 500, 'Video studio unavailable')
      }
    }
    if (req.method !== 'POST') return jsonError(res, 405, 'method-not-allowed')
    if (req.headers['content-type']?.split(';')[0]?.trim() !== 'application/json') return jsonError(res, 415, 'expected-json')
    let request
    try {
      request = parseVideoStudioRequest(JSON.parse(await readBody(req, 64 * 1024)))
    } catch {
      return jsonError(res, 400, 'Invalid video request')
    }
    const { input, requestId } = request
    try {
      const previous = jobs.get(requestId)
      if (previous) return json(res, 200, describe(previous))
      const workspace = input.workspaceId
        ? (await getDshWorkspacesFull()).find(ws => ws.workspaceId === input.workspaceId)
        : undefined
      if (input.workspaceId && !workspace) return jsonError(res, 400, 'Workspace unavailable. Refresh the workbench.')
      const { task, run } = await prepareVideo(ctx, current(), OWNER, input)
      // Credential lookup yields. Check again before the sole paid operation.
      const existing = jobs.get(requestId)
      if (existing) return json(res, 200, describe(existing))
      if (req.aborted || res.destroyed) return
      const job = Object.assign(task, { input })
      jobs.set(requestId, job)
      run(() => {}, workspace?.path)
      return json(res, 202, describe(job))
    } catch (cause) {
      return jsonError(res, 400, redactSecrets((cause as Error).message ?? 'Video submission failed'))
    }
  }
}
