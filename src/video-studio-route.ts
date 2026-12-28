import type { Context } from '@deepseek-ai/cordis'
import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Config } from './config.js'
import { redactSecrets } from './redact.js'
import { VIDEO_PROVIDERS, VIDEO_RATIOS, type VideoAsset, type VideoProvider, type VideoStudioInput, type VideoStudioTask } from './shared.js'
import { json, jsonError, readBody, sameOrigin } from './studio-route.js'
import { getDshWorkspacesFull } from './workspace-save.js'
import { selectVideoSource, videoSources, videoKey } from './video-sources.js'
import { mergeVideos } from './video-film.js'
import { readVideo, videoGalleryHistory, videoHistory } from './video-store.js'
import { listPending, type PendingClip } from './video-pending.js'
import { customVideoProtocolCapabilities } from './custom-video-protocol.js'
import { prepareVideo, resumeVideo, snapshot, videoTasks, videoTarget, type VideoTask } from './video-tools.js'
import { STUDIO_OWNER as OWNER, type VideoPlans, type PlanAction } from './video-plans.js'


export function parseVideoStudioRequest(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid video request')
  const { requestId, prompt, provider, channel, size, seconds, workspaceId } = value as Record<string, unknown>
  if (Object.keys(value).some(key => !['requestId', 'prompt', 'provider', 'channel', 'size', 'seconds', 'workspaceId'].includes(key))) throw new Error('Unsupported video parameter')
  if (typeof requestId !== 'string' || !/^[a-f0-9-]{36}$/.test(requestId)) throw new Error('Invalid request ID')
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 8000) throw new Error('Invalid video prompt')
  const source = VIDEO_PROVIDERS.find(name => name === provider)
  if (provider !== undefined && !source) throw new Error('Invalid video provider')
  const relay = !source || source === 'openai-compat'
  if (relay ? typeof channel !== 'string' || !channel.trim() || channel.length > 100 : channel !== undefined) throw new Error('Invalid video channel')
  if (seconds !== undefined && (typeof seconds !== 'string' || !/^[1-9]\d?$/.test(seconds))) throw new Error('Invalid video duration')
  if (typeof size !== 'string' || !VIDEO_RATIOS.some(ratio => ratio === size)) throw new Error('Invalid video ratio')
  if (workspaceId !== undefined && (typeof workspaceId !== 'string' || workspaceId.length > 512)) throw new Error('Invalid workspace')
  const input: VideoStudioInput & { provider?: VideoProvider } = {
    prompt: prompt.trim(), size, ...(source ? { provider: source } : {}), ...(relay ? { channel: channel as string } : {}),
    ...(seconds ? { seconds } : {}), ...(workspaceId ? { workspaceId } : {}),
  }
  return { requestId, input }
}

interface StudioJob extends VideoTask { input: VideoStudioInput }

function describe(task: StudioJob): VideoStudioTask {
  return { ...task.input, ...snapshot(task), createdAt: task.createdAt,
    ...(task.status === 'downloading' && task.downloadedBytes ? { downloadedBytes: task.downloadedBytes } : {}) }
}

// Standalone workbench requests have no agent session. The plugin owns their
// lifetime so a page refresh or a closed HTTP connection cannot cancel a job.
export function videoStudioHandler(ctx: Context, current: () => Config, plans?: VideoPlans) {
  const jobs = videoTasks<StudioJob>(ctx)
  // Track an accepted workbench clip again. This never submits a request.
  async function resume(id: string, clip?: PendingClip): Promise<StudioJob | undefined> {
    const record = clip ?? (await listPending()).find((entry): entry is PendingClip => entry.kind === 'clip' && entry.id === id && entry.owner === OWNER && !entry.shot)
    const resumed = record && await resumeVideo(ctx, current(), OWNER, id)
    if (!resumed) return undefined
    const job = Object.assign(resumed.task, { input: {
      prompt: record.prompt, size: record.size ?? '', provider: record.provider,
      ...(record.channel ? { channel: record.channel } : {}), ...(record.seconds ? { seconds: record.seconds } : {}),
      ...(record.workspaceId ? { workspaceId: record.workspaceId } : {}),
    } satisfies VideoStudioInput })
    // Keep the request ID of the original submission, so a repeated submit
    // still finds this task instead of paying for a new one.
    const key = [...jobs].find(([, entry]) => entry.id === id)?.[0] ?? id
    jobs.set(key, job)
    resumed.run(() => {})
    return job
  }
  // After a restart nothing tracks the work the provider accepted earlier.
  // Pick it up once, when the workbench first asks for its tasks.
  let recovery: Promise<void> | undefined
  const recover = () => recovery ??= (async () => {
    for (const entry of await listPending()) {
      if (entry.owner !== OWNER) continue
      if (entry.planId) {
        if (entry.kind === 'film' || !entry.shot) await plans?.access(entry.planId, { action: 'read' }).catch(() => {})
      } else if (entry.kind === 'clip' && !entry.shot) {
        await resume(entry.id, entry).catch(() => {})
      }
    }
  })().catch(() => {})
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    if (!sameOrigin(req) || req.headers['sec-fetch-site'] === 'cross-site') return jsonError(res, 403, 'origin-rejected')
    for (const [id, job] of jobs) {
      if (job.finishedAt && Date.now() - job.finishedAt > 3_600_000) jobs.delete(id)
    }
    const query = new URL(req.url ?? '/', 'http://localhost').searchParams
    if (query.has('plan') && plans) {
      if (req.method !== 'POST' || req.headers['content-type']?.split(';')[0]?.trim() !== 'application/json') return jsonError(res, 400, 'expected-json')
      try {
        const request = JSON.parse(await readBody(req, 320 * 1024)) as PlanAction
        if (req.aborted || res.destroyed) return
        return json(res, 200, await plans.access(query.get('plan')!, request))
      } catch (err) { return jsonError(res, 400, redactSecrets((err as Error).message)) }
    }
    if (query.has('resume')) {
      if (req.method !== 'POST') return jsonError(res, 405, 'method-not-allowed')
      try {
        const job = await resume(query.get('resume')!)
        if (!job) return jsonError(res, 404, 'Nothing is left to finish for this task.')
        return json(res, 202, describe(job))
      } catch (err) { return jsonError(res, 400, redactSecrets((err as Error).message)) }
    }
    if (query.has('merge')) {
      if (req.method !== 'POST') return jsonError(res, 405, 'method-not-allowed')
      if (req.headers['content-type']?.split(';')[0]?.trim() !== 'application/json') return jsonError(res, 415, 'expected-json')
      let parsed: { clipIds?: unknown; title?: unknown; workspaceId?: unknown; mute?: unknown }
      try {
        const raw: unknown = JSON.parse(await readBody(req, 64 * 1024))
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid merge payload')
        parsed = raw as { clipIds?: unknown; title?: unknown; workspaceId?: unknown; mute?: unknown }
      } catch {
        return jsonError(res, 400, 'Invalid merge request')
      }
      if (parsed.mute !== undefined && typeof parsed.mute !== 'boolean') {
        return jsonError(res, 400, 'Invalid mute option')
      }
      const mute = parsed.mute === true
      const idPattern = /^[a-zA-Z0-9_-]{8,128}$/
      const rawIds = parsed.clipIds
      if (!Array.isArray(rawIds) || rawIds.length < 2 || rawIds.length > 32) {
        return jsonError(res, 400, 'Select 2 to 32 videos to merge')
      }
      const clipIds: string[] = []
      for (const value of rawIds) {
        if (typeof value !== 'string' || !idPattern.test(value)) {
          return jsonError(res, 400, 'Invalid video clip ID')
        }
        clipIds.push(value)
      }
      if (new Set(clipIds).size !== clipIds.length) {
        return jsonError(res, 400, 'Duplicate video clip IDs are not allowed')
      }
      const rawTitle = typeof parsed.title === 'string' ? parsed.title.trim() : ''
      const title = rawTitle.length > 0 ? rawTitle.slice(0, 150) : 'Canvas merged film'
      if (rawTitle.length > 150) {
        return jsonError(res, 400, 'Title must be 150 characters or fewer')
      }
      const workspaceId = typeof parsed.workspaceId === 'string' && parsed.workspaceId.trim().length > 0
        ? parsed.workspaceId.trim()
        : undefined
      if (workspaceId !== undefined && workspaceId.length > 512) {
        return jsonError(res, 400, 'Invalid workspace')
      }
      const abort = new AbortController()
      const onClose = (): void => { if (!res.writableEnded) abort.abort() }
      req.once('close', onClose)
      try {
        const workspace = workspaceId
          ? (await getDshWorkspacesFull(ctx)).find(ws => ws.workspaceId === workspaceId)
          : undefined
        if (workspaceId && !workspace) return jsonError(res, 400, 'Workspace unavailable. Refresh the workbench.')
        const clips: VideoAsset[] = []
        const missing: string[] = []
        for (const clipId of clipIds) {
          const stored = await readVideo(clipId)
          if (stored?.asset) clips.push(stored.asset)
          else missing.push(clipId)
        }
        if (missing.length > 0) {
          return jsonError(res, 400, `Missing video clips: ${missing.join(', ')}`)
        }
        const id = randomUUID()
        const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(120_000)])
        const record = await mergeVideos(
          ctx,
          { id, title },
          OWNER,
          clips,
          signal,
          videoTarget(current(), id, workspace?.path),
          mute ? { mute: true } : undefined,
        )
        return json(res, 200, { film: record.asset, clips, ...(record.savedTo ? { savedTo: record.savedTo } : {}) })
      } catch (err) {
        return jsonError(res, 400, redactSecrets((err as Error).message))
      } finally {
        req.off('close', onClose)
      }
    }
    if (req.method === 'GET') {
      try {
        await recover()
        const tasks = [...jobs.values()].map(describe).concat(plans?.studioJobs() ?? [])
        if (query.has('poll')) return json(res, 200, { tasks })
        const config = current()
        const channels = await Promise.all(videoSources(config).map(async source => {
          const capabilities = source.provider === 'openai-compat'
            ? customVideoProtocolCapabilities(source.customProtocol)
            : undefined
          return {
            id: source.id, provider: source.provider, ...(source.channel ? { channel: source.channel } : {}), label: source.label, model: source.model,
            configured: source.ready && await videoKey(ctx, source) !== undefined,
            ...(capabilities !== undefined ? { capabilities } : {}),
          }
        }))
        let defaultSource = config.videoSource?.trim()
        if (!defaultSource) {
          try { defaultSource = selectVideoSource(config).id } catch { /* No unambiguous default. */ }
        }
        if (query.has('channels')) return json(res, 200, { channels, defaultSource })
        return json(res, 200, { channels, defaultSource, tasks, history: await videoHistory(OWNER), gallery: await videoGalleryHistory() })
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
        ? (await getDshWorkspacesFull(ctx)).find(ws => ws.workspaceId === input.workspaceId)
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
