import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { z } from 'zod'
import { cloudCredentialRef, CLOUD_IMAGE_PROVIDERS, SUBSCRIPTION_PROVIDERS, DEFAULT_SUBSCRIPTION_MODELS,
  resolveOpenAICompatChannels, resolveOpenAICompatChannel, resolveCompatModelSelection, resolveOfficialModelSelection } from '../../src/shared.js'
import { resolveProvider, withOpenAICompatChannel, type Config } from '../../src/config.js'
import { openAICompatTable } from '../../src/studio.js'
import { videoSources } from '../../src/video-sources.js'
import { credentials } from './preferences.js'
import { accountStatus } from './accounts.js'
import { ChannelUnavailable, load, select } from './channels.js'
import { home, optionalText } from './files.js'
import { relativeOutput } from './storage.js'
import { saveVector } from './image-tasks.js'
import { workbench } from './workbench.js'
import { projectScope } from './project.js'
import type { GalleryItem } from '../../src/client/gallery-store.js'

type Choice = { kind: 'image' | 'video'; id: string; provider: string; model: string; ready: boolean;
  editModel?: string | undefined
  problem?: string | undefined
  channelRevision?: string | undefined
  channel?: string | undefined; label?: string | undefined; origin?: string | undefined }

// Listing one broken slot must not disable unrelated channels. Only report
// readiness to the client, never the underlying keyring exception.
async function keyState(ref: string) {
  try { return await credentials.resolve(ref) ? 'ready' : 'missing' }
  catch { return 'unreadable' }
}
const unreadable = '无法读取此渠道的密钥，请检查系统凭证库或原来的加密密钥。'

export async function nativeStatus(root: string) {
  const host = await workbench(root)
  const config = await host.refresh()
  const legacy = await load().catch(() => undefined)
  const channels: Choice[] = []
  const defaults: { image?: string; video?: string } = {}
  async function image(provider: typeof CLOUD_IMAGE_PROVIDERS[number], ref: string, channel?: string, label?: string) {
    const state = await keyState(ref)
    if (state === 'missing') return
    const cfg: Config = { ...config, provider }
    const scoped = channel ? withOpenAICompatChannel(cfg, channel) : cfg
    const active = resolveProvider(scoped)
    const url = 'endpoint' in active ? active.endpoint : 'baseURL' in active ? active.baseURL : undefined
    const id = channel ? provider + ':' + channel : provider
    const model = provider === 'openai-compat'
      ? resolveCompatModelSelection(scoped.openaiCompatModel, scoped.openaiCompatModels, scoped.openaiCompatExcludedModels).model
      : resolveOfficialModelSelection(scoped, provider).model
    const editModel = provider === 'openai-compat' ? scoped.openaiCompatEditModel?.trim() || undefined : undefined
    const identity: unknown[] = [id, url, model, ref]
    if (editModel && editModel !== model) identity.push({ editModel })
    if (provider === 'openai-compat' && Object.keys(scoped.openaiCompatSizes ?? {}).length)
      identity.push(openAICompatTable(scoped))
    channels.push({ id, kind: 'image', provider, channel, label, model, editModel,
      ready: state === 'ready' && !!url && (!!model || provider === 'openai-compat'),
      problem: state === 'unreadable' ? unreadable : undefined,
      channelRevision: createHash('sha256').update(JSON.stringify(identity)).digest('hex'),
      origin: url ? new URL(url).origin : undefined })
  }
  for (const provider of CLOUD_IMAGE_PROVIDERS) {
    if (provider !== 'openai-compat') await image(provider, cloudCredentialRef(provider)!)
  }
  for (const entry of resolveOpenAICompatChannels(config))
    if (entry.baseURL) await image('openai-compat', entry.keyRef, entry.id, entry.label)
  for (const provider of SUBSCRIPTION_PROVIDERS) {
    if ((await accountStatus(provider)).state === 'logged-in') {
      channels.push({ id: provider, provider, model: DEFAULT_SUBSCRIPTION_MODELS[provider], kind: 'image', ready: true,
        channelRevision: createHash('sha256').update(provider).digest('hex') })
    }
  }
  if (config.comfyuiWorkflowJson || config.comfyuiWorkflows?.length) {
    channels.push({ id: 'comfyui', provider: 'comfyui', kind: 'image', ready: true, model: config.comfyuiActiveWorkflow ?? 'ComfyUI' })
  }
  const selected = config.provider === 'openai-compat' ? 'openai-compat:' + resolveOpenAICompatChannel(config).id : config.provider ?? 'google'
  if (channels.some(c => c.id === selected) || config.provider) defaults.image = selected
  else if (legacy && !legacy.defaults.image && channels.filter(c => c.ready).length === 1) defaults.image = channels.find(c => c.ready)!.id
  for (const row of videoSources(config)) {
    const state = row.keyRef && row.ready ? await keyState(row.keyRef) : 'ready'
    const ready = row.ready && state === 'ready'
    channels.push({ id: 'video:' + row.id, provider: row.provider, label: row.label, channel: row.channel,
      kind: 'video', model: row.model, ready, origin: new URL(row.baseURL).origin,
      problem: state === 'unreadable' ? unreadable : row.blocked })
  }
  if (config.videoSource) defaults.video = 'video:' + config.videoSource
  else {
    const video = channels.filter(c => c.kind === 'video' && c.ready)
    if (legacy && !legacy.defaults.video && video.length === 1) defaults.video = video[0]!.id
  }
  const conflicts = new Set(legacy?.channels.filter(old => channels.some(c => c.id === old.id)).map(c => c.id))
  function qualify(source: 'legacy' | 'native', id: string) {
    return conflicts.has(id) ? source + ':' + id : id
  }
  const legacyWarning = legacy ? undefined : 'Cannot read config.json. Repair it or explicitly select a native channel.'
  const resolved: typeof defaults = {}
  const ambiguous: typeof defaults = {}
  if (legacy) for (const kind of ['image', 'video'] as const) {
    const current = defaults[kind]
    const old = legacy.defaults[kind]
    const preferred = current ?? old
    if (preferred && conflicts.has(preferred)) {
      ambiguous[kind] = preferred
      continue
    }
    if (current) resolved[kind] = channels.some(c => c.id === current && c.kind === kind)
      ? qualify('native', current) : 'native:' + current
    else if (old) resolved[kind] = qualify('legacy', old)
  }
  return { channels, defaults: resolved, legacy, conflicts, ambiguous, qualify, legacyWarning }
}

export async function nativeRequest(name: string, data: Record<string, unknown>, root: string) {
  if (name === 'video_result') {
    const id = z.uuid().parse(data.taskId)
    if (await optionalText(join(home, 'tasks', id + '.json'))) return
    return { name, args: { task_ids: [id], wait_seconds: 0 }, refs: [], choice: undefined }
  }
  const kind = name === 'generate_video' ? 'video' : 'image'
  const status = await nativeStatus(root)
  const target = String(data.channel ?? status.ambiguous[kind] ?? status.defaults[kind] ?? '')
  if (status.legacyWarning && !target.startsWith('native:')) throw new Error(status.legacyWarning)
  if (status.conflicts.has(target)) throw new Error('同名渠道，请明确选择 legacy:' + target + ' 或 native:' + target)
  if (target.startsWith('legacy:')) {
    if (status.legacy && !data.source) select(status.legacy, kind, target.slice('legacy:'.length))
    return
  }
  const channel = target.replace(/^native:/, '')
  const choice = status.channels.find(item => item.kind === kind && item.id === channel)
  if (!choice) {
    if (target.startsWith('native:') || (!data.channel && target && !status.legacy?.channels.some(c => c.id === target && c.kind === kind)))
      throw new ChannelUnavailable('请打开设置，检查默认渠道的密钥和模型。')
    // A missing local channel is not an uncertain upstream submission.
    // For a canvas selection, invoke() first checks ownership and explains
    // how to use a gallery reference when the channel is not in Studio.
    if (status.legacy && !data.source) select(status.legacy, kind, target || undefined)
    return
  }
  if (!choice.ready) throw new ChannelUnavailable(choice.problem ?? '渠道不可用，请先在设置中检查。')
  const host = await workbench(root)
  const args: Record<string, unknown> = { ...data, provider: choice.provider, channel: choice.channel }
  const refs: unknown[] = []
  let total = 0
  async function attach(value: string) {
    const image = await host.inputImage(value)
    total += image.data.length
    if (total > 64 * 1024 * 1024) throw new Error('参考图合计不得超过 64 MiB。')
    const ref = await host.attachments.saveImage(image)
    refs.push(ref)
    return ref
  }
  if (kind === 'video') {
    if (args.seconds) args.seconds = String(args.seconds)
    for (const [key, target] of [['firstFrame', 'first_frame'], ['lastFrame', 'last_frame'], ['reference', 'reference']] as const) {
      const value = args[key]
      delete args[key]
      if (typeof value === 'string') args[target] = await attach(value)
    }
  } else {
    if (data.quality && !['openai', 'openai-compat'].includes(choice.provider))
      throw new Error('该渠道不支持 quality 参数，请移除后再提交。')
    if (data.aspectRatio && ['seedream', 'openai'].includes(choice.provider))
      throw new Error('该渠道需要使用 size 指定尺寸。')
    if (data.aspectRatio) args.aspect_ratio = data.aspectRatio
    delete args.aspectRatio
    if (typeof data.size === 'string' && ['google', 'google-sub', 'grok-sub', 'xai'].includes(choice.provider)) {
      if (/^[124]K$/.test(data.size)) { args.image_size = data.size; delete args.size }
      else if (choice.provider === 'google') throw new Error('Google size 仅支持 1K、2K、4K。')
    }
    if (Array.isArray(data.references)) {
      const ids: string[] = []
      for (const path of data.references) ids.push((await attach(path)).attachmentId)
      args.source_attachment_ids = ids
      delete args.references
    }
  }
  return { name, args, refs, choice }
}

export async function executeNative(request: NonNullable<Awaited<ReturnType<typeof nativeRequest>>>, root: string, signal: AbortSignal) {
  const host = await workbench(root)
  const { name, refs } = request
  const args: Record<string, unknown> = request.args
  const sources = Array.isArray(args.source_attachment_ids) ? args.source_attachment_ids as string[] : []
  const execute = () => host.execute(name, args, signal, refs)
  const out = await (args.source === 'canvas_selection'
    ? projectScope.run({ root, ...projectScope.getStore(), selectionSources: sources }, execute)
    : execute()) as Record<string, unknown>
  if (name === 'generate_video') return { ...out, taskId: out.task_id,
    message: out.error ? '请检查视频任务错误，勿重复提交。' : '请使用此 taskId 调用 video_result 查询，勿重复提交。' }
  if (name === 'video_result') {
    const video = (out.videos as Record<string, unknown>[])[0]
    if (!video) throw new Error('未找到对应的视频任务，请检查任务编号及工作区。请勿重复提交。')
    const path = video?.saved_to
    // The shared DSH tool describes a multi-task API and native chat player.
    // This adapter accepts a single taskId and some clients only show files.
    const message = video.resumable ? '进度跟踪暂停，可用原 taskId 调用 video_result 继续查询，勿重新生成。'
      : video.status === 'completed' ? '视频已完成，请检查保存位置和提示。'
      : video.error || ['timeout', 'failed', 'killed', 'cancelled'].includes(String(video.status)) ? '视频任务未完成，请核对服务商记录，勿重复提交。'
      : '视频处理中，请稍后用原 taskId 调用 video_result 查询，勿重复提交。'
    return { ...out, ...video, taskId: video.task_id, message,
      ...(typeof path === 'string' ? { path, ...relativeOutput(root, path) } : {}) }
  }
  // Resolve pixels against the very same channel table used by Studio.
  // An aspect ratio alone cannot distinguish e.g. 1K and 2K square images.
  const config = projectScope.getStore()?.config
  const sizes = request.choice?.provider === 'openai-compat' && config
    ? openAICompatTable(withOpenAICompatChannel(config, request.choice.channel)) : []
  async function publish(item: Record<string, unknown>) {
    const path = item.savedTo as string | undefined
    const saved = path ? { path, ...relativeOutput(root, path) } : undefined
    if (typeof item.svg === 'string') {
      const svgId = await saveVector(root, item.svg).catch(() => undefined)
      return { ...item, ...saved, svgId,
        ...(!svgId ? { warning: 'SVG 已生成，历史原件保存失败，请从当前回复另存。' } : {}) }
    }
    if (!item.attachment) return item
    const attachment = item.attachment as GalleryItem['attachment']
    const lineage = sources.length ? { sourceAttachmentIds: sources } : {}
    const [pixels, quality] = String(item.output ?? '').split(',').map(part => part.trim())
    const group = sizes.find(group => group.tiers.some(row => row.size === pixels))
    const resolution = group?.tiers.find(row => row.size === pixels)?.tier
    const galleryId = await host.registerImage({ attachment, savedTo: path, ...lineage,
      channel: request.choice?.channel ?? item.channel as string | undefined,
      channelRevision: request.choice?.channelRevision,
      output: item.output as string | undefined, seed: item.seed as number | undefined,
      original: item.original as GalleryItem['original'],
      ...(args.aspect_ratio ? { aspectRatio: String(args.aspect_ratio) } : {}),
      ...(args.image_size ? { imageSize: String(args.image_size) } : {}),
      ...(group && resolution ? { aspectRatio: group.ratio, resolution, imageSize: 'standard',
        generationQuality: quality?.startsWith('quality=') ? quality.slice(8) : undefined } : {}),
      prompt: String(item.prompt ?? ('prompt' in args ? args.prompt : '') ?? ''),
      model: String(item.model), provider: item.provider as GalleryItem['provider'] }).catch(() => undefined)
    if (!galleryId) return { ...item, ...lineage, ...saved, assetId: saved?.relativePath,
      warning: '图片已生成，素材库登记失败。请保留当前图片或导出文件，勿重复生成。' }
    // Two distinct versions may share one content-addressed export file.
    return { ...item, ...lineage, galleryId, ...saved, assetId: 'gallery:' + galleryId }
  }
  if (name === 'generate_images') return { ...out, images: await Promise.all((out.images as Record<string, unknown>[]).map(publish)) }
  return publish(out)
}
