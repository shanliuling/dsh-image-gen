/** Same-origin HTTP bridge used by the browser image workbench. */
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ImageMediaType } from '@deepseek-ai/dsh-attachment'
import { parseImageAttachmentRef } from './reference-image.js'
import { UPSTREAM_TIMEOUT_HINT } from './generation-timeout.js'
import { COMFYUI_MAX_SEED } from './comfyui-workflow.js'
import {
  cloudTimeoutFor,
  STUDIO_MAX_REFERENCES,
  STUDIO_WATERMARK_VALUES,
  SUBSCRIPTION_TIMEOUT_MS,
  isSubscriptionProvider,
  isStudioProvider,
  type GifOutputRequest,
  type StudioConfigResponse,
  type StudioGenerateRequest,
  type StudioGenerateResponse,
  type StudioProvider,
  type StudioReference,
} from './shared.js'

export interface StudioRouteDeps {
  /** Per-plugin, short-lived receipts. Store attachment metadata only, never input images. */
  canvasJobs?: Map<string, { pending: true } | StudioGenerateResponse | { error: string }>
  describe(): Promise<StudioConfigResponse>
  comfyUIOnline?(): Promise<boolean>
  generate(input: StudioGenerateRequest, signal: AbortSignal): Promise<StudioGenerateResponse>
  maxBodyBytes: number
  timeoutMs?: number
  /** Whether the selected channel asks for a GIF by itself, so a request without `output` still gets the GIF timeout. */
  channelSelectsGif?(input: StudioGenerateRequest): boolean
  /** A channel that polls an async task (ModelScope, #140) and needs the long timeout. */
  channelPollsTask?(input: StudioGenerateRequest): boolean
  /** A provider with its own generation budget (ComfyUI's configured timeout); undefined keeps the cloud rules. */
  providerTimeoutMs?(input: StudioGenerateRequest): number | undefined
  /** Heartbeat cadence for the streaming generation response; tests shrink it. */
  heartbeatMs?: number
}

/** Serve workbench capabilities and generation requests without exposing provider credentials. */
export async function serveStudio(req: IncomingMessage, res: ServerResponse, deps: StudioRouteDeps): Promise<void> {
  if (!sameOrigin(req)) return jsonError(res, 403, 'origin-rejected')
  const key = req.headers['x-canvas-job']
  const jobs = deps.canvasJobs
  if (key !== undefined && (typeof key !== 'string' || !/^[a-f0-9]{32}$/.test(key) || !jobs)) {
    return jsonError(res, 400, 'invalid-canvas-job')
  }
  if (req.method === 'GET') {
    if (key) {
      const receipt = jobs?.get(key)
      if (!receipt) return jsonError(res, 404, 'unknown-canvas-job')
      return json(res, 200, receipt)
    }
    try {
      if (deps.comfyUIOnline && new URL(req.url ?? '/', 'http://localhost').searchParams.get('probe') === 'comfyui') {
        return json(res, 200, { configured: await deps.comfyUIOnline() })
      }
      return json(res, 200, await deps.describe())
    } catch (error) {
      return jsonError(res, 500, errorMessage(error, 'studio-unavailable'))
    }
  }
  if (req.method !== 'POST') return jsonError(res, 405, 'method-not-allowed')
  if (!(req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json')) {
    return jsonError(res, 415, 'json-required')
  }

  const controller = new AbortController()
  // Upstream watchdog: a stalled provider must fail loudly instead of pinning
  // the browser spinner until undici's default 300s headers timeout fires.
  // Subscription channels are slower (especially Antigravity), so they get the
  // shared SUBSCRIPTION_TIMEOUT_MS budget instead of the cloud setting.
  const watchdog = new AbortController()
  const signal = AbortSignal.any([controller.signal, watchdog.signal])
  const onConnectionClose = () => {
    if (!res.writableEnded) {
      controller.abort(new Error('The browser closed the image generation request.'))
    }
  }
  const onReqAborted = () => {
    controller.abort(new Error('The browser closed the image generation request.'))
  }

  res.once('close', onConnectionClose)
  req.once('aborted', onReqAborted)

  try {
    let input: StudioGenerateRequest
    try {
      input = parseStudioGenerateRequest(JSON.parse(await readBody(req, deps.maxBodyBytes)))
    } catch (error) {
      return jsonError(res, 400, errorMessage(error, 'invalid-request'))
    }
    const previous = key && jobs?.get(key)
    if (previous) return json(res, 200, previous)
    // Watchdog arms per channel: subscriptions get the longer subscription
    // budget; API-key providers use the configured cloud timeout (a GIF, asked
    // for by the request or by the channel, the longer GIF default while that
    // timeout is left at its default).
    const subscriptionChannel = isSubscriptionProvider(input.provider)
    const gif = input.output?.format === 'gif' || deps.channelSelectsGif?.(input) === true
    const slow = gif || deps.channelPollsTask?.(input) === true
    const timeoutMs = deps.providerTimeoutMs?.(input) ?? (subscriptionChannel ? SUBSCRIPTION_TIMEOUT_MS : cloudTimeoutFor(deps.timeoutMs, slow))
    const timeout = setTimeout(() => { watchdog.abort() }, timeoutMs)
    timeout.unref?.()
    // Respond with headers immediately and heartbeat newlines while the
    // provider works: reverse proxies (openresty defaults to 60s) reset
    // proxy_read_timeout on every upstream byte, so long generations survive
    // the gateway. JSON parsers skip leading whitespace, and failures after
    // this point surface as { error } bodies that clients already handle.
    res.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-accel-buffering': 'no',
    })
    const heartbeat = setInterval(() => {
      if (!res.destroyed && !res.writableEnded) res.write('\n')
    }, deps.heartbeatMs ?? 15_000)
    // Only a submitted canvas job can outlive the connection. Card/dialog
    // requests continue to respect cancellation and all jobs keep the watchdog.
    if (key && jobs) {
      jobs.set(key, { pending: true })
      res.off('close', onConnectionClose)
      req.off('aborted', onReqAborted)
    }
    const complete = (value: StudioGenerateResponse | { error: string }) => {
      if (key && jobs) {
        jobs.set(key, value)
        setTimeout(() => jobs.delete(key), 60 * 60 * 1000).unref()
      }
      if (!res.destroyed && !res.writableEnded) res.end(JSON.stringify(value))
    }
    try {
      try {
        const output = await deps.generate(input, signal)
        complete(output)
      } catch (error) {
        const message = watchdog.signal.aborted
          ? subscriptionChannel
            ? `上游生成超时（订阅通道 ${String(Math.round(timeoutMs / 1000))} 秒未返回），请稍后重试；${UPSTREAM_TIMEOUT_HINT}`
            : `上游生成超时（${String(Math.round(timeoutMs / 1000))} 秒未返回），请检查网络或代理后重试；${UPSTREAM_TIMEOUT_HINT}`
          : errorMessage(error, 'generation-failed')
        complete({ error: message })
      }
    } finally {
      clearInterval(heartbeat)
      clearTimeout(timeout)
    }
  } catch (error) {
    if (res.headersSent || res.writableEnded || res.destroyed) {
      // Client disconnected prematurely; do not write to closed/destroyed socket
      return
    }
    jsonError(res, controller.signal.aborted ? 499 : 502, errorMessage(error, 'generation-failed'))
  } finally {
    res.off('close', onConnectionClose)
    req.off('aborted', onReqAborted)
  }
}

/** Strictly validate the small untrusted workbench wire contract. */
export function parseStudioGenerateRequest(value: unknown): StudioGenerateRequest {
  const input = record(value)
  if (input === undefined) throw new Error('请求格式无效')
  if (input.mode !== 'generate' && input.mode !== 'edit') throw new Error('请选择生成类型')
  if (!studioProvider(input.provider)) throw new Error('不支持该图像 Provider')
  if (input.channel !== undefined && input.provider !== 'openai-compat') throw new Error('仅 OpenAI 兼容 Provider 支持选择渠道')
  const channel = input.channel === undefined ? undefined : requiredText(input.channel, '请选择渠道', 100)
  const prompt = requiredText(input.prompt, '请输入提示词')
  const model = requiredText(input.model, '请选择模型', 200)
  const ratio = requiredText(input.ratio, '请选择比例', 32)
  const quality = requiredText(input.quality, '请选择清晰度', 32)
  const resolution = input.resolution === undefined ? undefined : requiredText(input.resolution, '请选择分辨率', 32)
  const generationQuality = input.generationQuality === undefined ? undefined : requiredText(input.generationQuality, '请选择生成质量', 100)
  const watermark = input.watermark === undefined ? undefined : STUDIO_WATERMARK_VALUES.find(value => value === input.watermark)
  if (input.watermark !== undefined && watermark === undefined) throw new Error('请选择有效的水印选项')
  const output = input.output === undefined ? undefined : parseOutput(input.output)
  const rawReferences = Array.isArray(input.references)
    ? input.references
    : input.reference !== undefined
      ? [input.reference]
      : []
  const references = rawReferences.map(parseReference)
  if (input.mode === 'edit' && references.length === 0) throw new Error('图生图需要至少一张参考图')
  if (references.length > STUDIO_MAX_REFERENCES) throw new Error(`最多支持上传 ${STUDIO_MAX_REFERENCES} 张参考图`)
  // A GIF edit's reference is the frame sheet; several references plus GIF output have no defined meaning.
  if (input.mode === 'edit' && output !== undefined && references.length > 1) throw new Error('动图修改只接受一张参考拼图')
  const workspaceRoot = typeof input.workspaceRoot === 'string' && input.workspaceRoot.trim().length > 0
    ? input.workspaceRoot.trim()
    : undefined
  let count: number | undefined
  if (input.count !== undefined) {
    if (typeof input.count !== 'number' || !Number.isInteger(input.count) || input.count < 1 || input.count > 4) {
      throw new Error('生成数量仅支持 1 到 4 张')
    }
    count = input.count
  }
  let seed: number | undefined
  if (input.seed !== undefined) {
    if (input.provider !== 'comfyui') throw new Error('仅 ComfyUI 支持固定种子')
    if (typeof input.seed !== 'number' || !Number.isInteger(input.seed) || input.seed < 0 || input.seed > COMFYUI_MAX_SEED) {
      throw new Error('种子须为 0 到 4294967295 之间的整数')
    }
    seed = input.seed
  }
  return {
    mode: input.mode,
    provider: input.provider,
    ...(channel === undefined ? {} : { channel }),
    model,
    prompt,
    ratio,
    quality,
    ...(resolution === undefined ? {} : { resolution }),
    ...(generationQuality === undefined ? {} : { generationQuality }),
    ...(watermark === undefined ? {} : { watermark }),
    ...(output === undefined ? {} : { output }),
    ...(count !== undefined ? { count } : {}),
    ...(references.length > 0 ? { references, reference: references[0] } : {}),
    ...(workspaceRoot !== undefined ? { workspaceRoot } : {}),
    ...(seed === undefined ? {} : { seed }),
  }
}

/** Shape only; the frame ranges are checked where the request fields are built, like the chat tools. */
function parseOutput(value: unknown): GifOutputRequest {
  const output = record(value)
  if (output === undefined || output.format !== 'gif') throw new Error('输出格式仅支持 gif')
  for (const field of ['frameCount', 'frameDurationMs'] as const) {
    if (output[field] !== undefined && typeof output[field] !== 'number') throw new Error('GIF 帧参数须为数字')
  }
  const size = output.size === undefined ? undefined : requiredText(output.size, 'GIF 帧尺寸无效', 32)
  return {
    format: 'gif',
    ...(typeof output.frameCount === 'number' ? { frameCount: output.frameCount } : {}),
    ...(typeof output.frameDurationMs === 'number' ? { frameDurationMs: output.frameDurationMs } : {}),
    ...(size === undefined ? {} : { size }),
  }
}

function parseReference(value: unknown): StudioReference {
  const reference = record(value)
  if (reference === undefined) throw new Error('参考图格式无效')
  if ('attachment' in reference) {
    const attachment = parseImageAttachmentRef(reference.attachment)
    if (attachment === undefined) throw new Error('参考图附件无效')
    return { attachment }
  }
  if (!imageMediaType(reference.mediaType) || typeof reference.data !== 'string') {
    throw new Error('参考图格式无效')
  }
  if (reference.data.length === 0) throw new Error('参考图内容为空')
  if (reference.name !== undefined && typeof reference.name !== 'string') throw new Error('参考图名称无效')
  return {
    mediaType: reference.mediaType,
    data: reference.data,
    ...(typeof reference.name === 'string' ? { name: reference.name.slice(0, 240) } : {}),
  }
}

function requiredText(value: unknown, message: string, maxLength?: number): string {
  if (typeof value !== 'string' || value.trim().length === 0) throw new Error(message)
  const text = value.trim()
  if (maxLength !== undefined && text.length > maxLength) throw new Error(`${message}（最多 ${String(maxLength)} 个字符）`)
  return text
}

function studioProvider(value: unknown): value is StudioProvider {
  return typeof value === 'string' && isStudioProvider(value)
}

function imageMediaType(value: unknown): value is ImageMediaType {
  return value === 'image/png' || value === 'image/jpeg' || value === 'image/webp' || value === 'image/gif'
}

export function sameOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin
  const host = req.headers.host
  return origin === undefined || host === undefined || origin === `http://${host}` || origin === `https://${host}`
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

export async function readBody(req: IncomingMessage, maxBytes: number): Promise<string> {
  const chunks: Buffer[] = []
  let bytes = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    bytes += buffer.byteLength
    if (bytes > maxBytes) throw new Error('参考图过大，请压缩后重试')
    chunks.push(buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim().length > 0 ? error.message : fallback
}

export function json(res: ServerResponse, status: number, value: unknown): void {
  if (res.headersSent || res.writableEnded || res.destroyed) return
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(value))
}

export function jsonError(res: ServerResponse, status: number, message: string): void {
  if (res.headersSent || res.writableEnded || res.destroyed) return
  json(res, status, { error: message })
}
