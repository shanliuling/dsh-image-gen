import { allFailed } from './image-tasks.js'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { CallToolRequestSchema, ListToolsRequestSchema, ListResourcesRequestSchema, ListResourceTemplatesRequestSchema,
  ReadResourceRequestSchema, RootsListChangedNotificationSchema, type Tool } from '@modelcontextprotocol/sdk/types.js'
import { appTools, hasApps, openPanel, outputTools, publishResult, readApp, resources } from './apps.js'
import { tabs } from './panels.js'
import { previewImage } from './attachments.js'
import { z } from 'zod'
import { ChannelUnavailable, cleanError } from './channels.js'
import { invoke, tools, version } from './tools.js'
import { closeWorkbench, draftTools, workbench } from './workbench.js'
import { refreshRoots, requestedWorkspace, resolveWorkspace } from './workspaces.js'
import { OutputDirectoryError, storagePreferences, withOutput } from './storage.js'
import { projectId } from './project.js'

const placeInput = z.strictObject({ assetId: z.string().min(1).max(4096) })

const mediaKind = (name: string) => name === 'video_result' || name === 'generate_video' ? 'video' : 'image'
// Only static guidance and validated task IDs go into error cards, never an
// upstream response, user prompt, local URL or credential.
function cardError(name: string, error: unknown, text: string, requested?: unknown) {
  const kind = mediaKind(name)
  if (error instanceof ChannelUnavailable || error instanceof OutputDirectoryError) {
    const storage = error instanceof OutputDirectoryError
    return { mediaKind: kind, errorCode: storage ? 'storage' : 'channel', canRefresh: false,
      message: storage ? '本次未提交，请检查保存目录和写入权限。' : '本次未提交，请在设置中检查可用渠道和默认模型。' }
  }
  const id = z.uuid().safeParse(name.endsWith('_result') ? requested :
    /^(?:图片任务 |Task )([a-f0-9-]{36})(?: 未完成|\.)/i.exec(text)?.[1])
  const [errorCode, message] =
    /未找到.{0,8}任务|Unknown task|another workspace|项目或对话已切换/i.test(text)
      ? ['not_found', '未找到对应任务。请回到原项目和原对话，核对任务编号或查看素材库。']
    : /\b429\b|限额|限流|rate.limit|quota|usage.limit/i.test(text)
      ? ['rate_limit', '当前渠道达到使用限额或触发限流。请先核对额度和任务记录，勿重复提交。']
    : /\b40[13]\b|unauthori[sz]ed|invalid.api.key|鉴权失败/i.test(text)
      ? ['credentials', '当前渠道认证或权限不足，请在设置里检查登录状态和密钥。']
    : /未配置|未启用|no .*channel|没有可用|未设置/i.test(text)
      ? ['channel', '请先在工作台设置中检查对应的生成渠道和模型。']
    : /输入参数无效/.test(text)
      ? ['input', '请检查任务编号和输入参数。']
    : ['unconfirmed', '暂时无法确认任务结果。请先核对素材库和服务商记录，勿重复提交。']
  return { mediaKind: kind, errorCode, message, canRefresh: false, ...(id.success ? { taskId: id.data } : {}) }
}

// DSH puts a boolean "required" on each field. MCP expects an array on its parent.
function schema(input: Record<string, unknown>): Record<string, unknown> {
  const { properties, items, required, ...rest } = input
  if (items) rest.items = schema(items as Record<string, unknown>)
  if (properties) {
    const fields = Object.entries(properties as Record<string, Record<string, unknown>>)
    rest.properties = Object.fromEntries(fields.map(([k, v]) => [k, schema(v)]))
    rest.required = fields.filter(([, v]) => v.required).map(([k]) => k)
  }
  return rest
}

export async function serve(root: string, options: { ui: 'auto' | 'browser'; previews: boolean }) {
  const host = await workbench(root)
  const server = new Server({ name: 'dsh-image-gen-agent', version }, {
    capabilities: { tools: {}, resources: {} },
    instructions: 'For 打开设置 use open_settings. For 打开画布、灵感库、工作台 use open_workbench once. For 读取工作台草稿 use workbench_draft. Inspect canvas_state before editing the selection. Without a conversation ID, ask the user to enable shared canvas access for this page. Respect the user turning it off. Use layout_canvas_storyboard or canvas_mutate for drafts. Restore missing images with add_image_to_canvas and the original assetId. Use attachment.width and attachment.height for pixel dimensions. Never report a transient view.id. Image and video requests submit directly and may incur charges. Generate only when explicitly asked. After timeout check image_result before retrying. Never ask for keys or retry uncertain submissions.',
  })
  const list = Object.entries(tools).map(([name, tool]): Tool => ({
    name, description: tool.description,
    inputSchema: z.toJSONSchema(tool.schema, { target: 'draft-7', io: 'input' }) as Tool['inputSchema'],
    annotations: { readOnlyHint: tool.readOnly, destructiveHint: false, openWorldHint: !tool.readOnly },
  }))
  list.push({
    name: 'add_image_to_canvas',
    description: '把本项目素材库的已有图片放回当前画布，不重新生成。传入生图返回的 assetId（含 gallery: 前缀或工作区文件路径），不要用 view.id。',
    inputSchema: z.toJSONSchema(placeInput, { target: 'draft-7' }) as Tool['inputSchema'],
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  })
  for (const name of draftTools) {
    const tool = host.tools.get(name)
    if (!tool) continue
    const readOnly = name === 'canvas_state' || name === 'view_canvas'
    list.push({ name, description: tool.description,
      inputSchema: schema({ type: 'object', properties: tool.parameters, additionalProperties: false }) as Tool['inputSchema'],
      annotations: { readOnlyHint: readOnly, destructiveHint: !readOnly, openWorldHint: false } })
  }
  const apps = () => options.ui === 'auto' && hasApps(server.getClientCapabilities())
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: apps() ? appTools(list) : list }))
  server.setRequestHandler(ListResourcesRequestSchema, () => ({ resources: apps() ? resources : [] }))
  server.setRequestHandler(ListResourceTemplatesRequestSchema, () => ({ resourceTemplates: [] }))
  server.setRequestHandler(ReadResourceRequestSchema, ({ params }) => {
    if (!apps()) throw new Error('MCP Apps not enabled')
    return readApp(root, params.uri, version)
  })
  const base = root
  server.setNotificationHandler(RootsListChangedNotificationSchema, async () => {
    if (server.getClientCapabilities()?.roots && (await storagePreferences()).mode === 'follow')
      await refreshRoots(server, base, AbortSignal.timeout(3000))
  })
  server.setRequestHandler(CallToolRequestSchema, async ({ params }, { signal, sendNotification }) => {
    let ticker: NodeJS.Timeout | undefined
    try {
      const context = params._meta?.['com.qoder/turnContext'] as { sessionId?: unknown } | undefined
      const thread = typeof context?.sessionId === 'string' && context.sessionId.length ? context.sessionId : undefined
      const embedded = apps()
      if (embedded && params.name === 'connect_workbench_view') {
        const pref = await storagePreferences()
        const known = thread && params._meta?.['com.qoder/chatResourceScope']
          ? await resolveWorkspace(server, base, thread, params._meta, signal, pref, true)
          : requestedWorkspace(base, thread, pref.mode)
        host.panels.pair(params.arguments, thread, thread ? known.root : undefined)
        return { content: [{ type: 'text', text: '已验证当前页面。' }] }
      }
      const pref = await storagePreferences()
      const opening = ['open_settings', 'open_workbench', 'workbench_panel', 'open_workbench_browser'].includes(params.name)
      const binding = await resolveWorkspace(server, base, thread, params._meta, signal, pref, opening)
      // A consistency check for restored messages. Normal workspace resolution
      // and task ownership checks still apply; the digest grants no access.
      const recoveryScope = projectId(JSON.stringify([binding.root, thread]))
      const recovery = params._meta?.['dsh-image-gen/recovery']
      if (recovery !== undefined && recovery !== recoveryScope) throw new Error('项目或对话已切换，请返回原项目和原对话。')
      const kind = params.name === 'generate_video' ? 'videos' :
        ['generate_image','generate_images','edit_image'].includes(params.name) ? 'images' : undefined
      return await withOutput(binding, kind, async () => {
        const root = binding.root
        const host = await workbench(root)
        if (embedded) {
          if (params.name === 'open_workbench_browser') {
            const tab = z.enum(tabs).default('canvas').parse(params.arguments?.tab)
            const result = await import('./settings.js').then(m => m.openSettings(root, false, false, tab))
            return { content: [{ type: 'text', text: JSON.stringify(result) }] }
          }
          if (params.name === 'workbench_panel' || params.name === 'open_workbench' || params.name === 'open_settings') {
            const tab = params.name === 'open_settings' ? 'settings' : tools.open_workbench.schema.parse(params.arguments ?? {}).tab
            return openPanel(host, tab, thread)
          }
        }
        if (params.name === 'add_image_to_canvas') {
          const placed = await host.placeImage(placeInput.parse(params.arguments).assetId, thread)
          return { content: [{ type: 'text', text: JSON.stringify(placed) }] }
        }
        if (draftTools.includes(params.name)) {
          if (!host.permitted(thread)) throw new Error(thread
            ? '请在当前对话打开画布，检查「允许 AI 操作画布」以及是否有其他面板正在使用画布。'
            : '此连接未提供会话标识。如需授权，请在对应画布勾选「允许同一连接的 AI 共享画布」。')
          if (params.name === 'canvas_state' || params.name === 'view_canvas') await host.waitForMedia(signal)
          host.checkMirror()
          const input = params.arguments ?? {}
          if (input.allow_delete_media || (Array.isArray(input.operations) && input.operations.some(op => op?.allow_delete_media)))
            throw new Error('请在画布中手动删除已生成的素材。')
          type Ref = { attachmentId: string; mediaType: string }
          const value = await host.execute(params.name, input, signal) as { attachment?: Ref; nodeAttachments?: { attachment: Ref }[] }
          const content: ({ type: 'text'; text: string } | { type: 'image'; mimeType: string; data: string })[] =
            [{ type: 'text', text: JSON.stringify(value) }]
          if (params.name === 'view_canvas') {
            const refs = (value.nodeAttachments ?? []).map(n => n.attachment)
            if (value.attachment) refs.unshift(value.attachment)
            for (const ref of refs) {
              const image = await previewImage(await host.attachments.readImage(ref), {
                width: 1280, height: 1280, maxBytes: Math.floor(1024 * 1024 / refs.length),
              })
              if (!image) {
                content.push({ type: 'text', text: '预览过大，请缩小选区或分次查看。' })
                continue
              }
              content.push({ type: 'image', mimeType: image.mediaType, data: Buffer.from(image.data).toString('base64') })
            }
          }
          return { content }
        }
        // Reopening the same conversation can create a different editor. Never
        // forward an in-flight result to a page that did not start the request.
        const producesMedia = outputTools.includes(params.name)
        const replay = params._meta?.['dsh-image-gen/replay'] === true
        const recipient = producesMedia && !replay && params.name !== 'image_result' && host.permitted(thread) ? host.owner() : undefined
        // Opt-in MCP progress. Report elapsed time, never guess provider percentages
        // or expose prompts. Notifications are not required to complete the request.
        const progressToken = params._meta?.progressToken
        if (progressToken !== undefined && producesMedia) {
          const start = Date.now()
          const report = () => {
            if (signal.aborted) return
            const progress = Math.floor((Date.now() - start) / 1000)
            void sendNotification({ method: 'notifications/progress', params: {
              progressToken, progress, message: '处理请求中，已等待 ' + progress + ' 秒。请勿重复提交。',
            } }).catch(() => {})
          }
          report()
          ticker = setInterval(report, 8000)
          ticker.unref()
        }
        const result = await invoke(params.name, params.arguments ?? {}, root, signal, thread)
        if (params.name === 'generate_video' && recipient && host.owner() === recipient)
          host.trackVideo((result as { taskId?: unknown }).taskId, recipient.base)
        if (params.name === 'status') {
          const canvas = host.canvasStatus(thread)
          const workbench = { mode: embedded ? 'mcp-apps' : 'browser', canvas,
            ...(canvas === 'other_session' ? { reason: thread ? 'different_conversation' : 'missing_conversation',
              hint: '当前画布属于其他对话或无法确认本次会话。请在本对话重新打开画布，不要尝试跨会话操作。' } : {}),
            scope: canvas === 'connected' ? (host.owner()?.thread ? 'conversation' : 'connection') : undefined,
            preview: embedded ? 'app' : options.previews ? 'image' : 'text' }
          return { content: [{ type: 'text', text: JSON.stringify({ ...result as object, workbench }) }] }
        }
        if (params.name === 'generate_images' && allFailed(result as Record<string, unknown>)) {
          const message = (result as { message?: string }).message ?? '本批没有成功生成的图片，请检查每项错误。'
          return { isError: true, content: [{ type: 'text', text: JSON.stringify({ ...result as object, message }) }],
            ...(embedded ? { structuredContent: { mediaKind: 'image', message, errorCode: 'batch_failed',
              taskId: (result as { taskId?: string }).taskId, canRefresh: false } } : {}) }
        }
        // A late result belongs in its original gallery, never a newly opened editor.
        if (signal.aborted) return { content: [] }
        const media = producesMedia
          ? await publishResult(host, result, params.arguments ?? {}, thread, embedded, options.previews, recipient).catch(() => undefined)
          : undefined
        const view = media?.view
        // Some clients pass only structuredContent on to their model. Keep the
        // reusable asset/task ID alongside the transient renderer handle.
        const mediaKindValue = mediaKind(params.name)
        const tasks = (result as { tasks?: unknown[] })?.tasks
        const structuredContent = embedded && producesMedia ? {
          ...result as object,
          mediaKind: mediaKindValue, recoveryScope,
          ...(view ? { view } : mediaKindValue === 'video' ? videoStatus(result) : { canRefresh: false }),
          ...(Array.isArray(tasks) ? { message: tasks.length ? '已找到 ' + tasks.length + ' 条近期图片任务，请用任务编号查看。' : '当前项目或对话暂无图片任务。' } : {}),
          canvas: host.canvasStatus(thread),
          note: '预览失效请重开原项目素材库。改图用 assetId，任务查询用 taskId。view.id 仅用于临时显示，不要转述。',
        } : undefined
        return { content: [{ type: 'text' as const, text: JSON.stringify(result) }, ...(media?.images ?? [])],
          ...(embedded && structuredContent ? { structuredContent } : {}) }
      }, { pref, thread })
    } catch (e) {
      const text = cleanError(e)
      return { content: [{ type: 'text', text }], isError: true,
        ...(apps() && outputTools.includes(params.name) ? { structuredContent: cardError(params.name, e, text, params.arguments?.taskId) } : {}) }
    } finally { clearInterval(ticker) }
  })
  server.onclose = () => { void import('./settings.js').then(m => m.closeSettings()).finally(closeWorkbench) }
  await server.connect(new StdioServerTransport())
}

function videoStatus(result: unknown) {
  const { status, taskId, progress, resumable } = result as { status?: string; taskId?: string; progress?: number; resumable?: boolean }
  if (status === 'completed') return { videoStatus: '视频已完成，请从消息中的文件或素材库打开。', canRefresh: false }
  if (resumable) return { videoStatus: '进度跟踪已暂停，可继续查询原任务。', canRefresh: true }
  if (status === 'failed' || status === 'cancelled' || status === 'killed' || status === 'timeout')
    return { videoStatus: '任务未完成，请查看工具消息。', canRefresh: false }
  const label = status === 'downloading' ? '视频下载中' : status === 'queued' ? '视频排队中' : '视频处理中'
  return { videoStatus: typeof progress === 'number' ? label + ' ' + progress + '%' : label, canRefresh: !!taskId }
}
