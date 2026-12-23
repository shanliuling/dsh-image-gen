import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { videoInputFromAsset } from '../src/client/video-studio-state.js'
import { readVideoReference, videoReference } from '../src/video-reference.js'
import { durationRange, sameShot, shiftDuration, splitDuration, validateTimings, type VideoPlan } from '../src/video-plan.js'
import { createVideoPlans, registerPlanTool } from '../src/video-plans.js'
import { videoPlanDefinition } from '../src/client/video-plan-card.js'
import { repartition } from '../src/client/video-board.js'
import { storeVideo } from '../src/video-store.js'
import { savePending } from '../src/video-pending.js'
import { prepareVideo, resumeVideo } from '../src/video-tools.js'
import type { VideoStudioInput } from '../src/shared.js'

vi.mock('../src/workspace-save.js', () => ({ getDshWorkspacesFull: async () => [] }))
vi.mock('../src/video-tools.js', async original => ({ ...await original<typeof import('../src/video-tools.js')>(), prepareVideo: vi.fn(), resumeVideo: vi.fn() }))

const model = 'gemini-omni-1.2-flash'
const input: VideoStudioInput = { provider: 'google', prompt: 'Coastal train', size: '9:16', shots: ['Establish', 'Pull back'], shotSeconds: [10, 8] }
const range = durationRange('google', model)
describe('shared video timing', () => {
  it('keeps single clips intact and minimizes cuts within verified native limits', () => {
    expect(splitDuration(range, 15)).toEqual([15])
    expect(splitDuration(range, 18)).toEqual([9, 9])
    expect(splitDuration(range, 31)).toEqual([11, 10, 10])
    expect(splitDuration(range, 18, 3)).toEqual([6, 6, 6])
    expect(splitDuration(range, 2)).toBeUndefined()
    expect(splitDuration(range, 481)).toBeUndefined()
    expect(durationRange('openai-compat', model).known).toBe(false)
    expect(durationRange('google', 'gemini-omni-1.1-flash').max).toBe(15)
    expect(durationRange('seedream', 'doubao-seedance-2-5-260628')).toEqual({ min: 4, max: 30, step: 1, known: true })
    expect(durationRange('seedream', 'doubao-seedance-2-0-260128')).toEqual({ min: 4, max: 15, step: 1, known: true })
    expect(durationRange('kling', 'kling-4.5-preview')).toEqual({ min: 3, max: 45, step: 1, known: true })
    const wan = durationRange('dashscope', 'wan2.5-t2v-preview')
    expect(splitDuration(wan, 15)).toEqual([10, 5])
    expect(splitDuration(wan, 16)).toBeUndefined()
    expect(splitDuration(durationRange('dashscope', 'wan3.0-video'), 30)).toEqual([30])
  })
  it('adjusts adjacent shots, respects bounds and preserves descriptions', () => {
    expect(shiftDuration(range, [9, 9], 0, 1, true)).toEqual([10, 8])
    expect(shiftDuration(range, [9, 9], 0, 1, false)).toEqual([10, 9])
    expect(shiftDuration(range, [9, 3], 0, 1, true)).toBeUndefined()
    expect(shiftDuration(range, [4, 9, 3], 1, 1, true)).toEqual([3, 10, 3])
    expect(repartition(input, [12], true).prompt).toContain('Pull back')
    expect(repartition(input, [6,6,6], true).shots).toHaveLength(3)
    for (const invalid of [[10], [2, 16], [10, 8.1], [10, NaN]]) {
      expect(() => validateTimings(range, input.shots, invalid)).toThrow()
    }
    expect(() => validateTimings(range, input.shots, [10,8], '9')).toThrow()
  })
})

describe('shared video plans', () => {
  let home: string
  const tools: ToolDefinition[] = []
  const ctx = { effect() {}, tools: { register: (tool: ToolDefinition) => tools.push(tool) } } as unknown as Context
  const current = () => ({ googleVideoModel: model })
  const exec = { agent: { id: 'owner', session: { header: { id: 'owner' } } } } as never
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), 'ig-plan-'))
    vi.stubEnv('DSH_HOME', home)
    vi.clearAllMocks()
    tools.length = 0
  })
  afterEach(async () => {
    vi.unstubAllEnvs()
    await rm(home, { recursive: true, force: true })
  })
  it('saves only a host reference, restores it and invalidates reuse when it changes', async () => {
    const plans = createVideoPlans(ctx, current)
    const id = randomUUID()
    const reference = { attachmentId: 'sha256:abc', width: 720, height: 1280, bytes: 3, mediaType: 'image/jpeg' as const }
    const draft = { ...input, reference: { ...reference, url: 'file:///ignored', data: 'ignored' } }
    const saved = await plans.access(id, { action: 'save', input: draft, revision: 0, model }, 'owner')
    expect(saved.input.reference).toEqual(reference)
    expect((await createVideoPlans(ctx, current).access(id, { action: 'read' }, 'owner')).input.reference).toEqual(reference)
    expect(sameShot(saved.input, input, 0)).toBe(false)
    expect(sameShot(saved.input, { ...input, reference: { ...reference, attachmentId: 'other' } }, 1)).toBe(false)
    expect(sameShot(saved.input, { ...input, reference }, 0)).toBe(true)
    expect(videoInputFromAsset({ ...reference, reference, model, prompt: 'p', id, createdAt: 0, warnings: [], seconds: 5 }).reference).toEqual(reference)
    expect(prepareVideo).not.toHaveBeenCalled()
  })
  it('rejects unsupported channels, external paths, oversized and stale attachments before sending a request', async () => {
    const reference = { attachmentId: 'sha256:abc', width: 4, height: 4, bytes: 3, mediaType: 'image/png' }
    expect(() => videoReference(reference, 'openai-compat', model)).toThrow(/support/)
    expect(() => videoReference(reference, 'google', 'other')).toThrow(/support/)
    expect(() => videoReference({ url: 'file:///etc' }, 'google', model)).toThrow(/Invalid/)
    const readImage = vi.fn().mockResolvedValue({ ref: reference, data: Buffer.from('abc') })
    const host = { attachments: { readImage, imageLimits: { maxImageBytes: 10 } } } as unknown as Context
    await expect(readVideoReference(host, { ...reference, bytes: 11 }, 'google', model)).rejects.toThrow(/too large/)
    expect(readImage).not.toHaveBeenCalled()
    await expect(readVideoReference(host, { ...reference, bytes: 2 }, 'google', model)).rejects.toThrow(/changed/)
    expect(await readVideoReference(host, reference, 'google', model)).toEqual({ mediaType: 'image/png', data: 'YWJj' })
  })
  it('reopens a pre-link chat card on its completed retry, not the original 5s partial result', async () => {
    const id = randomUUID(), retry = randomUUID(), failedTask = randomUUID(), filmId = randomUUID()
    const draft = { ...input, shotSeconds: [7, 5] }
    const asset = { model, prompt: 'clip', width: 720, height: 1280, createdAt: 1, bytes: 1, warnings: [] }
    const second = { ...asset, id: randomUUID(), filmId: failedTask, shotIndex: 2, shotCount: 2, seconds: 5.035 }
    const first = { ...asset, id: randomUUID(), filmId, shotIndex: 1, shotCount: 2, seconds: 7.04 }
    const original = { id, input: draft, model, revision: 3, task: { task_id: failedTask, createdAt: 1,
      status: 'failed', clips: [second], error: 'Shot 1 of 2: Generate video HTTP 400' } }
    const completed = { ...original, id: retry, input: { ...draft, shots: ['New opening', 'Pull back'] }, reuse: [1],
      task: { task_id: filmId, createdAt: 2, status: 'completed', clips: [first, second], asset: { ...asset, id: filmId, seconds: 12 } } }
    const dir = join(home, 'image-gen', 'video-plans')
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, id + '.json'), JSON.stringify({ owner: 'owner', plan: original }))
    const sibling = randomUUID()
    await writeFile(join(dir, sibling + '.json'), JSON.stringify({ owner: 'different', plan: { ...completed, id: sibling }, originals: [second] }))
    const read = () => createVideoPlans(ctx, current).access(id, { action: 'read' }, 'owner')
    expect((await read()).id).toBe(id)
    await writeFile(join(dir, retry + '.json'), JSON.stringify({ owner: 'owner', plan: completed, originals: [second] }))
    const plans = createVideoPlans(ctx, current)
    const replay = await plans.access(id, { action: 'read' }, 'owner')
    expect(replay.task).toMatchObject({ status: 'completed', asset: { id: filmId, seconds: 12 } })
    expect(replay.id).toBe(retry)
    expect((await plans.access(id, { action: 'read', original: true })).task?.status).toBe('failed')
    expect((await plans.access(retry, { action: 'fork', revision: 3, redo: 1 })).cardId).toBe(id)
    // Two possible legacy matches must not silently pick one.
    await writeFile(join(dir, sibling + '.json'), JSON.stringify({ owner: 'owner', plan: { ...completed, id: sibling }, originals: [second] }))
    expect((await read()).id).toBe(id)
    expect(prepareVideo).not.toHaveBeenCalled()
  })
  it('keeps the card on the saved version through cancellation, retry, polling, restart and another fork', async () => {
    const id = randomUUID()
    const plans = createVideoPlans(ctx, current)
    const draft = { ...input, shotSeconds: [7, 5] }
    const base = { owner: 'owner', model, createdAt: 1, finishedAt: 2, warnings: [], shotCount: 2 }
    const asset = { model, prompt: 'clip', width: 720, height: 1280, createdAt: 1, bytes: 1, warnings: [] }
    const second = { ...asset, id: randomUUID(), shotIndex: 2, seconds: 5 }
    const first = { ...asset, id: randomUUID(), shotIndex: 1, seconds: 7 }
    await storeVideo({ owner: 'owner', asset: second, savedTo: 'local', sha256: 'sha', elapsed: 1 })
    await plans.access(id, { action: 'save', input: draft, revision: 0, model }, 'owner')
    const failed = { ...base, id: randomUUID(), status: 'failed', error: 'Shot 1 of 2: HTTP 400', clips: [second] }
    vi.mocked(prepareVideo).mockResolvedValueOnce({ task: failed, run: () => ({ done: Promise.resolve() }) } as never)
    await plans.access(id, { action: 'generate', revision: 1 })
    const fork = await plans.access(id, { action: 'fork', revision: 2, redo: -1 })
    const read = () => plans.access(id, { action: 'read' })
    expect((await read()).task?.status).toBe('failed')
    const edited = await plans.access(fork.id, { action: 'save', input: { ...draft, shots: ['New', 'Pull back'] }, revision: 1, model })
    expect(edited.reuse).toEqual([1])
    expect(await read()).toMatchObject({ cardId: id, id: edited.id, revision: 2 })
    // The old card's revision also happens to be 2. It must not submit the new draft.
    await plans.access(id, { action: 'generate', revision: 2 })
    expect(prepareVideo).toHaveBeenCalledTimes(1)
    const completion = Promise.withResolvers<void>()
    const task = { ...base, id: randomUUID(), status: 'processing', finishedAt: undefined, clips: [second] }
    vi.mocked(prepareVideo).mockResolvedValueOnce({ task, run: () => ({ done: completion.promise }) } as never)
    await plans.access(edited.id, { action: 'generate', revision: 2 })
    task.clips.push(first)
    expect((await read()).task?.finished_shots).toBe(2)
    Object.assign(task, { status: 'completed', finishedAt: 3, asset: { ...asset, id: task.id, seconds: 12 } })
    completion.resolve()
    // Queue this read behind the completion handler's exclusive disk write.
    await completion.promise
    await plans.access(edited.id, { action: 'read' })
    const restarted = createVideoPlans(ctx, current)
    const replay = await restarted.access(id, { action: 'read' }, 'owner')
    expect(replay.task).toMatchObject({ status: 'completed', asset: { id: task.id, seconds: 12 } })
    expect((await restarted.access(id, { action: 'read', original: true })).task?.status).toBe('failed')
    await expect(restarted.access(id, { action: 'read' }, 'other')).rejects.toThrow(/session/)
    registerPlanTool(ctx, current, restarted)
    const tool = tools[0]!
    const result = await tool.execute({ action: 'read', plan_id: id }, exec)
    expect(result).toMatchObject({ plan_id: edited.id, card_id: id })
    expect(tool.output.presentationMeta!({}, result as never)).toMatchObject({ planId: id })
    expect(videoPlanDefinition.match({ type: 'tool/ptc-dispatch', seq: 5,
      data: { name: 'plan_video', content: tool.output.render({}, result as never) } })).toEqual({ id, role: 'start' })
    const another = await restarted.access(edited.id, { action: 'fork', revision: replay.revision })
    expect((await restarted.access(id, { action: 'read' })).id).toBe(edited.id)
    await restarted.access(another.id, { action: 'save', revision: 1, input: draft, model })
    expect((await createVideoPlans(ctx, current).access(id, { action: 'read' })).id).toBe(another.id)
    expect(prepareVideo).toHaveBeenCalledTimes(2)
  })
  it('shares revisions between agent and editor, replays the card once, and never bills for a draft', async () => {
    const plans = createVideoPlans(ctx, current)
    registerPlanTool(ctx, current, plans)
    const tool = tools[0]!
    const first = await tool.execute({ action: 'save', prompt: 'Coast', shots: input.shots, total_seconds: 18 }, exec) as { plan_id: string; revision: number }
    const id = first.plan_id
    const draft = await plans.access(id, { action: 'read' })
    expect(draft.input.shotSeconds).toEqual([9,9])
    const edited = await plans.access(id, { action: 'save', revision: 1, input, model })
    expect(edited.revision).toBe(2)
    const next = await tool.execute({ action: 'read', plan_id: id }, exec) as { detail: string }
    expect(JSON.parse(next.detail).shotSeconds).toEqual([10,8])
    const event = { type: 'tool/result', seq: 2, data: { meta: tool.output.presentationMeta!({}, first as never) } }
    expect(videoPlanDefinition.match(event)).toEqual({ id, role: 'start' })
    const dispatch = { type: 'tool/ptc-dispatch', seq: 4, data: { name: 'plan_video', content: tool.output.render({}, next as never) } }
    expect(videoPlanDefinition.match(dispatch)).toEqual({ id, role: 'start' })
    const state = videoPlanDefinition.update({ id, key: id, matches: [], state: { id, revision: 1, seq: 2 } }, { event: dispatch, location: {} })
    expect(state).toEqual({ id, revision: 2, seq: 2 })
    await expect(plans.access(id, { action: 'generate', revision: 1 })).rejects.toThrow(/changed/)
    await expect(plans.access(id, { action: 'read' }, 'other')).rejects.toThrow(/session/)
    await expect(plans.access(id, { action: 'save', revision: 2, input: { ...input, shotSeconds: [16, 2] }, model })).rejects.toThrow()
    await expect(plans.access(id, { action: 'save', revision: 2, input: { ...input, workspaceId: 'changed' }, model })).rejects.toThrow()
    expect(prepareVideo).not.toHaveBeenCalled()
  })
  it('keeps the studio cut when chat edits text and the shot list when chat changes total length', async () => {
    const plans = createVideoPlans(ctx, current)
    registerPlanTool(ctx, current, plans)
    const id = randomUUID()
    await plans.access(id, { action: 'save', input: { ...input, shotSeconds: [7, 5] }, model, revision: 0 }, 'owner')
    const tool = tools[0]!
    await tool.execute({ action: 'save', plan_id: id, revision: 1, prompt: 'New shared prompt' }, exec)
    expect((await plans.access(id, { action: 'read' })).input)
      .toMatchObject({ prompt: 'New shared prompt', shots: input.shots, shotSeconds: [7, 5] })
    await tool.execute({ action: 'save', plan_id: id, revision: 2, total_seconds: 18 }, exec)
    expect((await plans.access(id, { action: 'read' })).input)
      .toMatchObject({ prompt: 'New shared prompt', shots: input.shots, shotSeconds: [9, 9] })
    expect(prepareVideo).not.toHaveBeenCalled()
  })
  it('persists before submitting, deduplicates simultaneous clicks and only reuses unchanged originals', async () => {
    const id = randomUUID()
    const plans = createVideoPlans(ctx, current)
    const first = await plans.access(id, { action: 'save', revision: 0, input, model })
    const run = vi.fn(() => ({ done: new Promise(() => {}) }))
    const task = { id: randomUUID(), owner: 'video-studio', model, createdAt: Date.now(), status: 'submitting', warnings: [] }
    vi.mocked(prepareVideo).mockResolvedValueOnce({ task, run } as never)
    const start = () => plans.access(id, { action: 'generate', revision: first.revision })
    const [one, two] = await Promise.all([start(), start()])
    expect(one.task!.task_id).toEqual(two.task!.task_id)
    expect(run).toHaveBeenCalledTimes(1)
    const after = createVideoPlans(ctx, current)
    expect((await after.access(id, { action: 'generate', revision: 1 })).task?.status).toBe('failed')
    expect(prepareVideo).toHaveBeenCalledTimes(1)
    const clips = [1,2].map(shotIndex => ({ id: randomUUID(), model, shotIndex, prompt: 'clip', seconds: 8, width: 720, height: 1280, createdAt: 1, bytes: 1, warnings: [] }))
    Object.assign(task, { status: 'completed', finishedAt: Date.now(), clips })
    for (const asset of clips) await storeVideo({ owner: task.owner, asset, savedTo: 'local', sha256: 'sha', elapsed: 1 })
    const fork = await plans.access(id, { action: 'fork', revision: 2, redo: 1 })
    expect(fork.reuse).toEqual([0])
    const revise = (input: VideoStudioInput, plan: VideoPlan) => plans.access(plan.id, { action: 'save', revision: plan.revision, model, input })
    const keep = await revise({ ...input, shots: ['Establish','Move'] }, fork)
    expect(keep.reuse).toEqual([0])
    expect((await revise({ ...input, shotSeconds: [11,7] }, keep)).reuse).toBeUndefined()
  })

  it('rejects aspect ratios that Gemini Omni cannot render when the plan is saved', async () => {
    const plans = createVideoPlans(ctx, current)
    await expect(plans.access(randomUUID(), { action: 'save', input: { ...input, size: '1:1' }, revision: 0, model }, 'owner'))
      .rejects.toThrow(/Invalid video draft: ratio/)
  })

  it('loads plans saved before frame fields, refuses frames the channel cannot take and keeps Studio frames', async () => {
    const id = randomUUID()
    const dir = join(home, 'image-gen', 'video-plans')
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, id + '.json'), JSON.stringify({ owner: 'owner', plan: { id, input, model, revision: 1 } }))
    const plans = createVideoPlans(ctx, current)
    expect((await plans.access(id, { action: 'read' }, 'owner')).input).toEqual(input)
    const frame = { attachmentId: 'sha256:abc', width: 4, height: 4, bytes: 3, mediaType: 'image/png' as const }
    await expect(plans.access(id, { action: 'save', revision: 1, model, input: { ...input, firstFrame: frame } }, 'owner'))
      .rejects.toThrow(/does not support first or last frame/)

    const seedance = 'doubao-seedance-2-0-260128'
    const source = () => ({ seedreamVideoModel: seedance })
    const seeded = createVideoPlans(ctx, source)
    registerPlanTool(ctx, source, seeded)
    const filmId = randomUUID()
    const draft: VideoStudioInput = { provider: 'seedream', prompt: 'Coastal train', size: '9:16', shots: ['Establish', 'Pull back'], shotSeconds: [5, 5], shotFrames: [frame, null] }
    await seeded.access(filmId, { action: 'save', input: draft, model: seedance, revision: 0 }, 'owner')
    await tools.at(-1)!.execute({ action: 'save', plan_id: filmId, revision: 1, prompt: 'New shared prompt' }, exec)
    expect((await seeded.access(filmId, { action: 'read' }, 'owner')).input).toMatchObject({ prompt: 'New shared prompt', shotFrames: [frame, null] })
    expect(prepareVideo).not.toHaveBeenCalled()
  })

  it('requires a new review when the saved endpoint or credential slot changes before submission', async () => {
    let config: Record<string, unknown> = { googleVideoModel: model }
    const plans = createVideoPlans(ctx, () => config)
    const id = randomUUID()
    const saved = await plans.access(id, { action: 'save', revision: 0, input, model }, 'owner')
    config = { ...config, googleEndpoint: 'https://other.example/v1beta' }
    await expect(plans.access(id, { action: 'generate', revision: saved.revision })).rejects.toThrow(/endpoint or credential changed/)
    config = { googleVideoModel: model, videoChannels: { google: { model, baseURL: saved.sourceEndpoint!, keyRef: 'DSH_VIDEO_GEN_GOOGLE_KEY_ROTATED' } } }
    await expect(plans.access(id, { action: 'generate', revision: saved.revision })).rejects.toThrow(/endpoint or credential changed/)
    expect(prepareVideo).not.toHaveBeenCalled()
  })

  it('reports downloaded bytes for a plan task in the field the Studio reads', async () => {
    const id = randomUUID()
    const plans = createVideoPlans(ctx, current)
    const saved = await plans.access(id, { action: 'save', revision: 0, input, model }, 'owner')
    const task = { id: randomUUID(), owner: 'owner', model, createdAt: 1, status: 'downloading', downloadedBytes: 2048, warnings: [] }
    vi.mocked(prepareVideo).mockResolvedValueOnce({ task, run: () => ({ done: new Promise(() => {}) }) } as never)
    await plans.access(id, { action: 'generate', revision: saved.revision })
    expect((await plans.access(id, { action: 'read' }, 'owner')).task).toMatchObject({ downloadedBytes: 2048 })
  })

  /** A plan whose task was running when DSH stopped. */
  async function interruptedPlan() {
    const id = randomUUID()
    const plans = createVideoPlans(ctx, current)
    const saved = await plans.access(id, { action: 'save', revision: 0, input, model }, 'owner')
    const task = { id: randomUUID(), owner: 'owner', model, createdAt: 1, status: 'processing', warnings: [], shotCount: 2 }
    vi.mocked(prepareVideo).mockResolvedValueOnce({ task, run: () => ({ done: new Promise(() => {}) }) } as never)
    await plans.access(id, { action: 'generate', revision: saved.revision })
    expect(vi.mocked(prepareVideo).mock.calls.at(-1)?.[3]).toMatchObject({ planId: id })
    return { id, task }
  }
  const tracking = (id: string) => ({ task: { id, owner: 'owner', model, createdAt: 1, status: 'processing', warnings: [], shotCount: 2 },
    run: () => ({ done: new Promise(() => {}) }) }) as never

  it('tracks accepted upstream work again when the plan is read after a restart', async () => {
    const { id, task } = await interruptedPlan()
    vi.mocked(resumeVideo).mockResolvedValueOnce(tracking(task.id))
    const restarted = createVideoPlans(ctx, current)
    const plan = await restarted.access(id, { action: 'read' }, 'owner')
    expect(plan.task).toMatchObject({ task_id: task.id, status: 'processing' })
    expect(plan.task?.error).toBeUndefined()
    expect(resumeVideo).toHaveBeenCalledWith(ctx, expect.anything(), 'owner', task.id, expect.any(Function))
    // The task is live again, so a second read does not start another tracker.
    await restarted.access(id, { action: 'read' }, 'owner')
    expect(resumeVideo).toHaveBeenCalledTimes(1)
    expect(prepareVideo).toHaveBeenCalledTimes(1)
  })

  it('marks a failed plan whose accepted work can still be finished and finishes it on request', async () => {
    const { id, task } = await interruptedPlan()
    // Both clips are stored and only the join is missing.
    await savePending({ kind: 'film', id: task.id, owner: 'owner', provider: 'google', model, endpoint: 'https://example.invalid',
      prompt: input.prompt, shots: input.shots!, done: { 0: randomUUID(), 1: randomUUID() }, createdAt: Date.now() })
    const restarted = createVideoPlans(ctx, current)
    // Tracking cannot start yet, for example because the key is missing.
    vi.mocked(resumeVideo).mockRejectedValue(new Error('requires the API key'))
    const plan = await restarted.access(id, { action: 'read' }, 'owner')
    expect(plan.task).toMatchObject({ status: 'failed', resumable: true })
    await expect(restarted.access(id, { action: 'resume' })).rejects.toThrow('requires the API key')
    vi.mocked(resumeVideo).mockReset().mockResolvedValueOnce(tracking(task.id))
    expect((await restarted.access(id, { action: 'resume' })).task).toMatchObject({ status: 'processing' })
    expect(prepareVideo).toHaveBeenCalledTimes(1)
  })

  it('refuses a free finish when nothing was accepted upstream', async () => {
    const { id } = await interruptedPlan()
    const restarted = createVideoPlans(ctx, current)
    const plan = await restarted.access(id, { action: 'read' }, 'owner')
    expect(plan.task).toMatchObject({ status: 'failed', error: expect.stringContaining('Tracking interrupted') })
    expect(plan.task?.resumable).toBeUndefined()
    await expect(restarted.access(id, { action: 'resume' })).rejects.toThrow(/Nothing is left to finish/)
  })

  it('keeps checkpointed paid clips available after a restart', async () => {
    const id = randomUUID()
    const plans = createVideoPlans(ctx, current)
    const saved = await plans.access(id, { action: 'save', revision: 0, input, model }, 'owner')
    const clip = { model, prompt: 'first shot', width: 720, height: 1280, seconds: 8, bytes: 1,
      id: randomUUID(), filmId: randomUUID(), shotIndex: 1, shotCount: 2, createdAt: 1, warnings: [] }
    const task = { id: randomUUID(), owner: 'owner', model, createdAt: 1, status: 'processing', warnings: [],
      shotCount: 2, clips: [clip] }
    vi.mocked(prepareVideo).mockResolvedValueOnce({ task, run: () => ({ done: new Promise(() => {}) }) } as never)
    await plans.access(id, { action: 'generate', revision: saved.revision })
    const persist = vi.mocked(prepareVideo).mock.calls.at(-1)?.[3] as { persist?: () => Promise<void> } | undefined
    await persist?.persist?.()

    const restarted = createVideoPlans(ctx, current)
    const replay = await restarted.access(id, { action: 'read' }, 'owner')
    expect(replay.task).toMatchObject({ status: 'failed', clips: [clip], finished_shots: 1 })
    const continuation = await restarted.access(id, { action: 'fork', revision: replay.revision, redo: -1 })
    expect(continuation.reuse).toEqual([0])
  })
})
