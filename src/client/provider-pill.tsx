/**
 * Composer tool-row pill: switch the default image provider without leaving
 * the chat. Registered into the official 'conversation.input.right' slot; the
 * write path is the same `provider` settings field the settings card uses, so
 * the two views can never disagree.
 */
import { Fragment, useEffect, useRef, useState } from 'react'
import {
  CLOUD_IMAGE_PROVIDERS,
  DEFAULT_MODELS,
  IMAGE_PROVIDERS,
  SUBSCRIPTION_PROVIDERS,
  SUBSCRIPTION_STATUS_ROUTE,
  STUDIO_ROUTE,
  type StudioConfigResponse,
  type StudioProviderProfile,
  studioModelOptionsForMode,
  activeComfyUIWorkflow,
  cloudCredentialRef,
  currentSeedreamModel,
  resolveComfyUIWorkflows,
  isSubscriptionProvider,
  resolveOpenAICompatChannel,
  localizeChannelLabel,
  resolveOpenAICompatChannels,
  resolveOpenAICompatModels,
  type CloudImageProvider,
  type ComfyUIWorkflowEntry,
  type OpenAICompatChannel,
  type ImageProvider,
  type SubscriptionProvider,
} from '../shared.js'
import { type AppLanguage } from '../app-language.js'
import { usePluginLanguage } from './plugin-i18n.js'
import type { SettingsScope } from './index.js'
import type { LocaleService } from './gallery-view.js'
import { writeSetting } from './settings-write.js'

/** Settings fields the pill reads; a structural subset of the full settings shape. */
export interface PillSettings {
  provider?: ImageProvider
  googleModel?: string
  openaiModel?: string
  openaiCompatLabel?: string
  openaiCompatModel?: string
  openaiCompatModels?: readonly string[]
  openaiCompatChannels?: readonly OpenAICompatChannel[]
  openaiCompatActiveChannel?: string
  seedreamModel?: string
  dashscopeModel?: string
  xaiModel?: string
  zhipuModel?: string
  comfyuiWorkflows?: readonly ComfyUIWorkflowEntry[]
  comfyuiActiveWorkflow?: string
  comfyuiWorkflowJson?: string
  comfyuiWorkflowName?: string
  /** Opt-in toggle persisted by the settings card; the pill stays hidden until enabled. */
  showProviderPill?: boolean
}

/** Minimal credential face the pill needs; structurally satisfied by the settings card's remote. */
interface PillCredentials {
  describe(refs: string[]): Promise<{ ok: boolean; value?: Readonly<Record<string, { configured?: boolean }>> }>
}

/** Notifies the pill whenever any credential reference changes on the host. */
interface PillCredentialEvents { listen(callback: () => void): () => void }

/** Business face injected at registration time by the client entry. */
export interface ProviderPillFace {
  scope: SettingsScope<PillSettings>
  credentials: PillCredentials
  locale?: LocaleService | undefined
  credentialEvents?: PillCredentialEvents | undefined
}

const PILL_DICT = {
  zh: {
    pillLabel: '生图',
    menuTitle: '生图模型',
    keyConfigured: 'Key 已配置',
    keyMissing: '未配置 Key',
    noKeyNeeded: '无需 Key',
    noWorkflow: '未导入工作流',
    subNoKey: '订阅生图',
    subSignedIn: '已登录',
    subSignedOut: '未登录',
    subStatusUnknown: '状态未知',
    readOnly: '图像设置为只读，无法在此切换',
    switchFailed: '切换失败',
    writeRejected: '设置未保存，请重试',
    noneReady: '还没有可用的生图渠道。在插件设置里填好 Key 或登录订阅后，会显示在这里。',
    errorJoin: '：',
  },
  en: {
    pillLabel: 'Image',
    menuTitle: 'Image model',
    keyConfigured: 'Key configured',
    keyMissing: 'No key',
    noKeyNeeded: 'No key needed',
    noWorkflow: 'No workflow',
    subNoKey: 'Subscription',
    subSignedIn: 'Signed in',
    subSignedOut: 'Signed out',
    subStatusUnknown: 'Unknown',
    readOnly: 'Image settings are read-only; switch them in the config source',
    switchFailed: 'Switch failed',
    writeRejected: 'Setting was not saved. Please try again',
    noneReady: 'No image provider is ready yet. Add a key or sign in to a subscription in the plugin settings to see it here.',
    errorJoin: ': ',
  },
  ru: {
    pillLabel: 'Изображения',
    menuTitle: 'Модель генерации',
    keyConfigured: 'Ключ задан',
    keyMissing: 'Ключ не задан',
    noKeyNeeded: 'Ключ не нужен',
    noWorkflow: 'Нет импортированных воркфлоу',
    subNoKey: 'Подписка',
    subSignedIn: 'Выполнен вход',
    subSignedOut: 'Вход не выполнен',
    subStatusUnknown: 'Статус неизвестен',
    readOnly: 'Настройки изображений доступны только для чтения: измените их в источнике настроек',
    switchFailed: 'Не удалось переключить',
    writeRejected: 'Настройка не сохранена. Повторите попытку',
    noneReady: 'Здесь пока нет провайдеров, готовых к генерации. Укажите ключ или войдите в подписку в настройках плагина — они появятся в этом списке.',
    errorJoin: ': ',
  },
} as const

type PillDictKey = keyof typeof PILL_DICT.zh

/** Provider row names, per locale. Brand words stay untranslated; only the
 * qualifier ("订阅" / "Sub" / "Подписка") localizes, so the pill and the menu agree
 * with the settings card in every language. */
const PILL_PROVIDER_LABELS: Record<AppLanguage, Record<ImageProvider, string>> = {
  zh: {
    google: 'Gemini',
    openai: 'OpenAI',
    'openai-compat': 'OpenAI 兼容',
    seedream: 'Seedream',
    dashscope: 'DashScope',
    xai: 'Grok',
    zhipu: '智谱 GLM',
    comfyui: 'ComfyUI',
    'chatgpt-sub': 'ChatGPT 订阅',
    'grok-sub': 'Grok 订阅',
    'google-sub': 'Google 订阅',
  },
  en: {
    google: 'Gemini',
    openai: 'OpenAI',
    'openai-compat': 'OpenAI Compatible',
    seedream: 'Seedream',
    dashscope: 'DashScope',
    xai: 'Grok',
    zhipu: 'Zhipu GLM',
    comfyui: 'ComfyUI',
    'chatgpt-sub': 'ChatGPT Sub',
    'grok-sub': 'Grok Sub',
    'google-sub': 'Google Sub',
  },
  ru: {
    google: 'Gemini',
    openai: 'OpenAI',
    'openai-compat': 'OpenAI-совместимый',
    seedream: 'Seedream',
    dashscope: 'DashScope',
    xai: 'Grok',
    zhipu: 'Zhipu GLM',
    comfyui: 'ComfyUI',
    'chatgpt-sub': 'Подписка ChatGPT',
    'grok-sub': 'Подписка Grok',
    'google-sub': 'Подписка Google',
  },
}

type KeyDot = 'checking' | 'configured' | 'missing' | 'unknown'

/** Menu's design max-height, mirroring the CSS `max-height` rule. */
const MENU_MAX_HEIGHT = 320

/**
 * Where `position: fixed` offsets start next to the pill, in viewport
 * coordinates. The host composer wraps the tool row in a transformed box
 * (`will-change: transform`), which makes fixed descendants resolve against
 * that box instead of the viewport (#109): viewport coordinates then land the
 * menu a sidebar-width off whenever the left sidebar is open. Two zero-size
 * probes read the real origin, whichever CSS rule creates it.
 */
export function fixedOriginNear(host: Element): { left: number; top: number; bottom: number } {
  const probe = (css: string): DOMRect => {
    const element = document.createElement('div')
    element.style.cssText = `position:fixed;width:0;height:0;visibility:hidden;pointer-events:none;${css}`
    host.appendChild(element)
    const rect = element.getBoundingClientRect()
    element.remove()
    return rect
  }
  const topLeft = probe('left:0;top:0')
  return { left: topLeft.left, top: topLeft.top, bottom: probe('left:0;bottom:0').bottom }
}

/** Compute the fixed-position anchor from the pill button: open upward when
 * the chat pane leaves room above the composer, drop down otherwise. The
 * numbers are relative to the box fixed elements resolve against. */
function anchorOf(button: HTMLButtonElement | null): { left: number; bottom?: number; top?: number } | undefined {
  const rect = button?.getBoundingClientRect()
  const host = button?.parentElement
  if (rect === undefined || host === null || host === undefined) return undefined
  const origin = fixedOriginNear(host)
  const left = rect.left - origin.left
  if (rect.top >= MENU_MAX_HEIGHT + 12) {
    return { left, bottom: origin.bottom - rect.top + 6 }
  }
  return { left, top: rect.bottom + 6 - origin.top }
}

/** Whether the user opted into the composer pill; hidden (not merely inert) when off. */
export function pillVisible(value: PillSettings | undefined): boolean {
  return value?.showProviderPill === true
}

const PILL_MODEL_FIELDS: Partial<Record<ImageProvider, keyof PillSettings>> = {
  google: 'googleModel',
  openai: 'openaiModel',
  'openai-compat': 'openaiCompatModel',
  seedream: 'seedreamModel',
  dashscope: 'dashscopeModel',
  xai: 'xaiModel',
  zhipu: 'zhipuModel',
}

/** Model (or ComfyUI workflow) a provider row will use with the persisted settings. */
export function pillModelOf(provider: ImageProvider, value: PillSettings | undefined, channelId?: string): string {
  if (provider === 'comfyui') {
    const workflow = activeComfyUIWorkflow(value ?? {})
    return workflow === undefined ? '' : workflow.name
  }
  if ((SUBSCRIPTION_PROVIDERS as readonly string[]).includes(provider)) {
    return DEFAULT_MODELS[provider]
  }
  if (provider === 'openai-compat') {
    const channel = resolveOpenAICompatChannel(value ?? {}, channelId)
    return channel.model.trim().length > 0 ? channel.model.trim() : DEFAULT_MODELS[provider]
  }
  const field = PILL_MODEL_FIELDS[provider]
  const stored = field === undefined ? undefined : value?.[field]
  // A retired Seedream model runs on its replacement, which the row names.
  if (provider === 'seedream') return currentSeedreamModel(typeof stored === 'string' ? stored : undefined)
  return typeof stored === 'string' && stored.length > 0 ? stored : DEFAULT_MODELS[provider]
}

/**
 * Whether a provider row belongs in the switcher (#158). A row that cannot
 * generate yet (no key, signed out, no ComfyUI workflow) is hidden; the active
 * row always stays so the current choice is never invisible, and a row whose
 * state is still loading or unknown stays rather than flickering away.
 */
export function pillEntryVisible(state: 'ready' | 'missing' | 'unknown', active: boolean): boolean {
  return active || state !== 'missing'
}

/** Optional model choices exposed by a provider; single-model providers return an empty list. */
export function pillModelOptionsOf(provider: ImageProvider, value: PillSettings | undefined, channelId?: string, profile?: StudioProviderProfile): string[] {
  // ComfyUI lists its imported workflows the way a relay lists models (#115).
  if (provider === 'comfyui') return resolveComfyUIWorkflows(value ?? {}).map(workflow => workflow.name)
  if (provider === 'openai-compat') {
    const channel = resolveOpenAICompatChannel(value ?? {}, channelId)
    const discovered = profile?.configured ? studioModelOptionsForMode(profile, 'generate').map(option => option.value) : []
    return resolveOpenAICompatModels({ openaiCompatModel: pillModelOf(provider, value, channel.id), openaiCompatModels: [...(channel.models ?? []), ...discovered] })
  }
  if (PILL_MODEL_FIELDS[provider] === undefined || !profile?.configured) return []
  const models = resolveOpenAICompatModels({
    openaiCompatModel: pillModelOf(provider, value),
    openaiCompatModels: studioModelOptionsForMode(profile, 'generate').map(option => option.value),
  })
  return models.length > 1 ? models : []
}

function pillTargetKey(provider: CloudImageProvider, channelId?: string): string {
  return provider === 'openai-compat' ? `openai-compat:${channelId ?? 'default'}` : provider
}

/**
 * The settings writes that make a ComfyUI workflow the active one: the same
 * three fields the settings card saves for its active workflow (the name plus
 * the legacy single-workflow mirror), so the two views never disagree.
 * Undefined for a name that is not imported.
 */
export function comfyUIWorkflowWrites(value: PillSettings | undefined, name: string): Array<[keyof PillSettings, string]> | undefined {
  const workflow = resolveComfyUIWorkflows(value ?? {}).find(entry => entry.name === name)
  if (workflow === undefined) return undefined
  return [['comfyuiActiveWorkflow', workflow.name], ['comfyuiWorkflowJson', workflow.json], ['comfyuiWorkflowName', workflow.name]]
}

/** The pill button text: the channel label, or the provider with its active workflow for ComfyUI. */
export function pillButtonLabel(provider: ImageProvider, providerLabel: string, value: PillSettings | undefined, channelLabel?: string): string {
  if (channelLabel !== undefined) return channelLabel
  if (provider === 'comfyui') {
    const workflow = pillModelOf(provider, value)
    if (workflow.length > 0) return `${providerLabel} · ${workflow}`
  }
  return providerLabel
}

/** One fixed-position provider menu anchored to the pill button. */
export function ImageProviderPill(props: ProviderPillFace) {
  const [snapshot, setSnapshot] = useState(() => props.scope.getSnapshot())
  const lang = usePluginLanguage(props.locale)
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState<string | undefined>(undefined)
  const [pending, setPending] = useState<ImageProvider | undefined>(undefined)
  const [error, setError] = useState('')
  const [dots, setDots] = useState<Record<string, KeyDot>>({})
  const [keyTick, setKeyTick] = useState(0)
  const [profiles, setProfiles] = useState<StudioProviderProfile[]>([])
  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    let retry: ReturnType<typeof setTimeout> | undefined
    const refresh = async () => {
      try {
        const response = await fetch(STUDIO_ROUTE, { credentials: 'same-origin', signal: controller.signal })
        if (!response.ok) return
        const config = await response.json() as StudioConfigResponse
        if (controller.signal.aborted || !Array.isArray(config.providers)) return
        setProfiles(config.providers)
        if (config.modelDiscoveryPending) retry = setTimeout(() => { void refresh() }, 2000)
      } catch { /* Saved models remain selectable when discovery is unavailable. */ }
    }
    setProfiles([])
    void refresh()
    return () => { controller.abort(); clearTimeout(retry) }
  }, [open, keyTick, snapshot.value])
  // Subscription login state read from the host status route; the browser sees
  // only state words and the account email, never a token.
  const [subDots, setSubDots] = useState<Record<SubscriptionProvider, 'logged-in' | 'logged-out' | 'unknown'>>(
    () => ({ 'chatgpt-sub': 'unknown', 'grok-sub': 'unknown', 'google-sub': 'unknown' }),
  )
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const [menuStyle, setMenuStyle] = useState<{ left: number; bottom?: number; top?: number } | null>(null)

  useEffect(() => props.scope.subscribe(() => { setSnapshot(props.scope.getSnapshot()) }), [props.scope])
  useEffect(() => props.credentialEvents?.listen(() => { setKeyTick(tick => tick + 1) }), [props.credentialEvents])

  useEffect(() => {
    let active = true
    const targets = [
      ...CLOUD_IMAGE_PROVIDERS.filter(provider => provider !== 'openai-compat').map(provider => ({
        key: provider as string,
        ref: cloudCredentialRef(provider) as string,
      })),
      ...resolveOpenAICompatChannels(snapshot.value ?? {}).map(channel => ({
        key: pillTargetKey('openai-compat', channel.id),
        ref: channel.keyRef,
      })),
    ]
    void props.credentials.describe(targets.map(target => target.ref)).then(response => {
      if (!active) return
      const next: Record<string, KeyDot> = {}
      for (const target of targets) {
        const info = response.ok ? response.value?.[target.ref] : undefined
        next[target.key] = response.ok ? (info?.configured ? 'configured' : 'missing') : 'unknown'
      }
      setDots(next)
    }).catch(() => {
      if (!active) return
      setDots({})
    })
    return () => { active = false }
  }, [props.credentials, keyTick, snapshot.value])

  // Subscription login badges: probed when the menu opens and re-probed on
  // host credential events (a login/logout in the settings card flips the
  // dots here too). Same status route as the settings card; state words only.
  useEffect(() => {
    if (!open) return
    let active = true
    const probe = async (): Promise<void> => {
      try {
        const response = await fetch(SUBSCRIPTION_STATUS_ROUTE, { method: 'POST', cache: 'no-store' })
        if (!active || !response.ok) return
        const payload = await response.json() as { statuses?: Record<string, { state?: string }> }
        if (!active || payload.statuses === undefined) return
        const next = {} as Record<SubscriptionProvider, 'logged-in' | 'logged-out' | 'unknown'>
        for (const provider of SUBSCRIPTION_PROVIDERS) {
          const row = payload.statuses[provider]
          next[provider] = row?.state === 'logged-in' ? 'logged-in' : row?.state === 'logged-out' ? 'logged-out' : 'unknown'
        }
        setSubDots(next)
      } catch { /* dots stay unknown */ }
    }
    void probe()
    return () => { active = false }
  }, [open, keyTick])

  const t = (keyName: PillDictKey): string => PILL_DICT[lang][keyName]

  const current = snapshot.value?.provider ?? 'google'
  const currentChannel = current === 'openai-compat' ? resolveOpenAICompatChannel(snapshot.value ?? {}) : undefined
  const writable = snapshot.writable

  // Anchor the fixed-position menu next to the pill each time it opens, and
  // re-anchor on viewport changes: the menu follows the button instead of
  // snapping shut.
  useEffect(() => {
    if (!open) { setMenuStyle(null); return }
    const anchor = (): void => {
      const next = anchorOf(buttonRef.current)
      if (next !== undefined) setMenuStyle(next)
    }
    anchor()
    window.addEventListener('resize', anchor)
    return () => { window.removeEventListener('resize', anchor) }
  }, [open])

  // Close on outside press, Escape, and when the pill scrolls fully out of
  // view. Menu-internal scrolling never closes: the capture-phase scroll
  // listener below ignores events originating inside the menu itself.
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: Event): void => {
      const target = event.target
      if (target instanceof Node && buttonRef.current !== null && !buttonRef.current.contains(target)
        && !(target instanceof Element && target.closest('.dsh-ig-pill-menu') !== null)) {
        setOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent): void => { if (event.key === 'Escape') setOpen(false) }
    const onReflow = (event: Event): void => {
      // Scrolling inside the menu itself only scrolls; it never re-anchors
      // and never closes.
      if (event.target instanceof Element && event.target.closest('.dsh-ig-pill-menu') !== null) return
      // Page/pane scroll re-anchors the menu so it keeps following the
      // button; it closes only when the pill left the viewport entirely.
      const rect = buttonRef.current?.getBoundingClientRect()
      if (rect !== undefined && (rect.bottom < 0 || rect.top > window.innerHeight)) {
        setOpen(false)
        return
      }
      const next = anchorOf(buttonRef.current)
      if (next !== undefined) setMenuStyle(next)
    }
    document.addEventListener('mousedown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('resize', onReflow)
    window.addEventListener('scroll', onReflow, true)
    return () => {
      document.removeEventListener('mousedown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('resize', onReflow)
      window.removeEventListener('scroll', onReflow, true)
    }
  }, [open])

  // Opt-in guard, placed after the last hook: render nothing until the user
  // enables the pill in settings. Toggling later is a plain re-render.
  if (!pillVisible(snapshot.value)) return null

  const select = (provider: ImageProvider, model?: string, channelId?: string): void => {
    const currentModel = pillModelOf(provider, snapshot.value, channelId)
    const sameChannel = provider !== 'openai-compat' || currentChannel?.id === (channelId ?? 'default')
    if (pending !== undefined || (provider === current && sameChannel && (model === undefined || model === currentModel))) {
      setOpen(false)
      return
    }
    const modelField = model === undefined ? undefined : PILL_MODEL_FIELDS[provider]
    setError('')
    setPending(provider)
    void (async () => {
      if (model !== undefined && provider === 'comfyui') {
        const writes = comfyUIWorkflowWrites(snapshot.value, model)
        if (writes === undefined) throw new Error(t('writeRejected'))
        for (const [field, value] of writes) await writeSetting(props.scope, field, value, t('writeRejected'))
      } else if (model !== undefined && provider === 'openai-compat' && channelId !== undefined && channelId !== 'default') {
        const channels = (snapshot.value?.openaiCompatChannels ?? []).map(channel => channel.id === channelId ? { ...channel, model } : channel)
        await writeSetting(props.scope, 'openaiCompatChannels', channels, t('writeRejected'))
      } else if (model !== undefined && modelField !== undefined) {
        await writeSetting(props.scope, modelField, model, t('writeRejected'))
      }
      if (provider === 'openai-compat' && channelId !== undefined && currentChannel?.id !== channelId) {
        await writeSetting(props.scope, 'openaiCompatActiveChannel', channelId, t('writeRejected'))
      }
      if (provider !== current) await writeSetting(props.scope, 'provider', provider, t('writeRejected'))
    })()
      .then(() => { setOpen(false) })
      .catch(cause => { setError(cause instanceof Error ? cause.message : String(cause)) })
      .finally(() => { setPending(undefined) })
  }

  /** Plan A dots: ComfyUI is always fixed blue (theme-independent); each
   * subscription reflects its login state (green in, gray out); cloud rows
   * reflect their API-key state as before. */
  const dotClassOf = (provider: ImageProvider, channelId?: string): string => {
    if (provider === 'comfyui') return 'dsh-ig-pill-dot-neutral'
    if (isSubscriptionProvider(provider)) {
      const state = subDots[provider]
      return state === 'logged-in' ? 'dsh-ig-pill-dot-ok' : 'dsh-ig-pill-dot-missing'
    }
    const dot = dots[pillTargetKey(provider, channelId)]
    return dot === 'configured' ? 'dsh-ig-pill-dot-ok' : dot === 'missing' ? 'dsh-ig-pill-dot-missing' : 'dsh-ig-pill-dot-neutral'
  }

  const subtitleOf = (provider: ImageProvider, includeModel = true, channelId?: string): string => {
    if (provider === 'comfyui') {
      // With workflows the submenu lists them; the subtitle names the empty state only.
      const workflow = pillModelOf(provider, snapshot.value)
      if (workflow.length === 0) return `${t('noKeyNeeded')} · ${t('noWorkflow')}`
      return includeModel ? `${t('noKeyNeeded')} · ${workflow}` : t('noKeyNeeded')
    }
    if (isSubscriptionProvider(provider)) {
      const state = subDots[provider]
      const stateText = state === 'logged-in' ? t('subSignedIn') : state === 'logged-out' ? t('subSignedOut') : t('subStatusUnknown')
      return `${t('subNoKey')} · ${stateText} · ${pillModelOf(provider, snapshot.value)}`
    }
    const dot = dots[pillTargetKey(provider, channelId)]
    const model = pillModelOf(provider, snapshot.value, channelId)
    const modelSuffix = includeModel ? ` · ${model}` : ''
    if (dot === 'configured') return `${t('keyConfigured')}${modelSuffix}`
    if (dot === 'missing') return `${t('keyMissing')}${modelSuffix}`
    return includeModel ? model : ''
  }

  const readiness = (provider: ImageProvider, channelId?: string): 'ready' | 'missing' | 'unknown' => {
    if (provider === 'comfyui') return resolveComfyUIWorkflows(snapshot.value ?? {}).length > 0 ? 'ready' : 'missing'
    if (isSubscriptionProvider(provider)) {
      const state = subDots[provider]
      return state === 'logged-in' ? 'ready' : state === 'logged-out' ? 'missing' : 'unknown'
    }
    const dot = dots[pillTargetKey(provider, channelId)]
    return dot === 'configured' ? 'ready' : dot === 'missing' ? 'missing' : 'unknown'
  }
  const isActive = (provider: ImageProvider, channelId?: string): boolean =>
    provider === current && (provider !== 'openai-compat' || currentChannel?.id === channelId)
  const menuEntries = IMAGE_PROVIDERS.flatMap<{ provider: ImageProvider; channel?: OpenAICompatChannel }>(provider =>
    provider === 'openai-compat'
      ? resolveOpenAICompatChannels(snapshot.value ?? {}).map(channel => ({ provider, channel }))
      : [{ provider }],
  )
    .filter(entry => pillEntryVisible(readiness(entry.provider, entry.channel?.id), isActive(entry.provider, entry.channel?.id)))
    .sort((a, b) => Number(readiness(b.provider, b.channel?.id) === 'ready') - Number(readiness(a.provider, a.channel?.id) === 'ready'))
  const anyReady = menuEntries.some(entry => readiness(entry.provider, entry.channel?.id) === 'ready')

  return (
    <div className="dsh-ig-pill-root">
      <button
        type="button"
        ref={buttonRef}
        className={`dsh-ig-pill-button${open ? ' dsh-ig-pill-button-open' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        title={writable ? t('menuTitle') : t('readOnly')}
        disabled={!writable}
        onClick={() => { setOpen(value => !value) }}
      >
        <svg className="dsh-ig-pill-icon" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="1.5" y="2.5" width="13" height="11" rx="2" /><circle cx="5.5" cy="6.5" r="1.3" /><path d="M14.5 10.5l-3.2-3.2-6.3 6.2" />
        </svg>
        <span className="dsh-ig-pill-provider">{pillButtonLabel(current, PILL_PROVIDER_LABELS[lang][current], snapshot.value, currentChannel === undefined ? undefined : localizeChannelLabel(currentChannel.label, lang))}</span>
        <span className={`dsh-ig-pill-caret${open ? ' dsh-ig-pill-caret-open' : ''}`} aria-hidden="true">
          <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 10l4-4 4 4" /></svg>
        </span>
      </button>
      {open && menuStyle !== null ? (
        <div className="dsh-ig-pill-menu" role="menu" aria-label={t('menuTitle')} style={menuStyle}>
          <div className="dsh-ig-pill-menu-title">{t('menuTitle')}</div>
          {menuEntries.map(({ provider, channel }) => {
            const channelId = channel?.id
            const profile = profiles.find(item => item.provider === provider && item.channel === channelId)
            const modelOptions = pillModelOptionsOf(provider, snapshot.value, channelId, profile)
            const active = provider === current && (provider !== 'openai-compat' || currentChannel?.id === channelId)
            const key = channelId === undefined ? provider : pillTargetKey('openai-compat', channelId)
            const showModels = expanded === undefined ? active : expanded === key
            const currentModel = active ? pillModelOf(provider, snapshot.value, channelId) : ''
            // ComfyUI without an imported workflow cannot generate: show the empty state, not a switch.
            const unavailable = provider === 'comfyui' && modelOptions.length === 0 && !active
            return (
              <Fragment key={key}>
                <div className="dsh-ig-pill-option-row">
                <button
                  type="button"
                  role={modelOptions.length > 0 ? 'menuitem' : 'menuitemradio'}
                  aria-checked={modelOptions.length > 0 ? undefined : active}
                  className={`dsh-ig-pill-option${active ? ' dsh-ig-pill-option-active' : ''}`}
                  disabled={pending !== undefined || unavailable}
                  onClick={() => { select(provider, undefined, channelId) }}
                >
                  <span className={`dsh-ig-pill-dot ${dotClassOf(provider, channelId)}`} aria-hidden="true" />
                  <span className="dsh-ig-pill-option-text">
                    <span className="dsh-ig-pill-option-name">{channel === undefined ? PILL_PROVIDER_LABELS[lang][provider] : localizeChannelLabel(channel.label, lang)}</span>
                    <span className="dsh-ig-pill-option-sub">{subtitleOf(provider, modelOptions.length === 0, channelId)}</span>
                  </span>
                  {active && modelOptions.length === 0 ? <span className="dsh-ig-pill-check" aria-hidden="true">
                    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 8.5l3.5 3.5 7-8" /></svg>
                  </span> : null}
                </button>
                {modelOptions.length > 0 && <button type="button" className="dsh-ig-pill-expand" role="menuitem" aria-expanded={showModels}
                  aria-label={`${channel?.label ?? PILL_PROVIDER_LABELS[lang][provider]} · ${t('menuTitle')}`}
                  onClick={() => setExpanded(showModels ? '' : key)}>{showModels ? '▴' : '▾'}</button>}
                </div>
                {showModels && modelOptions.map(model => {
                  const selected = active && model === currentModel
                  return (
                    <button
                      type="button"
                      key={model}
                      role="menuitemradio"
                      aria-checked={selected}
                      className={`dsh-ig-pill-option dsh-ig-pill-model-option${selected ? ' dsh-ig-pill-option-active' : ''}`}
                      disabled={pending !== undefined}
                      onClick={() => { select(provider, model, channelId) }}
                    >
                      <span className="dsh-ig-pill-model-name">{model}</span>
                      {selected ? <span className="dsh-ig-pill-check" aria-hidden="true">
                        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 8.5l3.5 3.5 7-8" /></svg>
                      </span> : null}
                    </button>
                  )
                })}
              </Fragment>
            )
          })}
          {!anyReady ? <div className="dsh-ig-pill-option-sub dsh-ig-pill-empty">{t('noneReady')}</div> : null}
          {error.length > 0 ? <div className="dsh-ig-pill-error" role="alert">{t('switchFailed')}{t('errorJoin')}{error}</div> : null}
        </div>
      ) : null}
    </div>
  )
}

/** Styles for the pill and its fixed-position menu; injected by the client entry. */
export const PROVIDER_PILL_STYLE = `
.dsh-ig-pill-root{position:relative;display:inline-flex;align-items:center;height:28px}
.dsh-ig-pill-button{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 9px 0 8px;border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:14px;background:var(--dsw-alias-bg-layer-3,#fff);color:var(--dsw-alias-label-secondary,#4b5563);font:inherit;font-size:13px;line-height:20px;cursor:pointer;transition:border-color .15s,background .15s,color .15s;-webkit-user-select:none;user-select:none}
.dsh-ig-pill-button:hover:not(:disabled){border-color:var(--dsw-alias-label-dimmed,#9ca3af);color:var(--dsw-alias-label-primary,#111827)}
.dsh-ig-pill-button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4c78ff);outline-offset:1px}
.dsh-ig-pill-button:disabled{opacity:.5;cursor:not-allowed}
.dsh-ig-pill-button-open{border-color:var(--dsw-alias-brand-primary,#4c78ff);color:var(--dsw-alias-label-primary,#111827)}
.dsh-ig-pill-icon{flex:none;color:var(--dsw-alias-brand-primary,#4c78ff)}
.dsh-ig-pill-provider{max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-ig-pill-caret{display:inline-flex;flex:none;transition:transform .15s}
.dsh-ig-pill-caret-open{transform:rotate(180deg)}
@container (max-width:700px){
  .dsh-ig-pill-caret{display:none}
  .dsh-ig-pill-button{padding:0 7px 0 6px}
}
.dsh-ig-pill-menu{position:fixed;z-index:1000;min-width:264px;max-width:min(320px,calc(100vw - 24px));padding:6px;border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:12px;background:var(--dsw-alias-bg-layer-3,#fff);box-shadow:0 12px 32px rgba(0,0,0,.16),0 2px 8px rgba(0,0,0,.08);max-height:min(320px,calc(100vh - 48px));overflow-y:auto}
.dsh-ig-pill-menu-title{padding:6px 8px 4px;font-size:11px;font-weight:600;color:var(--dsw-alias-label-tertiary,#6b7280)}
.dsh-ig-pill-option{display:flex;width:100%;align-items:center;gap:9px;padding:7px 8px;border:0;border-radius:8px;background:none;font:inherit;color:inherit;text-align:left;cursor:pointer}
.dsh-ig-pill-option:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2,#f3f4f6)}
.dsh-ig-pill-option:disabled{opacity:.6;cursor:default}
.dsh-ig-pill-option:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4c78ff);outline-offset:-2px}
.dsh-ig-pill-option-active{background:var(--dsw-alias-brand-primary-soft,rgba(76,120,255,.10))}
.dsh-ig-pill-dot{flex:none;width:7px;height:7px;border-radius:50%}
.dsh-ig-pill-dot-ok{background:#22c55e}
.dsh-ig-pill-dot-missing{background:#9ca3af}
.dsh-ig-pill-dot-neutral{background:#4c78ff}
.dsh-ig-pill-option-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.dsh-ig-pill-option-name{font-size:12.5px;font-weight:500;color:var(--dsw-alias-label-primary,#111827);line-height:1.2}
.dsh-ig-pill-option-sub{font-size:11px;color:var(--dsw-alias-label-tertiary,#6b7280);line-height:1.2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-ig-pill-empty{display:block;white-space:normal;padding:6px 10px 8px;line-height:1.4}
.dsh-ig-pill-option-row{display:flex;align-items:stretch}
.dsh-ig-pill-option-row>.dsh-ig-pill-option{flex:1;min-width:0}
.dsh-ig-pill-expand{flex:none;width:32px;border:0;border-radius:8px;background:transparent;color:inherit;cursor:pointer}
.dsh-ig-pill-expand:hover{background:var(--dsw-alias-bg-layer-2,#f3f4f6)}
.dsh-ig-pill-model-option{padding-left:24px}
.dsh-ig-pill-model-name{flex:1;min-width:0;font-size:12px;color:var(--dsw-alias-label-secondary,#4b5563);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-ig-pill-check{flex:none;color:var(--dsw-alias-brand-primary,#4c78ff)}
.dsh-ig-pill-error{margin-top:4px;padding:6px 8px;border-radius:8px;background:rgba(239,68,68,.08);color:#ef4444;font-size:11.5px;line-height:1.4;word-break:break-all}
`
