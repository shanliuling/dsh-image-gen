import { z } from 'zod'
import { join } from 'node:path'
import { projectScope } from './project.js'
import { relativeOutput } from './storage.js'
import { cleanError, key, load, select, workflow, type ImageChannel } from './channels.js'
import * as engine from './engine.js'
import { accounts, isSubscription } from './accounts.js'
import { controlledDir, maxBytes, referenceDescription, saveImage } from './files.js'
import { workbench } from './workbench.js'

export const prompt = z.string().trim().min(1).max(32000)
export const asset = z.string().min(1).max(4096).describe(referenceDescription)
const options = {
  requestId: z.uuid().optional().describe('可选的唯一请求编号。重试时沿用，勿自动换号。收到超时先调用 image_result。'),
  channel: z.string().min(1).max(180).optional(),
  size: z.string().min(1).max(32).optional().describe('Pixel size such as 1024x1024, or 1K, 2K, 4K for Google.'),
  aspectRatio: z.enum(['1:1', '3:2', '2:3', '4:3', '3:4', '4:5', '5:4', '16:9', '9:16', '21:9'])
    .optional().describe('Google, ComfyUI and subscription channels.'),
  quality: z.string().min(1).max(64).optional().describe('Compatible image APIs only.'),
}
export const imageInput = z.strictObject({ ...options, prompt })
export const editInput = imageInput.extend({
  references: z.array(asset).min(1).max(10).optional(),
  source: z.literal('canvas_selection').optional(),
}).refine(v => !!v.references !== !!v.source, 'Choose either references or canvas_selection.')
export const batchInput = z.strictObject({ ...options, prompts: z.array(prompt).min(1).max(10) })
type Request = z.infer<typeof imageInput> & { references?: string[] | undefined }

function modelScopeSizeEdit(c: ImageChannel): boolean {
  return c.provider === 'openai-compat' && !c.protocol && engine.supportsModelScopeEditSize(c.baseURL, c.model)
}

async function request(root: string, c: ImageChannel, apiKey: string, input: Request, signal: AbortSignal, sources: string[]) {
  const { size, quality, aspectRatio, prompt } = input
  const { baseURL, model, provider } = c
  const base = { apiKey, model, prompt, maxBytes, strictImageDownloads: true, signal }
  const sourceImages = []
  let bytes = 0
  for (const ref of input.references ?? []) {
    const host = await workbench(root)
    const image = await host.inputImage(ref)
    sources.push((await host.attachments.validateImage(image)).attachmentId)
    bytes += image.data.length
    if (bytes > 64 * 1024 * 1024) throw new Error('References exceed 64 MiB in total.')
    sourceImages.push(image)
  }
  if (isSubscription(provider)) {
    if (quality) throw new Error('For subscriptions use size or aspectRatio.')
    const tier = size && ['1K', '2K', '4K'].includes(size)
    const params = engine.subscriptionToolParameters(provider, {
      ...(size ? (tier ? { imageSize: size } : { size }) : {}), ...(aspectRatio ? { aspectRatio } : {}),
    })
    return engine.generateSubscriptionImage({ manager: accounts, provider, prompt, ...params, sourceImages, signal, maxBytes })
  }
  if (quality && provider !== 'openai-compat') throw new Error('Only compatible channels accept quality.')
  if (aspectRatio && provider !== 'google' && provider !== 'comfyui') throw new Error('Use size for this channel.')
  switch (provider) {
    case 'google': {
      const imageSize = z.enum(['1K', '2K', '4K']).parse(size ?? '1K')
      const args = { ...base, endpoint: baseURL, imageSize, aspectRatio: aspectRatio ?? '1:1', native: c.native === true }
      return sourceImages.length ? engine.editGoogleImage({ ...args, sourceImages }) : engine.generateGoogleImage(args)
    }
    case 'comfyui': {
      if (size && aspectRatio) throw new Error('Use either size or aspectRatio with ComfyUI.')
      const dimensions = engine.comfyUIRequestedSize(size, aspectRatio)
      const args = { baseURL, workflowJson: await workflow(c), prompt, maxBytes, signal, timeoutMs: 600_000,
        ...(dimensions ? { size: dimensions } : {}) }
      return sourceImages.length ? engine.editComfyUIImage({ ...args, sourceImages }) : engine.generateComfyUIImage(args)
    }
    case 'dashscope': {
      const args = { ...base, endpoint: baseURL, ...(size ? { size } : {}) }
      return sourceImages.length ? engine.editDashScopeImage({ ...args, sourceImages }) : engine.generateDashScopeImage(args)
    }
    case 'openai-compat':
    case 'seedream': {
      const customProtocol = engine.validateCustomImageProtocol(c.protocol)
      const args = { ...base, baseURL, ...(size ? { size } : {}), ...(quality ? { quality } : {}),
        ...(customProtocol ? { customProtocol } : {}) }
      if (!sourceImages.length) {
        if (customProtocol && !customProtocol.generateBody && !customProtocol.generatePath) {
          throw new Error('Configure a generation path or template before using this custom channel.')
        }
        return engine.generateOpenAICompatibleImage({ ...args, provider, asyncImages: c.editFormat === 'modelscopeAsync' })
      }
      if (provider === 'seedream') return engine.editSeedreamImage({ ...args, sourceImages })
      if (customProtocol && !engine.customImageProtocolSupportsEditing(customProtocol)) throw new Error('Missing custom editBody.')
      return engine.editOpenAICompatibleImage({ ...args, sourceImages, editFormat: modelScopeSizeEdit(c) ? 'modelscopeAsync' : c.editFormat ?? 'multipart',
        editSizeMode: size ? 'selected' : 'auto', editResponseFormat: 'url' })
    }
  }
}

async function renderer(root: string, id: string | undefined, parent: AbortSignal) {
  const c = select(await load(), 'image', id)
  const apiKey = await key(c)
  const scope = projectScope.getStore()
  const dir = scope?.config?.saveToWorkspace === false ? undefined : await controlledDir(scope?.output ?? root, 'images')
  return async (input: Request) => {
    const signal = AbortSignal.any([parent, AbortSignal.timeout(600_000)])
    signal.throwIfAborted()
    try {
      const sources: string[] = []
      const result = await request(root, c, apiKey, input, signal, sources)
      const { data } = engine.rasterOnly(result)
      const file = dir ? await saveImage(root, dir, data).catch(() => undefined) : undefined
      const saved = { channel: c.id, provider: c.provider, model: c.model,
        ...(dir && !file ? { warning: '导出失败，请从素材库保存原图。请勿重复生成。' } : {}),
        ...(sources.length ? { sourceAttachmentIds: sources } : {}),
        path: file?.path, relativePath: file && relativeOutput(root, file.path).relativePath,
        mediaType: file?.mediaType, bytes: data.length }
      // Legacy channels also need a project-scoped gallery record for restoring
      // a result created when no canvas was open.
      try {
        const host = await workbench(root)
        const attachment = await host.attachments.saveImage({ data, mediaType: engine.detectImageMediaType(data)! })
        const editedSize = sources.length && modelScopeSizeEdit(c) ? engine.modelScopeEditOutput(attachment) : undefined
        const galleryId = await host.registerImage({ attachment, prompt: input.prompt, channel: 'legacy:' + c.id,
          output: editedSize ?? [input.aspectRatio, input.size, input.quality && 'quality=' + input.quality].filter(Boolean).join(', '),
          aspectRatio: input.aspectRatio, imageSize: editedSize ?? input.size, generationQuality: editedSize ? undefined : input.quality,
          sourceAttachmentIds: saved.sourceAttachmentIds,
          model: c.model, provider: c.provider, savedTo: saved.path })
        const assetId = file && saved.relativePath === join('image-gen', 'images', file.assetId)
          ? file.assetId : saved.relativePath ?? 'gallery:' + galleryId
        return { ...saved, attachment, galleryId, assetId, ...(editedSize ? { output: editedSize } : {}) }
      } catch (error) {
        if (!file) throw error
        return { ...saved, assetId: saved.relativePath, warning: '图片已保存，素材库登记失败，请使用文件。' }
      }
    } catch (e) {
      throw new Error(cleanError(e, apiKey))
    }
  }
}

export async function generate(input: Request, root: string, signal: AbortSignal) {
  return (await renderer(root, input.channel, signal))(input)
}

export async function batch({ prompts, ...params }: z.infer<typeof batchInput>, root: string, signal: AbortSignal) {
  const render = await renderer(root, params.channel, signal)
  const results = []
  for (const [index, prompt] of prompts.entries()) {
    if (signal.aborted) break
    try { results.push({ index, ok: true, ...await render({ ...params, prompt }) }) }
    catch (e) { results.push({ index, ok: false, error: cleanError(e) }) }
  }
  return { results, skipped: prompts.length - results.length }
}
