import { createHash, randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { apply } from '../../src/index.js'
import { readGalleryRecords } from '../../src/gallery-store.js'
import type { VideoAsset } from '../../src/shared.js'
import { migrateOpenAICompatConfig, type Config } from '../../src/config.js'
import { attachmentStore } from './attachments.js'
import { credentials, preferences } from './preferences.js'
import { atomicJson, controlledDir, home, optionalText, parseJson, reference } from './files.js'
import { exclusive } from './vault.js'
import { createPanels } from './panels.js'

type Route = { kind: string; path: string; handler(req: IncomingMessage, res: ServerResponse): unknown }
type Tool = {
  name: string; parameters: Record<string, unknown>; description: string
  execute(input: unknown, execution: unknown): Promise<unknown>
}
type Hooks = { setSource(source: () => Config): void }
type Job = { run(job: { updateProgress(line: string): void }): { cancel(): void; done: Promise<unknown> } }
export const draftTools = ['canvas_state', 'view_canvas', 'layout_canvas_storyboard', 'canvas_mutate']

// Exactly one project per stdio process. Shared plugin paths and workspace fallbacks
// resolve inside this project even if the client launched Node from elsewhere.
async function mount(root: string) {
  const id = createHash('sha256').update(root).digest('hex')
  await mkdir(home, { recursive: true, mode: 0o700 })
  const project = await controlledDir(home, 'projects', id)
  process.env.DSH_HOME = project
  process.chdir(root)
  const workspace = { workspaceId: id, title: basename(root), path: root, sessionIds: [id] }
  const attachments = await attachmentStore(project)
  // A gallery id is scoped to the current project. It never grants access to
  // arbitrary attachment paths or exports a private original into the workspace.
  async function inputImage(value: string) {
    if (!value.startsWith('gallery:')) return reference(root, value)
    const galleryId = value.slice(8)
    const record = (await readGalleryRecords()).find(row => row.id === galleryId && row.workspaceId === id)
    if (!record) throw new Error('当前项目中找不到这张素材，请检查是否已删除或切换了工作区。')
    return attachments.readImage(record.attachment)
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
        hooks.setSource(() => config)
      },
    },
    workspaceRegistry: { list: () => [{ ...workspace, id }] },
    credentials, attachments, jobs,
    webServer: { register(route: Route) { routes.push(route); return () => {} } },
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
    config = migrateOpenAICompatConfig((await preferences()).value)
    return config
  }
  async function document(kind: 'canvas' | 'favorites', data: Record<string, unknown>) {
    const path = join(project, kind + '.json')
    return exclusive(id + '-' + kind, async () => {
      const saved = parseJson(await optionalText(path) ?? '{"revision":0,"value":null}') as { revision: number; value: unknown }
      if (!Object.hasOwn(data, 'value')) return saved
      if (data.revision !== saved.revision) throw new Error('此项目已在另一个窗口修改。请刷新后继续，避免覆盖更改。')
      const next = { revision: saved.revision + 1, value: data.value }
      await atomicJson(path, next)
      return { revision: next.revision }
    })
  }
  async function execute(name: string, args: unknown, signal: AbortSignal, refs: unknown[] = []) {
    const tool = tools.get(name)
    if (!tool) throw new Error('当前工作台未提供该工具。')
    await refresh()
    const callId = randomUUID()
    const agent = { id, session: {
      header: { id, cwd: root },
      deriveMessages: () => [{ role: 'user', content: refs.map(attachment => ({ type: 'image', attachment })) }],
    } }
    return tool.execute(args, { callId, rootCallId: callId, agent, signal })
  }
  const panels = createPanels()
  // Only the user's explicit checkbox choice persists. The live editor never does.
  const accessPath = join(project, 'canvas-access.json')
  let enabled = ((await optionalText(accessPath))?.trim() ?? 'true') === 'true'
  let editor: { base: string; thread?: string | undefined; lastSeen: number } | undefined
  const deliveries: object[] = []
  const landedVideos = new Set<string>()
  function current() {
    if (editor && editor.lastSeen < Date.now() - (editor.base === 'browser' ? 90_000 : 12_000)) {
      editor = undefined
      deliveries.length = 0
    }
    return editor
  }
  return {
    root, workspace, attachments, inputImage, routes, tools, refresh, document, execute, panels, deliveries,
    canvasStatus(thread?: string) {
      const owner = current()
      if (!enabled) return 'disabled'
      if (!owner) return 'not_open'
      if (owner.thread && owner.thread !== thread) return 'other_session'
      return 'connected'
    },
    permitted(thread?: string) {
      return this.canvasStatus(thread) === 'connected'
    },
    deliverVideo(video: VideoAsset, thread?: string) {
      if (!this.permitted(thread) || landedVideos.has(video.id)) return
      if (landedVideos.size >= 256) landedVideos.delete(landedVideos.values().next().value!)
      landedVideos.add(video.id)
      deliveries.push({ video })
    },
    owner: current,
    async setAccess(base: string, thread: string | undefined, allowed: boolean) {
      const owner = current()
      if (owner && owner.base !== base) throw new Error('请先关闭另一张已授权的画布。')
      enabled = allowed
      const result = this.access(base, thread, allowed)
      try { await atomicJson(accessPath, allowed) }
      catch (e) {
        enabled = false
        this.revoke()
        throw e
      }
      return result
    },
    access(base: string, thread?: string, active?: boolean) {
      const owner = current()
      if (active && enabled && !owner) editor = { base, thread, lastSeen: Date.now() }
      if (active === false && owner?.base === base) {
        editor = undefined
        deliveries.length = 0
      }
      if (editor?.base === base) editor.lastSeen = Date.now()
      return editor?.base === base
    },
    revoke() { editor = undefined; deliveries.length = 0 },
    draft: undefined as { prompt: string; references: string[]; owner: string; thread?: string | undefined } | undefined,
    async close() { for (const fn of cleanup.reverse()) await fn() },
  }
}
let active: ReturnType<typeof mount> | undefined
export async function workbench(root: string) {
  active ??= mount(root).catch(e => { active = undefined; throw e })
  const host = await active
  if (host.root !== root) throw new Error('当前服务已绑定其他项目。')
  return host
}
export async function closeWorkbench() {
  const current = active
  active = undefined
  if (current) await (await current).close()
}
