import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { Config } from './config.js'
import { VIDEO_RATIOS, VIDEO_PROVIDERS, type VideoAsset, type VideoStudioInput, type VideoStudioTask } from './shared.js'
import { durationRange, inputError, sameShot, splitDuration, totalSeconds, type VideoPlan } from './video-plan.js'
import { checkVideoFrames, videoReference } from './video-reference.js'
import { selectVideoSource } from './video-sources.js'
import { readVideo } from './video-store.js'
import { pendingWork } from './video-pending.js'
import { prepareVideo, resumeVideo, snapshot, videoTasks, type VideoTask } from './video-tools.js'
import { resolveDshHome } from './dsh-home.js'
import { getDshWorkspacesFull } from './workspace-save.js'

export const STUDIO_OWNER = 'video-studio'
interface RecordData {
  owner: string
  plan: VideoPlan
  /** Only the original card selects a version. Never follow this for writes. */
  currentId?: string
  // Only previously saved clips from this particular plan are eligible for reuse.
  originals?: VideoAsset[]
}
export interface PlanAction {
  /** `resume` finishes work the provider already accepted and never submits a request. */
  action: 'read' | 'save' | 'generate' | 'fork' | 'resume'
  original?: boolean
  revision?: number
  input?: VideoStudioInput
  model?: string
  redo?: number
}
const isId = (id: string) => typeof id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)

function planFile(id: string) {
  if (!isId(id)) throw new Error('Invalid plan ID')
  return join(resolveDshHome(), 'image-gen', 'video-plans', id + '.json')
}

async function load(id: string): Promise<RecordData | undefined> {
  try { return JSON.parse(await readFile(planFile(id), 'utf8')) as RecordData }
  catch (err) { if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err }
  return undefined
}

async function save(record: RecordData) {
  const path = planFile(record.plan.id)
  await mkdir(join(resolveDshHome(), 'image-gen', 'video-plans'), { recursive: true })
  const temp = path + '.' + randomUUID() + '.tmp'
  await writeFile(temp, JSON.stringify(record), { mode: 0o600 })
  await rename(temp, path)
}

// Before card IDs, a retry only retained the exact clips it reused. Recover
// a unique completed continuation of a partial job, never a prompt/time match.
async function legacyRetry(original: RecordData): Promise<string | undefined> {
  const { plan, owner } = original
  const failed = plan.task
  const clips = failed?.clips
  const count = plan.input.shots?.length
  if (owner === STUDIO_OWNER || !failed || !['failed', 'timeout'].includes(failed.status)
    || !count || !clips?.length || clips.length >= count) return
  let match: string | undefined
  for (const name of await readdir(dirname(planFile(plan.id)))) {
    const id = name.slice(0, -5)
    if (!name.endsWith('.json') || !isId(id) || id === plan.id) continue
    const row = await load(id).catch(() => undefined)
    if (!row || row.owner !== owner || row.plan?.id !== id || row.plan.cardId || row.plan.model !== plan.model
      || row.plan.input?.workspaceId !== plan.input.workspaceId || row.originals?.length !== clips.length) continue
    const task = row.plan.task
    if (task?.status !== 'completed' || !task.asset || task.asset.id !== task.task_id
      || task.createdAt < failed.createdAt || task.clips?.length !== count) continue
    if (!clips.every(c => c.filmId === failed.task_id && c.shotIndex
      && sameShot(plan.input, row.plan.input, c.shotIndex - 1)
      && row.originals?.some(o => o.id === c.id && o.shotIndex === c.shotIndex)
      && task.clips?.[c.shotIndex - 1]?.id === c.id)) continue
    if (match) return
    match = id
  }
  return match
}

function checked(config: Config, input: VideoStudioInput, model?: string) {
  if (!input || Object.keys(input).some(k => !['provider','channel','prompt','size','seconds','shots','shotSeconds','workspaceId','reference','firstFrame','lastFrame','shotFrames'].includes(k))
    || !input.provider || !VIDEO_PROVIDERS.includes(input.provider)
    || (input.provider === 'openai-compat' ? typeof input.channel !== 'string' || !input.channel.trim() : input.channel !== undefined)
    || (input.workspaceId !== undefined && (typeof input.workspaceId !== 'string' || !input.workspaceId || input.workspaceId.length > 512))) {
    throw new Error('Invalid video draft')
  }
  const source = selectVideoSource(config, input.provider, input.channel)
  if (source.model !== model) throw new Error('Video model changed. Review the channel before submitting.')
  if (input.reference !== undefined) input.reference = videoReference(input.reference, source.provider, source.model, source.customProtocol)
  checkVideoFrames(input, source.provider, source.model, source.customProtocol)
  const reason = inputError(input, durationRange(source.provider, source.model))
  if (reason) throw new Error('Invalid video draft: ' + reason)
  if ((input.seconds || input.shotSeconds) && ('seconds' in source.extra || 'duration' in source.extra
    || (typeof source.extra.settings === 'object' && source.extra.settings && 'duration' in source.extra.settings))) {
    throw new Error('The channel extra fields override duration. Remove the override or use the model default.')
  }
  return source
}

function describe(plan: VideoPlan, task: VideoTask): VideoStudioTask {
  const { saved_to: _path, ...state } = snapshot(task)
  return { ...plan.input, ...state, planId: plan.id, createdAt: task.createdAt,
    ...(task.status === 'downloading' && task.downloadedBytes ? { downloadedBytes: task.downloadedBytes } : {}),
    ...(task.clips?.length ? { clips: task.clips } : {}) }
}

async function restoreFilmClips(record: Awaited<ReturnType<typeof readVideo>>, owner: string): Promise<VideoAsset[]> {
  if (!record?.clipIds?.length) return []
  const clips: VideoAsset[] = []
  for (const id of record.clipIds) {
    const clip = await readVideo(id)
    if (clip?.owner === owner) clips.push(clip.asset)
  }
  return clips
}

/** The UUID travels in the authenticated chat card. Only return versions owned by that card. */
export function createVideoPlans(ctx: Context, current: () => Config) {
  const live = videoTasks(ctx)
  const pending = new Map<string, Promise<unknown>>()
  const visible = new Map<string, VideoPlan>()
  const legacyVersions = new Map<string, string | undefined>()
  const legacyCards = new Map<string, string>()
  function exclusive<T>(id: string, fn: () => Promise<T>): Promise<T> {
    const promise = (pending.get(id) ?? Promise.resolve()).catch(() => {}).then(fn)
    pending.set(id, promise)
    const release = () => { if (pending.get(id) === promise) pending.delete(id) }
    void promise.then(release, release)
    return promise
  }
  async function selectVersion(record: RecordData) {
    const { id, cardId } = record.plan
    if (!cardId || cardId === id || record.owner === STUDIO_OWNER) return
    await exclusive(cardId, async () => {
      const root = await load(cardId)
      if (!root || root.owner !== record.owner || root.plan.id !== cardId || (root.plan.cardId ?? cardId) !== cardId
        || root.plan.input.workspaceId !== record.plan.input.workspaceId) throw new Error('Unknown video card')
      if (root.currentId === id) return
      root.currentId = id
      await save(root)
    })
  }

  async function currentVersion(root: RecordData): Promise<RecordData> {
    const id = root.plan.id
    let target = root.currentId
    if (!target && !root.plan.cardId && !legacyCards.has(id) && root.plan.task?.clips?.length) {
      if (!legacyVersions.has(id)) {
        const retry = await legacyRetry(root)
        legacyVersions.set(id, retry)
        if (retry) legacyCards.set(retry, id)
      }
      target = legacyVersions.get(id)
    }
    if (!target) return root
    const selected = await load(target)
    if (!selected || selected.owner !== root.owner || selected.plan.id !== target
      || (selected.plan.cardId ?? legacyCards.get(target)) !== id
      || selected.plan.input.workspaceId !== root.plan.input.workspaceId) return root
    selected.plan.cardId = id
    return selected
  }
  function access(id: string, request: PlanAction, owner?: string): Promise<VideoPlan> {
    return exclusive(id, async () => {
      const existing = await load(id)
      if (existing && owner && existing.owner !== owner) throw new Error('Unknown video plan in this session')
      const { action, input, revision } = request
      if (action === 'save') {
        if (!input || revision !== (existing?.plan.revision ?? 0) || existing?.plan.task) throw new Error('Draft changed. Reload before editing.')
        if (existing && existing.plan.input.workspaceId !== input.workspaceId) throw new Error('Workspace changed')
        const source = checked(current(), input, request.model)
        const plan: VideoPlan = { id, cardId: existing?.plan.cardId ?? id, input, revision: revision + 1, model: source.model, sourceEndpoint: source.baseURL, ...(source.keyRef ? { sourceKeyRef: source.keyRef } : {}) }
        const originals = existing?.plan.model === plan.model
          ? existing?.originals?.filter(c => sameShot(existing.plan.input, input, c.shotIndex! - 1)) : undefined
        if (originals?.length) plan.reuse = originals.map(c => c.shotIndex! - 1)
        const record = { owner: existing?.owner ?? owner ?? STUDIO_OWNER, plan, ...(originals ? { originals } : {}) }
        await save(record)
        await selectVersion(record)
        return plan
      }
      if (!existing) throw new Error('Video draft unavailable')
      const { plan } = action === 'read' && !request.original ? await currentVersion(existing) : existing
      // Track a task and record its outcome on the plan when it settles.
      const follow = (task: VideoTask, run: (progress: (line: string) => void, root?: string) => { done: Promise<unknown> }, root?: string) => {
        live.set(id, task)
        if (existing.owner === STUDIO_OWNER) visible.set(id, plan)
        const { done } = run(() => {}, root)
        void done.then(() => exclusive(id, async () => {
          plan.task = describe(plan, task)
          await save(existing)
          live.delete(id)
          visible.delete(id)
        })).catch(() => ctx.logger.warn('dsh-image-gen: failed to persist video plan status'))
      }
      // Finish what the provider already accepted. This never submits a request.
      const resume = async (): Promise<boolean> => {
        const taskId = plan.task!.task_id
        const resumed = await resumeVideo(ctx, current(), existing.owner, taskId, async () => {
          plan.task = describe(plan, resumed!.task)
          await save(existing)
        })
        if (!resumed) return false
        plan.task = describe(plan, resumed.task)
        await save(existing)
        follow(resumed.task, resumed.run)
        return true
      }
      const running = live.get(plan.id)
      if (running) plan.task = describe(plan, running)
      else if (plan.task && ['processing', 'submitting', 'downloading'].includes(plan.task.status)) {
        const record = await readVideo(plan.task.task_id)
        if (record?.owner === existing.owner) {
          const clips = await restoreFilmClips(record, existing.owner)
          plan.task = { ...plan.task, status: 'completed', asset: record.asset, warnings: record.asset.warnings,
            ...(clips.length && record.clipIds ? { clips, shot_count: record.clipIds.length, finished_shots: clips.length } : {}), progress: 100 }
        } else if (plan !== existing.plan || !await resume().catch(() => false)) {
          // DSH stopped while this task ran. Accepted upstream work is tracked
          // again above. Otherwise the outcome of the submission is unknown.
          plan.task = { ...plan.task, status: 'failed', error: 'Tracking interrupted. Verify upstream status before starting a new generation.' }
        }
      }
      if (plan.task && !live.has(plan.id) && ['failed', 'timeout'].includes(plan.task.status)) {
        const { resumable: _, ...task } = plan.task
        plan.task = await pendingWork(existing.owner, task.task_id).catch(() => undefined) ? { ...task, resumable: true } : task
      }
      if (action === 'read') return plan
      if (action === 'resume') {
        if (!plan.task || live.has(plan.id)) return plan
        if (!await resume()) throw new Error('Nothing is left to finish for this task. Generate the missing shots instead.')
        return plan
      }
      if (action === 'generate' && plan.task) return plan
      if (revision !== plan.revision) throw new Error('Draft changed. Reload before submitting.')
      if (action === 'fork') {
        if (!plan.task || running && !running.finishedAt) throw new Error('Wait for the task to finish')
        // Opening the editor may be cancelled. Only a save or submission changes the card.
        const next: VideoPlan = { id: randomUUID(), cardId: plan.cardId ?? legacyCards.get(id) ?? id,
          input: plan.input, revision: 1, model: plan.model,
          ...(plan.sourceEndpoint === undefined ? {} : { sourceEndpoint: plan.sourceEndpoint }),
          ...(plan.sourceKeyRef === undefined ? {} : { sourceKeyRef: plan.sourceKeyRef }) }
        const originals = request.redo === undefined ? [] : (plan.task.clips ?? []).filter(c => c.shotIndex !== request.redo! + 1)
        if (originals.length) next.reuse = originals.map(c => c.shotIndex! - 1)
        await save({ owner: existing.owner, plan: next, originals })
        return next
      }
      if (action !== 'generate') throw new Error('Unsupported draft operation')
      const config = current()
      const source = checked(config, plan.input, plan.model)
      if (plan.sourceEndpoint !== undefined && source.baseURL !== plan.sourceEndpoint
        || plan.sourceKeyRef !== undefined && source.keyRef !== plan.sourceKeyRef) {
        throw new Error('Video channel endpoint or credential changed. Review and save the plan again before submitting.')
      }
      const workspaceId = plan.input.workspaceId
      const workspace = workspaceId ? (await getDshWorkspacesFull(ctx)).find(w => w.workspaceId === workspaceId) : undefined
      if (workspaceId && !workspace) throw new Error('Workspace unavailable')
      const reuse = new Map<number, VideoAsset>()
      for (const clip of existing.originals ?? []) {
        const record = await readVideo(clip.id)
        if (record?.owner !== existing.owner) throw new Error('Original clip unavailable')
        reuse.set(clip.shotIndex! - 1, record.asset)
      }
      const { task, run } = await prepareVideo(ctx, config, existing.owner, {
        ...plan.input, reuse, planId: id,
        persist: async () => {
          plan.task = describe(plan, task)
          await save(existing)
        },
      })
      await selectVersion(existing)
      plan.revision++
      plan.task = describe(plan, task)
      // Persist the submission latch before any upstream POST, including during a restart.
      await save(existing)
      follow(task, run, workspace?.path)
      return plan
    })
  }
  return {
    access,
    studioJobs: () => [...visible].map(([id, plan]) => describe(plan, live.get(id)!)),
  }
}

export type VideoPlans = ReturnType<typeof createVideoPlans>

export function registerPlanTool(ctx: Context, current: () => Config, plans: VideoPlans) {
  ctx.tools.register(defineTool({
    name: 'plan_video',
    description: 'Create or edit a video draft before any multi-shot generation. No charge for planning. Provide prompt (shared style), ordered shots and total_seconds. Use the fewest shots that fit. Use action=read to see edits made in Studio. Stop after showing the card. Only on a subsequent explicit user confirmation use action=generate with the existing plan_id and revision. The card handles progress and delivery.',
    parameters: {
      action: { type: 'string', enum: ['save', 'read', 'generate'], required: true },
      plan_id: { type: 'string', description: 'Existing draft in this session. Omit for a new plan.' },
      revision: { type: 'integer', description: 'Latest revision for edits and confirmation.' },
      prompt: { type: 'string', description: 'Shared style, setting and characters, or single clip prompt.' },
      shots: { type: 'array', items: { type: 'string' }, description: '2–32 scenes in order. Keep shared constraints in prompt. Omit duration labels in prose because the card can retime shots. Omit for a single clip.' },
      total_seconds: { type: 'integer', description: 'Total requested film duration in whole seconds.' },
      shot_seconds: { type: 'array', items: { type: 'integer' }, description: 'Optional individual durations, must sum to total_seconds.' },
      size: { type: 'string', enum: [...VIDEO_RATIOS] },
      provider: { type: 'string', enum: [...VIDEO_PROVIDERS] }, channel: { type: 'string' },
      first_frame: { type: 'object', additionalProperties: true, description: 'Exact first frame: the host image attachment reference of an image already in this conversation. Never a file path or URL. Only for channels that take frames.' },
      last_frame: { type: 'object', additionalProperties: true, description: 'Exact last frame, with first_frame. Only a single clip can end on one.' },
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: {
        plan_id: { type: 'string', required: true }, card_id: { type: 'string' }, revision: { type: 'integer', required: true },
        detail: { type: 'string', required: true },
      } },
      render: (_args, value) => [{ type: 'text' as const, text: JSON.stringify(value) }],
      presentationMeta: (_args, value) => ({ kind: 'dsh-video-plan', planId: value.card_id ?? value.plan_id, revision: value.revision }),
    },
    async execute(args, exec) {
      const owner = exec.agent?.id
      if (!owner) throw new Error('Video plans require a live session')
      const id = args.plan_id ?? randomUUID()
      const rev = args.revision ?? 0
      let plan: VideoPlan
      if (args.action === 'save') {
        const prev = args.plan_id ? await plans.access(id, { action: 'read' }, owner) : undefined
        const source = selectVideoSource(current(), args.provider ?? (args.channel ? 'openai-compat' : prev?.input.provider),
          args.channel ?? (args.provider ? undefined : prev?.input.channel))
        const range = durationRange(source.provider, source.model)
        const total = args.total_seconds ?? args.shot_seconds?.reduce((a, b) => a + b, 0) ?? (prev ? totalSeconds(prev.input) : 0)
        const shots = args.shots ?? prev?.input.shots
        // Editing the wording in chat must preserve any custom timing set in Studio.
        const keepTimes = prev && shots && shots.length === prev.input.shotSeconds?.length && total === totalSeconds(prev.input)
        const times = args.shot_seconds ?? (keepTimes ? prev.input.shotSeconds
          : shots && total ? splitDuration(range, total, shots.length) : undefined)
        if (shots && (!times || times.reduce((a, b) => a + b, 0) !== total) || !shots && args.shot_seconds || args.total_seconds !== undefined && total <= 0) {
          throw new Error('Provide a valid total_seconds and one description for each clip. Check the model duration limits.')
        }
        const workspace = prev ? undefined : (await getDshWorkspacesFull(ctx)).find(w => w.sessionIds.includes(exec.agent!.session.header.id))
        const workspaceId = prev?.input.workspaceId ?? workspace?.workspaceId
        const input: VideoStudioInput = {
          ...(prev?.input.reference ? { reference: prev.input.reference } : {}),
          // Both are validated as host attachment references before anything is sent.
          ...(args.first_frame !== undefined ? { firstFrame: args.first_frame as unknown as NonNullable<VideoStudioInput['firstFrame']> } : prev?.input.firstFrame ? { firstFrame: prev.input.firstFrame } : {}),
          ...(args.last_frame !== undefined ? { lastFrame: args.last_frame as unknown as NonNullable<VideoStudioInput['lastFrame']> } : prev?.input.lastFrame ? { lastFrame: prev.input.lastFrame } : {}),
          // Per-shot frames set in Studio survive a chat edit that keeps the same shots.
          ...(prev?.input.shotFrames && shots && shots.length === prev.input.shotFrames.length ? { shotFrames: prev.input.shotFrames } : {}),
          prompt: args.prompt ?? prev?.input.prompt ?? '', size: args.size ?? prev?.input.size ?? '9:16',
          provider: source.provider, ...(source.channel ? { channel: source.channel } : {}), ...(workspaceId ? { workspaceId } : {}),
          ...(shots && times ? { shots, shotSeconds: times } : total ? { seconds: String(total) } : {}),
        }
        plan = await plans.access(id, { action: 'save', input, model: source.model, revision: rev }, owner)
      } else {
        if (!args.plan_id) throw new Error('Missing plan_id')
        plan = await plans.access(id, { action: args.action === 'generate' ? 'generate' : 'read', revision: rev }, owner)
      }
      return { plan_id: plan.id, ...(plan.cardId && plan.cardId !== plan.id ? { card_id: plan.cardId } : {}),
        revision: plan.revision, detail: JSON.stringify({ ...plan.input, model: plan.model,
          status: plan.task?.status ?? 'draft', message: plan.task ? 'The card tracks this task. Do not resubmit.'
            : 'The interactive card shows the current plan and status. Invite review briefly. Do not repeat mutable timings or status in chat. Stop and wait for confirmation.' }) }
    },
  }))
}
