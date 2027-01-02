import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import type { ClientCapabilities, ImageContent, Tool } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import { previewImage } from './attachments.js'
import { localSession } from './settings.js'
import { picture, recoverPictures } from './media.js'
import type { BatchFailure } from '../../src/client/image-result-node.js'
import type { VideoAsset } from '../../src/shared.js'
import { panelInput, tabs, type Media, type Tab } from './panels.js'
import type { workbench } from './workbench.js'

type Host = Awaited<ReturnType<typeof workbench>>
const mimeType = 'text/html;profile=mcp-app'
const workspace = 'ui://dsh-image-gen/workbench.html'
const card = 'ui://dsh-image-gen/media.html'
// Keep the editor mounted when an inline message scrolls out of view.
// Hosts that ignore this hint still use the same MCP Apps resource.
const panelHint = { ui: { launchSurface: 'panel' } }
const inlineHint = { ui: { launchSurface: 'inline' } }
export const resources = [
  { uri: workspace, name: '图像工作台', mimeType },
  { uri: card, name: '生成结果', mimeType },
]
export const outputTools = ['generate_image', 'generate_images', 'edit_image', 'generate_video', 'video_result', 'image_result']
export function hasApps(caps?: ClientCapabilities) {
  const ui = caps?.extensions?.['io.modelcontextprotocol/ui'] as { mimeTypes?: unknown } | undefined
  return Array.isArray(ui?.mimeTypes) && ui.mimeTypes.includes(mimeType)
}

export function appTools(list: Tool[]): Tool[] {
  const enhanced = list.map(tool => {
    const isOpen = tool.name === 'open_settings' || tool.name === 'open_workbench'
    if (!isOpen && !outputTools.includes(tool.name)) return tool
    const resourceUri = isOpen ? workspace : card
    return { ...tool, ...(isOpen ? { description: tool.name === 'open_settings' ? '在当前对话打开图像和视频设置' :
      '在当前会话打开图像工作台、画布、灵感库、素材库或视频工作台。已经打开时直接使用画布工具，不要重复打开。' } : {}),
      _meta: { ui: { resourceUri }, 'ui/resourceUri': resourceUri, workbuddy: isOpen ? panelHint : inlineHint } }
  })
  return [...enhanced, {
    name: 'open_workbench_browser', description: '仅在内嵌界面不可用或用户指定浏览器时，打开本机浏览器工作台。',
    inputSchema: { type: 'object', properties: { tab: { type: 'string', enum: [...tabs] } }, additionalProperties: false },
    _meta: { ui: { visibility: ['model', 'app'] } },
  }, {
    name: 'workbench_panel', title: '图像工作台', description: '在本次对话旁打开图像工作台',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    _meta: { ui: { visibility: ['app'], resourceUri: workspace }, workbuddy: panelHint,
      'qoder/ui': { entrypoints: [{ type: 'thread' }] }, 'openai/ui': { entrypoints: [{ type: 'thread' }] } },
  }, {
    name: 'connect_workbench_view', description: '仅供工作台验证一次性页面请求，不生成作品。',
    inputSchema: z.toJSONSchema(panelInput, { target: 'draft-7' }) as Tool['inputSchema'],
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    _meta: { ui: { visibility: ['app'] } },
  }]
}

export async function readApp(root: string, uri: string, version: string) {
  if (!resources.some(r => r.uri === uri)) throw new Error('Unknown UI resource')
  const { origin } = await localSession(root)
  const [doc, js] = await Promise.all(['app.html','app.js'].map(name =>
    readFile(new URL('./ui/' + name, import.meta.url), 'utf8')))
  const script = js!.replace('__LOCAL_ORIGIN__', origin).replace('__VERSION__', version)
    .replace('__CARD__', String(uri === card)).replaceAll('</script', '<\\/script')
  return { contents: [{ uri, mimeType, text: doc!.replace('/* APP_SCRIPT */', () => script),
    _meta: {
      ui: { csp: { frameDomains: [origin] } },
      'qoder/ui': { availableDisplayModes: uri === card ? ['inline'] : ['inline','fullscreen'],
        preferredDisplayMode: uri === card ? 'inline' : 'fullscreen' },
    },
  }] }
}

export function openPanel(host: Host, tab: Tab, thread?: string) {
  const id = host.panels.open({ tab, thread, root: host.root })
  return {
    content: [{ type: 'text' as const, text: '已提供内嵌工作台。若页面未显示，可调用 open_workbench_browser。' }],
    structuredContent: { view: { id, tab } },
  }
}

// Register only attachments produced by this request. No caller-selected path is
// accepted by the preview routes. A rendering failure never resubmits a paid task.
export async function publishResult(host: Host, raw: unknown, input: Record<string, unknown>,
  thread: string | undefined, embedded: boolean, previews: boolean, recipient: ReturnType<Host['owner']>) {
  const canDeliver = () => !!recipient && host.owner() === recipient
  const out = raw as Record<string, unknown>
  const media: Media[] = []
  const images: ImageContent[] = []
  const failures: BatchFailure[] = []
  if (Array.isArray(out.assets) && out.taskId && !out.asset) {
    if (embedded) await recoverPictures(host, out, media, failures)
    return { images, view: media.length ? { id: host.panels.open({ tab: 'gallery', root: host.root, thread, result: media, failures }) } : undefined }
  }
  const rows = Array.isArray(out.images) ? out.images : Array.isArray(out.results) ? out.results : [out]
  const grouped = Array.isArray(out.clips) && out.clips.length > 0 && (out.status === 'completed' || !!out.film)
  const clips: VideoAsset[] = grouped ? out.clips as VideoAsset[] : Array.isArray(out.videos)
    ? out.videos.flatMap(row => row.status === 'completed' && row.asset ? [row.asset] : [])
    : out.status === 'completed' && out.asset ? [out.asset as VideoAsset] : []
  for (const asset of clips.slice(0, 10)) {
    if (!asset?.id) continue
    media.push({ kind: 'video', asset })
    if (!grouped && canDeliver()) host.deliverVideo(asset, thread)
  }
  const film = grouped && (out.film ?? out.asset)
  if (media.length && film && typeof film === 'object' && 'id' in film) {
    media.push({ kind: 'video', asset: film as VideoAsset, film: true })
    if (canDeliver()) host.deliverVideo(film as VideoAsset, thread)
  }
  const gaps = new Set(Array.isArray(out.failures) ? out.failures.map(f => f.index) : [])
  const prompts = Array.isArray(input.prompts) ? input.prompts : []
  const succeeded = new Set<number>()
  const batch = rows.length > 1
  const target = batch ? { width: 512, height: 512, maxBytes: 128 * 1024 }
    : { width: 1024, height: 1024, maxBytes: 384 * 1024 }
  let cursor = 0
  for (const row of rows.slice(0, 10)) {
    while (gaps.has(cursor)) cursor++
    const position = row?.index ?? cursor++
    const prompt = row?.prompt ?? prompts[position] ?? input.prompt ?? ''
    if (row?.svg && embedded) {
      media.push(picture(row, prompt, input))
      succeeded.add(position)
      continue
    }
    if (!row?.attachment && (!row?.assetId || row?.mediaType === 'video/mp4')) continue
    try {
      if (!embedded && !canDeliver() && (!previews || images.length >= 4)) continue
      const original = row.attachment ? undefined : await host.inputImage(row.assetId)
      if (embedded || canDeliver()) {
        const attachment = row.attachment ?? await host.attachments.saveImage(original!)
        media.push(picture({ ...row, attachment }, prompt, input))
        succeeded.add(position)
        if (canDeliver()) host.deliveries.push({ attachment, galleryId: row.galleryId ?? randomUUID(),
          prompt: typeof prompt === 'string' ? prompt : '', model: row.model, provider: row.provider,
          sourceAttachmentIds: row.sourceAttachmentIds })
      }
      if (!embedded && previews && images.length < 4) {
        const preview = await previewImage(original ?? await host.attachments.readImage(row.attachment), target)
        if (preview) images.push({ type: 'image', mimeType: preview.mediaType,
          data: Buffer.from(preview.data).toString('base64'), annotations: { audience: ['user'] } })
      }
    } catch { /* A missing preview must not discard other results or trigger a retry. */ }
  }
  if (host.deliveries.length > 64) host.deliveries.splice(0, host.deliveries.length - 64)
  if (embedded) prompts.forEach((prompt, index) => { if (!succeeded.has(index)) failures.push({ index, prompt }) })
  const view = embedded && media.length ? { id: host.panels.open({ tab: 'gallery', root: host.root, thread, result: media, failures }) } : undefined
  return { view, images }
}
