/**
 * Composer shortcut for independent image and video defaults. An image channel
 * and its video source can share a key while keeping separate selections.
 */
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react'
import { lookupLocaleText, uiLanguage, type LocaleDictionary, type UiLanguage } from './locale-language.js'
import { Check, ChevronDown, Image as ImageIcon, Settings2, Video } from 'lucide-react'
import {
  CLOUD_IMAGE_PROVIDERS,
  DEFAULT_MODELS,
  IMAGE_PROVIDERS,
  SUBSCRIPTION_PROVIDERS,
  SUBSCRIPTION_STATUS_ROUTE,
  STUDIO_ROUTE,
  VIDEO_STUDIO_ROUTE,
  type VideoStudioState,
  type StudioConfigResponse,
  type StudioProviderProfile,
  studioModelOptionsForMode,
  activeComfyUIWorkflow,
  cloudCredentialRef,
  isOfficialImageProvider,
  resolveComfyUIWorkflows,
  resolveCompatModelSelection,
  resolveOfficialModelSelection,
  isSubscriptionProvider,
  resolveOpenAICompatChannel,
  localizeChannelLabel,
  resolveOpenAICompatChannels,
  resolveOpenAICompatModels,
  type CloudImageProvider,
  type ComfyUIWorkflowEntry,
  type OfficialImageProvider,
  type OpenAICompatChannel,
  type ImageProvider,
  type SubscriptionProvider,
} from '../shared.js'
import type { SettingsScope } from './index.js'
import type { LocaleService } from './gallery-view.js'
import { writeSetting } from './settings-write.js'
import type { VideoChannelSettings } from '../video-config.js'
import { StudioShortcutButton, type SidebarRightFace } from './studio-shortcut.js'

/** Settings fields the pill reads; a structural subset of the full settings shape. */
export interface PillSettings {
  provider?: ImageProvider
  videoSource?: string
  videoChannels?: Record<string, Partial<VideoChannelSettings>>
  googleModel?: string
  openaiModel?: string
  openaiCompatLabel?: string
  openaiCompatModel?: string
  openaiCompatModels?: readonly string[]
  openaiCompatExcludedModels?: readonly string[]
  openaiCompatChannels?: readonly OpenAICompatChannel[]
  openaiCompatActiveChannel?: string
  seedreamModel?: string
  dashscopeModel?: string
  qwenTokenPlanModel?: string
  xaiModel?: string
  zhipuModel?: string
  imageModels?: Partial<Record<OfficialImageProvider, readonly string[]>>
  imageModelsExcluded?: Partial<Record<OfficialImageProvider, readonly string[]>>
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

/** Reactive reader for DSH's optional `sidebarRight` controller. */
export interface SidebarRightStore {
  getSnapshot(): SidebarRightFace | undefined
  subscribe(listener: () => void): () => void
}

/** Business face injected at registration time by the client entry. */
export interface ProviderPillFace {
  scope: SettingsScope<PillSettings>
  credentials: PillCredentials
  locale?: LocaleService | undefined
  credentialEvents?: PillCredentialEvents | undefined
  /** Runtime session id supplied by DSH's `conversation.input.right` slot. */
  sessionId?: string | undefined
  /** Reactive right-sidebar controller for the integrated Visual Studio toggle. */
  sidebarRightStore?: SidebarRightStore | undefined
  /** Studio tab identity forwarded to the integrated Visual Studio toggle. */
  studioTab?: { id: string; kind: string } | undefined
  /** Jump directly to this plugin's settings page in DSH's Plugins manager. */
  onOpenSettings?: (() => void) | undefined
}

const PILL_BASE = {
  zh: {
    pillLabel: '生图',
    menuTitle: '默认生成模型',
    image: '图片',
    video: '视频',
    videoEmpty: '请先在插件设置中填写视频模型和渠道凭据。',
    videoLoad: '正在读取视频渠道…',
    videoError: '无法读取视频渠道，请重新打开菜单。',
    videoMissing: '原视频渠道已移除，请重新选择。',
    videoDisabled: '默认视频渠道已停用，请在插件设置中重新启用工作流或选择其他渠道。',
    videoIncomplete: '默认视频渠道配置不完整，请检查地址和模型或工作流。',
    videoKeyMissing: '默认视频渠道缺少 Key，请在插件设置中补充或选择其他渠道。',
    videoUnavailable: '渠道未配置完整',
    selectVideo: '选择视频',
    keyConfigured: 'Key 已配置',
    keyMissing: '未配置 Key',
    noKeyNeeded: '无需 Key',
    noWorkflow: '未导入工作流',
    subNoKey: '订阅生图',
    subSignedIn: '已登录',
    subSignedOut: '未登录',
    subStatusUnknown: '状态未知',
    readOnly: '设置为只读，无法在此切换',
    switchFailed: '切换失败',
    writeRejected: '设置未保存，请重试',
    noneReady: '还没有可用的生图渠道。在插件设置里填好 Key 或登录订阅后，会显示在这里。',
    manageChannels: '管理渠道',
  },
  en: {
    pillLabel: 'Image',
    menuTitle: 'Default generation models',
    image: 'Image',
    video: 'Video',
    videoEmpty: 'Set up a video model and credentials in plugin settings.',
    videoLoad: 'Loading video channels…',
    videoError: 'Could not load video channels. Reopen the menu to retry.',
    videoMissing: 'The previous video channel was removed. Choose another.',
    videoDisabled: 'The default video channel is disabled. Enable its workflow in plugin settings or choose another.',
    videoIncomplete: 'Check the endpoint and model or workflow in plugin settings.',
    videoKeyMissing: 'Add a key for the default video channel in plugin settings or choose another.',
    videoUnavailable: 'Setup incomplete',
    selectVideo: 'Choose video',
    keyConfigured: 'Key configured',
    keyMissing: 'No key',
    noKeyNeeded: 'No key needed',
    noWorkflow: 'No workflow',
    subNoKey: 'Subscription',
    subSignedIn: 'Signed in',
    subSignedOut: 'Signed out',
    subStatusUnknown: 'Unknown',
    readOnly: 'Settings are read-only',
    switchFailed: 'Switch failed',
    writeRejected: 'Setting was not saved. Please try again',
    noneReady: 'No image provider is ready yet. Add a key or sign in to a subscription in the plugin settings to see it here.',
    manageChannels: 'Manage',
  },
} as const

type PillDictKey = keyof typeof PILL_BASE.zh

const PILL_DICT: LocaleDictionary<PillDictKey> = {
  ...PILL_BASE,
  fr: {
    pillLabel: 'Image',
    menuTitle: 'Modèles par défaut',
    image: 'Image',
    video: 'Vidéo',
    videoEmpty: 'Configurez un modèle vidéo et des identifiants dans les paramètres.',
    videoLoad: 'Chargement des canaux vidéo…',
    videoError: 'Impossible de charger les canaux vidéo. Rouvrez le menu pour réessayer.',
    videoMissing: "L'ancien canal vidéo a été supprimé. Choisissez-en un autre.",
    videoDisabled: 'Le canal vidéo par défaut est désactivé. Activez son workflow ou choisissez-en un autre.',
    videoIncomplete: "Vérifiez l'URL et le modèle ou workflow dans les paramètres.",
    videoKeyMissing: 'Ajoutez une clé pour le canal vidéo par défaut ou choisissez-en un autre.',
    videoUnavailable: 'Configuration incomplète',
    selectVideo: 'Choisir vidéo',
    keyConfigured: 'Clé configurée',
    keyMissing: 'Aucune clé',
    noKeyNeeded: 'Sans clé',
    noWorkflow: 'Aucun workflow',
    subNoKey: 'Abonnement',
    subSignedIn: 'Connecté',
    subSignedOut: 'Déconnecté',
    subStatusUnknown: 'Inconnu',
    readOnly: 'Paramètres en lecture seule',
    switchFailed: 'Changement échoué',
    writeRejected: 'Paramètre non enregistré. Réessayez.',
    noneReady: 'Aucun fournisseur d’image prêt. Ajoutez une clé ou connectez un abonnement.',
    manageChannels: 'Gérer',
  },
  ru: {
    pillLabel: 'Фото',
    menuTitle: 'Модели по умолчанию',
    image: 'Изображение',
    video: 'Видео',
    videoEmpty: 'Укажите модель видео и ключ в настройках плагина.',
    videoLoad: 'Загрузка видеоканалов…',
    videoError: 'Не удалось загрузить видеоканалы. Откройте меню ещё раз.',
    videoMissing: 'Прежний видеоканал удалён. Выберите другой.',
    videoDisabled: 'Видеоканал по умолчанию отключён. Включите его или выберите другой.',
    videoIncomplete: 'Проверьте адрес и модель или воркфлоу в настройках.',
    videoKeyMissing: 'Добавьте ключ для видеоканала по умолчанию или выберите другой.',
    videoUnavailable: 'Не настроено',
    selectVideo: 'Выбрать видео',
    keyConfigured: 'Ключ настроен',
    keyMissing: 'Нет ключа',
    noKeyNeeded: 'Ключ не нужен',
    noWorkflow: 'Нет воркфлоу',
    subNoKey: 'Подписка',
    subSignedIn: 'Вход выполнен',
    subSignedOut: 'Не выполнен',
    subStatusUnknown: 'Неизвестно',
    readOnly: 'Настройки только для чтения',
    switchFailed: 'Не удалось переключить',
    writeRejected: 'Настройка не сохранена. Повторите попытку.',
    noneReady: 'Нет готовых провайдеров. Добавьте ключ или войдите в подписку в настройках.',
    manageChannels: 'Каналы',
  },
}

/** Provider row names, per locale. Brand words stay untranslated; only the
 * qualifier ("订阅" / "Sub") localizes, so the pill and the menu agree with the
 * settings card in both languages. */
const PILL_PROVIDER_LABELS: Record<UiLanguage, Record<ImageProvider, string>> = {
  zh: {
    google: 'Gemini',
    openai: 'OpenAI',
    'openai-compat': 'OpenAI 兼容',
    seedream: 'Seedream',
    dashscope: 'DashScope',
    'qwen-token-plan': 'Qwen Token Plan',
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
    'qwen-token-plan': 'Qwen Token Plan',
    xai: 'Grok',
    zhipu: 'Zhipu GLM',
    comfyui: 'ComfyUI',
    'chatgpt-sub': 'ChatGPT Sub',
    'grok-sub': 'Grok Sub',
    'google-sub': 'Google Sub',
  },
  fr: {
    google: 'Gemini',
    openai: 'OpenAI',
    'openai-compat': 'Compatible OpenAI',
    seedream: 'Seedream',
    dashscope: 'DashScope',
    'qwen-token-plan': 'Qwen Token Plan',
    xai: 'Grok',
    zhipu: 'Zhipu GLM',
    comfyui: 'ComfyUI',
    'chatgpt-sub': 'Abo ChatGPT',
    'grok-sub': 'Abo Grok',
    'google-sub': 'Abo Google',
  },
  ru: {
    google: 'Gemini',
    openai: 'OpenAI',
    'openai-compat': 'OpenAI-совместимый',
    seedream: 'Seedream',
    dashscope: 'DashScope',
    'qwen-token-plan': 'Qwen Token Plan',
    xai: 'Grok',
    zhipu: 'Zhipu GLM',
    comfyui: 'ComfyUI',
    'chatgpt-sub': 'Подписка ChatGPT',
    'grok-sub': 'Подписка Grok',
    'google-sub': 'Подписка Google',
  },
}

type KeyDot = 'checking' | 'configured' | 'missing' | 'unknown'

/** Menu's design max-height, mirroring the CSS `max-height` rule. */
const MENU_MAX_HEIGHT = 336
const MENU_WIDTH = 296
const STUDIO_CURVE = [0.22, 0.8, 0.18, 1] as const
const POPOVER_SPRING = { type: 'spring', stiffness: 420, damping: 34, mass: 0.8 } as const
const TAB_GLIDE = { type: 'spring', stiffness: 410, damping: 34, mass: 0.85 } as const

/**
 * Where `position: fixed` offsets start next to the pill, in viewport
 * coordinates. The host composer wraps the tool row in a transformed box
 * (`will-change: transform`), which makes fixed descendants resolve against
 * that box instead of the viewport (#109): viewport coordinates then land the
 * menu a sidebar-width off whenever the left sidebar is open. Zero-size
 * probes read the real origin, whichever CSS rule creates it.
 */
export function fixedOriginNear(host: Element): { left: number; right: number; top: number; bottom: number } {
  const probe = (css: string): DOMRect => {
    const element = document.createElement('div')
    element.style.cssText = `position:fixed;width:0;height:0;visibility:hidden;pointer-events:none;${css}`
    host.appendChild(element)
    const rect = element.getBoundingClientRect()
    element.remove()
    return rect
  }
  const topLeft = probe('left:0;top:0')
  const bottomRight = probe('right:0;bottom:0')
  return { left: topLeft.left, right: bottomRight.right, top: topLeft.top, bottom: bottomRight.bottom }
}

interface MenuAnchor {
  left: number
  bottom?: number
  top?: number
  opensDown: boolean
  maxHeight: number
}

interface TipAnchor {
  right: number
  bottom?: number
  top?: number
}

/**
 * Compute the fixed-position popover anchor right-aligned to the Dock, choosing
 * whichever vertical side has more room and capping height to the available space.
 */
function anchorOf(dock: HTMLElement | null): MenuAnchor | undefined {
  const rect = dock?.getBoundingClientRect()
  const host = dock?.parentElement
  if (rect === undefined || host === null || host === undefined) return undefined
  const origin = fixedOriginNear(host)
  const width = Math.min(MENU_WIDTH, Math.max(220, window.innerWidth - 24))
  const left = Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12)) - origin.left
  const spaceAbove = Math.max(0, rect.top - 16)
  const spaceBelow = Math.max(0, window.innerHeight - rect.bottom - 16)
  const opensDown = spaceAbove < MENU_MAX_HEIGHT && spaceBelow > spaceAbove
  const available = opensDown ? spaceBelow : spaceAbove
  const maxHeight = available > 0 ? Math.min(MENU_MAX_HEIGHT, available) : MENU_MAX_HEIGHT
  if (!opensDown) {
    return { left, bottom: origin.bottom - rect.top + 8, opensDown: false, maxHeight }
  }
  return { left, top: rect.bottom + 8 - origin.top, opensDown: true, maxHeight }
}

/** Compute the fixed-position anchor for the zero-layout-shift hover preview pill. */
function hoverTipAnchorOf(dock: HTMLElement | null): TipAnchor | undefined {
  const rect = dock?.getBoundingClientRect()
  const host = dock?.parentElement
  if (rect === undefined || host === null || host === undefined) return undefined
  const origin = fixedOriginNear(host)
  const right = Math.max(12, origin.right - rect.right)
  if (rect.top >= 48) {
    return { right, bottom: origin.bottom - rect.top + 8 }
  }
  return { right, top: rect.bottom + 8 - origin.top }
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
  'qwen-token-plan': 'qwenTokenPlanModel',
  xai: 'xaiModel',
  zhipu: 'zhipuModel',
}

/** Model (or ComfyUI workflow) a provider row will use with the persisted settings. */
export function pillModelOf(provider: ImageProvider, value: PillSettings | undefined, channelId?: string): string {
  if (provider === 'comfyui') {
    const workflow = activeComfyUIWorkflow(value ?? {})
    return workflow === undefined ? '' : workflow.name
  }
  if (isSubscriptionProvider(provider)) {
    return DEFAULT_MODELS[provider]
  }
  if (provider === 'openai-compat') {
    const channel = resolveOpenAICompatChannel(value ?? {}, channelId)
    return resolveCompatModelSelection(channel.model, channel.models, channel.excludedModels).model
  }
  if (isOfficialImageProvider(provider)) return resolveOfficialModelSelection(value ?? {}, provider).model
  return ''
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
    const selection = resolveCompatModelSelection(channel.model, channel.models, channel.excludedModels)
    const discovered = profile?.configured ? studioModelOptionsForMode(profile, 'generate').map(option => option.value) : []
    return resolveOpenAICompatModels({ openaiCompatModel: selection.model, openaiCompatModels: [...selection.models, ...discovered] })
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

const EMPTY_SIDEBAR_STORE: SidebarRightStore = {
  getSnapshot: () => undefined,
  subscribe: () => () => {},
}

/** Unified Option A composer Dock: compact image/video micro-capsule + optional Visual Studio split toggle. */
export function ImageProviderPill(props: ProviderPillFace) {
  const [snapshot, setSnapshot] = useState(() => props.scope.getSnapshot())
  const [lang, setLang] = useState<UiLanguage>(() => uiLanguage(props.locale?.getSnapshot?.()?.active))
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<'image' | 'video'>('image')
  const [video, setVideo] = useState<Pick<VideoStudioState, 'channels' | 'defaultSource'> | null>()
  const [expanded, setExpanded] = useState<string | undefined>(undefined)
  const [pending, setPending] = useState<ImageProvider | 'video' | undefined>(undefined)
  const [error, setError] = useState('')
  const [dots, setDots] = useState<Record<string, KeyDot>>({})
  const [keyTick, setKeyTick] = useState(0)
  const [profiles, setProfiles] = useState<StudioProviderProfile[]>([])
  const [hovering, setHovering] = useState(false)
  const [tipAnchor, setTipAnchor] = useState<TipAnchor | null>(null)
  const tabGroupId = useId()
  const reduce = useReducedMotion()
  const sidebarStore = props.sidebarRightStore ?? EMPTY_SIDEBAR_STORE
  const sidebarRight = useSyncExternalStore(sidebarStore.subscribe, sidebarStore.getSnapshot, sidebarStore.getSnapshot)

  useEffect(() => {
    if (!pillVisible(snapshot.value)) return
    const controller = new AbortController()
    void (async () => {
      try {
        const response = await fetch(VIDEO_STUDIO_ROUTE + '?channels', { credentials: 'same-origin', signal: controller.signal })
        const data = response.ok ? await response.json() as VideoStudioState : null
        if (!controller.signal.aborted) setVideo(data && Array.isArray(data.channels) ? data : null)
      } catch { if (!controller.signal.aborted) setVideo(null) }
    })()
    return () => controller.abort()
  }, [snapshot.value, keyTick, open])
  useEffect(() => {
    if (!open || tab !== 'image') return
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
  }, [open, keyTick, snapshot.value, tab])
  // Subscription login state read from the host status route; the browser sees
  // only state words and the account email, never a token.
  const [subDots, setSubDots] = useState<Record<SubscriptionProvider, 'logged-in' | 'logged-out' | 'unknown'>>(
    () => ({ 'chatgpt-sub': 'unknown', 'grok-sub': 'unknown', 'google-sub': 'unknown' }),
  )
  const dockRef = useRef<HTMLDivElement | null>(null)
  const [menuStyle, setMenuStyle] = useState<MenuAnchor | null>(null)

  useEffect(() => props.scope.subscribe(() => { setSnapshot(props.scope.getSnapshot()) }), [props.scope])
  useEffect(() => props.locale?.subscribe?.(() => {
    setLang(uiLanguage(props.locale?.getSnapshot?.()?.active))
  }), [props.locale])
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
    if (!open || tab !== 'image') return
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
  }, [open, keyTick, tab])

  const t = (keyName: PillDictKey): string => lookupLocaleText(PILL_DICT, lang, keyName)

  const current = snapshot.value?.provider ?? 'google'
  const currentChannel = current === 'openai-compat' ? resolveOpenAICompatChannel(snapshot.value ?? {}) : undefined
  const writable = snapshot.writable
  const videoId = snapshot.value?.videoSource?.trim() || video?.defaultSource
  const pinnedVideo = video?.channels.find(item => item.id === videoId)
  const activeVideo = pinnedVideo?.configured ? pinnedVideo : undefined
  const savedVideo = videoId ? snapshot.value?.videoChannels?.[videoId] : undefined
  const videoIssue = pinnedVideo ? 'videoKeyMissing'
    : videoId === 'comfyui' && !savedVideo?.model?.trim() ? 'videoDisabled'
    : savedVideo && !savedVideo.removed ? 'videoIncomplete' : 'videoMissing'
  const videoLabel = activeVideo ? localizeChannelLabel(activeVideo.label, lang) : t('selectVideo')

  // Anchor the fixed-position menu next to the Dock each time it opens, and
  // keep the last anchor while AnimatePresence plays its exit transition.
  useEffect(() => {
    if (!open) return
    const anchor = (): void => {
      const next = anchorOf(dockRef.current)
      if (next !== undefined) setMenuStyle(next)
    }
    anchor()
    window.addEventListener('resize', anchor)
    return () => { window.removeEventListener('resize', anchor) }
  }, [open])

  // Anchor the floating hover preview pill without mutating Dock width.
  useEffect(() => {
    if (!hovering || open) return
    const next = hoverTipAnchorOf(dockRef.current)
    if (next !== undefined) setTipAnchor(next)
  }, [hovering, open])

  // Close on outside press, Escape, and when the Dock scrolls fully out of
  // view. Menu-internal scrolling never closes: the capture-phase scroll
  // listener below ignores events originating inside the menu itself.
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: Event): void => {
      const target = event.target
      if (target instanceof Node && dockRef.current !== null && !dockRef.current.contains(target)
        && !(target instanceof Element && target.closest('.dsh-ig-pill-menu') !== null)) {
        setOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent): void => { if (event.key === 'Escape') setOpen(false) }
    const onReflow = (event: Event): void => {
      if (event.target instanceof Element && event.target.closest('.dsh-ig-pill-menu') !== null) return
      const rect = dockRef.current?.getBoundingClientRect()
      if (rect !== undefined && (rect.bottom < 0 || rect.top > window.innerHeight)) {
        setOpen(false)
        return
      }
      const next = anchorOf(dockRef.current)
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

  const selectVideo = (id: string) => {
    if (pending !== undefined) return
    setError('')
    setPending('video')
    void writeSetting(props.scope, 'videoSource', id, t('writeRejected'))
      .then(() => { setOpen(false) })
      .catch(cause => { setError(cause instanceof Error ? cause.message : String(cause)) })
      .finally(() => { setPending(undefined) })
  }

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
    const modelSuffix = includeModel && model.length > 0 ? ` · ${model}` : ''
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
  const imageLabel = pillButtonLabel(current, PILL_PROVIDER_LABELS[lang][current], snapshot.value, currentChannel === undefined ? undefined : localizeChannelLabel(currentChannel.label, lang))
  const currentImageModel = pillModelOf(current, snapshot.value, currentChannel?.id)
  const imagePreviewText = currentImageModel && current !== 'comfyui' ? `${imageLabel} · ${currentImageModel}` : imageLabel
  const hasVideo = Boolean(video?.channels.length || videoId)
  const videoPreviewText = activeVideo?.model ? `${videoLabel} · ${activeVideo.model}` : videoLabel
  const imageAria = writable ? `${t('image')} · ${imagePreviewText}` : t('readOnly')
  const videoAria = writable ? `${t('video')} · ${videoPreviewText}` : t('readOnly')
  const imageDotClass = dotClassOf(current, currentChannel?.id)
  const videoDotClass = activeVideo ? 'dsh-ig-pill-dot-ok' : 'dsh-ig-pill-dot-missing'

  const toggleTab = (nextTab: 'image' | 'video'): void => {
    setError('')
    setHovering(false)
    if (open && tab === nextTab) {
      setOpen(false)
      return
    }
    setTab(nextTab)
    setOpen(true)
  }

  return (
    <div className="dsh-ig-pill-root">
      <div
        ref={dockRef}
        className="dsh-ig-dock"
        data-menu-open={open ? 'true' : 'false'}
      >
        <div
          className="dsh-ig-dock-models"
          onMouseEnter={() => { if (!open) setHovering(true) }}
          onMouseLeave={() => { setHovering(false) }}
        >
          <button
            type="button"
            className="dsh-ig-dock-seg"
            data-active={open && tab === 'image' ? 'true' : 'false'}
            aria-haspopup="dialog"
            aria-expanded={open && tab === 'image'}
            aria-label={imageAria}
            disabled={!writable}
            onMouseDown={event => event.preventDefault()}
            onClick={() => { toggleTab('image') }}
          >
            <ImageIcon size={14} strokeWidth={1.9} aria-hidden="true" />
            <span className={`dsh-ig-pill-dot dsh-ig-dock-dot ${imageDotClass}`} aria-hidden="true" />
          </button>
          {hasVideo && (
            <button
              type="button"
              className="dsh-ig-dock-seg"
              data-active={open && tab === 'video' ? 'true' : 'false'}
              aria-haspopup="dialog"
              aria-expanded={open && tab === 'video'}
              aria-label={videoAria}
              disabled={!writable}
              onMouseDown={event => event.preventDefault()}
              onClick={() => { toggleTab('video') }}
            >
              <Video size={14} strokeWidth={1.9} aria-hidden="true" />
              <span className={`dsh-ig-pill-dot dsh-ig-dock-dot ${videoDotClass}`} aria-hidden="true" />
            </button>
          )}
        </div>
        {sidebarRight !== undefined && props.studioTab !== undefined && (
          <>
            <span className="dsh-ig-dock-sep dsh-ig-dock-studio-sep" aria-hidden="true" />
            <StudioShortcutButton
              embedded
              locale={props.locale}
              sidebarRight={sidebarRight}
              studioTab={props.studioTab}
              sessionId={props.sessionId}
              scope={props.scope}
            />
          </>
        )}
      </div>

      {/* Zero-layout-shift ink floating preview on hover */}
      <AnimatePresence>
        {hovering && !open && tipAnchor !== null && (
          <div
            key="hover-tip"
            className="dsh-ig-dock-tip-anchor"
            style={{
              right: tipAnchor.right,
              ...(tipAnchor.bottom !== undefined ? { bottom: tipAnchor.bottom } : { top: tipAnchor.top }),
            }}
            aria-hidden="true"
          >
            <motion.div
              className="dsh-ig-dock-hover-tip"
              initial={reduce ? false : { opacity: 0, y: 5, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: 3, scale: 0.97 }}
              transition={reduce ? { duration: 0 } : { duration: 0.18, ease: STUDIO_CURVE }}
            >
              <span className="dsh-ig-dock-tip-item">
                <span className={`dsh-ig-pill-dot dsh-ig-dock-dot ${imageDotClass}`} />
                <span>{t('image')} · {imagePreviewText}</span>
              </span>
              {hasVideo && (
                <>
                  <span className="dsh-ig-dock-tip-sep" />
                  <span className="dsh-ig-dock-tip-item">
                    <span className={`dsh-ig-pill-dot dsh-ig-dock-dot ${videoDotClass}`} />
                    <span>{t('video')} · {videoPreviewText}</span>
                  </span>
                </>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Spring frosted Popover Menu */}
      <AnimatePresence>
        {open && menuStyle !== null && (
          <div
            key="pill-menu"
            className="dsh-ig-pill-menu-anchor"
            style={{
              left: menuStyle.left,
              ...(menuStyle.bottom !== undefined ? { bottom: menuStyle.bottom } : { top: menuStyle.top }),
            }}
          >
            <motion.div
              className="dsh-ig-pill-menu"
              role="dialog"
              aria-label={t('menuTitle')}
              style={{
                transformOrigin: menuStyle.opensDown ? 'top right' : 'bottom right',
                maxHeight: menuStyle.maxHeight,
              }}
              initial={reduce ? false : { opacity: 0, y: menuStyle.opensDown ? -6 : 8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: menuStyle.opensDown ? -4 : 4, scale: 0.98 }}
              transition={reduce ? { duration: 0 } : POPOVER_SPRING}
            >
              <LayoutGroup id={tabGroupId}>
                <div className="dsh-ig-pill-tabs">
                  {(['image', 'video'] as const).map(key => {
                    const activeTab = tab === key
                    return (
                      <button
                        type="button"
                        key={key}
                        aria-pressed={activeTab}
                        disabled={pending !== undefined}
                        onClick={() => { setTab(key); setError('') }}
                      >
                        {activeTab && (
                          <motion.span
                            layoutId="ig-pill-tab-thumb"
                            className="dsh-ig-pill-tab-thumb"
                            transition={reduce ? { duration: 0 } : TAB_GLIDE}
                            aria-hidden="true"
                          />
                        )}
                        <span className="dsh-ig-pill-tab-label">
                          {key === 'image' ? <ImageIcon size={13} strokeWidth={2} /> : <Video size={13} strokeWidth={2} />}
                          <span>{t(key)}</span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              </LayoutGroup>

              <div className="dsh-ig-pill-list" key={tab} role="menu" aria-label={t(tab)}>
                {tab === 'video' && (
                  <>
                    {videoId && video && !activeVideo && <div className="dsh-ig-pill-empty" role="alert">{t(videoIssue)}</div>}
                    {video?.channels.map(item => {
                      const active = activeVideo?.id === item.id
                      return (
                        <button
                          type="button"
                          key={item.id}
                          role="menuitemradio"
                          aria-checked={active}
                          className={`dsh-ig-pill-option${active ? ' dsh-ig-pill-option-active' : ''}`}
                          disabled={!item.configured || pending !== undefined}
                          onClick={() => selectVideo(item.id)}
                        >
                          <span className={`dsh-ig-pill-dot dsh-ig-pill-dot-${item.configured ? 'ok' : 'missing'}`} />
                          <span className="dsh-ig-pill-option-text">
                            <span className="dsh-ig-pill-option-name">{localizeChannelLabel(item.label, lang)}</span>
                            <span className="dsh-ig-pill-option-sub" title={item.model}>{item.configured ? item.model : `${t('videoUnavailable')} · ${item.model}`}</span>
                          </span>
                          {active && <Check className="dsh-ig-pill-check" size={14} strokeWidth={2.3} aria-hidden="true" />}
                        </button>
                      )
                    })}
                    {!video?.channels.length && (
                      <div className="dsh-ig-pill-option-sub dsh-ig-pill-empty">
                        {t(video === undefined ? 'videoLoad' : video === null ? 'videoError' : 'videoEmpty')}
                      </div>
                    )}
                  </>
                )}
                {tab === 'image' && menuEntries.map(({ provider, channel }) => {
                  const channelId = channel?.id
                  const profile = profiles.find(item => item.provider === provider && item.channel === channelId)
                  const modelOptions = pillModelOptionsOf(provider, snapshot.value, channelId, profile)
                  const hasSubmenu = modelOptions.length > 1 || (provider === 'comfyui' && modelOptions.length > 0)
                  const active = provider === current && (provider !== 'openai-compat' || currentChannel?.id === channelId)
                  const key = channelId === undefined ? provider : pillTargetKey('openai-compat', channelId)
                  const showModels = hasSubmenu && (expanded === undefined ? active : expanded === key)
                  const currentModel = active ? pillModelOf(provider, snapshot.value, channelId) : ''
                  const unavailable = provider === 'comfyui' && modelOptions.length === 0 && !active
                  return (
                    <div className="dsh-ig-pill-entry" key={key}>
                      <div className={`dsh-ig-pill-option-row${active ? ' dsh-ig-pill-option-row-active' : ''}`}>
                        <button
                          type="button"
                          role={hasSubmenu ? 'menuitem' : 'menuitemradio'}
                          aria-checked={hasSubmenu ? undefined : active}
                          className="dsh-ig-pill-option"
                          disabled={pending !== undefined || unavailable}
                          onClick={() => { select(provider, undefined, channelId) }}
                        >
                          <span className={`dsh-ig-pill-dot ${dotClassOf(provider, channelId)}`} aria-hidden="true" />
                          <span className="dsh-ig-pill-option-text">
                            <span className="dsh-ig-pill-option-name">{channel === undefined ? PILL_PROVIDER_LABELS[lang][provider] : localizeChannelLabel(channel.label, lang)}</span>
                            <span className="dsh-ig-pill-option-sub">{subtitleOf(provider, !hasSubmenu, channelId)}</span>
                          </span>
                          {active && !hasSubmenu ? (
                            <Check className="dsh-ig-pill-check" size={14} strokeWidth={2.3} aria-hidden="true" />
                          ) : null}
                        </button>
                        {hasSubmenu && (
                          <button
                            type="button"
                            className="dsh-ig-pill-expand"
                            role="menuitem"
                            aria-expanded={showModels}
                            data-expanded={showModels ? 'true' : 'false'}
                            aria-label={`${channel?.label ?? PILL_PROVIDER_LABELS[lang][provider]} · ${t('menuTitle')}`}
                            onClick={() => setExpanded(showModels ? '' : key)}
                          >
                            <ChevronDown size={13} strokeWidth={2} className="dsh-ig-pill-chevron" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                      {hasSubmenu && (
                        <div className="dsh-ig-pill-models" data-expanded={showModels ? 'true' : 'false'} aria-hidden={!showModels}>
                          <div className="dsh-ig-pill-models-inner">
                            {modelOptions.map(model => {
                              const selected = active && model === currentModel
                              return (
                                <button
                                  type="button"
                                  key={model}
                                  role="menuitemradio"
                                  aria-checked={selected}
                                  tabIndex={showModels ? 0 : -1}
                                  className={`dsh-ig-pill-option dsh-ig-pill-model-option${selected ? ' dsh-ig-pill-option-active' : ''}`}
                                  disabled={pending !== undefined}
                                  onClick={() => { select(provider, model, channelId) }}
                                >
                                  <span className="dsh-ig-pill-model-name">{model}</span>
                                  {selected ? <Check className="dsh-ig-pill-check" size={13} strokeWidth={2.3} aria-hidden="true" /> : null}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
                {tab === 'image' && !anyReady ? <div className="dsh-ig-pill-option-sub dsh-ig-pill-empty">{t('noneReady')}</div> : null}
              </div>

              {error.length > 0 ? <div className="dsh-ig-pill-error" role="alert">{t('switchFailed')}：{error}</div> : null}

              <div className="dsh-ig-pill-footer">
                <span className="dsh-ig-pill-footer-summary" title={tab === 'image' ? imagePreviewText : videoPreviewText}>
                  {tab === 'image' ? `${t('image')} · ${currentImageModel || imageLabel}` : `${t('video')} · ${activeVideo?.model ?? videoLabel}`}
                </span>
                {props.onOpenSettings && (
                  <button
                    type="button"
                    className="dsh-ig-pill-footer-btn"
                    onClick={() => { setOpen(false); props.onOpenSettings?.() }}
                  >
                    <Settings2 size={12} strokeWidth={2} aria-hidden="true" />
                    <span>{t('manageChannels')}</span>
                  </button>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Styles for the unified Option A composer Dock and its spring popover menu. */
export const PROVIDER_PILL_STYLE = `
.dsh-ig-pill-root{position:relative;display:inline-flex;align-items:center;height:30px}
.dsh-ig-dock{display:inline-flex;align-items:center;height:30px;padding:2px;box-sizing:border-box;border:1px solid var(--igx-line,var(--dsw-alias-border-l2,#e5e7eb));border-radius:999px;background:var(--igx-float,var(--dsw-alias-bg-layer-3,#fff));box-shadow:0 1px 2px color-mix(in srgb,var(--igx-fg,#111827) 5%,transparent);transition:border-color 180ms ease,box-shadow 220ms ease}
.dsh-ig-dock:hover,.dsh-ig-dock[data-menu-open=true]{border-color:color-mix(in srgb,var(--igx-fg,#111827) 24%,transparent);box-shadow:0 2px 8px color-mix(in srgb,var(--igx-fg,#111827) 7%,transparent)}
.dsh-ig-dock-models{display:inline-flex;align-items:center;gap:1px}
.dsh-ig-dock-seg{appearance:none;-webkit-appearance:none;flex:none;display:inline-flex;align-items:center;justify-content:center;gap:4px;height:24px;padding:0 7px;border:0;border-radius:999px;background:transparent;color:var(--igx-dim,var(--dsw-alias-label-secondary,#4b5563));font:inherit;cursor:pointer;outline:none;transition:background-color 150ms ease,color 150ms ease,transform 150ms cubic-bezier(.22,.8,.18,1);-webkit-user-select:none;user-select:none}
.dsh-ig-dock-seg:hover:not(:disabled){background:color-mix(in srgb,var(--igx-fg,#111827) 7%,transparent);color:var(--igx-fg,var(--dsw-alias-label-primary,#111827))}
.dsh-ig-dock-seg:active:not(:disabled){transform:scale(.94)}
.dsh-ig-dock-seg:focus-visible{outline:2px solid var(--igx-fg,var(--dsw-alias-label-primary,#111827));outline-offset:-1px}
.dsh-ig-dock-seg:disabled{opacity:.45;cursor:not-allowed}
.dsh-ig-dock-seg[data-active=true]{background:color-mix(in srgb,var(--igx-fg,#111827) 10%,transparent);color:var(--igx-fg,var(--dsw-alias-label-primary,#111827))}
.dsh-ig-dock-sep{width:1px;height:13px;margin:0 2px;background:var(--igx-line,var(--dsw-alias-border-l2,#e5e7eb));flex:none}
.dsh-ig-dock-studio{width:26px;padding:0}
.dsh-ig-dock-studio[data-studio-open=true],button.dsh-ig-dock-studio[data-studio-open=true]:enabled{background:var(--igx-ink,var(--dsw-alias-label-primary,#111827));color:var(--igx-invert,var(--dsw-alias-bg-layer-3,#fff))}
.dsh-ig-dock-studio[data-studio-open=true]:hover:not(:disabled),button.dsh-ig-dock-studio[data-studio-open=true]:hover:enabled{background:color-mix(in srgb,var(--igx-ink,#111827) 85%,var(--igx-invert,#fff));color:var(--igx-invert,var(--dsw-alias-bg-layer-3,#fff))}
.dsh-ig-dock-studio-standalone{width:28px;height:28px;border:1px solid var(--igx-line,var(--dsw-alias-border-l2,#e5e7eb));background:var(--igx-float,var(--dsw-alias-bg-layer-3,#fff))}
.dsh-ig-dock-dot{width:5.5px;height:5.5px}
.dsh-ig-dock-tip-anchor{position:fixed;z-index:1001;pointer-events:none}
.dsh-ig-dock-hover-tip{display:inline-flex;align-items:center;gap:8px;max-width:min(360px,calc(100vw - 24px));padding:5px 11px;border-radius:999px;background:var(--igx-ink,var(--dsw-alias-label-primary,#111827));color:var(--igx-invert,var(--dsw-alias-bg-layer-3,#fff));font:500 12px/1.35 var(--igx-ui,inherit);white-space:nowrap;box-shadow:0 6px 18px color-mix(in srgb,var(--igx-ink,#000) 20%,transparent)}
.dsh-ig-dock-tip-item{display:inline-flex;align-items:center;gap:5px;min-width:0;overflow:hidden;text-overflow:ellipsis}
.dsh-ig-dock-tip-sep{width:1px;height:10px;background:currentColor;opacity:.28;flex:none}
.dsh-ig-pill-menu-anchor{position:fixed;z-index:1000}
.dsh-ig-pill-menu{box-sizing:border-box;display:flex;flex-direction:column;width:min(296px,calc(100vw - 24px));padding:6px;border:1px solid color-mix(in srgb,var(--igx-fg,#111827) 12%,var(--igx-line,#e5e7eb));border-radius:16px;background:color-mix(in srgb,var(--igx-float,var(--dsw-alias-bg-layer-3,#fff)) 93%,transparent);backdrop-filter:blur(18px) saturate(1.2);-webkit-backdrop-filter:blur(18px) saturate(1.2);box-shadow:var(--igx-shadow,0 4px 10px rgba(0,0,0,.06),0 18px 36px -8px rgba(0,0,0,.16));max-height:min(336px,calc(100vh - 48px));font-family:var(--igx-ui,inherit)}
.dsh-ig-pill-list{display:block;flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain}
.dsh-ig-pill-entry{margin-bottom:2px}
.dsh-ig-pill-entry:last-child{margin-bottom:0}
.dsh-ig-pill-tabs{flex:none;display:grid;grid-template-columns:1fr 1fr;gap:2px;padding:3px;margin-bottom:6px;background:color-mix(in srgb,var(--igx-fg,#111827) 6%,transparent);border-radius:11px}
.dsh-ig-pill-tabs button{position:relative;isolation:isolate;display:flex;align-items:center;justify-content:center;height:28px;padding:0;border:0;border-radius:8px;cursor:pointer;font:500 12.5px/1 var(--igx-ui,inherit);color:var(--igx-dim,var(--dsw-alias-label-secondary,#4b5563));background:transparent;transition:color 160ms ease}
.dsh-ig-pill-tabs button[aria-pressed=true]{color:var(--igx-fg,var(--dsw-alias-label-primary,#111827));font-weight:600}
.dsh-ig-pill-tab-thumb{position:absolute;inset:0;z-index:-1;border-radius:8px;background:var(--igx-float,var(--dsw-alias-bg-layer-3,#fff));box-shadow:0 1px 3px color-mix(in srgb,var(--igx-fg,#000) 10%,transparent)}
.dsh-ig-pill-tab-label{display:inline-flex;align-items:center;gap:5px}
.dsh-ig-pill-option-row{display:flex;align-items:center;border-radius:9px;transition:background-color 140ms ease}
.dsh-ig-pill-option-row:hover{background:color-mix(in srgb,var(--igx-fg,#111827) 6%,transparent)}
.dsh-ig-pill-option-row-active{background:color-mix(in srgb,var(--igx-fg,#111827) 8%,transparent)}
.dsh-ig-pill-option-row-active:hover{background:color-mix(in srgb,var(--igx-fg,#111827) 10%,transparent)}
.dsh-ig-pill-option{display:flex;width:100%;align-items:center;gap:9px;padding:6.5px 8px;border:0;border-radius:9px;background:none;font:inherit;color:var(--igx-fg,var(--dsw-alias-label-primary,#111827));text-align:left;cursor:pointer;transition:background-color 140ms ease}
.dsh-ig-pill-list>.dsh-ig-pill-option{margin-bottom:2px}
.dsh-ig-pill-list>.dsh-ig-pill-option:hover:not(:disabled),.dsh-ig-pill-model-option:hover:not(:disabled){background:color-mix(in srgb,var(--igx-fg,#111827) 6%,transparent)}
.dsh-ig-pill-option:disabled{opacity:.5;cursor:default}
.dsh-ig-pill-option:focus-visible{outline:2px solid var(--igx-fg,var(--dsw-alias-label-primary,#111827));outline-offset:-2px}
.dsh-ig-pill-option-active{background:color-mix(in srgb,var(--igx-fg,#111827) 8%,transparent)}
.dsh-ig-pill-dot{flex:none;width:6.5px;height:6.5px;border-radius:50%}
.dsh-ig-pill-dot-ok{background:#22c55e}
.dsh-ig-pill-dot-missing{background:color-mix(in srgb,var(--igx-dim,#9ca3af) 52%,transparent)}
.dsh-ig-pill-dot-neutral{background:#4c78ff}
.dsh-ig-pill-option-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.dsh-ig-pill-option-name{font-size:12.5px;font-weight:500;color:var(--igx-fg,var(--dsw-alias-label-primary,#111827));line-height:1.25}
.dsh-ig-pill-option-sub{font-size:11px;color:var(--igx-dim,var(--dsw-alias-label-tertiary,#6b7280));line-height:1.25;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-ig-pill-empty{display:block;white-space:normal;padding:6px 10px 8px;line-height:1.45}
.dsh-ig-pill-option-row>.dsh-ig-pill-option{flex:1;min-width:0}
.dsh-ig-pill-expand{flex:none;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;margin-right:3px;border:0;border-radius:7px;background:transparent;color:var(--igx-dim,var(--dsw-alias-label-secondary,#4b5563));cursor:pointer;transition:background-color 140ms ease,color 140ms ease}
.dsh-ig-pill-expand:hover{background:color-mix(in srgb,var(--igx-fg,#111827) 8%,transparent);color:var(--igx-fg,var(--dsw-alias-label-primary,#111827))}
.dsh-ig-pill-chevron{transition:transform 200ms cubic-bezier(.22,.8,.18,1)}
.dsh-ig-pill-expand[data-expanded=true] .dsh-ig-pill-chevron{transform:rotate(180deg)}
.dsh-ig-pill-models{display:grid;grid-template-rows:0fr;opacity:0;transition:grid-template-rows 200ms cubic-bezier(.22,.8,.18,1),opacity 160ms ease}
.dsh-ig-pill-models[data-expanded=true]{grid-template-rows:1fr;opacity:1}
.dsh-ig-pill-models-inner{overflow:hidden;display:flex;flex-direction:column;gap:1px;padding:0}
.dsh-ig-pill-models[data-expanded=true] .dsh-ig-pill-models-inner{padding:2px 0 4px}
.dsh-ig-pill-model-option{padding:5.5px 8px 5.5px 24px}
.dsh-ig-pill-model-name{flex:1;min-width:0;font-size:12px;color:var(--igx-dim,var(--dsw-alias-label-secondary,#4b5563));overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-ig-pill-model-option.dsh-ig-pill-option-active .dsh-ig-pill-model-name{color:var(--igx-fg,var(--dsw-alias-label-primary,#111827));font-weight:600}
.dsh-ig-pill-check{flex:none;color:var(--igx-fg,var(--dsw-alias-label-primary,#111827))}
.dsh-ig-pill-error{margin-top:4px;padding:6px 8px;border-radius:9px;background:color-mix(in srgb,var(--igx-danger,#ef4444) 10%,transparent);color:var(--igx-danger,#ef4444);font-size:11.5px;line-height:1.4;word-break:break-all}
.dsh-ig-pill-footer{flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:6px;padding:6px 6px 2px;border-top:1px solid var(--igx-line,var(--dsw-alias-border-l2,#e5e7eb));font-size:11.5px;color:var(--igx-dim,var(--dsw-alias-label-tertiary,#6b7280))}
.dsh-ig-pill-footer-summary{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-ig-pill-footer-btn{flex:none;display:inline-flex;align-items:center;gap:4px;padding:2px 6px;border:0;border-radius:6px;background:transparent;color:var(--igx-dim,var(--dsw-alias-label-secondary,#4b5563));font:inherit;cursor:pointer;transition:background-color 140ms ease,color 140ms ease}
.dsh-ig-pill-footer-btn:hover{background:color-mix(in srgb,var(--igx-fg,#111827) 6%,transparent);color:var(--igx-fg,var(--dsw-alias-label-primary,#111827))}
@media (prefers-reduced-motion:reduce){
  .dsh-ig-dock,.dsh-ig-dock-seg,.dsh-ig-pill-chevron,.dsh-ig-pill-models,.dsh-ig-pill-option,.dsh-ig-pill-option-row,.dsh-ig-pill-tabs button{transition:none}
}
`
