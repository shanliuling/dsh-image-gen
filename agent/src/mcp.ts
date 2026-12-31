import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { CallToolRequestSchema, ListToolsRequestSchema, ListResourcesRequestSchema, ReadResourceRequestSchema, type Tool } from '@modelcontextprotocol/sdk/types.js'
import { appTools, hasApps, openPanel, outputTools, publishResult, readApp, resources } from './apps.js'
import { tabs } from './panels.js'
import { z } from 'zod'
import { cleanError } from './channels.js'
import { invoke, tools, version } from './tools.js'
import { closeWorkbench, draftTools, workbench } from './workbench.js'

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

export async function serve(root: string) {
  const host = await workbench(root)
  const server = new Server({ name: 'dsh-image-gen-agent', version }, {
    capabilities: { tools: {}, resources: {} },
    instructions: 'For 打开设置 use open_settings. For 打开画布、灵感库、工作台 use open_workbench once. For 读取工作台草稿 use workbench_draft. Inspect canvas_state before editing the selection. Canvas access defaults on when a canvas opens. Respect the user turning it off. Use layout_canvas_storyboard or canvas_mutate for drafts. Image and video requests submit directly and may incur charges. Generate only when explicitly asked. Never ask for keys or retry uncertain submissions.',
  })
  const list = Object.entries(tools).map(([name, tool]): Tool => ({
    name, description: tool.description,
    inputSchema: z.toJSONSchema(tool.schema, { target: 'draft-7', io: 'input' }) as Tool['inputSchema'],
    annotations: { readOnlyHint: tool.readOnly, destructiveHint: false, openWorldHint: !tool.readOnly },
  }))
  for (const name of draftTools) {
    const tool = host.tools.get(name)
    if (!tool) continue
    const readOnly = name === 'canvas_state' || name === 'view_canvas'
    list.push({ name, description: tool.description,
      inputSchema: schema({ type: 'object', properties: tool.parameters, additionalProperties: false }) as Tool['inputSchema'],
      annotations: { readOnlyHint: readOnly, destructiveHint: !readOnly, openWorldHint: false } })
  }
  const apps = () => hasApps(server.getClientCapabilities())
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: apps() ? appTools(list) : list }))
  server.setRequestHandler(ListResourcesRequestSchema, () => ({ resources: apps() ? resources : [] }))
  server.setRequestHandler(ReadResourceRequestSchema, ({ params }) => {
    if (!apps()) throw new Error('MCP Apps not enabled')
    return readApp(root, params.uri, version)
  })
  server.setRequestHandler(CallToolRequestSchema, async ({ params }, { signal }) => {
    try {
      const context = params._meta?.['com.qoder/turnContext'] as { sessionId?: unknown } | undefined
      const thread = typeof context?.sessionId === 'string' ? context.sessionId : undefined
      if (apps()) {
        if (params.name === 'connect_workbench_view') {
          host.panels.pair(params.arguments, thread)
          return { content: [{ type: 'text', text: '已验证当前页面。' }] }
        }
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
      if (draftTools.includes(params.name)) {
        if (!host.permitted(thread)) throw new Error('请在当前对话打开画布，检查「允许 AI 操作画布」以及是否有其他面板正在使用画布。')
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
            const image = await host.attachments.readImage(ref)
            content.push({ type: 'image', mimeType: image.mediaType, data: Buffer.from(image.data).toString('base64') })
          }
        }
        return { content }
      }
      if (params.name === 'workbench_draft' && host.draft?.thread && host.draft.thread !== thread) throw new Error('请在原会话读取草稿。')
      const result = await invoke(params.name, params.arguments ?? {}, root, signal, thread)
      const view = outputTools.includes(params.name) && (apps() || host.permitted(thread))
        ? await publishResult(host, result, params.arguments ?? {}, thread).catch(() => undefined) : undefined
      const structuredContent = view ? { view }
        : params.name === 'video_result' ? { videoStatus: videoStatus(result) } : undefined
      return { content: [{ type: 'text', text: JSON.stringify(result) }],
        ...(apps() && structuredContent ? { structuredContent } : {}) }
    } catch (e) {
      return { content: [{ type: 'text', text: cleanError(e) }], isError: true }
    }
  })
  server.onclose = () => { void import('./settings.js').then(m => m.closeSettings()).finally(closeWorkbench) }
  await server.connect(new StdioServerTransport())
}

function videoStatus(result: unknown) {
  const status = (result as { status?: string })?.status
  if (status === 'completed') return '视频已完成，请从消息中的文件或素材库打开。'
  if (status === 'failed' || status === 'cancelled') return '任务未完成，请查看工具消息。'
  return '视频处理中，请使用原任务编号查询进度。'
}
