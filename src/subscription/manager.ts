/**
 * Subscription account manager: login flows, blob storage through the DSH
 * Credentials service, token refresh with per-account locking, and image
 * generation on the logged-in account.
 *
 * The account store pattern follows @goodandready/dsh-subscriptions (MIT,
 * (c) 2026 GooDAnDReaDY) lib/accounts.js, trimmed to one account per vendor
 * (no rotation, no cooldowns) because this bundle has one account per vendor
 * and no chat adapter to protect.
 *
 * Isolation invariants (project rules):
 * - OAuth blobs live under SUBSCRIPTION_OAUTH_* refs, never the API-key refs.
 * - Login/logout never touches any other setting or credential.
 * - The browser side never sees a token; it sees the authorize URL and
 *   status words only. Generation happens host-side, mirroring every other
 *   adapter in this bundle.
 */
import { credentialRef, type CredentialRef } from '@deepseek-ai/dsh-credentials'
import type { Context } from '@deepseek-ai/cordis'
import type { GifRequestFields } from '../openai-output.js'
import { createPkce, type Pkce } from './oauth.js'
import { startLoopback } from './loopback.js'
import { parseBlob, serializeBlob, type SubscriptionBlob } from './blob.js'
import {
  CODEX_IMAGE_EDIT_URL,
  CODEX_IMAGE_MODEL,
  CODEX_IMAGE_URL,
  CODEX_REDIRECT_URI,
  codexAuthorizeUrl,
  codexConfig,
  codexExchangeCode,
  codexIdentityHeaders,
  codexRefresh,
} from './vendors/codex.js'
import {
  GROK_IMAGE_EDIT_URL,
  GROK_IMAGE_MODEL,
  GROK_IMAGE_URL,
  GROK_REDIRECT_URI,
  grokAuthorizeUrl,
  grokConfig,
  grokExchangeCode,
  grokIdentityHeaders,
  grokRefresh,
} from './vendors/grok.js'
import {
  ANTIGRAVITY_REDIRECT_URI,
  antigravityAuthorizeUrl,
  antigravityConfig,
  antigravityExchangeCode,
  antigravityGenerateImage,
  antigravityRefresh,
  antigravityResolveProjectContext,
  type AntigravityProjectContext,
} from './vendors/antigravity.js'
import { PROVIDER_ENGLISH_NAMES, SUBSCRIPTION_PROVIDER_DISPLAY_NAMES, type SubscriptionProvider } from '../shared.js'
import { xaiToolParameters } from '../xai-params.js'
import { redactSecrets } from '../redact.js'

/** Vendor ids used by the credential refs and the wire calls. */
export type SubscriptionVendor = 'codex' | 'grok' | 'antigravity'

/**
 * Reference image passed to edit calls. Structural so callers can pass their
 * own resolved types without importing from the plugin root.
 */
export interface SubscriptionReferenceImage {
  data: Uint8Array
  mediaType: string
}

/** The vendor each dsh-image-gen subscription provider maps onto. */
export function vendorOf(provider: SubscriptionProvider): SubscriptionVendor {
  if (provider === 'chatgpt-sub') return 'codex'
  if (provider === 'google-sub') return 'antigravity'
  return 'grok'
}

/** Credential ref one vendor's OAuth blob is stored under (index fixed at 1). */
export function subscriptionOauthRef(vendor: SubscriptionVendor): CredentialRef {
  return credentialRef(`${vendor.toUpperCase()}_OAUTH_1`)
}

/** Sizes both vendors understand. */
export const SUBSCRIPTION_SIZES = ['1024x1024', '1024x1536', '1536x1024', 'auto'] as const

/**
 * Reference images per edit call. Every subscription channel accepts at
 * least this many (Codex edits up to 16, Grok up to 5, Antigravity up to 10),
 * so 5 keeps one shared guard in line with the Studio UI's upload cap.
 */
export const SUBSCRIPTION_MAX_REFERENCE_IMAGES = 5

/** Login status the settings card renders as a badge. */
export type SubscriptionLoginStatus =
  | { state: 'logged-in'; email: string }
  | { state: 'logged-out' }
  | { state: 'unknown' }

/** Callback shape the login flow reports to the pending HTTP response. */
export interface LoginOutcome {
  ok: boolean
  email?: string
  message?: string
}

/**
 * Per-application manager instance. Constructed once in the plugin entry,
 * owns the pending-login map (PKCE state to login session) and the refresh
 * locks; nothing here is persisted except the blobs themselves.
 */
/** Provider names by vendor for login-result pages and errors. */
function providerNameOf(vendor: SubscriptionVendor, lang: 'zh' | 'en' = 'zh'): string {
  const provider: SubscriptionProvider = vendor === 'codex' ? 'chatgpt-sub' : vendor === 'antigravity' ? 'google-sub' : 'grok-sub'
  return lang === 'en' ? PROVIDER_ENGLISH_NAMES[provider] : SUBSCRIPTION_PROVIDER_DISPLAY_NAMES[provider]
}

/** One in-flight loopback. Aborted when a newer login for that vendor starts, or when the plugin unloads. */
interface LoginSession {
  state: string
  controller: AbortController
  done: Promise<{ ok: true }>
}

export class SubscriptionManager {
  private readonly pending = new Map<string, { vendor: SubscriptionVendor; pkce: Pkce }>()
  private readonly sessions = new Map<SubscriptionVendor, LoginSession>()
  /** Per-vendor queue so two beginLogin calls cannot both bind before either is tracked. */
  private readonly loginTails = new Map<SubscriptionVendor, Promise<{ url: string }>>()
  /** Plugin unload aborts every session. Terminal: a disabled instance must not bind again. */
  private readonly unload = new AbortController()
  private readonly refreshLocks = new Map<SubscriptionVendor, Promise<SubscriptionBlob>>()
  /** Cheap in-memory expiry cache so badges do not hit credentials on read. */
  private readonly blobCache = new Map<SubscriptionVendor, SubscriptionBlob>()
  /** Antigravity needs a per-account project id on every generation call. */
  private readonly projectCache = new Map<string, AntigravityProjectContext>()

  constructor(
    private readonly ctx: Context,
    private readonly fetchForProvider?: (provider: SubscriptionProvider) => typeof fetch,
  ) {}

  /** Resolve at call time so global fetch mocks remain effective by default. */
  private fetchFor(vendor: SubscriptionVendor): typeof fetch {
    const provider: SubscriptionProvider = vendor === 'codex' ? 'chatgpt-sub' : vendor === 'antigravity' ? 'google-sub' : 'grok-sub'
    return this.fetchForProvider?.(provider) ?? fetch
  }

  /** Read a vendor's stored blob, or undefined when signed out. */
  async readBlob(vendor: SubscriptionVendor): Promise<SubscriptionBlob | undefined> {
    try {
      const resolved = await this.ctx.credentials.resolve(subscriptionOauthRef(vendor))
      const raw = resolved?.value ?? ''
      if (raw.trim().length === 0) return undefined
      return parseBlob(raw)
    } catch {
      return undefined
    }
  }

  /** Login status for the settings card; never throws. */
  async loginStatus(vendor: SubscriptionVendor): Promise<SubscriptionLoginStatus> {
    const blob = await this.readBlob(vendor)
    if (blob === undefined) return { state: 'logged-out' }
    return { state: 'logged-in', email: blob.email }
  }

  /**
   * Close every OAuth loopback and drop login state that has not reached
   * token exchange. Waits until each port is free. In-flight exchanges keep
   * running: the loopback ignores abort once the callback has been accepted.
   * Plugin unload awaits this so disable does not leave 1455/56121/51121 bound.
   */
  dispose(): Promise<void> {
    this.unload.abort()
    const running = [...this.sessions.values()]
    this.sessions.clear()
    return Promise.all(running.map(session => session.done.then(() => undefined, () => undefined))).then(() => undefined)
  }

  /**
   * Begin a login: registers PKCE state, starts the loopback catch server on
   * the vendor-fixed redirect port, and returns the authorize URL for the
   * browser to open. Completion lands in the loopback callback.
   *
   * The URL is withheld until the port is bound, and listen errors such as
   * EADDRINUSE propagate to the login route. Same-vendor calls run one at a
   * time: the later call observes the earlier session and replaces it, so two
   * overlapping POSTs cannot each bind and then drop the winner from tracking.
   */
  async beginLogin(vendor: SubscriptionVendor): Promise<{ url: string }> {
    const previous = this.loginTails.get(vendor) ?? Promise.resolve({ url: '' })
    const run = previous.then(() => undefined, () => undefined).then(() => this.openLogin(vendor))
    this.loginTails.set(vendor, run)
    try {
      return await run
    } finally {
      if (this.loginTails.get(vendor) === run) this.loginTails.delete(vendor)
    }
  }

  /** Bind one vendor login after any earlier beginLogin for that vendor has settled. */
  private async openLogin(vendor: SubscriptionVendor): Promise<{ url: string }> {
    if (this.unload.signal.aborted) throw new Error('loopback aborted')
    await this.cancelVendor(vendor)
    if (this.unload.signal.aborted) throw new Error('loopback aborted')
    const redirectUri = vendor === 'codex' ? CODEX_REDIRECT_URI
      : vendor === 'antigravity' ? ANTIGRAVITY_REDIRECT_URI
      : GROK_REDIRECT_URI
    const pkce = await createPkce()
    if (this.unload.signal.aborted) throw new Error('loopback aborted')
    // Synchronous from here through listen(): unload during an await above
    // already threw, and a dispose() call cannot interleave before the session is tracked.
    this.pending.set(pkce.state, { vendor, pkce })
    const url = vendor === 'codex' ? codexAuthorizeUrl(codexConfig(), pkce)
      : vendor === 'antigravity' ? antigravityAuthorizeUrl(antigravityConfig(), pkce)
      : grokAuthorizeUrl(grokConfig(), pkce)
    const controller = new AbortController()
    const unlink = linkAbort(this.unload.signal, controller)
    const loop = startLoopback({
      redirectUri,
      signal: controller.signal,
      onCode: async params => {
        try {
          return await this.completeLoginFromCallback(vendor, params.get('code') ?? '', params.get('state') ?? '')
        } finally {
          // Drop this attempt's row on every exit, including a rejected code
          // exchange. A callback that already passed the pending read keeps
          // its local PKCE and still writes the blob.
          this.pending.delete(pkce.state)
        }
      },
    })
    const session: LoginSession = { state: pkce.state, controller, done: loop.done }
    this.sessions.set(vendor, session)
    void loop.done.then(() => undefined, () => {
      this.pending.delete(pkce.state)
    }).finally(() => {
      unlink()
      if (this.sessions.get(vendor) === session) this.sessions.delete(vendor)
    })
    try {
      await loop.ready
    } catch (error) {
      this.pending.delete(pkce.state)
      await loop.done.then(() => undefined, () => undefined)
      if (this.sessions.get(vendor) === session) this.sessions.delete(vendor)
      throw error
    }
    return { url }
  }

  /**
   * Stop this vendor's current loopback and wait until its port is free.
   * The session stays tracked for that wait: once the callback has been
   * accepted, abort does not cancel token exchange, and plugin unload must
   * still be able to see the server and wait for it to close.
   */
  private async cancelVendor(vendor: SubscriptionVendor): Promise<void> {
    const existing = this.sessions.get(vendor)
    if (existing === undefined) return
    existing.controller.abort()
    try {
      await existing.done
    } catch {
      this.pending.delete(existing.state)
    }
    if (this.sessions.get(vendor) === existing) this.sessions.delete(vendor)
  }

  /** Loopback callback: validate state, exchange the code, store the blob. */
  private async completeLoginFromCallback(vendor: SubscriptionVendor, code: string, state: string): Promise<string> {
    if (code.length === 0) throw new Error('callback carried no authorization code')
    const row = this.pending.get(state)
    if (row === undefined || row.vendor !== vendor) throw new Error('login session expired; start again')
    this.pending.delete(state)
    const blob = vendor === 'codex'
      ? await codexExchangeCode(codexConfig(), row.pkce, code, this.fetchFor(vendor))
      : vendor === 'antigravity'
        ? await antigravityExchangeCode(antigravityConfig(), row.pkce, code, this.fetchFor(vendor))
        : await grokExchangeCode(grokConfig(), row.pkce, code, this.fetchFor(vendor))
    await this.saveBlob(vendor, blob)
    return `<!doctype html><meta charset="utf-8"><title>dsh-image-gen</title><p lang="zh-CN">${providerNameOf(vendor)} 登录成功（${escapeHtml(blob.email)}），可以关闭此页返回设置。</p><p lang="en">${providerNameOf(vendor, 'en')} sign-in successful (${escapeHtml(blob.email)}). You can close this page and return to settings.</p>`
  }

  /** Sign out: clear the blob and the caches. No other setting changes. */
  async logout(vendor: SubscriptionVendor): Promise<void> {
    await this.ctx.credentials.unset(subscriptionOauthRef(vendor))
    this.blobCache.delete(vendor)
    this.projectCache.clear()
  }

  private async saveBlob(vendor: SubscriptionVendor, blob: SubscriptionBlob): Promise<void> {
    await this.ctx.credentials.set(subscriptionOauthRef(vendor), serializeBlob(blob))
    this.blobCache.set(vendor, blob)
  }

  /**
   * Return a blob whose access token is usable; refreshes first when the
   * stored one is expired (or expiring within the skew window). Single-flight
   * per vendor so concurrent generate calls share one refresh.
   */
  async ensureFresh(vendor: SubscriptionVendor, fetchImpl: typeof fetch = this.fetchFor(vendor)): Promise<SubscriptionBlob> {
    // A standalone host may share credentials across multiple plugin instances
    // and processes. Its transaction covers the read, remote refresh and commit.
    const credentials = this.ctx.credentials as typeof this.ctx.credentials & {
      withSubscriptionRefresh?<T>(ref: string, run: () => Promise<T>): Promise<T>
    }
    if (credentials.withSubscriptionRefresh) {
      return credentials.withSubscriptionRefresh(subscriptionOauthRef(vendor), () => this.refreshIfNeeded(vendor, fetchImpl))
    }
    return this.refreshIfNeeded(vendor, fetchImpl)
  }

  private async refreshIfNeeded(vendor: SubscriptionVendor, fetchImpl: typeof fetch): Promise<SubscriptionBlob> {
    const blob = await this.readBlob(vendor)
    if (blob === undefined) throw notLoggedInError(vendor)
    if (blob.refreshToken.length === 0) return blob
    const SKEW_MS = 60_000
    if (blob.expiresAt !== 0 && blob.expiresAt - SKEW_MS > Date.now()) return blob
    const inflight = this.refreshLocks.get(vendor)
    if (inflight !== undefined) return inflight
    const refresh = (async () => {
      const next = vendor === 'codex' ? await codexRefresh(blob, fetchImpl)
        : vendor === 'antigravity' ? await antigravityRefresh(blob, fetchImpl)
        : await grokRefresh(blob, fetchImpl)
      const merged: SubscriptionBlob = {
        ...next,
        refreshToken: next.refreshToken.length > 0 ? next.refreshToken : blob.refreshToken,
        accountId: next.accountId.length > 0 ? next.accountId : blob.accountId,
      }
      await this.saveBlob(vendor, merged)
      return merged
    })().finally(() => { this.refreshLocks.delete(vendor) })
    this.refreshLocks.set(vendor, refresh)
    return refresh
  }

  /** Generate one image through the logged-in account. b64 reply decoded host-side. */
  async generate(options: {
    vendor: SubscriptionVendor
    prompt: string
    size?: string
    quality?: string
    referenceImages?: ReadonlyArray<SubscriptionReferenceImage>
    editGif?: GifRequestFields
    signal?: AbortSignal
  }): Promise<Array<{ b64_json: string; revisedPrompt?: string; reportedQuality?: string }>> {
    const { vendor, prompt } = options
    const fetchImpl = this.fetchFor(vendor)
    const session = await this.ensureFresh(vendor, fetchImpl)
    const text = prompt.trim()
    if (text.length === 0) throw new Error('prompt must be a non-empty string')
    const references = options.referenceImages ?? []
    if (references.length > SUBSCRIPTION_MAX_REFERENCE_IMAGES) {
      throw new Error(`订阅生图最多支持 ${String(SUBSCRIPTION_MAX_REFERENCE_IMAGES)} 张参考图，当前 ${String(references.length)} 张`)
    }

    // Antigravity speaks the Gemini contents protocol, not OpenAI-style
    // generations; it gets its own wire call and skips the shared shape below.
    if (vendor === 'antigravity') {
      const projectContext = await this.ensureAntigravityProject(session, fetchImpl, options.signal)
      const aspectRatio = antigravityAspectRatioOf(options.size)
      const result = await antigravityGenerateImage({
        blob: session,
        fetchImpl,
        projectId: projectContext.projectId,
        projectContext,
        prompt: text,
        ...(aspectRatio !== undefined ? { aspectRatio } : {}),
        hd: options.quality === 'hd' || options.quality === 'high',
        ...(references.length > 0 ? { referenceImages: references } : {}),
        ...(options.signal !== undefined ? { signal: options.signal } : {}),
      })
      return [{ b64_json: result.b64 }]
    }

    let url: string
    let headers: Record<string, string>
    let body: Record<string, unknown>
    if (vendor === 'codex') {
      // Codex edits ride a sibling endpoint with the same identity headers;
      // reference images go as data-URL image_url entries (JSON, not multipart).
      url = references.length > 0 ? CODEX_IMAGE_EDIT_URL : CODEX_IMAGE_URL
      headers = codexIdentityHeaders(session)
      body = {
        prompt: codexPromptWithSize(text, options.size),
        model: CODEX_IMAGE_MODEL,
        ...(references.length > 0 ? { images: references.map(image => ({ image_url: toDataUrl(image) })) } : {}),
        ...(references.length > 0 && options.editGif?.output_format === 'gif' ? {
          output_format: 'gif',
          frame_count: options.editGif.frame_count,
          frame_duration_ms: options.editGif.frame_duration_ms,
        } : {}),
        ...(options.size !== undefined && options.size.length > 0 ? { size: options.size } : {}),
        ...(options.quality !== undefined && options.quality.length > 0 ? { quality: options.quality } : {}),
      }
    } else {
      // Grok edits ride the public /v1/images/edits JSON endpoint; reference
      // images go as typed image_url entries (JSON, not multipart).
      url = references.length > 0 ? GROK_IMAGE_EDIT_URL : GROK_IMAGE_URL
      headers = grokIdentityHeaders(session)
      // Grok thinks in aspect ratios, not sizes. W:H strings pass through;
      // legacy pixel sizes map to their exact supported ratio. Unsupported
      // sizes fail explicitly. Quality tier '1k'/'2k' goes to `resolution`;
      // low/medium/high stay on `quality` for backwards compatibility.
      const xaiParams = xaiToolParameters({
        ...(options.size === undefined ? {} : options.size === 'auto' || options.size.includes(':') ? { aspectRatio: options.size } : { size: options.size }),
        ...(options.quality === '1k' || options.quality === '2k' ? { imageSize: options.quality } : {}),
      })
      const level = options.quality === 'low' ? 'low' : (options.quality === 'medium' || options.quality === 'high') ? 'medium' : undefined
      body = {
        prompt: text,
        model: GROK_IMAGE_MODEL,
        response_format: 'b64_json',
        ...(references.length === 1 ? { image: { type: 'image_url', url: toDataUrl(references[0]!) } }
          : references.length > 1 ? { images: references.map(image => ({ type: 'image_url', url: toDataUrl(image) })) } : {}),
        ...xaiParams,
        ...(level !== undefined ? { quality: level } : {}),
      }
    }

    const response = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      ...(options.signal !== undefined ? { signal: options.signal } : {}),
    })
    const payload: unknown = await response.json().catch(() => ({}))
    if (!response.ok) {
      const detail = extractErrorMessage(payload)
      const safeDetail = detail === undefined ? undefined : redactSecrets(
        detail,
        session.accessToken,
        session.refreshToken,
        session.accountId,
        session.email,
      ).slice(0, 200)
      throw new Error(`${vendor} HTTP ${String(response.status)}${safeDetail !== undefined ? `: ${safeDetail}` : ''}`)
    }
    return parseImages(payload)
  }

  /**
   * Resolve (and cache per refresh token) the managed project id the
   * Antigravity generation envelope needs. Re-resolved when the account
   * signs out or a different account logs in.
   */
  private async ensureAntigravityProject(blob: SubscriptionBlob, fetchImpl: typeof fetch, signal?: AbortSignal): Promise<AntigravityProjectContext> {
    const cacheKey = blob.refreshToken.length > 0 ? blob.refreshToken : blob.accessToken.slice(0, 32)
    const cached = this.projectCache.get(cacheKey)
    if (cached !== undefined) return cached
    const context = await antigravityResolveProjectContext(blob, signal, fetchImpl)
    // A failed discovery must not freeze a made-up project until logout.
    if (context.source === 'account') this.projectCache.set(cacheKey, context)
    return context
  }
}

/** The private Codex backend can ignore size while following a canvas ratio in
 * the prompt (live checks: 16:9 -> 1672x941, 9:16 -> 941x1672). Keep size too;
 * this is best-effort composition guidance, not an exact-pixel guarantee. */
function codexPromptWithSize(prompt: string, size: string | undefined): string {
  const dimensions = /^(\d+)x(\d+)$/.exec(size ?? '')
  if (dimensions === null) return prompt
  const width = Number(dimensions[1])
  const height = Number(dimensions[2])
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0) return prompt
  let divisor = width
  let remainder = height
  while (remainder !== 0) {
    const next = divisor % remainder
    divisor = remainder
    remainder = next
  }
  const ratio = `${String(width / divisor)}:${String(height / divisor)}`
  const orientation = width > height ? '横向宽屏' : width < height ? '竖向' : '正方形'
  return `${prompt}\n\n输出图片的画布宽高比必须为${ratio}，${orientation}构图，完整画面铺满${orientation}画布。`
}

/** Map an OpenAI-style size onto the aspect ratio Antigravity accepts. */
function antigravityAspectRatioOf(size: string | undefined): string | undefined {
  const table: Record<string, string> = {
    '1024x1024': '1:1',
    '1024x1536': '2:3',
    '1536x1024': '3:2',
    '768x1398': '9:16',
    '1398x768': '16:9',
  }
  if (size === undefined) return undefined
  // `auto` means the model picks; omitting imageConfig.aspectRatio entirely
  // is the only way to express that, so no ratio is forwarded.
  if (size === 'auto') return undefined
  const mapped = table[size]
  if (mapped !== undefined) return mapped
  // Already a ratio like 16:9 passes through; anything else falls back to 1:1.
  return /^\d+:\d+$/.test(size) ? size : '1:1'
}

/** Encode one reference image as the data URL the edit endpoints accept. */
function toDataUrl(image: SubscriptionReferenceImage): string {
  return `data:${image.mediaType};base64,${Buffer.from(image.data).toString('base64')}`
}

/** Response parsing: Codex and Grok reply in the same `{data:[{b64_json}]}` shape. */
function parseImages(payload: unknown): Array<{ b64_json: string; revisedPrompt?: string; reportedQuality?: string }> {
  const body = typeof payload === 'object' && payload !== null ? payload as Record<string, unknown> : {}
  const rows = Array.isArray(body.data) ? body.data : []
  const images: Array<{ b64_json: string; revisedPrompt?: string; reportedQuality?: string }> = []
  const reportedQuality = typeof body.quality === 'string' && body.quality.length > 0 ? body.quality : undefined
  for (const row of rows) {
    if (typeof row !== 'object' || row === null) continue
    const b64 = (row as Record<string, unknown>).b64_json
    if (typeof b64 !== 'string' || b64.length === 0) continue
    const revised = (row as Record<string, unknown>).revised_prompt
    images.push({
      b64_json: b64,
      ...(typeof revised === 'string' && revised.length > 0 ? { revisedPrompt: revised } : {}),
      ...(reportedQuality !== undefined ? { reportedQuality } : {}),
    })
  }
  if (images.length === 0) throw new Error('response contains no images')
  return images
}

function extractErrorMessage(payload: unknown): string | undefined {
  if (typeof payload !== 'object' || payload === null) return undefined
  const error = (payload as Record<string, unknown>).error
  if (typeof error !== 'object' || error === null) return undefined
  const row = error as Record<string, unknown>
  if (typeof row.message === 'string') return row.message
  if (typeof row.code === 'string') return row.code
  return undefined
}

/** Forward parent unload to one login. Returns a remover for when that login settles. */
function linkAbort(parent: AbortSignal, child: AbortController): () => void {
  if (parent.aborted) {
    child.abort()
    return () => {}
  }
  const onAbort = () => { child.abort() }
  parent.addEventListener('abort', onAbort)
  return () => { parent.removeEventListener('abort', onAbort) }
}

function notLoggedInError(vendor: SubscriptionVendor): Error {
  const display = providerNameOf(vendor)
  return new Error(`${display} 未登录：请先在「图像生成」插件设置的订阅区完成登录`)
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch)
}
