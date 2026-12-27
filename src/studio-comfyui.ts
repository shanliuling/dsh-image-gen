/** ComfyUI rows of the browser workbench: imported workflows act as the provider's "models". */
import type { ImageMediaType } from '@deepseek-ai/dsh-attachment'
import type { Context } from '@deepseek-ai/cordis'
import {
  activeComfyUIWorkflow,
  DEFAULT_COMFYUI_BASE_URL,
  DEFAULT_COMFYUI_TIMEOUT_MS,
  resolveComfyUIWorkflows,
  resolveProvider,
  selectComfyUIWorkflow,
  withProviderOverrides,
  type Config,
} from './config.js'
import { editComfyUIImage, generateComfyUIImage } from './comfyui.js'
import { COMFYUI_ASPECT_RATIOS, comfyUIRequestedSize, comfyUIWorkflowSlots, type ComfyUISize } from './comfyui-workflow.js'
import { providerTransport, type ProviderTransport } from './provider-transport.js'
import { ratioLabel } from './ratio-labels.js'
import { keepGeneratedOriginal } from './vault-registry.js'
import { vaultConfigOf } from './vault-store.js'
import {
  mergeComfyUIPrompt,
  studioModelOptionsForMode,
  studioWorkflow,
  type StudioGenerateRequest,
  type StudioGenerateResponse,
  type StudioGeneratedItem,
  type StudioProviderProfile,
  type StudioReference,
  type StudioWorkflowInfo,
} from './shared.js'

/** The single quality value a ComfyUI row offers: the workflow decides everything else. */
export const COMFYUI_STUDIO_QUALITY = 'workflow'

/** How long the workbench waits for ComfyUI's /system_stats before showing it as not connected. */
export const COMFYUI_PROBE_TIMEOUT_MS = 2_500

/** Extra time the route watchdog leaves on top of the adapter's own per-image timeout. */
const COMFYUI_WATCHDOG_GRACE_MS = 10_000

/** Imported workflows that parse, with their placeholder slots; broken entries are left out. */
export function studioComfyUIWorkflows(config: Config): StudioWorkflowInfo[] {
  return resolveComfyUIWorkflows(config).flatMap(entry => {
    try {
      const slots = comfyUIWorkflowSlots(entry.json)
      return [{ name: entry.name, images: slots.images, size: slots.size, seed: slots.seed }]
    } catch {
      return []
    }
  })
}

/**
 * The ComfyUI workbench row, or nothing when no usable workflow is imported
 * (an empty row would only advertise a provider that cannot run).
 * @param configured - whether the ComfyUI server answered the probe.
 */
export function comfyUIStudioProfile(config: Config, configured: boolean): StudioProviderProfile | undefined {
  const workflows = studioComfyUIWorkflows(config)
  if (workflows.length === 0) return undefined
  const active = activeComfyUIWorkflow(config)?.name
  const textToImage = workflows.filter(workflow => workflow.images === 0)
  const model = textToImage.find(workflow => workflow.name === active)?.name
    ?? textToImage[0]?.name
    ?? workflows.find(workflow => workflow.name === active)?.name
    ?? workflows[0]!.name
  return {
    provider: 'comfyui',
    label: 'ComfyUI',
    model,
    configured,
    supportsEditing: workflows.some(workflow => workflow.images > 0),
    ratioOptions: COMFYUI_ASPECT_RATIOS.map(value => ({ value, label: ratioLabel(value, 'zh') })),
    qualityOptions: [{ value: COMFYUI_STUDIO_QUALITY, label: '工作流默认' }],
    defaultRatio: '1:1',
    defaultQuality: COMFYUI_STUDIO_QUALITY,
    workflows,
    // Watermarks are whatever the workflow's own nodes do; there is no request field for it.
    watermarkCapabilities: {
      generate: { status: 'unavailable', reason: 'no-api-control' },
      edit: { status: 'unavailable', reason: 'no-api-control' },
    },
  }
}

/** True when the ComfyUI server answers `/system_stats` within the probe window. */
export async function probeComfyUI(baseURL: string, transport: ProviderTransport | undefined, timeoutMs = COMFYUI_PROBE_TIMEOUT_MS): Promise<boolean> {
  try {
    const url = new URL('system_stats', baseURL.endsWith('/') ? baseURL : `${baseURL}/`)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
    const response = await (transport?.fetch ?? fetch)(url, {
      redirect: 'error',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    })
    await response.body?.cancel().catch(() => undefined)
    return response.ok
  } catch {
    return false
  }
}

/** Describe the ComfyUI row, probing the server only when a workflow is imported. */
export async function describeComfyUIStudio(config: Config): Promise<StudioProviderProfile | undefined> {
  if (comfyUIStudioProfile(config, false) === undefined) return undefined
  let transport: ProviderTransport | undefined
  try {
    transport = providerTransport(config.providerProxies, 'comfyui')
  } catch {
    return comfyUIStudioProfile(config, false)
  }
  const reachable = await probeComfyUI(config.comfyuiBaseURL ?? DEFAULT_COMFYUI_BASE_URL, transport)
  return comfyUIStudioProfile(config, reachable)
}

/** Route watchdog budget: images run one after another, each under the ComfyUI timeout. */
export function comfyUIStudioTimeoutMs(config: Config, input: Pick<StudioGenerateRequest, 'count'>): number {
  return (config.comfyuiTimeoutMs ?? DEFAULT_COMFYUI_TIMEOUT_MS) * (input.count ?? 1) + COMFYUI_WATCHDOG_GRACE_MS
}

/** Frame size for the request: the ratio's bucket when the workflow has {{width}}/{{height}}, else none. */
export function comfyUIStudioSize(workflow: StudioWorkflowInfo, ratio: string): ComfyUISize | undefined {
  if (!workflow.size) return undefined
  if (!COMFYUI_ASPECT_RATIOS.includes(ratio)) throw new Error('该 Provider 不支持所选比例')
  return comfyUIRequestedSize(undefined, ratio)
}

/** Validate a workbench request against the ComfyUI row and name the workflow it runs. */
export function assertComfyUIStudioRequest(profile: StudioProviderProfile, input: StudioGenerateRequest): StudioWorkflowInfo {
  const workflow = studioWorkflow(profile, input.model)
  if (workflow === undefined) throw new Error('模型配置已变化，请刷新工作台后重试')
  if (!studioModelOptionsForMode(profile, input.mode).some(option => option.value === workflow.name)) {
    throw new Error(input.mode === 'edit'
      ? `ComfyUI 工作流「${workflow.name}」没有 {{image}} 输入，不能用于图生图`
      : `ComfyUI 工作流「${workflow.name}」含 {{image}} 输入，需要参考图，请切换到图生图`)
  }
  if (input.output !== undefined) throw new Error('该 Provider 不支持 GIF 输出参数')
  if (input.resolution !== undefined || input.generationQuality !== undefined) throw new Error('该 Provider 不支持独立的 OpenAI 输出参数')
  if (input.watermark !== undefined && input.watermark !== 'default') throw new Error('该渠道尚未确认当前操作的水印控制，请刷新工作台')
  if (input.seed !== undefined && workflow.seed === false) throw new Error(`ComfyUI 工作流「${workflow.name}」没有 {{seed}} 占位符，无法固定种子`)
  if (input.seed !== undefined && (input.count ?? 1) > 1) throw new Error('固定种子重跑仅支持一次生成 1 张')
  if (input.mode === 'edit') {
    const given = (input.references ?? (input.reference ? [input.reference] : [])).length
    if (given !== workflow.images) {
      throw new Error(`ComfyUI 工作流「${workflow.name}」需要正好 ${String(workflow.images)} 张参考图（按节点顺序填入 {{image}}），当前 ${String(given)} 张`)
    }
  }
  return workflow
}

/** Run one workbench request through an imported ComfyUI workflow. Batches run one at a time: ComfyUI has a single local queue. */
export async function generateComfyUIFromStudio(
  ctx: Context,
  config: Config,
  input: StudioGenerateRequest,
  signal: AbortSignal,
  readReference: (reference: StudioReference) => Promise<{ data: Uint8Array; mediaType: ImageMediaType }>,
): Promise<StudioGenerateResponse> {
  const profile = comfyUIStudioProfile(config, true)
  if (profile === undefined) throw new Error('ComfyUI 尚未导入可用的工作流，请先在设置中导入')
  const info = assertComfyUIStudioRequest(profile, input)
  const size = comfyUIStudioSize(info, input.ratio)
  const active = resolveProvider(withProviderOverrides(config, 'comfyui'))
  if (active.provider !== 'comfyui') throw new Error('ComfyUI 配置无效')
  const workflow = selectComfyUIWorkflow(active, info.name)
  const transport = providerTransport(config.providerProxies, 'comfyui')
  const rawRefs = input.references ?? (input.reference ? [input.reference] : [])
  const sourceImages = input.mode === 'edit' ? await Promise.all(rawRefs.map(readReference)) : []
  const prompt = mergeComfyUIPrompt(workflow.presetPrompt, input.prompt)
  const output = size === undefined ? '工作流默认尺寸' : `${input.ratio}, ${String(size.width)}x${String(size.height)}`
  const startedAt = Date.now()
  const count = input.count ?? 1

  const generateSingle = async (index: number): Promise<StudioGeneratedItem> => {
    const job = {
      baseURL: active.baseURL,
      transport,
      workflowJson: workflow.json,
      prompt,
      timeoutMs: active.timeoutMs,
      maxBytes: ctx.attachments.imageLimits.maxImageBytes,
      signal,
      ...(size === undefined ? {} : { size }),
      ...(input.seed === undefined ? {} : { seed: input.seed }),
    }
    let generated: Awaited<ReturnType<typeof generateComfyUIImage>>
    try {
      generated = input.mode === 'edit' ? await editComfyUIImage({ ...job, sourceImages }) : await generateComfyUIImage(job)
    } catch (error) {
      signal.throwIfAborted()
      const message = error instanceof Error ? error.message : String(error)
      throw new Error(message.startsWith('Could not connect to ComfyUI') ? `ComfyUI 未连接：${message}` : message)
    }
    if (!ctx.attachments.imageLimits.mediaTypes.includes(generated.mediaType)) {
      throw new Error(`当前 DSH 不支持保存 ${generated.mediaType} 图片`)
    }
    const attachment = await ctx.attachments.saveImage({
      data: generated.data,
      mediaType: generated.mediaType,
      name: count > 1 ? `studio-image-${index + 1}` : 'studio-image',
    })
    const original = await keepGeneratedOriginal(vaultConfigOf(config), generated, attachment, undefined, message => { ctx.logger.warn(message) })
    // A workflow without {{seed}} never used the random seed, so reporting it would offer a re-run that changes nothing.
    return { attachment, output, ...(info.seed === false ? {} : { seed: generated.seed }), ...(original === undefined ? {} : { original }) }
  }

  const successes: StudioGeneratedItem[] = []
  const errors: Array<{ index: number; message: string }> = []
  let firstError: unknown
  for (let index = 0; index < count; index++) {
    signal.throwIfAborted()
    try {
      successes.push(await generateSingle(index))
    } catch (error) {
      signal.throwIfAborted()
      firstError ??= error
      errors.push({ index, message: error instanceof Error ? error.message : String(error) })
    }
  }
  if (successes.length === 0) throw firstError instanceof Error ? firstError : new Error(String(firstError ?? 'ComfyUI 生图失败'))
  const first = successes[0]!
  return {
    attachment: first.attachment,
    output: first.output,
    ...(first.seed === undefined ? {} : { seed: first.seed }),
    provider: 'comfyui',
    model: info.name,
    prompt: input.prompt,
    createdAt: Date.now(),
    elapsedMs: Date.now() - startedAt,
    requestedCount: count,
    failedCount: errors.length,
    items: successes,
    ...(errors.length > 0 ? { errors } : {}),
    ...(first.original === undefined ? {} : { original: first.original }),
  }
}
