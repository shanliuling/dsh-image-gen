import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mkdir, stat } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { apply } from '../../src/index.js'
import { readGalleryRecords, storeGalleryRecords } from '../../src/gallery-store.js'
import { GALLERY_ROUTE, galleryRoute, parseGalleryRecord } from '../../src/gallery-route.js'
import type { GalleryItem } from '../../src/client/gallery-store.js'
import type { VideoAsset } from '../../src/shared.js'
import { migrateOpenAICompatConfig, type Config } from '../../src/config.js'
import { attachmentStore } from './attachments.js'
import { credentials, preferences } from './preferences.js'
import { assetPath, atomicJson, controlledDir, home, optionalText, parseJson, reference } from './files.js'
import { exclusive } from './vault.js'
import { createPanels } from './panels.js'
import { projectId, projectScope } from './project.js'

type Route = { kind: string; path: string; handler(req: IncomingMessage, res: ServerResponse): unknown }
type Tool = {
  name: string; parameters: Record<string, unknown>; description: string
  execute(input: unknown, execution: unknown): Promise<unknown>
}
type Hooks = { setSource(source: () => Config): void }
type Job = { run(job: { updateProgress(line: string): void }): { cancel(): void; done: Promise<unknown> } }
export const draftTools = ['canvas_state', 'view_canvas', 'layout_canvas_storyboard', 'canvas_mutate']

const panels = createPanels()
// Each project gets its own canvas mirror, attachment store, permissions and jobs.
async function mount(root: string) {
  const id = projectId(root)
  await mkdir(home, { recursive: true, mode: 0o700 })
  const project = await controlledDir(home, 'projects', id)
  const workspace = { workspaceId: id, title: basename(root), path: root, sessionIds: [id] }
  const attachments = await attachmentStore(project)
  // A gallery id is scoped to the current project. It never grants access to
  // arbitrary attachment paths or exports a private original into the workspace.
  async function galleryImage(value: string) {
    const path = assetPath(root, value)
    const record = (await readGalleryRecords()).find(row => row.workspaceId === id &&
      (value.startsWith('gallery:') ? row.id === value.slice(8) : row.savedTo && path === resolve(root, row.savedTo)))
    if (!record) throw new Error('当前项目中找不到这张素材，请检查是否已删除或切换了工作区。')
    return record
  }
  async function inputImage(value: string) {
    if (!value.startsWith('gallery:')) return reference(root, value)
    return attachments.readImage((await galleryImage(value)).attachment)
  }
  const tools = new Map<string, Tool>()
  const routes: Route[] = []
  const cleanup: (() => unknown)[] = []
  let config = (await preferences()).value
  const running = new Map<string, ReturnType<Job['run']>>()
  cleanup.push(() => { for (const job of running.values()) job.cancel() })
  const jobs = {
    start(job: Job) {
      const jobId = randomUUID()
      const runningJob = job.run({ updateProgress() {} })
      running.set(jobId, runningJob)
      void runningJob.done.catch(() => {}).finally(() => running.delete(jobId))
      return jobId
    },
  }
  const services = {
    settings: {
      installSection(_ctx: unknown, _namespace: string, _schema: unknown, _config: unknown, hooks: Hooks) {
        hooks.setSource(() => projectScope.getStore()?.config ?? config)
      },
    },
    workspaceRegistry: { list: () => {
      const scope = projectScope.getStore()
      return [{ ...workspace, id, path: scope?.videoStudio && scope.output ? scope.output : root }]
    } },
    credentials, attachments, jobs,
    webServer: { register(route: Route) {
      if (route.path === GALLERY_ROUTE) route.handler = galleryRoute(value => {
        const item = parseGalleryRecord(value, 32_000)
        const revision = (value as { channelRevision?: unknown }).channelRevision
        return typeof revision === 'string' && /^[a-f0-9]{64}$/.test(revision) ? { ...item, channelRevision: revision } : item
      })
      routes.push(route)
      return () => {}
    } },
    tools: { register(tool: Tool) { tools.set(tool.name, tool); return () => {} } },
  }
  const context = {
    ...services,
    logger: { info() {}, warn() {}, error() {}, debug() {} },
    get: (name: string) => Object.hasOwn(services, name) ? services[name as keyof typeof services] : undefined,
    effect(fn: () => unknown) {
      const dispose = fn()
      if (typeof dispose === 'function') cleanup.push(dispose as () => unknown)
    },
    inject(names: string[], fn: (obj: unknown) => unknown) {
      if (names.every(name => Object.hasOwn(services, name))) context.effect(() => fn(context))
    },
  }
  apply(context as unknown as Parameters<typeof apply>[0], config)

  async function refresh() {
    const snapshot = projectScope.getStore()?.config
    if (snapshot) return snapshot
    config = migrateOpenAICompatConfig((await preferences()).value)
    return config
  }
  async function document(kind: 'canvas' | 'favorites', data: Record<string, unknown>) {
    const path = join(project, kind + '.json')
    const read = async () => parseJson(await optionalText(path) ?? '{"revision":0,"value":null}') as { revision: number; value: unknown }
    // Atomic replacement means startup reads need no writer lock.
    if (!Object.hasOwn(data, 'value')) return read()
    return exclusive(id + '-' + kind, async () => {
      const saved = await read()
      if (data.revision !== saved.revision) throw new Error('此项目已在另一个窗口修改。请刷新后继续，避免覆盖更改。')
      const next = { revision: saved.revision + 1, value: data.value }
      await atomicJson(path, next)
      return { revision: next.revision }
    })
  }
  async function execute(name: string, args: unknown, signal: AbortSignal, refs: unknown[] = []) {
    const tool = tools.get(name)
    if (!tool) throw new Error('当前工作台未提供该工具。')
    const needsCanvas = draftTools.includes(name) || (args as { source?: unknown })?.source === 'canvas_selection'
    const owner = needsCanvas ? current() : undefined
    await refresh()
    if (needsCanvas && (!owner || current() !== owner || owner.thread !== projectScope.getStore()?.thread))
      throw new Error('画布连接已改变，请重新检查。')
    const callId = randomUUID()
    const agent = { id, session: {
      header: { id, cwd: name === 'generate_video' ? projectScope.getStore()?.output ?? root : root },
      deriveMessages: () => [{ role: 'user', content: refs.map(attachment => ({ type: 'image', attachment })) }],
    } }
    return tool.execute(args, { callId, rootCallId: callId, agent, signal })
  }
  // Only the user's explicit checkbox choice persists. The live editor never does.
  const accessPath = join(project, 'canvas-access.json')
  let enabled = false
  // A project-wide preference is not consent to share a new threadless page.
  let sharedPage: string | undefined
  type Editor = { base: string; thread?: string | undefined; order: number; lastSeen: number; awaitingState?: symbol }
  type Draft = { prompt: string; references: string[]; owner: string }
  let editor: Editor | undefined
  const deliveries: ({ video: VideoAsset } | { galleryId: string; attachment: unknown; prompt: string; model: string; provider?: string; sourceAttachmentIds?: string[] | undefined })[] = []
  const landedVideos = new Set<string>()
  const videoRecipients = new Map<string, string>()
  const drafts = new Map<string | undefined, Draft>()
  let interruptedPage: string | undefined
  function current() {
    // The project switch is shared by separate MCP processes. Re-check at
    // authorization and delivery time, including after an upstream request.
    try { enabled = readFileSync(accessPath, 'utf8').trim() === 'true' }
    catch (e) { enabled = (e as NodeJS.ErrnoException).code === 'ENOENT' }
    if (!enabled || (editor && editor.lastSeen < Date.now() - (editor.base.startsWith('/w/') ? 90_000 : 12_000))) {
      if (editor && enabled) interruptedPage = editor.base
      videoRecipients.clear()
      sharedPage = undefined
      editor = undefined
      deliveries.length = 0
    }
    return editor
  }
  return {
    root, workspace, attachments, inputImage, routes, tools, refresh, document, execute, panels, deliveries,
    async galleryRevisions() {
      const stamp = (name: string) => stat(join(project, 'image-gen', name), { bigint: true })
        .then(dir => String(dir.mtimeNs), () => '0')
      const [records, deleted, videoRevision] = await Promise.all([stamp('gallery'), stamp('gallery-tombstones'), stamp('videos')])
      return { galleryRevision: records + '-' + deleted, videoRevision }
    },
    async registerImage(image: Omit<GalleryItem, 'id' | 'createdAt'> & { channelRevision?: string | undefined }) {
      const row = { ...image, id: randomUUID(), createdAt: Date.now(), workspaceId: id, workspacePath: root }
      await storeGalleryRecords([row])
      return row.id
    },
    // Reauthorizing a page creates a new Editor even if the URL is unchanged.
    // Keep the old marker until the new editor has sent its current selection.
    mirrorOwner: undefined as Editor | undefined,
    // A tool result can arrive before the editor polls for its media and
    // publishes the updated graph. Wait only on reads, never resubmit a job.
    async waitForMedia(signal: AbortSignal) {
      const owner = current()
      if (!owner) throw new Error('画布未连接。')
      const deadline = Date.now() + 4000
      while (deliveries.length || owner.awaitingState) {
        if (Date.now() >= deadline) throw new Error('画布仍在同步，请稍后再查询，不要重新生成。')
        await delay(50, undefined, { signal })
        if (current() !== owner) throw new Error('画布连接已改变，请重新检查。')
      }
    },
    checkMirror() {
      if (this.mirrorOwner && this.mirrorOwner !== current())
        throw new Error('当前画布正在同步，请稍后再读取选区。')
    },
    canvasStatus(thread?: string) {
      const owner = current()
      if (!enabled) return 'disabled'
      if (!owner) return 'not_open'
      if (owner.thread !== thread) return 'other_session'
      return 'connected'
    },
    permitted(thread?: string) {
      return this.canvasStatus(thread) === 'connected'
    },
    async placeImage(assetId: string, thread?: string) {
      const owner = current()
      if (!owner || !this.permitted(thread)) {
        if (this.canvasStatus(thread) === 'other_session') throw new Error('画布正在其他对话中使用，请回到原对话打开画布。')
        throw new Error(thread ? '请在当前对话打开画布，检查右上角的「允许 AI 操作画布」。'
          : '请打开画布。客户端未提供会话标识，只有勾选「允许同一连接的 AI 共享画布」后才能发送。')
      }
      const row = await galleryImage(assetId)
      await attachments.readImage(row.attachment)
      if (current() !== owner || !this.permitted(thread)) throw new Error('画布连接已改变，请重新检查。')
      if (deliveries.length >= 64) throw new Error('画布正忙，请稍后再试。')
      deliveries.push({ attachment: row.attachment, galleryId: row.id, prompt: row.prompt, model: row.model, provider: row.provider,
        sourceAttachmentIds: row.sourceAttachmentIds })
      return { queued: true, assetId: 'gallery:' + row.id, message: '已发送到当前画布，请用 canvas_state 核对。' }
    },
    trackVideo(taskId: unknown, base: string) {
      if (typeof taskId !== 'string') return
      if (videoRecipients.size >= 256) videoRecipients.delete(videoRecipients.keys().next().value!)
      videoRecipients.set(taskId, base)
    },
    deliverVideo(video: VideoAsset, thread?: string) {
      // A poll can come from a different page, or after a process restart.
      // It may still show the clip, but only the submitting page gets a node.
      if (!this.permitted(thread) || videoRecipients.get(video.id) !== editor?.base || landedVideos.has(video.id) ||
        deliveries.some(item => 'video' in item && item.video.id === video.id)) return
      deliveries.push({ video })
    },
    takeDeliveries() {
      // Switching conversations drops unclaimed deliveries. The original task
      // can still be queried to recover a clip that never reached the canvas.
      const items = deliveries.splice(0)
      if (editor && items.length) editor.awaitingState = Symbol()
      for (const item of items) if ('video' in item) {
        if (landedVideos.size >= 256) landedVideos.delete(landedVideos.values().next().value!)
        landedVideos.add(item.video.id)
      }
      return items
    },
    owner: current,
    interrupted(base: string) {
      if (interruptedPage !== base) return false
      interruptedPage = undefined
      return true
    },
    async setAccess(base: string, thread: string | undefined, allowed: boolean, order = 0) {
      return exclusive(id + '-access', async () => {
        const owner = current()
        if (owner && owner.base !== base) throw new Error('请先关闭另一张已授权的画布。')
        await atomicJson(accessPath, allowed)
        sharedPage = allowed && !thread ? base : undefined
        if (!allowed) drafts.delete(thread)
        return this.access(base, thread, allowed, false, order)
      })
    },
    access(base: string, thread?: string, active?: boolean, foreground = false, order = 0, interaction = false) {
      const owner = current()
      // A restored older webview may finish loading last. Only a newer open
      // or direct user interaction can move focus between embedded panels.
      const switching = foreground && owner && owner.base !== base && owner.base.startsWith('/p/') && base.startsWith('/p/')
        && (interaction || order > owner.order)
      if (active && enabled && (thread || sharedPage === base) && (!owner || switching)) {
        if (switching) this.revoke()
        editor = { base, thread, order, lastSeen: Date.now() }
      }
      if (active === false && owner?.base === base) {
        editor = undefined
        deliveries.length = 0
      }
      if (editor?.base === base) editor.lastSeen = Date.now()
      return editor?.base === base
    },
    releasePage(base: string, thread?: string) {
      if (sharedPage === base) sharedPage = undefined
      this.access(base, thread, false)
      this.clearDraft(thread, base)
    },
    revoke() { sharedPage = undefined; editor = undefined; deliveries.length = 0; videoRecipients.clear() },
    draftFor(thread?: string) {
      const draft = drafts.get(thread)
      if (!thread) drafts.delete(thread)
      return draft
    },
    saveDraft(thread: string | undefined, draft: Draft) {
      drafts.delete(thread)
      if (drafts.size >= 64) drafts.delete(drafts.keys().next().value)
      drafts.set(thread, draft)
    },
    clearDraft(thread: string | undefined, owner: string) {
      if (drafts.get(thread)?.owner === owner) drafts.delete(thread)
    },
    async close() { for (const fn of cleanup.reverse()) await fn() },
  }
}
const active = new Map<string, ReturnType<typeof mount>>()
export async function workbench(root: string) {
  let current = active.get(root)
  if (!current) {
    current = projectScope.run({ root }, () => mount(root)).catch(e => { active.delete(root); throw e })
    active.set(root, current)
  }
  return current
}
export async function closeWorkbench() {
  panels.clear()
  const entries = [...active.values()]
  active.clear()
  await Promise.all(entries.map(async item => (await item).close()))
}
