import { join, relative } from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { cloudCredentialRef, CLOUD_IMAGE_PROVIDERS, SUBSCRIPTION_PROVIDERS, DEFAULT_SUBSCRIPTION_MODELS,
  resolveOpenAICompatChannels, resolveOpenAICompatChannel } from '../../src/shared.js'
import { resolveProvider, withOpenAICompatChannel, type Config } from '../../src/config.js'
import { videoSources } from '../../src/video-sources.js'
import { storeGalleryRecords } from '../../src/gallery-store.js'
import { credentials } from './preferences.js'
import { accountStatus } from './accounts.js'
import { load } from './channels.js'
import { home, optionalText, controlledDir, saveImage } from './files.js'
import { workbench } from './workbench.js'
import type { GalleryItem } from '../../src/client/gallery-store.js'

type Choice = { kind: 'image' | 'video'; id: string; provider: string; model: string; ready: boolean;
  channel?: string | undefined; label?: string | undefined; origin?: string | undefined }
export async function nativeStatus(root: string) {
  const host = await workbench(root)
  const config = await host.refresh()
  const legacy = await load()
  const channels: Choice[] = []
  const defaults: { image?: string; video?: string } = {}
  async function image(provider: typeof CLOUD_IMAGE_PROVIDERS[number], ref: string, channel?: string, label?: string) {
    if (!await credentials.resolve(ref)) return
    const cfg: Config = { ...config, provider }
    const active = resolveProvider(channel ? withOpenAICompatChannel(cfg, channel) : cfg)
    const url = 'endpoint' in active ? active.endpoint : 'baseURL' in active ? active.baseURL : undefined
    const id = channel ? provider + ':' + channel : provider
    const model = 'model' in active ? active.model : provider
    channels.push({ id, kind: 'image', provider, channel, label, ready: !!url && !!model, model,
      origin: url ? new URL(url).origin : undefined })
  }
  for (const provider of CLOUD_IMAGE_PROVIDERS) {
    if (provider !== 'openai-compat') await image(provider, cloudCredentialRef(provider)!)
  }
  for (const entry of resolveOpenAICompatChannels(config))
    if (entry.baseURL) await image('openai-compat', entry.keyRef, entry.id, entry.label)
  for (const provider of SUBSCRIPTION_PROVIDERS) {
    if ((await accountStatus(provider)).state === 'logged-in') {
      channels.push({ id: provider, provider, model: DEFAULT_SUBSCRIPTION_MODELS[provider], kind: 'image', ready: true })
    }
  }
  if (config.comfyuiWorkflowJson || config.comfyuiWorkflows?.length) {
    channels.push({ id: 'comfyui', provider: 'comfyui', kind: 'image', ready: true, model: config.comfyuiActiveWorkflow ?? 'ComfyUI' })
  }
  const selected = config.provider === 'openai-compat' ? 'openai-compat:' + resolveOpenAICompatChannel(config).id : config.provider ?? 'google'
  if (channels.some(c => c.id === selected) || config.provider) defaults.image = selected
  else if (!legacy.defaults.image && channels.filter(c => c.ready).length === 1) defaults.image = channels.find(c => c.ready)!.id
  for (const row of videoSources(config)) {
    const ready = row.ready && (!row.keyRef || !!await credentials.resolve(row.keyRef))
    channels.push({ id: 'video:' + row.id, provider: row.provider, label: row.label, channel: row.channel,
      kind: 'video', model: row.model, ready, origin: new URL(row.baseURL).origin })
  }
  if (config.videoSource) defaults.video = 'video:' + config.videoSource
  else {
    const video = channels.filter(c => c.kind === 'video' && c.ready)
    if (!legacy.defaults.video && video.length === 1) defaults.video = video[0]!.id
  }
  return { channels, defaults }
}

export async function nativeRequest(name: string, data: Record<string, unknown>, root: string) {
  if (name === 'video_result') {
    const id = z.uuid().parse(data.taskId)
    if (await optionalText(join(home, 'tasks', id + '.json'))) return
    return { name, args: { task_ids: [id], wait_seconds: 0 }, refs: [], choice: undefined }
  }
  const kind = name === 'generate_video' ? 'video' : 'image'
  const status = await nativeStatus(root)
  const channel = data.channel ?? status.defaults[kind]
  const choice = status.channels.find(item => item.kind === kind && item.id === channel)
  if (!choice) {
    if (!data.channel && status.defaults[kind]) throw new Error('请打开设置，检查默认渠道的密钥和模型。')
    return
  }
  if (!choice.ready) throw new Error('渠道不可用，请先在设置中检查。')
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
    if (data.aspectRatio) args.aspect_ratio = data.aspectRatio
    delete args.aspectRatio
    if (typeof data.size === 'string' && /^[124]K$/.test(data.size)) { args.image_size = data.size; delete args.size }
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
  const { name, args, refs } = request
  const out = await host.execute(name, args, signal, refs) as Record<string, unknown>
  if (name === 'generate_video') return { ...out, taskId: out.task_id,
    message: out.error ? 'Report the error. Do not resubmit.' : 'Check video_result with this taskId. Do not resubmit.' }
  if (name === 'video_result') {
    const video = (out.videos as Record<string, unknown>[])[0]
    if (!video) throw new Error('未找到对应的视频任务，请检查任务编号及工作区。请勿重复提交。')
    const path = video?.saved_to
    // The shared DSH tool describes a multi-task API and native chat player.
    // This adapter accepts a single taskId and some clients only show files.
    const message = video.resumable ? 'Ask whether to resume tracking with video_result and the same taskId. Do not resubmit.'
      : video.status === 'completed' ? 'Video ready. Report any warnings.'
      : video.error || ['timeout', 'failed', 'killed', 'cancelled'].includes(String(video.status)) ? 'Report the error. Do not resubmit.'
      : 'Still processing. Check video_result later with the same taskId. Do not resubmit.'
    return { ...out, ...video, taskId: video.task_id, message,
      ...(typeof path === 'string' ? { path, relativePath: relative(root, path) } : {}) }
  }
  async function publish(item: Record<string, unknown>) {
    if (!item.attachment) return item
    const attachment = item.attachment as GalleryItem['attachment']
    const row: GalleryItem = { id: randomUUID(), createdAt: Date.now(), attachment,
      prompt: String(item.prompt ?? ('prompt' in args ? args.prompt : '') ?? ''), model: String(item.model), provider: item.provider as GalleryItem['provider'],
      workspacePath: root, workspaceId: host.workspace.workspaceId, savedTo: item.savedTo as string | undefined }
    await storeGalleryRecords([row])
    const path = row.savedTo
    if (path) return { ...item, galleryId: row.id, path, relativePath: relative(root, path), assetId: relative(root, path) }
    // No implicit export when the user disabled workspace saving.
    const { value } = await import('./preferences.js').then(m => m.preferences())
    if (value.saveToWorkspace === false) return { ...item, galleryId: row.id, assetId: 'gallery:' + row.id }
    const { data } = await host.attachments.readImage(attachment)
    return { ...item, galleryId: row.id, ...await saveImage(root, await controlledDir(root, 'image-gen', 'images'), data) }
  }
  if (name === 'generate_images') return { ...out, images: await Promise.all((out.images as Record<string, unknown>[]).map(publish)) }
  return publish(out)
}
