import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { readGalleryRecords } from '../../src/gallery-store.js'
import { originalFromMeta, type BatchFailure, type ImageResultPresentation } from '../../src/client/image-result-node.js'
import type { ConversationImageRevision } from '../../src/client/conversation-image-revisions.js'
import { canRegenerateProvider, conversationRegenerateRequest } from '../../src/client/conversation-regenerate.js'
import { describe } from './channels.js'
import { imageVersions } from './image-tasks.js'
import { nativeStatus } from './native-tools.js'
import type { Media, Picture, View } from './panels.js'
import { invoke } from './tools.js'
import type { workbench } from './workbench.js'

type Host = Awaited<ReturnType<typeof workbench>>
type Row = Record<string, unknown>

// The public attachment handle is per gallery entry. Even two byte-identical
// pictures have independent selection, drafts, history and canvas delivery.
export function picture(row: Row, prompt: string, input: Row): Picture {
  const original = originalFromMeta(row.original)
  const savedTo = row.savedTo ?? row.path
  const options = Object.fromEntries(['aspectRatio', 'size', 'quality'].flatMap(k =>
    typeof input[k] === 'string' ? [[k, input[k] as string]] : []))
  return {
    kind: 'image', id: typeof row.galleryId === 'string' ? 'gallery:' + row.galleryId : 'preview:' + randomUUID(),
    prompt, provider: String(row.provider ?? ''), model: String(row.model ?? ''), output: String(row.output ?? ''),
    options, createdAt: typeof row.createdAt === 'number' ? row.createdAt : Date.now(),
    ...(row.attachment ? { attachment: row.attachment as NonNullable<Picture['attachment']> } : {}),
    ...(typeof row.svg === 'string' ? { svg: row.svg } : {}),
    ...(original ? { original } : {}),
    ...(typeof row.seed === 'number' ? { seed: row.seed } : {}),
    ...(typeof row.channel === 'string' ? { channel: row.channel } : {}),
    ...(typeof savedTo === 'string' ? { savedTo } : {}),
  }
}

export async function recoverPictures(host: Host, result: Row, media: Media[], failures: BatchFailure[]) {
  const assets = result.assets as { galleryId?: string; index?: number; svg?: string; path?: string }[]
  if (!assets.length) return
  const versions = await imageVersions(host.root)
  const records = new Map((await readGalleryRecords()).filter(r => r.workspaceId === host.workspace.workspaceId)
    .map(r => [r.id, r]))
  function restore(id: string) {
    const row = records.get(id)
    if (!row) return
    const pixels = row.output?.split(',')[0]?.trim()
    const size = pixels && /^\d+x\d+$/.test(pixels) ? pixels : row.imageSize
    return picture({ ...row, galleryId: id }, row.prompt, {
      size: size && /^(?:\d+x\d+|[124]K)$/.test(size) ? size : undefined,
      aspectRatio: row.provider === 'openai-compat' || row.provider === 'openai' ? undefined : row.aspectRatio,
      quality: row.generationQuality,
    })
  }
  const slots = new Map(assets.map((a, i) => [a.index ?? i, a]))
  for (let index = 0; index < Math.min(10, assets.length + Number(result.failures ?? 0)); index++) {
    const asset = slots.get(index)
    if (asset?.svg) {
      media.push(picture({ svg: asset.svg, savedTo: asset.path }, '', {}))
      continue
    }
    const id = asset?.galleryId
    const item = id && restore(id)
    if (!item) { failures.push({ index, prompt: '' }); continue }
    item.versions = (versions.get(id) ?? []).flatMap(v => restore(v) ?? [])
    media.push(item)
  }
}

export function pictures(view: View) {
  return view.result?.flatMap(item => item.kind === 'image' ? [item, ...item.versions ?? []] : []) ?? []
}

function display(item: Picture): ImageResultPresentation {
  const { kind, options, versions, id, attachment, ...fields } = item
  return attachment ? { ...fields, attachment: { ...attachment, attachmentId: id as typeof attachment.attachmentId } } : fields
}

function revision(item: Picture): ConversationImageRevision {
  const row = display(item)
  const request = conversationRegenerateRequest(row, row.prompt)
  return { ...row, attachment: row.attachment!, provider: request.provider, createdAt: row.createdAt!,
    ratio: item.options.aspectRatio ?? request.ratio, quality: item.options.size ?? request.quality }
}

// Never send credentials, protocol templates or key paths to the renderer.
async function targets(root: string) {
  const { channels, legacy } = await nativeStatus(root)
  const choices = channels.flatMap(c => c.kind === 'image' && c.ready && c.channelRevision ? [{
    id: c.channelRevision, provider: c.provider, model: c.model, channel: c.channel,
    editModel: c.editModel ?? c.model,
    editLabel: [c.label || c.id, c.editModel ?? c.model, c.origin].filter(Boolean).join(' · '),
    selector: 'native:' + c.id, label: [c.label || c.id, c.model, c.origin].filter(Boolean).join(' · '),
  }] : [])
  for (const c of legacy?.channels ?? []) {
    if (c.kind !== 'image' || !(await describe(c)).ready) continue
    const label = [c.label || c.id, c.model, new URL(c.baseURL).origin].join(' · ')
    choices.push({ id: createHash('sha256').update(JSON.stringify(['legacy', c.id, c.provider, c.model, c.baseURL])).digest('hex'),
      selector: 'legacy:' + c.id, channel: c.id, provider: c.provider, model: c.model,
      label, editModel: c.model, editLabel: label })
  }
  return choices
}

export async function manifest(view: View) {
  const images = view.result!.filter(item => item.kind === 'image')
  const videos = view.result!.filter(item => item.kind === 'video')
  const providers = new Set(images.map(item => item.provider))
  const choices = images.length ? await targets(view.root).catch(() => []) : []
  return {
    results: images.map(display), failures: view.failures ?? [],
    versions: images.map(item => ({ id: item.id, revisions: (item.versions ?? []).map(revision) })),
    targets: choices.filter(c => providers.has(c.provider)).map(({ selector, ...publicFields }) => publicFields),
    assets: videos.filter(item => !item.film).map(item => item.asset), film: videos.find(item => item.film)?.asset,
  }
}

const command = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('draft'), ids: z.array(z.string()).max(2) }),
  z.strictObject({ kind: z.literal('canvas'), id: z.string() }),
  z.strictObject({ kind: z.literal('regenerate'), id: z.string(), requestId: z.uuid(), edit: z.boolean(),
    prompt: z.string().trim().min(1).max(32000), target: z.string().regex(/^[a-f0-9]{64}$/) }),
])
const pending = new Set<string>()
export async function mediaAction(host: Host, view: View, payload: unknown) {
  const input = command.parse(payload)
  if (input.kind === 'draft') {
    const available = new Set(pictures(view).filter(item => item.attachment && item.id.startsWith('gallery:')).map(item => item.id))
    if (input.ids.some(id => !available.has(id))) throw new Error('请从当前结果选择草稿素材。')
    return { ready: true }
  }
  const source = pictures(view).find(item => item.id === input.id)
  if (!source?.attachment || !source.id.startsWith('gallery:')) throw new Error('请在原项目中选择已保存的图片。')
  if (input.kind === 'canvas') return host.placeImage(source.id, view.thread)
  const base = view.result?.find((item): item is Picture =>
    item.kind === 'image' && (item === source || !!item.versions?.includes(source)))
  if (!base || !canRegenerateProvider(source.provider) || source.original?.mediaType === 'image/gif')
    throw new Error('该素材请在工作台继续编辑。')
  // Different restored views can refer to the same gallery item.
  if (pending.has(base.id)) throw new Error('已在生成，请勿重复提交。')
  pending.add(base.id)
  try {
    const target = (await targets(host.root)).find(c => c.id === input.target && c.provider === source.provider)
    if (!target) throw new Error('渠道已更改或不可用，请重新打开结果并确认渠道。')
    const original = await host.inputImage(source.id)
    if ((await host.attachments.validateImage(original)).attachmentId !== source.attachment.attachmentId)
      throw new Error('素材已改变，请重新打开。')
    const options = target.model === source.model || target.editModel === source.model ? source.options : {}
    const args = { ...options, prompt: input.prompt, channel: target.selector, requestId: input.requestId,
      ...(input.edit ? { references: [source.id] } : {}) }
    const row = await invoke(input.edit ? 'edit_image' : 'generate_image', args, view.root,
      AbortSignal.timeout(15 * 60_000), view.thread, base.id.slice(8)) as Row
    if (!row.galleryId || !row.attachment)
      throw new Error('生成已结束，未能登记版本。请用 image_result 查询 ' + input.requestId + '，勿重复提交。')
    const next = picture(row, input.prompt, args)
    base.versions = [...base.versions ?? [], next].slice(-20)
    return { id: base.id, revisions: base.versions.map(revision), warning: row.warning ?? row.taskWarning }
  } finally { pending.delete(base.id) }
}
