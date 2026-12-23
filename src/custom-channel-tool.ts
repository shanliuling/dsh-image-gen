/** Agent tool and live-test HTTP route for declarative custom image and video channels. */
import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { resolveProvider, withOpenAICompatChannel, type Config } from './config.js'
import { requireApiKey } from './credentials.js'
import { validateCustomImageProtocol, type CustomImageProtocol } from './custom-image-protocol.js'
import { validateCustomVideoProtocol, type CustomVideoProtocol } from './custom-video-protocol.js'
import { generateOpenAICompatibleImage } from './openai-compatible.js'
import { providerTransport } from './provider-transport.js'
import { redactSecrets } from './redact.js'
import { resolveOpenAICompatChannel } from './shared.js'
import { selectVideoSource, videoKey } from './video-sources.js'

export const CUSTOM_CHANNEL_PROPOSAL_KIND = 'dsh-custom-channel-proposal'

export interface CustomChannelProposal {
  proposalId: string
  revision: number
  channelId: string
  label: string
  baseURL: string
  model?: string
  models?: string[]
  editModel?: string
  sizes?: Record<string, Record<string, string>>
  apiKeyUrl?: string
  customProtocol?: CustomImageProtocol
  videoModel?: string
  videoBaseURL?: string
  videoProtocol?: CustomVideoProtocol
  notes?: string
}

const CHANNEL_ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/
const RESERVED_CHANNEL_IDS = new Set(['default', 'modelgo'])
const SECRET_PATTERN = /\b(?:sk-[A-Za-z0-9_-]{16,}|AIza[A-Za-z0-9_-]{20,})\b/
const LIVE_TEST_IMAGE_TIMEOUT_MS = 60_000
const LIVE_TEST_VIDEO_TIMEOUT_MS = 30_000
const LIVE_TEST_MAX_BODY_BYTES = 8 * 1024

export interface CustomChannelProposalArgs {
  proposal_id?: string | undefined
  revision?: number | undefined
  channel_id: string
  label: string
  base_url: string
  model?: string | undefined
  models?: string[] | undefined
  edit_model?: string | undefined
  sizes?: Record<string, Record<string, string>> | undefined
  api_key_url?: string | undefined
  custom_protocol?: Record<string, unknown> | undefined
  video_model?: string | undefined
  video_base_url?: string | undefined
  video_protocol?: Record<string, unknown> | undefined
  notes?: string | undefined
}

function assertNoSecret(value: string, field: string): void {
  if (SECRET_PATTERN.test(value)) {
    throw new Error(`${field} must not contain an API key; ask the user to enter keys directly in the setup card.`)
  }
}

function validateBaseURL(raw: string, field = 'base_url'): string {
  const trimmed = raw.trim()
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error(`${field} must be a valid absolute URL`)
  }
  const host = parsed.hostname.toLowerCase()
  const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '[::1]'
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLoopback)) {
    throw new Error(`${field} must use https:// (http:// is allowed only for localhost or 127.0.0.1)`)
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error(`${field} must not contain embedded credentials, query parameters, or fragments`)
  }
  return parsed.href.replace(/\/+$/, '')
}

function validateApiKeyUrl(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined
  const trimmed = raw.trim()
  if (trimmed.length === 0) return undefined
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error('api_key_url must be a valid https:// URL')
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    throw new Error('api_key_url must use https:// without embedded credentials')
  }
  return parsed.toString()
}

const RATIO_KEY_RE = /^\d+:\d+$/
const TIER_KEY_RE = /^\d+(?:\.\d+)?K?$/i
const PIXEL_SIZE_RE = /^(\d{2,5})x(\d{2,5})$/i

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto: unknown = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function validateProposalSizes(raw: unknown): Record<string, Record<string, string>> | undefined {
  if (raw === undefined || raw === null) return undefined
  if (!isPlainObject(raw)) throw new Error('sizes must be a JSON object mapping ratio to tier pixel sizes')
  const ratioEntries = Object.entries(raw)
  if (ratioEntries.length === 0) return undefined
  if (ratioEntries.length > 20) throw new Error('sizes may define at most 20 ratios')
  const out: Record<string, Record<string, string>> = {}
  for (const [ratio, tiersRaw] of ratioEntries) {
    const cleanRatio = ratio.trim()
    if (!RATIO_KEY_RE.test(cleanRatio)) throw new Error(`sizes ratio key "${ratio}" must look like "16:9"`)
    if (!isPlainObject(tiersRaw)) throw new Error(`sizes["${cleanRatio}"] must be an object mapping tier to pixel size`)
    const tierEntries = Object.entries(tiersRaw)
    if (tierEntries.length === 0) continue
    if (tierEntries.length > 6) throw new Error(`sizes["${cleanRatio}"] may define at most 6 resolution tiers`)
    const cleanTiers: Record<string, string> = {}
    for (const [tier, sizeRaw] of tierEntries) {
      const cleanTier = tier.trim().toUpperCase()
      if (!TIER_KEY_RE.test(cleanTier)) throw new Error(`sizes["${cleanRatio}"] tier key "${tier}" must look like "1K", "2K", or "4K"`)
      if (typeof sizeRaw !== 'string') throw new Error(`sizes["${cleanRatio}"]["${cleanTier}"] must be a string like "1024x1024"`)
      const cleanSize = sizeRaw.trim()
      assertNoSecret(cleanSize, `sizes["${cleanRatio}"]["${cleanTier}"]`)
      const match = PIXEL_SIZE_RE.exec(cleanSize)
      if (!match) throw new Error(`sizes["${cleanRatio}"]["${cleanTier}"] must match "WxH" pixels (e.g. "2048x1152")`)
      cleanTiers[cleanTier] = `${match[1]!}x${match[2]!}`
    }
    if (Object.keys(cleanTiers).length > 0) out[cleanRatio] = cleanTiers
  }
  return Object.keys(out).length === 0 ? undefined : out
}

/** Validate tool arguments into a safe, normalized image and/or video channel proposal draft. */
export function validateCustomChannelProposalInput(args: CustomChannelProposalArgs): CustomChannelProposal {
  const channelId = args.channel_id.trim().toLowerCase()
  if (!CHANNEL_ID_RE.test(channelId)) {
    throw new Error('channel_id must match /^[a-z0-9][a-z0-9_-]{0,47}$/')
  }
  if (RESERVED_CHANNEL_IDS.has(channelId)) {
    throw new Error(`channel_id "${channelId}" is reserved; choose another slug`)
  }
  const label = args.label.trim()
  if (label.length === 0 || label.length > 64) {
    throw new Error('label must be 1–64 characters')
  }
  const baseURL = validateBaseURL(args.base_url, 'base_url')
  assertNoSecret(label, 'label')
  assertNoSecret(baseURL, 'base_url')

  const modelRaw = args.model?.trim()
  const model = modelRaw && modelRaw.length > 0 ? modelRaw : undefined
  if (model !== undefined) {
    if (model.length > 128) throw new Error('model must be 1–128 characters')
    assertNoSecret(model, 'model')
  }

  const videoModelRaw = args.video_model?.trim()
  const videoModel = videoModelRaw && videoModelRaw.length > 0 ? videoModelRaw : undefined
  if (videoModel !== undefined) {
    if (videoModel.length > 128) throw new Error('video_model must be 1–128 characters')
    assertNoSecret(videoModel, 'video_model')
  }

  if (model === undefined && videoModel === undefined) {
    throw new Error('Provide at least one of model (image) or video_model (video)')
  }

  const models = model !== undefined
    ? [...new Set([
        model,
        ...(args.models ?? []).map(entry => entry.trim()).filter(entry => entry.length > 0 && entry.length <= 128),
      ])]
    : undefined
  if (models) for (const item of models) assertNoSecret(item, 'models')

  const editModelRaw = args.edit_model?.trim()
  const editModel = editModelRaw && editModelRaw.length > 0 ? editModelRaw : undefined
  if (editModel !== undefined) {
    if (editModel.length > 128) throw new Error('edit_model must be at most 128 characters')
    assertNoSecret(editModel, 'edit_model')
  }

  const videoBaseURLRaw = args.video_base_url?.trim()
  const videoBaseURL = videoBaseURLRaw && videoBaseURLRaw.length > 0
    ? validateBaseURL(videoBaseURLRaw, 'video_base_url')
    : undefined
  if (videoBaseURL !== undefined) assertNoSecret(videoBaseURL, 'video_base_url')

  const sizes = validateProposalSizes(args.sizes)
  const apiKeyUrl = validateApiKeyUrl(args.api_key_url)
  const notesRaw = args.notes?.trim()
  const notes = notesRaw && notesRaw.length > 0 ? notesRaw.slice(0, 300) : undefined
  if (notes !== undefined) assertNoSecret(notes, 'notes')

  const customProtocol = args.custom_protocol !== undefined
    ? validateCustomImageProtocol(args.custom_protocol)
    : undefined
  const videoProtocol = args.video_protocol !== undefined
    ? validateCustomVideoProtocol(args.video_protocol)
    : undefined

  const proposalIdRaw = args.proposal_id?.trim()
  const proposalId = proposalIdRaw && /^[a-f0-9-]{36}$/.test(proposalIdRaw) ? proposalIdRaw : randomUUID()
  const revision = typeof args.revision === 'number' && Number.isInteger(args.revision) && args.revision > 0
    ? args.revision
    : 1

  return {
    proposalId,
    revision,
    channelId,
    label,
    baseURL,
    ...(model !== undefined ? { model } : {}),
    ...(models !== undefined ? { models } : {}),
    ...(editModel !== undefined ? { editModel } : {}),
    ...(sizes !== undefined ? { sizes } : {}),
    ...(apiKeyUrl !== undefined ? { apiKeyUrl } : {}),
    ...(customProtocol !== undefined ? { customProtocol } : {}),
    ...(videoModel !== undefined ? { videoModel } : {}),
    ...(videoBaseURL !== undefined ? { videoBaseURL } : {}),
    ...(videoProtocol !== undefined ? { videoProtocol } : {}),
    ...(notes !== undefined ? { notes } : {}),
  }
}

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }

/** Register the `propose_custom_channel` tool that renders an in-chat setup card without writing settings. */
export function registerCustomChannelTool(ctx: Context): void {
  ctx.tools.register(defineTool({
    name: 'propose_custom_channel',
    description: 'Present an interactive setup card for a custom OpenAI-compatible or synchronous JSON HTTP image provider and/or async HTTP video provider. Provide at least one of model (image) or video_model (video). All supported custom_protocol and video_protocol keys and placeholders are fully defined in this tool\'s parameter schema. Do NOT search, grep, or read local plugin source files, tests, skills, or node_modules; only read the user\'s provider docs/curl and call this tool directly. Never writes settings or credentials itself; the user enters API keys locally inside the card (never in chat) and clicks Save. When updating a failed draft after the user shares a live-test error, reuse the same proposal_id and increment revision.',
    parameters: {
      proposal_id: { type: 'string', description: 'Reuse the previous card UUID when revising a proposal; omit for a new card.' },
      revision: { type: 'integer', description: 'Revision number (start at 1, increment on each update).' },
      channel_id: { type: 'string', required: true, description: 'Lowercase slug id (e.g. "agnes-ai", "together-ai"). Cannot be "default" or "modelgo".' },
      label: { type: 'string', required: true, description: 'Human-readable channel name shown in the card and settings.' },
      base_url: { type: 'string', required: true, description: 'Provider HTTPS API base URL (e.g. "https://api.agnes-ai.cn/v1").' },
      model: { type: 'string', description: 'Default text-to-image model id. Omit for video-only proposals.' },
      models: { type: 'array', items: { type: 'string' }, description: 'Optional list of recommended image model ids.' },
      edit_model: { type: 'string', description: 'Optional separate image-editing model id.' },
      sizes: {
        type: 'object',
        additionalProperties: true,
        description: 'Optional supported aspect ratios and pixel resolution tiers for the workbench pickers, mapping ratio ("16:9") to tier ("1K", "2K", "4K") to "WxH" pixels, e.g. {"1:1":{"2K":"2048x2048"},"16:9":{"2K":"2048x1152"}}. Only include when the provider docs specify ratios or pixel dimensions.',
      },
      api_key_url: { type: 'string', description: 'Optional HTTPS console URL where the user can obtain an API key.' },
      custom_protocol: {
        type: 'object',
        additionalProperties: false,
        description: 'Optional declarative image JSON template (omit if standard OpenAI /v1/images/generations and /v1/images/edits apply).',
        properties: {
          generatePath: { type: 'string', description: 'Relative path from base_url for text-to-image POST. Default "images/generations".' },
          generateBody: {
            type: 'object',
            additionalProperties: true,
            description: 'JSON POST body template. Exact string tokens become typed values (missing optional fields omitted): "{{model}}", "{{prompt}}", "{{size}}", "{{ratio}}", "{{width}}" (int), "{{height}}" (int), "{{quality}}".',
          },
          editPath: { type: 'string', description: 'Relative path from base_url for image-edit POST. Default "images/generations".' },
          editBody: {
            type: 'object',
            additionalProperties: true,
            description: 'JSON POST body template for editing/multi-image composition. Same tokens as generateBody plus "{{image}}" (first data URL string) and "{{images}}" (data URL string array).',
          },
          responseUrlPath: { type: 'string', description: 'Dot-path to image URL if non-standard (e.g. "result.images.0.url"). Omit for standard data[0].url.' },
          responseB64Path: { type: 'string', description: 'Dot-path to base64 or data URL if non-standard. Omit for standard data[0].b64_json.' },
        },
      },
      video_model: { type: 'string', description: 'Default video generation model id. Omit for image-only proposals.' },
      video_base_url: { type: 'string', description: 'Optional video API base URL if different from base_url.' },
      video_protocol: {
        type: 'object',
        additionalProperties: false,
        description: 'Optional declarative async video JSON template (omit if standard OpenAI /videos applies).',
        properties: {
          submitPath: { type: 'string', description: 'Relative path from base_url for submit POST. Default "videos".' },
          sizeMap: {
            type: 'object',
            additionalProperties: true,
            description: 'Optional map from aspect ratio ("16:9", "9:16", "1:1") to vendor pixel size or enum (e.g. {"16:9":"1280x720","9:16":"720x1280","1:1":"960x960"}). When set, "{{size}}", "{{width}}", and "{{height}}" resolve from the mapped value while "{{ratio}}" keeps the aspect ratio.',
          },
          submitBody: {
            type: 'object',
            additionalProperties: true,
            description: 'JSON POST body template. Exact string tokens: "{{model}}", "{{prompt}}", "{{size}}", "{{ratio}}", "{{width}}" (int), "{{height}}" (int), "{{seconds}}" (int), "{{seconds_str}}", "{{firstFrame}}", "{{lastFrame}}", "{{reference}}", "{{images}}".',
          },
          taskIdPath: { type: 'string', description: 'Dot-path to task id in submit response. Default "id".' },
          pollMethod: { type: 'string', enum: ['GET', 'POST'], description: 'HTTP method for polling. Default "GET".' },
          pollPath: { type: 'string', description: 'Relative path for polling; may include "{{id}}". Default "videos/{{id}}".' },
          pollBody: {
            type: 'object',
            additionalProperties: true,
            description: 'JSON body for POST polling; replaces "{{id}}" with the task id.',
          },
          statusPath: { type: 'string', description: 'Dot-path to status string. Default "status".' },
          errorPath: { type: 'string', description: 'Dot-path to error detail on failure.' },
          videoUrlPath: { type: 'string', description: 'Dot-path to finished video URL (e.g. "results.videos.0.url").' },
          downloadPath: { type: 'string', description: 'Optional relative path with "{{id}}" for direct binary download.' },
        },
      },
      notes: { type: 'string', description: 'Optional brief note (<=300 chars) explaining pricing, limits, or caveats.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          proposal_id: { type: 'string', required: true },
          revision: { type: 'integer', required: true },
          proposal: { type: 'object', additionalProperties: true, required: true },
          message: { type: 'string', required: true },
        },
      },
      render: (_args, value) => [{ type: 'text' as const, text: JSON.stringify(value) }],
      presentationMeta: (_args, value) => ({
        kind: CUSTOM_CHANNEL_PROPOSAL_KIND,
        proposalId: value.proposal_id,
        revision: value.revision,
        proposal: value.proposal,
      }),
    },
    async execute(rawArgs) {
      const proposal = validateCustomChannelProposalInput(rawArgs as unknown as CustomChannelProposalArgs)
      return {
        proposal_id: proposal.proposalId,
        revision: proposal.revision,
        proposal: JSON.parse(JSON.stringify(proposal)) as Record<string, JsonValue>,
        message: 'The interactive setup card is now shown to the user. Reply briefly in the user\'s language, ask them to paste their API key directly in the card (never in chat) and click the save button on the card. Do not repeat the full JSON template in chat.',
      }
    },
  }))
}

async function readJsonBody(req: IncomingMessage, maxBytes: number): Promise<unknown> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buf.byteLength
    if (total > maxBytes) throw new Error('Request body too large')
    chunks.push(buf)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  return JSON.parse(text)
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const data = JSON.stringify(body)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(data)
}

/**
 * Run one billable smoke request (image generation or video task submission)
 * against a saved OpenAI-compatible channel. Never accepts raw keys or URLs.
 */
export async function handleCustomChannelLiveTest(
  ctx: Context,
  current: () => Config,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' })
    return
  }
  let channelId = ''
  let mode: 'image' | 'video' = 'image'
  try {
    const payload = await readJsonBody(req, LIVE_TEST_MAX_BODY_BYTES) as { channelId?: unknown; mode?: unknown }
    if (typeof payload?.channelId !== 'string' || payload.channelId.trim().length === 0) {
      sendJson(res, 400, { ok: false, error: 'Missing channelId' })
      return
    }
    channelId = payload.channelId.trim()
    if (payload.mode === 'video') mode = 'video'
  } catch (cause) {
    sendJson(res, 400, { ok: false, error: cause instanceof Error ? cause.message : String(cause) })
    return
  }

  let credential: string | undefined
  try {
    const config = current()
    if (mode === 'video') {
      const source = selectVideoSource(config, 'openai-compat', channelId)
      credential = await videoKey(ctx, source)
      if (!credential) {
        sendJson(res, 200, { ok: false, error: 'Missing video API key for this channel' })
        return
      }
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(new Error('Video submit test timed out after 30s')), LIVE_TEST_VIDEO_TIMEOUT_MS)
      try {
        const submitted = await source.api(credential, source.model, controller.signal).submit({
          prompt: 'a minimal geometric red circle gently pulsing on a plain white background',
          model: source.model,
          size: '16:9',
          seconds: '5',
          extra: source.extra,
        }, controller.signal)
        sendJson(res, 200, {
          ok: true,
          taskId: submitted.id,
          status: submitted.status,
          ...(submitted.url ? { videoUrl: submitted.url } : {}),
        })
      } finally {
        clearTimeout(timer)
      }
      return
    }

    const channel = resolveOpenAICompatChannel(config, channelId)
    const scoped = withOpenAICompatChannel(config, channel.id)
    const active = resolveProvider({ ...scoped, provider: 'openai-compat' })
    if (active.provider !== 'openai-compat') {
      sendJson(res, 400, { ok: false, error: 'Channel is not OpenAI-compatible' })
      return
    }
    credential = await requireApiKey(ctx, 'openai-compat', undefined, channel.keyRef)
    const transport = providerTransport(scoped.providerProxies, 'openai-compat')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(new Error('Live test timed out after 60s')), LIVE_TEST_IMAGE_TIMEOUT_MS)
    try {
      const generated = await generateOpenAICompatibleImage({
        transport,
        strictImageDownloads: scoped.strictImageDownloads === true,
        provider: 'openai-compat',
        apiKey: credential,
        baseURL: active.baseURL,
        model: active.model,
        prompt: 'a minimal geometric red circle on a plain white background',
        size: '1024x1024',
        ...(scoped.openaiCompatExtraBody && Object.keys(scoped.openaiCompatExtraBody).length > 0 ? { extraBody: scoped.openaiCompatExtraBody } : {}),
        ...(active.customProtocol !== undefined ? { customProtocol: active.customProtocol } : {}),
        ...(active.editFormat === 'modelscopeAsync' ? { asyncImages: true } : {}),
        maxBytes: ctx.attachments.imageLimits.maxImageBytes,
        signal: controller.signal,
      })
      const previewDataUrl = `data:${generated.mediaType};base64,${Buffer.from(generated.data).toString('base64')}`
      sendJson(res, 200, { ok: true, mediaType: generated.mediaType, previewDataUrl })
    } finally {
      clearTimeout(timer)
    }
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause)
    sendJson(res, 200, { ok: false, error: redactSecrets(message, credential) })
  }
}
