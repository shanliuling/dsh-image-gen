import { ChatLauncher } from './chat-create.js'
import { CHAT_MEDIA_STYLE } from './chat-media-style.js'
import { CREATION_STYLE } from './creation-style.js'
import { GALLERY_STYLE } from './gallery-style.js'
import { STUDIO_CHROME } from './studio-chrome.js'
import { STUDIO_SYSTEM } from './studio-system.js'
import { videoDefinition, VideoResultNode, VideoToolRow, watchVideoJob } from './video-view.js'
import { videoPlanDefinition, VideoPlanCard } from './video-plan-card.js'
import { automaticCompatFormat, createChannelAssistant, taskForRow, type ChannelAssistant } from './channel-assistant.js'
import { AssistantAction, changeSummary, channelUpdateDefinition, ChannelUpdateCard } from './channel-assistant-ui.js'
import { customChannelProposalDefinition, CustomChannelProposalCard } from './custom-channel-card.js'
import { VIDEO_BOARD_STYLE } from './video-board-style.js'
import { installDatalistScrollFix } from './datalist-scroll-fix.js'
import { Fragment, useEffect, useId, useState, useRef, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { fetchSettingsHealth, settingsState, type SettingsScopeSnapshot, type SettingsState } from './settings-state.js'
import type { SettingsHealth } from '../shared.js'
import type { Config } from '../config.js'
export type { SettingsScopeSnapshot } from './settings-state.js'
export interface SettingsScope<T> {
  getSnapshot(): SettingsScopeSnapshot<T>
  subscribe(listener: () => void): () => void
  /** New hosts return true/false; legacy settings scopes resolve to void. */
  set(field: string, value: unknown): Promise<boolean | void>
}
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings-plugins/client'
import type {} from '@deepseek-ai/dsh-client-ui-tool/client'
import {
  currentSeedreamModel,
  CLOUD_CREDENTIAL_REFS,
  CLOUD_IMAGE_PROVIDERS,
  QWEN_TOKEN_PLAN_API_KEY_ENV,
  API_KEY_CONSOLE_URLS,
  OPENAI_COMPAT_PRESETS,
  openAICompatEndpointIdentity,
  matchOpenAICompatPreset,
  DEFAULT_BASE_URLS,
  DEFAULT_CLOUD_TIMEOUT_MS,
  DEFAULT_COMFYUI_TIMEOUT_MS,
  DEFAULT_OPENAI_COMPAT_CHANNEL_ID,
  DEFAULT_MODELS,
  IMAGE_GENERATION_ENTRY_ID,
  IMAGE_GENERATION_NAMESPACE,
  IMAGE_PROVIDERS,
  IMAGE_ROUTE,
  VIDEO_CREDENTIAL_COPY_ROUTE,
  MAX_COMFYUI_WORKFLOW_BYTES,
  STUDIO_ROUTE,
  SUBSCRIPTION_LOGIN_ROUTE,
  SUBSCRIPTION_PROVIDERS,
  SUBSCRIPTION_STATUS_ROUTE,
  TEST_CONNECTION_ROUTE,
  activeComfyUIWorkflow,
  canonicalOfficialModelId,
  cloudCredentialRef,
  isOfficialImageProvider,
  isSubscriptionProvider,
  openAICompatKeyRef,
  resolveComfyUIWorkflows,
  resolveCompatModelSelection,
  resolveOpenAICompatChannels,
  resolveOpenAICompatModels,
  resolveOfficialModelSelection,
  resolveModelExclusions,
  uniqueComfyUIWorkflowName,
  localizeChannelLabel,
  VIDEO_PROVIDERS,
  type CloudImageProvider,
  type ComfyUIWorkflowEntry,
  validateCustomImageProtocol,
  type CustomImageProtocol,
  type OpenAICompatChannel,
  type OfficialImageProvider,
  type ImageProvider,
  type ResolvedModelSelection,
  type StudioGenerateResponse,
  type SubscriptionProvider,
} from '../shared.js'
import {
  DEFAULT_VIDEO_RELAY, VIDEO_ENDPOINTS, assertUniqueVideoCredentialRefs, defaultVideoKeyRef, isLegacyVideoKeyRef,
  releasableVideoSlot, validateCustomVideoProtocol, videoCredentialRefForWrite, videoDisplayLabels, videoEndpointProblem, videoKeyRef, videoLabelKey, videoRows, type CustomVideoProtocol, type VideoChannelSettings,
} from '../video-config.js'
import { checkVideoDuration, videoCapability } from '../video-capabilities.js'
import { inspectVideoWorkflow, usableVideoWorkflow, validateComfyUIWorkflowJson, videoWorkflowStatus } from '../comfyui-workflow.js'
import { saveGalleryItem } from './gallery-store.js'
import { GalleryViewTab, type GalleryViewTabProps, type LocaleService } from './gallery-view.js'
import { GeneratedImageCard, GeneratedImagesCard, PromotedImageResultNode, type ImageCardFace } from './image-result-view.js'
export { GeneratedImageCard, GeneratedImagesCard, PromotedImageResultNode } from './image-result-view.js'
import { pluginT, type DictKey } from './plugin-i18n.js'
import { PLUGIN_STYLE } from './plugin-style.js'
import { GIF_STYLE } from './gif-style.js'
import { pickLocaleText, uiLanguage } from './locale-language.js'
import { createCanvasSessionSelection, startConversationLandings, type CanvasSessions, type CanvasSessionSelection } from './tl/conversation-landings.js'
import { STUDIO_STYLE } from './studio-style.js'
import { ASSISTANT_STYLE } from './studio-assistant-style.js'
import { RF_CSS } from './canvas/rf-css.js'
import { CANVAS_THEME_CSS } from './canvas/canvas-theme-css.js'
import { INSPIRATION_STYLE } from './inspiration-style.js'
import {
  IMAGE_RESULT_NODE_KIND,
  createImageResultDefinition,
} from './image-result-node.js'
import { conversationRegenerateRequest } from './conversation-regenerate.js'
import { parseExtraFields, parseSizeTable } from './output-settings.js'
import { DEFAULT_COMPAT_QUALITIES, validateOfficialSize } from '../openai-output.js'
import { ImageProviderPill, PROVIDER_PILL_STYLE, type ProviderPillFace } from './provider-pill.js'
import { writeSetting } from './settings-write.js'
import { parseProxyEndpoint, type ProviderProxyMode, type ProviderProxySettings } from '../proxy-settings.js'
import type { SidebarRightFace } from './studio-shortcut.js'
import { createImageGenerationActivity, registerImageGenerationActivity, type SessionPanelActivities } from './session-activity.js'
import { Image as ImageIcon } from 'lucide-react'

/** Build timestamp injected by tsdown at bundle time. */
declare const __CANVAS_BUILD_TS__: string

// Convention: the canvas bundle announces its build timestamp on load, so a
// stale host webview cache is provable from the browser console. The typeof
// guard keeps the module importable where the define is absent (vitest).
if (typeof __CANVAS_BUILD_TS__ !== 'undefined') {
  console.info(`[dsh-image-gen] canvas bundle ${__CANVAS_BUILD_TS__}`)
}

type Provider = ImageProvider
type ProviderRowTarget = Provider | `openai-compat:${string}`
type ProviderRows = Record<ProviderRowTarget, ProviderRowState>
type VideoRowTarget = string
type VideoRows = Record<VideoRowTarget, VideoRowState>

/** Minimal runtime faces used to stage character references in a chat composer. */
interface CharacterDraftAttachment {
  id: string
}
interface CharacterSessionInputActions {
  setDraft(text: string): void
  addAttachments(ids: readonly string[]): boolean
  removeAttachment?(id: string): void
}
interface CharacterConversationFace {
  createDrafts(sessionId: string, files: readonly File[]): readonly CharacterDraftAttachment[]
  releaseDraftAttachment?(id: string): void
}
interface ImageSettings {
  provider?: Provider
  cloudTimeoutMs?: number
  googleModel?: string
  googleEndpoint?: string
  googleNative?: boolean
  openaiBaseURL?: string
  openaiModel?: string
  imageModels?: Partial<Record<CloudImageProvider, string[]>>
  imageModelsExcluded?: Partial<Record<CloudImageProvider, string[]>>
  openaiSizes?: Record<string, Record<string, string>>
  openaiCompatLabel?: string
  openaiCompatBaseURL?: string
  openaiCompatModel?: string
  openaiCompatModels?: string[]
  openaiCompatExcludedModels?: string[]
  openaiCompatChannels?: OpenAICompatChannel[]
  openaiCompatActiveChannel?: string
  openaiCompatSupportsGif?: boolean
  openaiCompatEditModel?: string
  videoChannels?: Record<string, Partial<VideoChannelSettings>>
  videoSource?: string
  openaiCompatSizes?: Record<string, Record<string, string>>
  openaiCompatCustomProtocol?: CustomImageProtocol
  openaiCompatQuality?: string
  openaiCompatQualityOptions?: string[]
  openaiCompatExtraBody?: Record<string, unknown>
  openaiCompatEditSizeMode?: 'auto' | 'selected'
  /** Edit-request shape for the openai-compat relay (#41); see src/config.ts. `modelscopeAsync` also switches generation to the async task flow (#140). */
  openaiCompatEditFormat?: 'multipart' | 'jsonImageUrlArray' | 'formReferenceImages' | 'siliconflowJson' | 'modelscopeAsync' | 'openrouterJson'
  providerProxies?: ProviderProxySettings
  /** Extra JSON fields merged into the JSON edit body; ignored in multipart mode. */
  openaiCompatEditExtra?: Record<string, unknown>
  seedreamBaseURL?: string
  seedreamModel?: string
  /** Ark `output_format`; `png` is lossless and keeps an alpha channel. */
  seedreamOutputFormat?: 'png' | 'jpeg'
  /** Ark `watermark`; off removes the baked-in "AI generated" mark. */
  seedreamWatermark?: boolean
  /** Ark `background`; before Seedream 5.5 `transparent` needs an alpha-bearing edit reference. */
  seedreamBackground?: 'opaque' | 'transparent'
  dashscopeEndpoint?: string
  dashscopeModel?: string
  qwenTokenPlanEndpoint?: string
  qwenTokenPlanModel?: string
  xaiBaseURL?: string
  xaiModel?: string
  zhipuBaseURL?: string
  zhipuModel?: string
  comfyuiBaseURL?: string
  comfyuiWorkflows?: ComfyUIWorkflowEntry[]
  comfyuiActiveWorkflow?: string
  comfyuiWorkflowJson?: string
  comfyuiWorkflowName?: string
  comfyuiTimeoutMs?: number
  saveToWorkspace?: boolean
  saveVideoToWorkspace?: boolean
  workspaceFolder?: string
  showProviderPill?: boolean
}
interface CredentialInfo { configured?: boolean; source?: string; writable?: boolean }
interface CredentialResult { ok: boolean; value?: Readonly<Record<string, CredentialInfo>> }
interface CredentialMutationResult { ok: boolean; error?: { message?: string } }
interface CredentialsRemote {
  describe(refs: string[]): Promise<CredentialResult>
  set(ref: string, value: string): Promise<CredentialMutationResult>
  /** Present only on modern hosts; feature-detected before use; undefined while degraded. */
  unset?: ((ref: string) => Promise<CredentialMutationResult>) | undefined
}
type LegacyCredentialRpcResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: { message?: string } }
interface LegacyCredentialsApi {
  describe(request: { refs: string[] }): Promise<{
    result: LegacyCredentialRpcResult<{ credentials: Readonly<Record<string, CredentialInfo>> }>
  }>
  set(request: { ref: string; value: string }): Promise<{
    result: LegacyCredentialRpcResult<unknown>
  }>
}
/** Notifies the settings card whenever any credential reference changes on the host. */
interface CredentialEvents { listen(callback: () => void): () => void }
interface SettingsFace {
  assistant?: ChannelAssistant | undefined
  scope: SettingsScope<ImageSettings>
  credentials: CredentialsRemote
  /** False while the host core exposes no credentials service; the key UI degrades but the card stays mounted. */
  credentialsAvailable: () => boolean
  locale?: LocaleService | undefined
  credentialEvents?: CredentialEvents | undefined
}
type SettingsCardProps = PropsRuntime<'settings.plugins.tab'> & InjectFace<SettingsFace>
type SlotInject = (key: string, factory: () => () => void) => void

interface ModernUiConversation {
  events: { register(definition: ReturnType<typeof createImageResultDefinition> | typeof videoDefinition | typeof videoPlanDefinition | typeof customChannelProposalDefinition | typeof channelUpdateDefinition): () => void }
}

/** Right-sidebar tab-type registration id (DSH 0.1.5 `sidebarRightTabs`). */
const SIDEBAR_STUDIO_TAB_ID = 'dsh-image-gen/studio'
/** The tab kind: a page type opened by kind, recognizing no resource address. */
const SIDEBAR_STUDIO_TAB_KIND = 'dsh-image-gen-studio'
/**
 * Runtime face of DSH 0.1.5's `sidebarRightTabs` service (stage one of a
 * right-sidebar tab type's registration). Kept local and duck-typed: hosts
 * without the service never reach this code (deferred inject).
 */
interface SidebarRightTabsFace {
  register(definition: {
    id: string
    kind: string
    priority?: string
    title: (address: string) => string
    guide?: ReadonlyArray<{ order: number; title: () => string; description?: () => string }>
  }): () => void
}

/** Owner props supplied by DSH's root-scoped `sidebar.panellist` icon slot. */
interface SidebarPanelIconProps {
  size: number
  active?: boolean
}

function SessionPanelActivityIcon() {
  return <ImageIcon size={16} aria-hidden="true" />
}

/** Decorative gallery glyph in DSH's 16px/1px icon artwork; the sidebar row owns the accessible label and active styling. */
function ImageGenSidebarIcon({ size }: SidebarPanelIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1} aria-hidden="true">
      <rect x="2" y="2.5" width="12" height="11" rx="1.5" />
      <circle cx="5.1" cy="5.6" r="1.25" />
      <path d="M3 12.5 6.2 9.3 8.2 11.3 10.5 9 13 11.5" />
    </svg>
  )
}

/**
 * Required browser services. The settings form reader is deliberately absent:
 * DSH 0.1.7 serves it as `configForms` (keyed by the Loader entry id) while
 * 0.1.5/0.1.6 expose `settingsScope` (keyed by the legacy namespace), so it is
 * probed at runtime in `apply`. A static inject of either name would park this
 * fiber forever on hosts from the other generation — the issue #55 failure.
 */
export const inject = ['slots', 'connection', 'remote', 'locale']

/** Settings-form reader as shaped by DSH 0.1.7's `configForms` service. */
interface ConfigFormsApi {
  get<T>(id: string): SettingsScope<T>
}
/** Settings-form reader as shaped by DSH 0.1.5/0.1.6's `settingsScope` service. */
interface SettingsScopeApi {
  bind<T>(options: { namespace: string }): SettingsScope<T>
}

/** Host with neither settings generation: reads empty, writes refuse, never throws. */
function degradedScope<T>(): SettingsScope<T> {
  return {
    getSnapshot: () => ({ value: undefined, writable: false, status: 'unavailable' }),
    subscribe: () => () => {},
    set: async () => false,
  }
}

interface PluginNavigationApi {
  openBundle?(packageName: string): void
}

/** Mount the settings card, generated-image card, and native conversation gallery view. */
export function apply(ctx: Context): void {
  const openPluginSettings = (): void => {
    const nav = ctx.get('pluginNavigation') as PluginNavigationApi | undefined
    nav?.openBundle?.('dsh-image-gen')
  }
  // Probe instead of inject (see `inject`): 0.1.7+ resolves `configForms`,
  // older hosts fall back to `settingsScope`, and `ctx.get` reads undefined for
  // a service the host never declared.
  const configForms = ctx.get('configForms') as ConfigFormsApi | undefined
  const settingsScopeApi = configForms === undefined
    ? ctx.get('settingsScope') as SettingsScopeApi | undefined
    : undefined
  const scope = configForms?.get<ImageSettings>(IMAGE_GENERATION_ENTRY_ID)
    ?? settingsScopeApi?.bind<ImageSettings>({ namespace: IMAGE_GENERATION_NAMESPACE })
    ?? degradedScope<ImageSettings>()
  const locale = ctx.get('locale') as LocaleService | undefined
  const promotion = { enabled: false }
  const chatFace = () => ({
    locale,
    draftOwner: ctx.get('conversation') as CharacterConversationFace | undefined,
    openSettings: openPluginSettings,
  })
  const selection = createCanvasSessionSelection()
  const assistant = createChannelAssistant(name => ctx.get(name), selection, () => {
    const navigation = ctx.get('pluginNavigation') as PluginNavigationApi | undefined
    if (!navigation?.openBundle) return false
    navigation.openBundle('dsh-image-gen')
    return true
  })
  const useCharacterRecipeInSession = async (
    sessionId: string,
    files: File[],
    prompt: string,
    inputActions?: CharacterSessionInputActions,
    openView?: (view: string, focus?: string) => void,
  ): Promise<void> => {
    const conversation = ctx.get('conversation') as CharacterConversationFace | undefined
    if (conversation === undefined || typeof conversation.createDrafts !== 'function' || typeof inputActions?.setDraft !== 'function' || typeof inputActions.addAttachments !== 'function') {
      throw new Error('当前会话不可用，请重启 DSH 后再试')
    }
    const drafts = files.length ? conversation.createDrafts(sessionId, files) : []
    const attachmentIds = drafts.map(draft => draft.id)
    try {
      if (attachmentIds.length && !inputActions.addAttachments(attachmentIds)) throw new Error('当前会话正在提交，请稍后再试')
      inputActions.setDraft(prompt)
      // The recipe is staged in the composer. The user can review or edit it
      // before sending, so the handoff does not wait for model completion.
      openView?.('chat')
    } catch (reason) {
      for (const attachmentId of attachmentIds) inputActions.removeAttachment?.(attachmentId)
      for (const attachmentId of attachmentIds) conversation.releaseDraftAttachment?.(attachmentId)
      throw reason
    }
  }
  ctx.effect(() => installDatalistScrollFix() || (() => {}), 'dsh-image-gen: datalist scroll handling')

  ;(ctx.inject as unknown as (services: string[], callback: (owner: Context) => void) => void)(
    ['sessions'],
    owner => {
      const sessions = owner.get('sessions') as CanvasSessions | undefined
      if (typeof sessions?.binding !== 'function' || typeof sessions.list?.subscribe !== 'function') return
      owner.effect(() => startConversationLandings(sessions, selection), 'dsh-image-gen: live canvas images')
      // Optional injection keeps old hosts working and also handles uiSession
      // becoming available after the session controller has already started.
      ;(owner.inject as unknown as (services: string[], callback: (uiOwner: Context) => void) => void)(['uiSession'], uiOwner => {
        const ui = uiOwner.get('uiSession') as { adapter?: { current?: CanvasSessionSelection } } | undefined
        const current = ui?.adapter?.current
        if (typeof current?.getSnapshot !== 'function' || typeof current.subscribe !== 'function') return
        uiOwner.effect(() => selection.bind(current), 'dsh-image-gen: current canvas session')
      })
      ;(owner.inject as unknown as (services: string[], callback: (scope: Context) => void) => void)(['sessionPanelActivities'], scope => {
        const service = scope.get('sessionPanelActivities') as SessionPanelActivities | undefined
        if (typeof service?.register !== 'function') return
        const activity = createImageGenerationActivity({ sessions, locale })
        scope.effect(() => registerImageGenerationActivity(service, activity), 'dsh-image-gen: session panel activity')
        const scopeRegister = scope.slots.register.bind(scope.slots) as unknown as (options: object, component: unknown) => () => void
        ;(scope.slots.inject as SlotInject)('conversation.session.panel.activity.icon', () => scopeRegister({
          name: 'conversation.session.panel.activity.icon',
          key: 'dsh-image-gen',
        }, SessionPanelActivityIcon))
      })
    },
  )

  ctx.effect(() => {
    const style = document.createElement('style')
    style.dataset.plugin = 'dsh-image-gen'
    style.textContent = `${PLUGIN_STYLE}\n${GIF_STYLE}\n${STUDIO_STYLE}\n${INSPIRATION_STYLE}\n${PROVIDER_PILL_STYLE}\n${RF_CSS}\n${CANVAS_THEME_CSS}`
    style.textContent += VIDEO_BOARD_STYLE + ASSISTANT_STYLE
    style.textContent += '\n' + CREATION_STYLE + GALLERY_STYLE + STUDIO_SYSTEM + STUDIO_CHROME + CHAT_MEDIA_STYLE
    document.head.appendChild(style)
    return () => {
      style.remove()
    }
  }, 'dsh-image-gen: styles')

  // One-time cleanup: the workflow canvas tab was removed; drop its orphaned
  // IndexedDB database. Best-effort only: a missing database succeeds
  // immediately, and failures (locked/blocked) are ignored.
  if (typeof indexedDB !== 'undefined') {
    const request = indexedDB.deleteDatabase('dsh_image_gen_canvas')
    request.onerror = () => {}
    request.onblocked = () => {}
  }

  const register = ctx.slots.register.bind(ctx.slots) as unknown as (options: object, component: unknown) => () => void

  ;(ctx.inject as unknown as (services: string[], callback: (owner: Context) => void) => void)(
    ['uiConversation'],
    (owner) => {
      const uiConversation = asModernUiConversation(owner.get('uiConversation'))
      if (uiConversation === undefined) {
        throw new Error('dsh-image-gen: uiConversation has an incompatible interface')
      }
      promotion.enabled = true
      const ownerRegister = owner.slots.register.bind(owner.slots) as unknown as (options: object, component: unknown) => () => void
      owner.effect(
      () => uiConversation.events.register(createImageResultDefinition()),
      'dsh-image-gen: promoted image result node',
      )
      ;(owner.slots.inject as SlotInject)('conversation.chat.node', () => ownerRegister({
        name: 'conversation.chat.node',
        key: IMAGE_RESULT_NODE_KIND,
        inject: chatFace,
      }, PromotedImageResultNode))
      owner.effect(() => uiConversation.events.register(videoDefinition), 'dsh-image-gen: video result node')
      owner.effect(() => uiConversation.events.register(videoPlanDefinition), 'dsh-image-gen: video plan node')
      ;(owner.slots.inject as SlotInject)('conversation.chat.node', () => ownerRegister({
        name: 'conversation.chat.node', key: videoPlanDefinition.kind, inject: () => ({ locale }),
      }, VideoPlanCard))
      owner.effect(() => uiConversation.events.register(channelUpdateDefinition), 'dsh-image-gen: parameter suggestion')
      ;(owner.slots.inject as SlotInject)('conversation.chat.node', () => ownerRegister({
        name: 'conversation.chat.node', key: channelUpdateDefinition.kind, inject: () => ({ assistant, locale }),
      }, ChannelUpdateCard))
      owner.effect(() => uiConversation.events.register(customChannelProposalDefinition), 'dsh-image-gen: custom channel proposal node')
      ;(owner.slots.inject as SlotInject)('conversation.chat.node', () => ownerRegister({
        name: 'conversation.chat.node',
        key: customChannelProposalDefinition.kind,
        inject: () => ({ scope, credentials: credentialsProxy, credentialsAvailable, locale, assistant }),
      }, CustomChannelProposalCard))
      ;(owner.slots.inject as SlotInject)('conversation.chat.node', () => ownerRegister({
        name: 'conversation.chat.node',
        key: videoDefinition.kind,
        inject: () => ({ locale }),
      }, VideoResultNode))
    },
  )

  // 1. Settings item
  // Credential badges stay fresh: relay host reference-updated events to the settings card.
  const credentialListeners = new Set<() => void>()
  const notifyCredentialsUpdated = (): void => { for (const listener of credentialListeners) listener() }
  ctx.effect(() => {
    const remote = ctx.get('remote') as { $on?: (event: 'credentials/reference-updated', listener: () => void) => () => void } | undefined
    if (typeof remote?.$on !== 'function') return () => {}
    return remote.$on('credentials/reference-updated', notifyCredentialsUpdated)
  }, 'dsh-image-gen: credential events')
  const credentialEvents: CredentialEvents = {
    listen(callback: () => void): () => void {
      credentialListeners.add(callback)
      return () => { credentialListeners.delete(callback) }
    },
  }
  // The card lives on this plugin's own page in the Plugins manager. DSH's
  // plugins page renders the keyed list slot 'plugins.bundle.config' inside a
  // bundle's detail page — keyed by the bundle's package name — so the card is
  // one click from the plugin row it configures, and the settings rail keeps no
  // extra row or tab. The page host renders it with view: 'page' and the card
  // draws its own title, form and save controls.
  //
  // The older per-plugin seat ('settings.plugin.item', hosts <=0.1.5) stays
  // registered so one build stays reachable on every host this plugin supports;
  // a host without that slot never mounts it.
  const injectSettingsItem = (owner: Context): void => {
    const ownerRegister = owner.slots.register.bind(owner.slots) as unknown as (options: object, component: unknown) => () => void
    const injectSettingsFace = (): SettingsFace => ({ scope, assistant, credentials: credentialsProxy, credentialsAvailable, locale, credentialEvents })
    ;(owner.slots.inject as (key: string, factory: () => () => void) => void)('plugins.bundle.config', () => ownerRegister({
      name: 'plugins.bundle.config',
      // Keyed slots select by bundle package name, and this plugin ships as the
      // 'dsh-image-gen' bundle.
      key: 'dsh-image-gen',
      locale,
      inject: injectSettingsFace,
    }, ImageGenerationSettingsCard))
    ;(owner.slots.inject as (key: string, factory: () => () => void) => void)('settings.plugin.item', () => ownerRegister({
      name: 'settings.plugin.item',
      key: IMAGE_GENERATION_NAMESPACE,
      inject: injectSettingsFace,
    }, ImageGenerationSettingsCard))
  }
  ;(ctx.slots.inject as SlotInject)('conversation.input.left', () => register({
    name: 'conversation.input.left', id: 'dsh-image-gen.create', order: 30, inject: chatFace,
  }, ChatLauncher))

  // Reactive holder for DSH's right-sidebar controller so the unified composer
  // Dock renders the Visual Studio split toggle immediately when present and
  // adopts it late on hosts that provide `sidebarRight` asynchronously.
  const sidebarRightRef: { current: SidebarRightFace | undefined } = {
    current: ctx.get('sidebarRight') as SidebarRightFace | undefined,
  }
  const sidebarRightListeners = new Set<() => void>()
  const notifySidebarRightUpdated = (): void => { for (const listener of sidebarRightListeners) listener() }
  const sidebarRightStore = {
    getSnapshot: (): SidebarRightFace | undefined => sidebarRightRef.current,
    subscribe(listener: () => void): () => void {
      sidebarRightListeners.add(listener)
      return () => { sidebarRightListeners.delete(listener) }
    },
  }
  ctx.inject(['sidebarRight'], (owner) => {
    const next = owner.get('sidebarRight') as SidebarRightFace | undefined
    if (next === undefined) return
    sidebarRightRef.current = next
    notifySidebarRightUpdated()
    owner.effect(() => () => {
      if (sidebarRightRef.current === next) {
        sidebarRightRef.current = undefined
        notifySidebarRightUpdated()
      }
    }, 'dsh-image-gen: sidebarRight dock controller')
  })

  // Unified composer Dock: compact image/video switcher + optional right-sidebar Visual Studio toggle.
  const injectComposerPill = (owner: Context): void => {
    const ownerRegister = owner.slots.register.bind(owner.slots) as unknown as (options: object, component: unknown) => () => void
    ;(owner.slots.inject as (key: string, factory: () => () => void) => void)('conversation.input.right', () => ownerRegister({
      name: 'conversation.input.right',
      id: 'image-provider',
      order: 10,
      inject: (): ProviderPillFace => ({
        scope,
        credentials: credentialsProxy,
        locale,
        credentialEvents,
        sidebarRightStore,
        studioTab: { id: SIDEBAR_STUDIO_TAB_ID, kind: SIDEBAR_STUDIO_TAB_KIND },
        onOpenSettings: openPluginSettings,
      }),
    }, ImageProviderPill))
  }
  // Credentials resolve through a mutable holder: hosts expose the service
  // synchronously (probed now) or later (deferred inject below). The card and
  // the pill mount unconditionally — a missing service degrades only the key
  // UI instead of hiding the whole card (issue #32).
  const credentialsRef: { current: CredentialsRemote | undefined } = {
    current: asCredentialsRemote(ctx.get('remote.credentials')) ?? credentialsFromLegacyConnection(ctx.get('connection')),
  }
  /** Stable delegating remote so the host-cached inject face never goes stale. */
  const credentialsProxy: CredentialsRemote = {
    describe(refs) {
      const remote = credentialsRef.current
      return remote === undefined ? Promise.resolve({ ok: false }) : remote.describe(refs)
    },
    set(ref, value) {
      const remote = credentialsRef.current
      return remote === undefined
        ? Promise.resolve({ ok: false, error: { message: 'credentials service unavailable' } })
        : remote.set(ref, value)
    },
    get unset() {
      const remote = credentialsRef.current
      return remote?.unset?.bind(remote)
    },
  }
  /** False while the host core exposes no credentials service (preview cores). */
  const credentialsAvailable = (): boolean => credentialsRef.current !== undefined
  injectSettingsItem(ctx)
  injectComposerPill(ctx)
  // Preview cores can expose the credentials service after this plugin loads:
  // adopt it late and refresh every mounted card through the shared events.
  ctx.inject(['remote.credentials'], (remoteCtx) => {
    const credentials = asCredentialsRemote(remoteCtx.get('remote.credentials'))
    if (credentials === undefined) {
      console.warn('dsh-image-gen: remote.credentials resolved with an incompatible interface; key settings stay degraded')
      return
    }
    credentialsRef.current = credentials
    notifyCredentialsUpdated()
  })

  // 2. Tool result view card in chat stream
  ctx.slots.inject('tool.call.toolview', () => register({
    name: 'tool.call.toolview',
    key: 'generate_image',
    inject: (): ImageCardFace => ({ ...chatFace(), promoted: promotion.enabled }),
  }, GeneratedImageCard))
  ctx.slots.inject('tool.call.toolview', () => register({
    name: 'tool.call.toolview',
    key: 'generate_images',
    inject: (): ImageCardFace => ({ ...chatFace(), promoted: promotion.enabled }),
  }, GeneratedImagesCard))
  ctx.slots.inject('tool.call.toolview', () => register({
    name: 'tool.call.toolview',
    key: 'edit_image',
    inject: (): ImageCardFace => ({ ...chatFace(), promoted: promotion.enabled }),
  }, GeneratedImageCard))

  for (const key of ['generate_video', 'video_result', 'merge_videos', 'plan_video']) {
    ctx.slots.inject('tool.call.toolview', () => register({
      name: 'tool.call.toolview', key,
      inject: (sessionId: string) => ({
        locale, promoted: promotion.enabled,
        watch: watchVideoJob(ctx.get('jobs'), sessionId),
      }),
    }, VideoToolRow))
  }

  // 3. Global left-sidebar panel (DSH `main` + `sidebar.panellist`).
  // The legacy `conversation.view` tab was removed because it replaced the
  // native conversation while being unable to embed `conversation.content`.
  ;(ctx.slots.inject as SlotInject)('main', () => register({
    name: 'main',
    key: 'image-gen',
    inject: (): GalleryViewTabProps => ({
      locale,
      selection, credentialEvents,
      onUseCharacterRecipeToSession: useCharacterRecipeInSession,
      onOpenSettings: openPluginSettings,
      inSidebar: false,
      defaultTab: 'gallery',
      // Only this main entry lives outside conversation.content. Never embed
      // the same factory in conversation.view or in the right sidebar.
      onOpenFullConversation: () => {
        const layout = ctx.get('layout') as { selectPanel(id: null): void } | undefined
        layout?.selectPanel(null)
      },
    }),
  }, GalleryViewTab))
  ;(ctx.slots.inject as SlotInject)('sidebar.panellist', () => register({
    name: 'sidebar.panellist',
    id: 'image-gen',
    order: 15,
    label: () => {
      const lang = uiLanguage(locale?.getSnapshot?.()?.active)
      return pickLocaleText(lang, { zh: '视觉创作', en: 'Visual Studio', fr: 'Studio visuel', ru: 'Визуальная студия' })
    },
  }, ImageGenSidebarIcon))

  // 5. Right-sidebar studio tab (DSH 0.1.5 official `sidebar.right.pane.tab`
  // seat): the native conversation keeps the main column while the workbench -
  // tldraw infinite canvas + generate form + recent list - docks beside it in
  // the old image-details seat. Two-stage registration, exactly as
  // ui-sidebar-documentpreview does it: the type into `sidebarRightTabs`, the
  // body into the keyed seat under the definition's id. Deferred injection
  // keeps pre-0.1.5 hosts booting: without the service the seat simply never
  // appears and the conversation-view gallery tab remains the only surface.
  ;(ctx.inject as unknown as (services: string[], callback: (owner: Context) => void) => void)(
    ['sidebarRightTabs'],
    (owner) => {
      const sidebarTabs = owner.get('sidebarRightTabs') as SidebarRightTabsFace
      const sidebarTitle = (): string => {
        const lang = uiLanguage(locale?.getSnapshot?.()?.active)
        return pickLocaleText(lang, { zh: '视觉创作', en: 'Visual Studio', fr: 'Studio visuel', ru: 'Визуальная студия' })
      }
      // Stage one - the page type. The guide entry is the only one registered
      // (the shipped guide declares none), so `defaultSeed` lands every new
      // sidebar straight onto the studio tab.
      owner.effect(() => sidebarTabs.register({
        id: SIDEBAR_STUDIO_TAB_ID,
        kind: SIDEBAR_STUDIO_TAB_KIND,
        priority: 'extension',
        title: () => sidebarTitle(),
        guide: [{ order: 100, title: () => sidebarTitle() }],
      }), 'dsh-image-gen: sidebar studio tab type')
      // Stage two - the body, keyed by the definition id.
      const ownerRegister = owner.slots.register.bind(owner.slots) as unknown as (options: object, component: unknown) => () => void
      ;(owner.slots.inject as (key: string, factory: () => () => void) => void)('sidebar.right.pane.tab', () => ownerRegister({
        name: 'sidebar.right.pane.tab',
        key: SIDEBAR_STUDIO_TAB_ID,
        inject: (): GalleryViewTabProps => ({
          locale,
          selection, credentialEvents,
          onUseCharacterRecipeToSession: useCharacterRecipeInSession,
          onOpenSettings: openPluginSettings,
          inSidebar: true,
          defaultTab: 'canvas',
        }),
      }, GalleryViewTab))
    },
  )
}

function asModernUiConversation(value: unknown): ModernUiConversation | undefined {
  if (value === null || typeof value !== 'object') return undefined
  const events = (value as { events?: unknown }).events
  if (events === null || typeof events !== 'object') return undefined
  return typeof (events as { register?: unknown }).register === 'function'
    ? value as ModernUiConversation
    : undefined
}

function asCredentialsRemote(value: unknown): CredentialsRemote | undefined {
  if (value === null || typeof value !== 'object') return undefined
  const candidate = value as Partial<CredentialsRemote>
  return typeof candidate.describe === 'function' && typeof candidate.set === 'function'
    ? candidate as CredentialsRemote
    : undefined
}

function credentialsFromLegacyConnection(value: unknown): CredentialsRemote | undefined {
  if (value === null || typeof value !== 'object') return undefined
  const credentials = (value as { api?: { credentials?: Partial<LegacyCredentialsApi> } }).api?.credentials
  if (credentials === undefined || typeof credentials.describe !== 'function' || typeof credentials.set !== 'function') return undefined
  const legacy = credentials as LegacyCredentialsApi
  return {
    async describe(refs) {
      const response = await legacy.describe({ refs })
      return response.result.ok
        ? { ok: true, value: response.result.value.credentials }
        : { ok: false }
    },
    async set(ref, credentialValue) {
      const response = await legacy.set({ ref, value: credentialValue })
      return response.result.ok
        ? { ok: true }
        : { ok: false, error: response.result.error }
    },
  }
}

/** Structured connectivity probe outcome returned by the test-connection route. */
interface ProbeOutcome {
  ok: boolean
  reachableOnly?: boolean
  reason?: 'missing-key' | 'unauthorized' | 'invalid-response' | 'host-unreachable' | 'error'
  message?: string
  models?: unknown
  otherModels?: unknown
}

async function requestProbe(payload: Record<string, unknown>): Promise<ProbeOutcome> {
  // A rejected browser request never yielded a provider result from DSH.
  let response: Response
  try {
    response = await fetch(TEST_CONNECTION_ROUTE, {
      redirect: 'error', cache: 'no-store',
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
    })
  } catch {
    return { ok: false, reason: 'host-unreachable' }
  }
  if (!response.ok) return { ok: false, reason: 'error', message: 'HTTP ' + response.status }
  try {
    const result = await response.json() as ProbeOutcome | null
    return typeof result?.ok === 'boolean' ? result : { ok: false, reason: 'invalid-response' }
  } catch {
    return { ok: false, reason: 'invalid-response' }
  }
}

/** Credential badge states a provider row can render. */
type ProviderProxyFilter = 'configured' | 'unconfigured' | 'all'
const PROVIDER_PROXY_FILTERS = ['configured', 'unconfigured', 'all'] as const satisfies readonly ProviderProxyFilter[]
type SettingsChannelFilter = 'configured' | 'all'
const SETTINGS_CHANNEL_FILTERS = ['configured', 'all'] as const satisfies readonly SettingsChannelFilter[]

type KeyStatus = 'checking' | 'configured' | 'missing' | 'unknown' | 'unavailable'
type ChannelReadiness = 'configured' | 'unconfigured' | 'unknown'

/** Per-provider editable form state; every provider row saves independently. */
interface ChannelDraft {
  dirty?: boolean
  /** An editor-only index keeps selection independent of transient duplicate names. */
  workflowIndex?: number | undefined
}

interface ProviderRowState extends ChannelDraft {
  expanded: boolean
  advancedExpanded: boolean
  label: string
  model: string
  models: string[]
  excludedModels: string[]
  supportsGif: boolean
  editModel: string
  baseURL: string
  googleNative: boolean
  keyInput: string
  keyStatus: KeyStatus
  keyInfo: CredentialInfo | undefined
  testing: boolean
  testResult: ProbeOutcome | undefined
  fetchingModels: boolean
  modelOptions: string[]
  /** Relay ids the image-model classifier does not recognize. Shown for explicit selection, never saved in bulk. */
  otherModelOptions: string[]
  modelFetchMessage: string
  modelFetchIsError: boolean
  saving: boolean
  message: string
  messageIsError: boolean
  workflows: ComfyUIWorkflowEntry[]
  activeWorkflow: string
  timeoutSeconds: number
  /** openai-compat only: edits request shape (#41). `modelscopeAsync` also switches generation to the async task flow (#140). Other rows keep the default. */
  editFormat: 'multipart' | 'jsonImageUrlArray' | 'formReferenceImages' | 'siliconflowJson' | 'modelscopeAsync' | 'openrouterJson'
  /** openai-compat only: extra JSON fields for the JSON edit body, as user text. */
  editExtraText: string
  sizeTableText: string
  generationQuality: string
  qualityOptionsText: string
  generateExtraText: string
  customProtocolText: string
  editSizeMode: 'auto' | 'selected'
  /** seedream only: Ark output controls. Other rows keep the defaults. */
  outputFormat: 'png' | 'jpeg'
  watermark: boolean
  background: 'opaque' | 'transparent'
}

interface VideoRowState extends ChannelDraft {
  id: string
  draftOnly?: boolean
  provider: typeof VIDEO_PROVIDERS[number]
  channel?: string
  label: string
  model: string
  baseURL: string
  keyRef: string | undefined
  keyInput: string
  keyStatus: KeyStatus
  keyInfo: CredentialInfo | undefined
  extraText: string
  customProtocolText: string
  workflows: ComfyUIWorkflowEntry[]
  timeoutSeconds: number
  expanded: boolean
  advancedExpanded: boolean
  saving: boolean
  message: string
  messageIsError: boolean
  testing: boolean
  testResult: ProbeOutcome | undefined
}

/** A migrated row can still point at a credential owned by the image channel. */
function canClearVideoKey(row: VideoRowState): boolean {
  return row.keyRef !== undefined && row.keyRef.startsWith('DSH_VIDEO_GEN_')
    && row.keyInfo?.writable !== false && row.keyStatus === 'configured'
}

function videoRowReadiness(row: VideoRowState): ChannelReadiness {
  if (row.provider === 'comfyui') {
    if (!row.model.trim()) return 'unconfigured'
    return row.baseURL.trim() && row.workflows.some(workflow => workflow.name.trim() === row.model.trim() && usableVideoWorkflow(workflow)) ? 'configured' : 'unknown'
  }
  if (row.keyStatus === 'missing') return 'unconfigured'
  if (row.keyStatus !== 'configured') return 'unknown'
  return row.model.trim() && row.baseURL.trim() ? 'configured' : 'unconfigured'
}

function emptyProviderRow(): ProviderRowState {
  return {
    expanded: false,
    advancedExpanded: false,
    label: '',
    model: '',
    models: [],
    excludedModels: [],
    supportsGif: false,
    editModel: '',
    baseURL: '',
    googleNative: false,
    keyInput: '',
    keyStatus: 'checking',
    keyInfo: undefined,
    testing: false,
    testResult: undefined,
    fetchingModels: false,
    modelOptions: [],
    otherModelOptions: [],
    modelFetchMessage: '',
    modelFetchIsError: false,
    saving: false,
    message: '',
    messageIsError: false,
    workflows: [],
    activeWorkflow: '',
    timeoutSeconds: DEFAULT_COMFYUI_TIMEOUT_MS / 1000,
    editFormat: 'multipart',
    editExtraText: '',
    sizeTableText: '',
    generationQuality: '',
    qualityOptionsText: DEFAULT_COMPAT_QUALITIES.join(', '),
    generateExtraText: '',
    customProtocolText: '',
    editSizeMode: 'auto',
    outputFormat: 'jpeg',
    watermark: true,
    background: 'opaque',
  }
}

/** The models a provider row offers to the workbench, with its default always included. */
function selectableModelsOf(row: { model?: string; models?: readonly string[] }, official?: OfficialImageProvider): string[] {
  const models = resolveOpenAICompatModels({
    ...(row.model === undefined ? {} : { openaiCompatModel: row.model }),
    ...(row.models === undefined ? {} : { openaiCompatModels: row.models }),
  })
  return official === undefined ? models : [...new Set(models
    .map(model => canonicalOfficialModelId(official, model))
    .filter(Boolean))]
}

/** Bring the selectable-model section, or one of its models, into view after a discovery click. */
function revealModelSelection(target: ProviderRowTarget, id?: string): void {
  if (typeof document === 'undefined') return
  const reveal = (): void => {
    const section = document.querySelector(`[data-model-selection="${target}"]`)
    if (!(section instanceof HTMLElement)) return
    if (section instanceof HTMLDetailsElement) section.open = true
    const wanted = id?.trim()
    const chip = wanted === undefined
      ? undefined
      : [...section.querySelectorAll<HTMLElement>('[data-selected-model]')].find(element => element.dataset.selectedModel === wanted)
    const targetElement = chip ?? section
    targetElement.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(reveal)
  else setTimeout(reveal, 0)
}

/** Settings field each cloud provider persists its model under. */
const CLOUD_MODEL_FIELDS = {
  google: 'googleModel',
  openai: 'openaiModel',
  'openai-compat': 'openaiCompatModel',
  seedream: 'seedreamModel',
  dashscope: 'dashscopeModel',
  'qwen-token-plan': 'qwenTokenPlanModel',
  xai: 'xaiModel',
  zhipu: 'zhipuModel',
} as const satisfies Record<CloudImageProvider, keyof ImageSettings>

/** Settings field each cloud provider persists its endpoint or base URL under. */
const CLOUD_URL_FIELDS = {
  google: 'googleEndpoint',
  openai: 'openaiBaseURL',
  'openai-compat': 'openaiCompatBaseURL',
  seedream: 'seedreamBaseURL',
  dashscope: 'dashscopeEndpoint',
  'qwen-token-plan': 'qwenTokenPlanEndpoint',
  xai: 'xaiBaseURL',
  zhipu: 'zhipuBaseURL',
} as const satisfies Record<CloudImageProvider, keyof ImageSettings>

/** Dictionary key of each cloud provider's endpoint hint. */
const CLOUD_HINT_KEYS = {
  google: 'endpointHintGoogle',
  openai: 'endpointHintOpenAI',
  'openai-compat': 'endpointHintOpenAICompat',
  seedream: 'endpointHintSeedream',
  dashscope: 'endpointHintDashScope',
  'qwen-token-plan': 'endpointHintQwenTokenPlan',
  xai: 'endpointHintXAI',
  zhipu: 'endpointHintZhipu',
} as const satisfies Record<CloudImageProvider, DictKey>

/** Config field a cloud provider persists its model under. */
function modelFieldOf(provider: CloudImageProvider): string {
  return CLOUD_MODEL_FIELDS[provider]
}

/** Config field a cloud provider persists its endpoint or base URL under. */
function baseURLFieldOf(provider: CloudImageProvider): string {
  return CLOUD_URL_FIELDS[provider]
}

/** Providers whose settings row offers the "pull models" button. */
function modelPullSupported(_provider: CloudImageProvider): boolean {
  // Every cloud provider ships a model pull; ComfyUI rows never reach here.
  return true
}

/** Compare relay endpoints after the same normalization the save path uses. */
function sameRelayEndpoint(left: string, right: string): boolean {
  return (openAICompatEndpointIdentity(left) ?? left.trim()) === (openAICompatEndpointIdentity(right) ?? right.trim())
}

function isModelListProvider(provider: Provider): provider is OfficialImageProvider {
  return isOfficialImageProvider(provider)
}

/** Persisted official settings resolved into the allowed list, default, and exclusions. */
function officialRowModel(provider: OfficialImageProvider, value: ImageSettings | undefined): ResolvedModelSelection {
  return resolveOfficialModelSelection(value ?? {}, provider)
}

/** Serialize the extra-fields record into editor text; empty record becomes ''. */
function editExtraTextOf(value: Record<string, unknown> | undefined): string {
  if (value === undefined || Object.keys(value).length === 0) return ''
  try { return JSON.stringify(value) } catch { return '' }
}

/** Persisted or selected edit-format value → row state; unknown values fall back to standard multipart. */
function parseEditFormat(value: string | undefined): ProviderRowState['editFormat'] {
  return value === 'jsonImageUrlArray' || value === 'formReferenceImages' || value === 'siliconflowJson' || value === 'modelscopeAsync' || value === 'openrouterJson' ? value : 'multipart'
}

function compatChannelRowKey(channelId: string): `openai-compat:${string}` {
  return `openai-compat:${channelId}`
}

/** Shipped relay channel that shows as an ordinary row; it is only persisted once the user saves it. */
const MODELGO_CHANNEL_ID = 'modelgo'
const MODELGO_CHANNEL: OpenAICompatChannel = {
  id: MODELGO_CHANNEL_ID,
  label: 'ModelGo',
  keyRef: openAICompatKeyRef(MODELGO_CHANNEL_ID),
  baseURL: 'https://api.modelgo.ai/v1',
  model: 'gpt-image-2.6-flare',
  models: ['gpt-image-2.6-flare', 'gpt-image-2.6-sunburst', 'gpt-image-2', 'gpt-image-2.5-sunburst', 'gpt-image-2.5-flare'],
  qualityOptions: [...DEFAULT_COMPAT_QUALITIES],
}
const MODELGO_SPONSOR_URL = 'https://modelgo.ai/?utm_source=dsh-image-gen&utm_medium=sponsorship&utm_content=provider&campaign_id=dsh-image-gen&ad_group_id=provider'

function withBuiltInChannels(channels: OpenAICompatChannel[]): OpenAICompatChannel[] {
  return channels.some(channel => channel.id === MODELGO_CHANNEL_ID) ? channels : [...channels, MODELGO_CHANNEL]
}

/** Persist accepted channels plus the one being saved; unsaved drafts stay local. */
function channelsToPersist(channels: OpenAICompatChannel[], persistedIds: ReadonlySet<string>, justSavedId?: string): OpenAICompatChannel[] {
  return channels.filter(entry => entry.id === justSavedId || persistedIds.has(entry.id))
}

function compatRowFields(channel: OpenAICompatChannel): Partial<ProviderRowState> {
  const selection = resolveCompatModelSelection(channel.model, channel.models, channel.excludedModels)
  return {
    label: channel.label,
    model: selection.model,
    models: selectableModelsOf(selection),
    excludedModels: selection.excluded,
    supportsGif: channel.supportsGif === true,
    editModel: channel.editModel ?? '',
    baseURL: channel.baseURL,
    editFormat: parseEditFormat(channel.editFormat),
    editExtraText: editExtraTextOf(channel.editExtra),
    sizeTableText: editExtraTextOf(channel.sizes),
    generationQuality: channel.quality ?? '',
    qualityOptionsText: (channel.qualityOptions !== undefined && channel.qualityOptions.length > 0 ? channel.qualityOptions : DEFAULT_COMPAT_QUALITIES).join(', '),
    generateExtraText: editExtraTextOf(channel.extraBody),
    customProtocolText: channel.customProtocol && Object.keys(channel.customProtocol).length > 0 ? JSON.stringify(channel.customProtocol, null, 2) : '',
    editSizeMode: channel.editSizeMode === 'selected' ? 'selected' : 'auto',
  }
}

/** The persisted-value subset of one row: exactly the fields the snapshot effect adopts. */
function persistedRowFields(value: ImageSettings | undefined, provider: Provider): Partial<ProviderRowState> {
  const selection = isModelListProvider(provider) ? officialRowModel(provider, value) : undefined
  return {
    model: selection?.model ?? modelOf(provider, value),
    baseURL: baseURLOf(provider, value),
    ...(provider === 'google' ? { googleNative: value?.googleNative === true } : {}),
    ...(provider === 'openai' ? { sizeTableText: editExtraTextOf(value?.openaiSizes) } : {}),
    ...(provider !== 'openai-compat' && !isSubscriptionProvider(provider) && provider !== 'comfyui'
      ? { models: selection?.models ?? value?.imageModels?.[provider] ?? [] } : {}),
    ...(selection === undefined ? {} : { excludedModels: selection.excluded }),
    ...(provider === 'openai-compat' ? compatRowFields(resolveOpenAICompatChannels(value ?? {})[0]!) : {}),
    ...(provider === 'comfyui' ? {
      workflows: resolveComfyUIWorkflows(value ?? {}),
      activeWorkflow: activeComfyUIWorkflow(value ?? {})?.name ?? '',
      timeoutSeconds: Math.max(1, Math.round((value?.comfyuiTimeoutMs ?? DEFAULT_COMFYUI_TIMEOUT_MS) / 1000)),
    } : {}),
    ...(provider === 'seedream' ? {
      outputFormat: value?.seedreamOutputFormat === 'png' ? 'png' : 'jpeg',
      watermark: value?.seedreamWatermark !== false,
      background: value?.seedreamBackground === 'transparent' ? 'transparent' : 'opaque',
    } : {}),
  }
}

/** Per-row persisted derivations keyed by row target, for dirty-draft preservation. */
function derivePersistedRows(value: ImageSettings | undefined): Partial<Record<ProviderRowTarget, Partial<ProviderRowState>>> {
  const derived: Partial<Record<ProviderRowTarget, Partial<ProviderRowState>>> = {}
  for (const provider of IMAGE_PROVIDERS) derived[provider] = persistedRowFields(value, provider)
  for (const channel of resolveOpenAICompatChannels(value ?? {}).slice(1)) derived[compatChannelRowKey(channel.id)] = compatRowFields(channel)
  return derived
}

/** Arrays compare by contents: rebuilding an unchanged list (e.g. on blur) must not mark the draft dirty. */
function sameDraftValue(last: unknown, current: unknown): boolean {
  if (last === current) return true
  if (Array.isArray(last) && Array.isArray(current)) return JSON.stringify(last) === JSON.stringify(current)
  return false
}

const videoDraftFields = ['label', 'model', 'baseURL', 'extraText', 'customProtocolText', 'workflows', 'timeoutSeconds'] as const

/** The settings page is an in-app panel. Closing it does not trigger beforeunload. */
function useChannelLeaveGuard(dirty: boolean, prompt: string): void {
  useEffect(() => {
    if (!dirty || typeof window === 'undefined' || typeof document === 'undefined') return
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = true
    }
    const confirmLeave = (event: Event) => {
      if (event.defaultPrevented || window.confirm(prompt)) return
      event.preventDefault()
      event.stopImmediatePropagation()
    }
    const onNavigate = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return
      // Match DSH session and panel navigation only. Sidebar tools such as
      // pinning, resizing and workspace disclosure do not close this editor.
      const target = event.target.closest('button, [role="treeitem"]')
      if (target?.matches('[data-row-key^="session:"], nav button[aria-describedby], button[aria-keyshortcuts$="+Alt+N"], [data-plugin-detail] [data-window-drag] > button')) confirmLeave(event)
    }
    const onShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.altKey && event.code === 'KeyN' && !event.repeat) confirmLeave(event)
    }
    window.addEventListener('beforeunload', beforeUnload)
    window.addEventListener('keydown', onShortcut, true)
    document.addEventListener('click', onNavigate, true)
    return () => {
      window.removeEventListener('beforeunload', beforeUnload)
      window.removeEventListener('keydown', onShortcut, true)
      document.removeEventListener('click', onNavigate, true)
    }
  }, [dirty, prompt])
}

/** Build one row per provider from persisted settings, including ComfyUI extras. */
function rowsFromSettings(value: ImageSettings | undefined): ProviderRows {
  const rows = {} as ProviderRows
  for (const provider of IMAGE_PROVIDERS) {
    const selection = isModelListProvider(provider) ? officialRowModel(provider, value) : undefined
    rows[provider] = {
      ...emptyProviderRow(),
      model: selection?.model ?? modelOf(provider, value),
      baseURL: baseURLOf(provider, value),
      ...(provider !== 'openai-compat' && !isSubscriptionProvider(provider) && provider !== 'comfyui'
        ? { models: selection?.models ?? value?.imageModels?.[provider] ?? [] } : {}),
      ...(selection === undefined ? {} : { excludedModels: selection.excluded }),
      ...(provider === 'google' ? { googleNative: value?.googleNative === true } : {}),
      ...(provider === 'openai' ? { sizeTableText: editExtraTextOf(value?.openaiSizes) } : {}),
      ...(provider === 'comfyui' ? {
        workflows: resolveComfyUIWorkflows(value ?? {}),
        activeWorkflow: activeComfyUIWorkflow(value ?? {})?.name ?? '',
        timeoutSeconds: Math.max(1, Math.round((value?.comfyuiTimeoutMs ?? DEFAULT_COMFYUI_TIMEOUT_MS) / 1000)),
      } : {}),
      ...(provider === 'openai-compat' ? compatRowFields(resolveOpenAICompatChannels(value ?? {})[0]!) : {}),
      ...(provider === 'seedream' ? {
        outputFormat: value?.seedreamOutputFormat === 'png' ? 'png' : 'jpeg',
        watermark: value?.seedreamWatermark !== false,
        background: value?.seedreamBackground === 'transparent' ? 'transparent' : 'opaque',
      } : {}),
    }
  }
  for (const channel of withBuiltInChannels(resolveOpenAICompatChannels(value ?? {}).slice(1))) {
    rows[compatChannelRowKey(channel.id)] = { ...emptyProviderRow(), ...compatRowFields(channel) }
  }
  return rows
}

function videoRowsFromSettings(value: ImageSettings | undefined): VideoRows {
  const rows = {} as VideoRows
  for (const source of videoRows((value ?? {}) as Config)) {
    // Only offer legacy image entries for recovery when a previously selected workflow went missing.
    const workflows = source.provider === 'comfyui' && source.legacy && source.model && !source.workflows?.length
      ? resolveComfyUIWorkflows(value ?? {}) : source.workflows ?? []
    rows[source.id] = {
      id: source.id, provider: source.provider, ...(source.channel === undefined ? {} : { channel: source.channel }), label: source.label,
      model: source.model, baseURL: source.baseURL, keyRef: videoKeyRef(source), keyInput: '', keyStatus: 'checking', keyInfo: undefined,
      extraText: editExtraTextOf(source.extraBody),
      customProtocolText: source.customProtocol && Object.keys(source.customProtocol).length > 0 ? JSON.stringify(source.customProtocol, null, 2) : '',
      workflows,
      timeoutSeconds: Math.max(600, Math.round((source.timeoutMs || DEFAULT_COMFYUI_TIMEOUT_MS) / 1000)), expanded: false, advancedExpanded: false,
      saving: false, message: '', messageIsError: false, testing: false, testResult: undefined,
    }
  }
  return rows
}

/** Return the image-side credential that a video provider can copy once, without exposing its value to the browser. */
function imageCredentialRefForVideo(row: Pick<VideoRowState, 'provider' | 'channel'>, value: ImageSettings | undefined): string | undefined {
  switch (row.provider) {
    case 'google': return cloudCredentialRef('google')
    case 'seedream': return cloudCredentialRef('seedream')
    case 'dashscope': return cloudCredentialRef('dashscope')
    case 'openai-compat': {
      const channelId = row.channel ?? 'default'
      return resolveOpenAICompatChannels(value ?? {}).find(channel => channel.id === channelId)?.keyRef
    }
    case 'kling':
    case 'comfyui':
      return undefined
  }
}

/** Edit each provider independently, pick an explicit default, and verify keys inline. */
export function ImageGenerationSettingsCard(props: SettingsCardProps) {
  // Always open: DSH renders this card inside the plugin's own page, so the
  // old click-to-expand header (and the card chrome around the fields) is gone
  // — the fields sit directly on the page. `open` stays as the flag the
  // health/login effects gate on, and is now simply always true.
  const [open] = useState(true)
  const [snapshot, setSnapshot] = useState(() => props.scope.getSnapshot())
  const [health, setHealth] = useState<SettingsHealth>()
  const state = settingsState(snapshot, health)
  const settingsWritable = state === 'ready'
  const [lang, setLang] = useState(() => uiLanguage(props.locale?.getSnapshot?.()?.active))
  const [defaultProvider, setDefaultProvider] = useState<Provider>(() => props.scope.getSnapshot().value?.provider ?? 'google')
  const [defaultVideoSource, setDefaultVideoSource] = useState(() => props.scope.getSnapshot().value?.videoSource ?? '')
  const [providerMessage, setProviderMessage] = useState('')
  const [providerMessageIsError, setProviderMessageIsError] = useState(false)
  const [videoMessage, setVideoMessage] = useState('')
  const [videoMessageIsError, setVideoMessageIsError] = useState(false)
  const [advancedExpanded, setAdvancedExpanded] = useState(false)
  const [settingsTab, setSettingsTab] = useState<'image' | 'video'>('image')
  const [chosenImageFilter, setImageChannelFilter] = useState<SettingsChannelFilter>()
  const [chosenVideoFilter, setVideoChannelFilter] = useState<SettingsChannelFilter>()
  const [proxyFilter, setProxyFilter] = useState<ProviderProxyFilter>('configured')
  const proxyPanelId = useId()
  const advancedPanelId = useId()
  const [providerProxyDrafts, setProviderProxyDrafts] = useState<ProviderProxySettings>({})
  const [providerProxyBusy, setProviderProxyBusy] = useState<Provider>()
  const pendingProxySave = useRef(false)
  const proxyDraft = (provider: Provider) => {
    const value = providerProxyDrafts[provider] ?? snapshot.value?.providerProxies?.[provider]
    return { mode: value?.mode ?? 'inherit', url: value?.url ?? '' }
  }
  const [providerProxyMessages, setProviderProxyMessages] = useState<Record<string, { text: string; error: boolean }>>({})
  const [cloudTimeoutSeconds, setCloudTimeoutSeconds] = useState(() => (props.scope.getSnapshot().value?.cloudTimeoutMs ?? DEFAULT_CLOUD_TIMEOUT_MS) / 1000)
  const [cloudTimeoutMessage, setCloudTimeoutMessage] = useState('')
  const [saveToWorkspace, setSaveToWorkspace] = useState(() => props.scope.getSnapshot().value?.saveToWorkspace ?? true)
  const [saveVideoToWorkspace, setSaveVideoToWorkspace] = useState(() => props.scope.getSnapshot().value?.saveVideoToWorkspace ?? true)
  const [workspaceFolder, setWorkspaceFolder] = useState(() => props.scope.getSnapshot().value?.workspaceFolder ?? 'dsh-image-gen')
  const [showPill, setShowPill] = useState(() => props.scope.getSnapshot().value?.showProviderPill === true)
  const [uiMessage, setUiMessage] = useState('')
  const [uiMessageIsError, setUiMessageIsError] = useState(false)
  const [workspaceMessage, setWorkspaceMessage] = useState('')
  const [workspaceMessageIsError, setWorkspaceMessageIsError] = useState(false)
  const [rows, setRows] = useState<ProviderRows>(() => rowsFromSettings(props.scope.getSnapshot().value))
  const rowsRef = useRef(rows)
  rowsRef.current = rows
  const [videoRowsState, setVideoRowsState] = useState<VideoRows>(() => videoRowsFromSettings(props.scope.getSnapshot().value))
  const videoWrites = useRef(Promise.resolve())
  // Model discovery can finish for two providers at the same time. Serialize
  // the read/merge/write so each save starts from the latest accepted map.
  const imageModelWrites = useRef(Promise.resolve())
  // A model discovery response is accepted only for the endpoint generation
  // that started the request. Changing an endpoint invalidates older results.
  const modelFetchGenerations = useRef<Record<string, number>>({})
  const defaultVideoEditor = useRef<HTMLDivElement>(null)
  // Last persisted derivation per row: a field is only re-adopted while the
  // draft still mirrors it, so unrelated snapshot changes (a proxy-only save)
  // never reset in-progress edits (#180 review).
  const [initialRows] = useState(() => derivePersistedRows(snapshot.value))
  const persistedRows = useRef(initialRows)
  const persistedVideoRows = useRef(videoRowsState)
  const [compatChannels, setCompatChannels] = useState<OpenAICompatChannel[]>(() => withBuiltInChannels(resolveOpenAICompatChannels(props.scope.getSnapshot().value ?? {}).slice(1)))
  const compatChannelsRef = useRef(compatChannels)
  const compatChannelWrites = useRef<Promise<unknown>>(Promise.resolve())
  const compatPersistedIds = useRef(new Set(resolveOpenAICompatChannels(props.scope.getSnapshot().value ?? {}).slice(1).map(channel => channel.id)))
  const pendingChannelIds = useRef(new Set<string>())
  // Bumped by host credential events so every badge re-checks without remounting.
  const [keyTick, setKeyTick] = useState(0)
  // Subscription login state per provider, read from the host login-status route.
  const [subStatus, setSubStatus] = useState<Record<SubscriptionProvider, { state: 'logged-in' | 'logged-out' | 'unknown'; email?: string }>>(
    () => ({ 'chatgpt-sub': { state: 'unknown' }, 'grok-sub': { state: 'unknown' }, 'google-sub': { state: 'unknown' } }),
  )
  const [subTick, setSubTick] = useState(0)
  const [subBusy, setSubBusy] = useState<Partial<Record<SubscriptionProvider, 'login' | 'logout'>>>({})
  // Providers whose browser login is still completing: the status probe keeps
  // polling until each lands as logged-in (or the loopback window expires), so
  // the badge flips without closing and reopening the settings card.
  const [subPending, setSubPending] = useState<Array<{ provider: SubscriptionProvider; startedAt: number }>>([])

  const videoCredentialSignature = Object.values(videoRowsState).map(row => row.id + ':' + (row.keyRef ?? '')).join('|')
  useEffect(() => {
    const sync = (): void => { setSnapshot(props.scope.getSnapshot()) }
    const unsubscribe = props.scope.subscribe(sync)
    // The host may accept its first view between render and subscription.
    // Re-read after subscribing so the card cannot stay in a stale loading state.
    sync()
    return unsubscribe
  }, [props.scope])
  useEffect(() => {
    if (!open || snapshot.mode === 'memory') return undefined
    const controller = new AbortController()
    void fetchSettingsHealth(controller.signal).then(value => {
      if (!controller.signal.aborted) setHealth(value)
    })
    return () => { controller.abort() }
  }, [open, snapshot.status, snapshot.mode])
  useEffect(() => {
    return props.locale?.subscribe?.(() => {
      setLang(uiLanguage(props.locale?.getSnapshot?.()?.active))
    })
  }, [props.locale])
  const credentialEvents = props.credentialEvents
  useEffect(() => credentialEvents?.listen(() => { setKeyTick(tick => tick + 1) }), [credentialEvents])

  // Subscription login badges: one status probe on card open, after every
  // login/logout, on window focus (the user just returned from the authorize
  // tab), and every 2s while a browser login is still completing. The browser
  // never touches tokens; the host route reports only the state word and the
  // account email.
  const pending = subPending
  useEffect(() => {
    if (!open) return undefined
    let active = true
    const probe = async (): Promise<void> => {
      try {
        const response = await fetch(SUBSCRIPTION_STATUS_ROUTE, { method: 'POST', cache: 'no-store' })
        if (!response.ok) return
        const payload = await response.json() as { statuses?: Record<string, { state?: string; email?: string }> }
        if (!active || payload.statuses === undefined) return
        const next: Record<SubscriptionProvider, { state: 'logged-in' | 'logged-out' | 'unknown'; email?: string }> = { 'chatgpt-sub': { state: 'unknown' }, 'grok-sub': { state: 'unknown' }, 'google-sub': { state: 'unknown' } }
        for (const provider of SUBSCRIPTION_PROVIDERS) {
          const row = payload.statuses[provider]
          if (row?.state === 'logged-in') next[provider] = { state: 'logged-in', ...(typeof row.email === 'string' ? { email: row.email } : {}) }
          else if (row?.state === 'logged-out') next[provider] = { state: 'logged-out' }
        }
        setSubStatus(next)
        // A pending login just landed: drop it from the poll set and surface
        // the success message on that provider's row.
        const landed = pending.filter(entry => next[entry.provider].state === 'logged-in')
        if (landed.length > 0) {
          setSubPending(current => current.filter(entry => next[entry.provider].state !== 'logged-in'))
          for (const entry of landed) {
            updateRow(entry.provider, { message: t('subLoginOk'), messageIsError: false })
          }
        }
        // Bounded by the host's 10-minute loopback window: entries older than
        // that stop polling instead of spinning forever.
        const WINDOW_MS = 10.5 * 60_000
        const stale = pending.filter(entry => Date.now() - entry.startedAt > WINDOW_MS)
        if (stale.length > 0) {
          setSubPending(current => current.filter(entry => Date.now() - entry.startedAt <= WINDOW_MS))
        }
      } catch { /* badges stay unknown */ }
    }
    void probe()
    // While a browser login is in flight, keep polling; stop when none is.
    let timer: ReturnType<typeof setInterval> | undefined
    if (pending.length > 0) {
      timer = setInterval(() => { void probe() }, 2000)
    }
    const onFocus = (): void => { void probe() }
    window.addEventListener('focus', onFocus)
    return () => {
      active = false
      if (timer !== undefined) clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
    // pending is read fresh from the closure each render; its identity changes
    // on setSubPending and restarts the interval with the updated set.
  }, [open, subTick, pending])

  /** Start a subscription login: the host registers PKCE and the loopback
   * catch server, then the browser opens the vendor's authorize URL. The
   * provider joins the pending set so the badge polls until login lands. */
  const subscriptionLogin = async (provider: SubscriptionProvider): Promise<void> => {
    updateRow(provider, { message: '', messageIsError: false })
    setSubBusy(current => ({ ...current, [provider]: 'login' }))
    try {
      const response = await fetch(SUBSCRIPTION_LOGIN_ROUTE, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ provider }),
      })
      const payload = await response.json().catch(() => ({})) as { ok?: boolean; url?: string; error?: string | { message?: string } }
      if (!response.ok || payload.ok !== true || typeof payload.url !== 'string') {
        const detail = typeof payload.error === 'string' ? payload.error : payload.error?.message
        throw new Error(detail ?? `HTTP ${String(response.status)}`)
      }
      // The loopback catch window is 10 minutes; the poll set drops the row
      // earlier if it lands, and this expiry drops it if it never does.
      setSubPending(current => [...current.filter(entry => entry.provider !== provider), { provider, startedAt: Date.now() }])
      window.open(payload.url, '_blank', 'noopener')
      updateRow(provider, { message: t('subWaitingLogin'), messageIsError: false })
    } catch (cause) {
      updateRow(provider, { message: cause instanceof Error ? cause.message : String(cause), messageIsError: true })
    } finally {
      setSubBusy(current => { const next = { ...current }; delete next[provider]; return next })
    }
  }

  /** Sign out one subscription account; nothing else changes. */
  const subscriptionLogout = async (provider: SubscriptionProvider): Promise<void> => {
    setSubBusy(current => ({ ...current, [provider]: 'logout' }))
    try {
      const response = await fetch(SUBSCRIPTION_LOGIN_ROUTE, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ provider, action: 'logout' }),
      })
      if (!response.ok) throw new Error(`HTTP ${String(response.status)}`)
      updateRow(provider, { message: '', messageIsError: false })
    } catch (cause) {
      updateRow(provider, { message: cause instanceof Error ? cause.message : String(cause), messageIsError: true })
    } finally {
      setSubBusy(current => { const next = { ...current }; delete next[provider]; return next })
      setSubTick(tick => tick + 1)
    }
  }

  const t = pluginT(lang)
  const stateMessages = {
    loading: 'settingsLoading', remote: 'settingsRemote', unavailable: 'settingsUnavailable',
    readOnly: 'settingsReadOnly', incompatible: 'settingsIncompatible',
  } as const satisfies Record<Exclude<SettingsState, 'ready'>, DictKey>
  const settingsMessage = state === 'ready' ? undefined : t(stateMessages[state])
  const hasChanges = (row: ProviderRowState | VideoRowState) => !!row.dirty || !!row.keyInput
  useChannelLeaveGuard(Object.values(rows).some(hasChanges) || Object.values(videoRowsState).some(hasChanges), t('discardChanges'))
  const saveSetting = async (field: string, value: unknown): Promise<void> => {
    if (settingsMessage !== undefined) throw new Error(settingsMessage)
    await writeSetting(props.scope, field, value, t('settingsWriteRejected'))
  }

  const saveProviderProxy = async (provider: Provider): Promise<void> => {
    if (pendingProxySave.current) return
    const draft = proxyDraft(provider)
    setProviderProxyMessages(current => ({ ...current, [provider]: { text: '', error: false } }))
    if (draft.mode === 'proxy') {
      try { parseProxyEndpoint(draft.url) } catch {
        setProviderProxyMessages(current => ({ ...current, [provider]: { text: t('proxyURLInvalid'), error: true } }))
        return
      }
    }
    pendingProxySave.current = true
    setProviderProxyBusy(provider)
    try {
      const current = props.scope.getSnapshot().value?.providerProxies ?? {}
      const updated: ProviderProxySettings = { ...current, [provider]: { mode: draft.mode, ...(draft.mode === 'proxy' ? { url: draft.url.trim() } : {}) } }
      await saveSetting('providerProxies', updated)
      setProviderProxyDrafts(drafts => {
        const next = { ...drafts }
        delete next[provider]
        return next
      })
      setProviderProxyMessages(current => ({ ...current, [provider]: { text: t('proxySaved'), error: false } }))
    } catch {
      setProviderProxyMessages(current => ({ ...current, [provider]: { text: t('proxySaveFailed'), error: true } }))
    } finally {
      pendingProxySave.current = false
      setProviderProxyBusy(undefined)
    }
  }

  const providerLabels: Record<Provider, string> = {
    google: t('providerGoogle'),
    openai: t('providerOpenAI'),
    'openai-compat': t('providerOpenAICompat'),
    seedream: t('providerSeedream'),
    dashscope: t('providerDashScope'),
    'qwen-token-plan': t('providerQwenTokenPlan'),
    xai: t('providerXAI'),
    zhipu: t('providerZhipu'),
    comfyui: t('providerComfyUI'),
    'chatgpt-sub': t('providerChatGPTSub'),
    'grok-sub': t('providerGrokSub'),
    'google-sub': t('providerGoogleSub'),
  }

  useEffect(() => {
    const value = snapshot.value
    setDefaultProvider(value?.provider ?? 'google')
    setDefaultVideoSource(value?.videoSource ?? '')
    setCloudTimeoutSeconds((value?.cloudTimeoutMs ?? DEFAULT_CLOUD_TIMEOUT_MS) / 1000)
    setSaveToWorkspace(value?.saveToWorkspace ?? true)
    setSaveVideoToWorkspace(value?.saveVideoToWorkspace ?? true)
    setWorkspaceFolder(value?.workspaceFolder ?? 'dsh-image-gen')
    setShowPill(value?.showProviderPill === true)
    // Re-adopt persisted row fields only while the draft still mirrors the last
    // derivation; in-progress edits survive unrelated snapshot changes, while
    // untouched fields keep tracking the host. Runtime row state (status,
    // messages, key input) always stays from the live row.
    const persisted = derivePersistedRows(value)
    const previousPersisted = persistedRows.current
    setRows(current => {
      const next = { ...current }
      const adopt = (target: ProviderRowTarget, fields: Partial<ProviderRowState>): void => {
        const merged: ProviderRowState = { ...(next[target] ?? emptyProviderRow()) }
        const previous = previousPersisted[target]
        for (const key of Object.keys(fields) as Array<keyof ProviderRowState>) {
          const lastPersisted = previous?.[key]
          if (lastPersisted === undefined || sameDraftValue(merged[key], lastPersisted)) (merged as unknown as Record<keyof ProviderRowState, unknown>)[key] = fields[key]
        }
        next[target] = merged
      }
      for (const provider of IMAGE_PROVIDERS) adopt(provider, persisted[provider]!)
      for (const channel of resolveOpenAICompatChannels(value ?? {}).slice(1)) adopt(compatChannelRowKey(channel.id), persisted[compatChannelRowKey(channel.id)]!)
      return next
    })
    persistedRows.current = persisted
    const persistedVideo = videoRowsFromSettings(value)
    const previousPersistedVideo = persistedVideoRows.current
    setVideoRowsState(current => {
      const next = videoRowsFromSettings(value)
      for (const [id, draft] of Object.entries(current)) {
        const nextRow = next[id]
        if (nextRow === undefined) {
          if (draft.draftOnly) next[id] = draft
          continue
        }
        const previous = previousPersistedVideo[id]
        for (const key of videoDraftFields) {
          if (draft.draftOnly || (previous !== undefined && !sameDraftValue(draft[key], previous[key]))) (nextRow as unknown as Record<string, unknown>)[key] = draft[key]
        }
        next[id] = {
          ...nextRow, expanded: draft.expanded, advancedExpanded: draft.advancedExpanded, saving: draft.saving,
          dirty: draft.dirty ?? false, workflowIndex: draft.workflowIndex,
          keyInput: draft.keyInput, keyStatus: draft.keyStatus, keyInfo: draft.keyInfo,
          message: draft.message, messageIsError: draft.messageIsError, testing: draft.testing,
          testResult: draft.baseURL === nextRow.baseURL && draft.keyRef === nextRow.keyRef ? draft.testResult : undefined,
        }
      }
      return next
    })
    persistedVideoRows.current = persistedVideo
  }, [snapshot])

  const credentials = props.credentials
  const credentialsAvailable = props.credentialsAvailable
  useEffect(() => {
    let active = true
    const targets: Array<{ key: ProviderRowTarget; keyRef: string }> = [
      ...CLOUD_IMAGE_PROVIDERS.flatMap(provider => {
        const keyRef = cloudCredentialRef(provider)
        return keyRef === undefined ? [] : [{ key: provider as ProviderRowTarget, keyRef }]
      }),
      ...compatChannels.map(channel => ({ key: compatChannelRowKey(channel.id), keyRef: channel.keyRef })),
    ]
    if (!credentialsAvailable()) {
      setRows(current => {
        const next = { ...current }
        for (const target of targets) next[target.key] = { ...(current[target.key] ?? emptyProviderRow()), keyStatus: 'unavailable', keyInfo: undefined }
        return next
      })
      return () => { active = false }
    }
    // Only credential status is updated here; never replace the row's model draft.
    void credentials.describe([QWEN_TOKEN_PLAN_API_KEY_ENV]).then(response => {
      if (!active) return
      const info = response.ok ? response.value?.[QWEN_TOKEN_PLAN_API_KEY_ENV] : undefined
      setRows(current => ({ ...current, 'qwen-token-plan': { ...current['qwen-token-plan'], keyStatus: response.ok ? (info?.configured ? 'configured' : 'missing') : 'unknown', keyInfo: info } }))
    }).catch(() => {
      if (active) setRows(current => ({ ...current, 'qwen-token-plan': { ...current['qwen-token-plan'], keyStatus: 'unknown', keyInfo: undefined } }))
    })
    for (const target of targets) {
      if (target.key === 'qwen-token-plan') continue // the image row observes the DSH credential, including an ambient key
      setRows(current => ({ ...current, [target.key]: { ...current[target.key], keyStatus: 'checking' } }))
      void credentials.describe([target.keyRef]).then(response => {
        if (!active) return
        const info = response.ok ? response.value?.[target.keyRef] : undefined
        setRows(current => ({ ...current, [target.key]: { ...current[target.key], keyStatus: response.ok ? (info?.configured ? 'configured' : 'missing') : 'unknown', keyInfo: info } }))
      }).catch(() => {
        if (!active) return
        setRows(current => ({ ...current, [target.key]: { ...current[target.key], keyStatus: 'unknown' } }))
      })
    }
    return () => { active = false }
  }, [credentials, credentialsAvailable, keyTick, compatChannels])

  useEffect(() => {
    let active = true
    const targets = Object.values(videoRowsState).filter(row => row.keyRef !== undefined && row.keyRef.trim().length > 0)
    if (!credentialsAvailable()) {
      setVideoRowsState(current => {
        const next = { ...current }
        for (const [id, row] of Object.entries(current)) {
          if (row.provider !== 'comfyui') next[id] = { ...row, keyStatus: 'unavailable', keyInfo: undefined }
        }
        return next
      })
      return () => { active = false }
    }
    for (const row of targets) {
      const keyRef = row.keyRef!
      void credentials.describe([keyRef]).then(response => {
        if (!active) return
        const info = response.ok ? response.value?.[keyRef] : undefined
        updateVideoRow(row.id, { keyStatus: response.ok ? (info?.configured ? 'configured' : 'missing') : 'unknown', keyInfo: info })
      }).catch(() => { if (active) updateVideoRow(row.id, { keyStatus: 'unknown' }) })
    }
    return () => { active = false }
  }, [credentials, credentialsAvailable, keyTick, videoCredentialSignature])

  const updateRow = (
    target: ProviderRowTarget,
    patchOrUpdate: Partial<ProviderRowState> | ((row: ProviderRowState) => Partial<ProviderRowState>),
  ): void => {
    setRows(current => {
      const row = current[target]
      if (!row) return current
      const patch = typeof patchOrUpdate === 'function' ? patchOrUpdate(row) : patchOrUpdate
      if (Object.keys(patch).length === 0) return current
      const baseline = persistedRows.current[target]
      const edited = Object.keys(patch).some(key => (key === 'keyInput' || key in (baseline ?? persistedRows.current['openai-compat'] ?? {}))
        && !sameDraftValue(row[key as keyof ProviderRowState], patch[key as keyof ProviderRowState]))
      const next = { ...row, ...patch }
      if (edited) {
        next.dirty = patch.dirty ?? (!baseline || Object.entries(baseline).some(([key, value]) => !sameDraftValue(next[key as keyof ProviderRowState], value)))
        next.message = patch.message ?? ''
        next.messageIsError = patch.messageIsError ?? false
        next.testResult = undefined
        if (!next.modelFetchIsError && patch.modelFetchMessage === undefined) next.modelFetchMessage = ''
      }
      return { ...current, [target]: next }
    })
  }

  const updateCompatEndpoint = (target: ProviderRowTarget, baseURL: string): void => {
    modelFetchGenerations.current[target] = (modelFetchGenerations.current[target] ?? 0) + 1
    const compatTarget = target === 'openai-compat' || target.startsWith('openai-compat:')
    const previousBaseURL = compatTarget ? persistedRows.current[target]?.baseURL ?? '' : ''
    const endpointChanged = !compatTarget || !sameRelayEndpoint(baseURL, previousBaseURL)
    updateRow(target, row => ({
      baseURL,
      fetchingModels: false,
      ...(compatTarget && endpointChanged ? {
        models: [],
        excludedModels: [],
      } : compatTarget && !sameRelayEndpoint(row.baseURL, previousBaseURL) ? {
        models: persistedRows.current[target]?.models ?? [],
        excludedModels: persistedRows.current[target]?.excludedModels ?? [],
      } : {}),
      ...(endpointChanged ? {
        modelOptions: [],
        otherModelOptions: [],
      } : {}),
      modelFetchMessage: '',
      modelFetchIsError: false,
    }))
  }

  /** Keep the channel ref and React state in lockstep for serialized writes. */
  const setCompatChannelsNow = (nextOrUpdate: OpenAICompatChannel[] | ((current: OpenAICompatChannel[]) => OpenAICompatChannel[])): void => {
    const next = typeof nextOrUpdate === 'function' ? nextOrUpdate(compatChannelsRef.current) : nextOrUpdate
    compatChannelsRef.current = next
    setCompatChannels(next)
  }

  /** Serialize whole-list channel writes and merge against the latest accepted array. */
  const writeCompatChannels = async (build: (latest: OpenAICompatChannel[]) => OpenAICompatChannel[], justSavedId?: string): Promise<OpenAICompatChannel[]> => {
    const operation = compatChannelWrites.current.then(async () => {
      const next = build(compatChannelsRef.current)
      const persisted = new Set([...persistedChannelIds(), ...pendingChannelIds.current])
      const accepted = channelsToPersist(next, persisted, justSavedId)
      await saveSetting('openaiCompatChannels', accepted)
      const observed = persistedChannelIds()
      pendingChannelIds.current = new Set(accepted.map(entry => entry.id).filter(id => !observed.has(id)))
      // Re-apply the same change to the latest array so drafts added or
      // removed while the save was in flight survive the completion.
      setCompatChannelsNow(latest => build(latest))
      return next
    })
    compatChannelWrites.current = operation.catch(() => {})
    return operation
  }

  // Adopt host-side channel changes for records without a local edit, so a
  // save from this card never writes back an older model/exclusion decision.
  useEffect(() => {
    const persistedHost = resolveOpenAICompatChannels(snapshot.value ?? {}).slice(1)
    const hostChannels = withBuiltInChannels(persistedHost)
    const isLocal = (id: string): boolean => {
      const row = rowsRef.current[compatChannelRowKey(id)]
      return row?.dirty === true || row?.saving === true
    }
    const next = [...hostChannels]
    const hostIds = new Set(hostChannels.map(channel => channel.id))
    for (const channel of compatChannelsRef.current) {
      if (hostIds.has(channel.id)) continue
      if (isLocal(channel.id) || !compatPersistedIds.current.has(channel.id)) next.push(channel)
    }
    compatPersistedIds.current = new Set(persistedHost.map(channel => channel.id))
    for (const id of compatPersistedIds.current) pendingChannelIds.current.delete(id)
    if (JSON.stringify(next) !== JSON.stringify(compatChannelsRef.current)) setCompatChannelsNow(next)
  }, [snapshot])

  /** Make an already selectable model the row's default. */
  const selectModelAsDefault = (target: ProviderRowTarget, id: string): void => {
    const model = id.trim()
    if (model.length === 0) return
    updateRow(target, row => {
      const previous = row.model.trim()
      const excluded = new Set(row.excludedModels.map(value => value.trim()))
      const keepPrevious = previous.length > 0 && previous !== model && !excluded.has(previous)
      return {
        model,
        models: resolveOpenAICompatModels({
          openaiCompatModel: model,
          openaiCompatModels: keepPrevious ? [...row.models, previous] : row.models,
        }),
        excludedModels: row.excludedModels.filter(value => value.trim() !== model),
      }
    })
  }

  /** Add a discovered model to the selectable list without changing the default. */
  const addSelectableModel = (target: ProviderRowTarget, id: string): void => {
    const model = id.trim()
    if (model.length === 0) return
    updateRow(target, row => ({
      models: resolveOpenAICompatModels({ openaiCompatModel: row.model, openaiCompatModels: [...row.models, model] }),
      excludedModels: row.excludedModels.filter(value => value.trim() !== model),
    }))
    revealModelSelection(target, model)
  }

  /** Remove a model from the selectable list, advancing the default when needed. */
  const removeSelectableModel = (target: ProviderRowTarget, id: string): void => {
    const model = id.trim()
    if (model.length === 0) return
    updateRow(target, row => {
      const remaining = selectableModelsOf(row).filter(value => value !== model)
      const removedDefault = row.model.trim() === model
      return {
        models: remaining,
        ...(removedDefault ? { model: remaining[0] ?? '' } : {}),
        excludedModels: resolveModelExclusions([...row.excludedModels, model], remaining),
      }
    })
  }

  /** Report both errors when a failed paired save cannot roll its first write back. */
  const modelRollbackError = (original: unknown, rollback: unknown): Error => new Error(t('modelSaveRollbackFailed', {
    error: original instanceof Error ? original.message : String(original),
    rollback: rollback instanceof Error ? rollback.message : String(rollback),
  }))

  /** Serialize model writes and undo completed steps if the host rejects any field. */
  const writeModelSelection = async (provider: CloudImageProvider, model: string, selected: string[], excluded: string[]): Promise<void> => {
    const operation = imageModelWrites.current.then(async () => {
      const settings = props.scope.getSnapshot().value
      const changes: Array<[field: string, next: unknown, previous: unknown]> = []
      if (provider === 'openai-compat') {
        changes.push(
          ['openaiCompatModels', selected, settings?.openaiCompatModels ?? []],
          ['openaiCompatExcludedModels', excluded, settings?.openaiCompatExcludedModels ?? []],
        )
      } else {
        for (const [field, values] of [['imageModels', selected], ['imageModelsExcluded', excluded]] as const) {
          const previous = settings?.[field] ?? {}
          const next = { ...previous }
          if (values.length) next[provider] = values
          else delete next[provider]
          changes.push([field, next, previous])
        }
      }
      // Commit the default last so a rejected removal cannot silently switch models.
      changes.push([modelFieldOf(provider), model, settings?.[CLOUD_MODEL_FIELDS[provider]]])
      const completed: typeof changes = []
      try {
        for (const change of changes) {
          await saveSetting(change[0], change[1])
          completed.push(change)
        }
      } catch (cause) {
        let failure = cause
        for (const [field, , previous] of completed.reverse()) {
          try {
            await saveSetting(field, previous)
          } catch (rollback) {
            failure = modelRollbackError(failure, rollback)
          }
        }
        throw failure
      }
    })
    imageModelWrites.current = operation.catch(() => {})
    await operation
  }

  const updateVideoRow = (target: VideoRowTarget, patch: Partial<VideoRowState>): void => {
    setVideoRowsState(current => {
      const existing = current[target]
      if (!existing) return current
      const edited = patch.keyInput !== undefined || videoDraftFields.some(key => key in patch)
      const next = { ...existing, ...patch }
      if (edited) {
        const baseline = persistedVideoRows.current[target]
        next.dirty = patch.dirty ?? (!baseline || videoDraftFields.some(key => !sameDraftValue(next[key], baseline[key])))
        next.message = patch.message ?? ''
        next.messageIsError = patch.messageIsError ?? false
        next.testResult = undefined
      }
      return { ...current, [target]: next }
    })
  }

  const savedRelays = resolveOpenAICompatChannels(snapshot.value ?? {}).slice(1)
  const activeChannel = snapshot.value?.openaiCompatActiveChannel
  const activeImageTarget = defaultProvider === 'openai-compat' && activeChannel && savedRelays.some(c => c.id === activeChannel)
    ? compatChannelRowKey(activeChannel) : defaultProvider
  const [switchingDefault, setSwitchingDefault] = useState(false)
  const selectDefaultProvider = async (target: ProviderRowTarget): Promise<void> => {
    if (switchingDefault || !settingsWritable) return
    const relay = savedRelays.find(c => compatChannelRowKey(c.id) === target)
    const provider = relay ? 'openai-compat' : target as Provider
    const previous = activeChannel || DEFAULT_OPENAI_COMPAT_CHANNEL_ID
    const next = relay?.id ?? DEFAULT_OPENAI_COMPAT_CHANNEL_ID
    let switched = false
    setSwitchingDefault(true)
    setProviderMessage(''); setProviderMessageIsError(false)
    try {
      if (provider === 'openai-compat' && previous !== next) {
        await saveSetting('openaiCompatActiveChannel', next)
        switched = true
      }
      if (defaultProvider !== provider) await saveSetting('provider', provider)
      setDefaultProvider(provider)
    } catch (cause) {
      let message = cause instanceof Error ? cause.message : String(cause)
      if (switched) {
        try { await saveSetting('openaiCompatActiveChannel', previous) }
        catch (rollback) { message = modelRollbackError(cause, rollback).message }
      }
      setProviderMessage(message)
      setProviderMessageIsError(true)
    } finally { setSwitchingDefault(false) }
  }

  const checkVideoWorkflow = (json: string) => {
    const status = inspectVideoWorkflow(json)
    if (status === 'image-input') throw new Error(t('videoWorkflowImageUnsupported'))
    if (status === 'no-video') throw new Error(t('videoWorkflowNoOutput'))
    return status
  }

  const checkedWorkflows = (workflows: ComfyUIWorkflowEntry[], videoModel?: string): ComfyUIWorkflowEntry[] => {
    const entries = workflows.map(entry => {
      const name = entry.name.trim()
      if (!name) throw new Error(t('workflowNameRequired'))
      if (videoModel === name) checkVideoWorkflow(entry.json)
      else validateComfyUIWorkflowJson(entry.json)
      return { ...entry, name, ...(entry.presetPrompt !== undefined ? { presetPrompt: entry.presetPrompt.trim() } : {}) }
    })
    if (new Set(entries.map(entry => entry.name)).size !== entries.length) throw new Error(t('workflowDuplicateName'))
    if (videoModel && !entries.some(entry => entry.name === videoModel)) throw new Error(t('workflowMissing'))
    return entries
  }

  const saveProviderRow = async (provider: Provider, channel?: OpenAICompatChannel, auto = false): Promise<void> => {
    const target = channel === undefined ? provider : compatChannelRowKey(channel.id)
    const row = rows[target]!
    if (row.saving || row.testing || row.fetchingModels) return
    if (!settingsWritable) {
      updateRow(target, { message: settingsMessage ?? t('settingsWriteRejected'), messageIsError: true })
      return
    }
    const baseline = persistedRows.current[target]
    const changed = (key: keyof ProviderRowState) => !auto || !sameDraftValue(row[key], baseline?.[key])
    const persistedBaseURL = baseline?.baseURL ?? channel?.baseURL ?? ''
    const endpointChanged = provider !== 'comfyui' && !isSubscriptionProvider(provider) && !sameRelayEndpoint(row.baseURL, persistedBaseURL)
    const keyInput = row.keyInput.trim()
    const keyRef = channel === undefined ? cloudCredentialRef(provider) : channel.keyRef
    let storedCredentialConfigured = row.keyStatus === 'configured'
    updateRow(target, { saving: true, message: '', messageIsError: false })
    if (endpointChanged && keyInput.length > 0 && !credentialsAvailable()) {
      updateRow(target, { saving: false, message: t('credentialsUnavailable'), messageIsError: true })
      return
    }
    if (endpointChanged && !storedCredentialConfigured && keyRef !== undefined && row.keyStatus !== 'missing') {
      if (!credentialsAvailable()) {
        updateRow(target, { saving: false, message: t('credentialsUnavailable'), messageIsError: true })
        return
      }
      try {
        const response = await props.credentials.describe([keyRef])
        if (response?.ok !== true) throw new Error(t('credentialsUnavailable'))
        storedCredentialConfigured = response.value?.[keyRef]?.configured === true
      } catch (cause) {
        updateRow(target, {
          saving: false,
          message: cause instanceof Error ? cause.message : t('credentialsUnavailable'),
          messageIsError: true,
        })
        return
      }
    }
    if (endpointChanged && keyInput.length === 0 && storedCredentialConfigured) {
      updateRow(target, { saving: false, message: t('apiKeyRequiredForEndpointChange'), messageIsError: false })
      return
    }
    let clearedKeyRef: string | undefined
    const clearPreviousKey = async (): Promise<void> => {
      // Fully validate the form before touching a credential. Never expose the
      // old key at the new endpoint, even if the replacement write fails.
      if (endpointChanged && keyInput.length > 0 && storedCredentialConfigured) {
        if (keyRef === undefined) throw new Error(t('comfyuiNoKey'))
        if (!credentialsAvailable()) throw new Error(t('credentialsUnavailable'))
        if (typeof props.credentials.unset !== 'function') throw new Error(t('apiKeyRequiredForEndpointChange'))
        const response = await props.credentials.unset(keyRef)
        if (!response.ok) throw new Error(response.error?.message ?? t('saveKeyFailed'))
        clearedKeyRef = keyRef
        updateRow(target, { keyStatus: 'missing' })
      }
    }
    try {
      if (keyInput && endpointChanged) {
        const problem = draftAddressProblem(row.baseURL)
        if (problem) throw new Error(problem)
      }
      if (channel !== undefined) {
        const label = row.label.trim()
        if (label.length === 0) throw new Error(t('channelNameRequired'))
        let customProtocol: CustomImageProtocol | undefined
        if (row.customProtocolText.trim().length > 0) {
          try {
            customProtocol = validateCustomImageProtocol(JSON.parse(row.customProtocolText))
          } catch {
            throw new Error(t('customProtocolInvalid'))
          }
        }
        const selectedModels = selectableModelsOf(row)
        const excludedModels = resolveModelExclusions(row.excludedModels, selectedModels)
        const updated: OpenAICompatChannel = {
          ...channel,
          label,
          baseURL: row.baseURL.trim(),
          model: row.model.trim(),
          models: selectedModels,
          excludedModels,
          supportsGif: row.supportsGif,
          editModel: row.editModel.trim(),
          quality: row.generationQuality.trim(),
          qualityOptions: [...new Set(row.qualityOptionsText.split(',').map(value => value.trim()).filter(Boolean))],
          extraBody: parseExtraFields(row.generateExtraText, t('editExtraInvalid')),
          editSizeMode: row.editSizeMode,
          editFormat: row.editFormat,
          editExtra: parseExtraFields(row.editExtraText, t('editExtraInvalid')),
          sizes: parseSizeTable(row.sizeTableText, t('sizeTableInvalid')),
          ...(customProtocol !== undefined ? { customProtocol } : {}),
        }
        if (customProtocol === undefined) delete updated.customProtocol
        if (excludedModels.length === 0) delete updated.excludedModels
        await clearPreviousKey()
        // The built-in channel stays a draft until its own row is saved.
        await writeCompatChannels(
          latest => latest.some(entry => entry.id === channel.id)
            ? latest.map(entry => entry.id === channel.id ? updated : entry)
            : [...latest, updated],
          channel.id,
        )
        if (keyInput.length > 0) {
          if (!credentialsAvailable()) throw new Error(t('credentialsUnavailable'))
          const response = await props.credentials.set(channel.keyRef, keyInput)
          if (!response.ok) throw new Error(response.error?.message ?? t('saveKeyFailed'))
          updateRow(target, { keyInput: '', keyStatus: 'configured' })
        }
      } else if (provider === 'comfyui') {
        const entries = checkedWorkflows(row.workflows)
        const activeEntry = entries.find(entry => entry.name === row.activeWorkflow.trim()) ?? entries[0]
        await saveSetting('comfyuiBaseURL', row.baseURL)
        await saveSetting('comfyuiWorkflows', entries)
        await saveSetting('comfyuiActiveWorkflow', activeEntry === undefined ? '' : activeEntry.name)
        await saveSetting('comfyuiWorkflowJson', activeEntry === undefined ? '' : activeEntry.json)
        await saveSetting('comfyuiWorkflowName', activeEntry === undefined ? '' : activeEntry.name)
        await saveSetting('comfyuiTimeoutMs', Math.max(1, Math.round(row.timeoutSeconds)) * 1000)
      } else if (isSubscriptionProvider(provider)) {
        await Promise.resolve()
      } else {
        const official = isModelListProvider(provider) ? provider : undefined
        const editExtra = provider === 'openai-compat' ? parseExtraFields(row.editExtraText, t('editExtraInvalid')) : {}
        const sizeTable = provider === 'openai' || provider === 'openai-compat' ? parseSizeTable(row.sizeTableText, t('sizeTableInvalid')) : {}
        const generateExtra = provider === 'openai-compat' ? parseExtraFields(row.generateExtraText, t('editExtraInvalid')) : {}
        let customProtocol: CustomImageProtocol | undefined
        if (provider === 'openai-compat' && row.customProtocolText.trim().length > 0) {
          try {
            customProtocol = validateCustomImageProtocol(JSON.parse(row.customProtocolText))
          } catch {
            throw new Error(t('customProtocolInvalid'))
          }
        }
        const savedModel = official === undefined ? row.model : canonicalOfficialModelId(official, row.model)
        if (provider === 'openai' && savedModel.length > 0) for (const tiers of Object.values(sizeTable)) for (const size of Object.values(tiers)) validateOfficialSize(savedModel, size)
        // This row inherits the chat credential by name and hides the connection
        // fields. Never unset the shared key when saving a model or proxy setting.
        if (endpointChanged && storedCredentialConfigured && provider !== 'qwen-token-plan') await clearPreviousKey()
        if (changed('baseURL')) await saveSetting(baseURLFieldOf(provider), row.baseURL)
        const selectedModels = selectableModelsOf(row, official)
        const excludedModels = resolveModelExclusions(
          official === undefined ? row.excludedModels : row.excludedModels.map(id => canonicalOfficialModelId(official, id)),
          selectedModels,
        )
        if (provider === 'google' && changed('googleNative')) await saveSetting('googleNative', row.googleNative)
        if (provider === 'openai' && changed('sizeTableText')) await saveSetting('openaiSizes', sizeTable)
        if (provider === 'openai-compat') {
          if (changed('label')) await saveSetting('openaiCompatLabel', row.label.trim())
          if (changed('supportsGif')) await saveSetting('openaiCompatSupportsGif', row.supportsGif)
          if (changed('editModel')) await saveSetting('openaiCompatEditModel', row.editModel.trim())
          if (changed('editFormat')) await saveSetting('openaiCompatEditFormat', row.editFormat)
          if (changed('editExtraText')) await saveSetting('openaiCompatEditExtra', editExtra)
          if (changed('sizeTableText')) await saveSetting('openaiCompatSizes', sizeTable)
          if (changed('generationQuality')) await saveSetting('openaiCompatQuality', row.generationQuality.trim())
          if (changed('qualityOptionsText')) await saveSetting('openaiCompatQualityOptions', [...new Set(row.qualityOptionsText.split(',').map(value => value.trim()).filter(Boolean))])
          if (changed('generateExtraText')) await saveSetting('openaiCompatExtraBody', generateExtra)
          if (changed('customProtocolText')) await saveSetting('openaiCompatCustomProtocol', customProtocol ?? {})
          if (changed('editSizeMode')) await saveSetting('openaiCompatEditSizeMode', row.editSizeMode)
        }
        if (provider === 'seedream') {
          if (changed('outputFormat')) await saveSetting('seedreamOutputFormat', row.outputFormat)
          if (changed('watermark')) await saveSetting('seedreamWatermark', row.watermark)
          if (changed('background')) await saveSetting('seedreamBackground', row.background)
        }
        if (changed('model') || changed('models') || changed('excludedModels')) await writeModelSelection(provider, savedModel, selectedModels, excludedModels)
        if (keyInput.length > 0) {
          const keyRef = cloudCredentialRef(provider)
          if (keyRef === undefined) throw new Error(t('comfyuiNoKey'))
          if (!credentialsAvailable()) throw new Error(t('credentialsUnavailable'))
          const response = await props.credentials.set(keyRef, keyInput)
          if (!response.ok) throw new Error(response.error?.message ?? t('saveKeyFailed'))
          updateRow(target, { keyInput: '', keyStatus: 'configured' })
        }
      }
      updateRow(target, {
        dirty: false, workflowIndex: undefined, message: t('saved'), messageIsError: false,
        testResult: undefined, modelFetchMessage: '', modelFetchIsError: false,
      })
    } catch (cause) {
      if (clearedKeyRef !== undefined) updateRow(target, { keyStatus: 'missing' })
      updateRow(target, { message: cause instanceof Error ? cause.message : String(cause), messageIsError: true })
    } finally {
      updateRow(target, { saving: false })
    }
  }

  // The host replaces the entire map. Serialize the read and merge as well as
  // the write so a second row (including credential copy) sees the first save.
  type VideoEntry = NonNullable<ImageSettings['videoChannels']>[string]
  const writeVideoChannel = (id: string, edit: (previous: VideoEntry | undefined) => VideoEntry | undefined) => {
    const write = videoWrites.current.then(async () => {
      const current = { ...props.scope.getSnapshot().value?.videoChannels }
      const entry = edit(current[id])
      if (entry === undefined) delete current[id]
      else current[id] = entry
      await saveSetting('videoChannels', current)
    })
    // Report failures to the caller, but keep the queue usable for other rows.
    videoWrites.current = write.catch(() => {})
    return write
  }

  // Clear a video-owned slot that no saved row refers to: the key a save
  // replaced, or a new slot whose settings write failed. Best effort, because a
  // leftover slot is never read.
  const releaseVideoSlot = async (slot: string | undefined): Promise<void> => {
    const unset = props.credentials.unset
    if (!unset || !releasableVideoSlot(slot, videoRows((props.scope.getSnapshot().value ?? {}) as Config)) || !credentialsAvailable()) return
    try { await unset(slot) } catch { /* The slot stays until the user clears it. */ }
  }

  // Whether the row's video-owned slot may hold a key. Only a slot known to be
  // empty is written in place; a status that is still unknown is looked up, and
  // a failed lookup counts as in use.
  const videoSlotInUse = async (row: VideoRowState): Promise<boolean> => {
    const ref = row.keyRef
    // A row that never named a slot has nothing in use to replace.
    if (ref === undefined || !ref.startsWith('DSH_VIDEO_GEN_') || row.keyStatus === 'missing') return false
    if (row.keyStatus === 'configured' || !credentialsAvailable()) return true
    try {
      const response = await props.credentials.describe([ref])
      return !response.ok || response.value?.[ref]?.configured === true
    } catch { return true }
  }

  const copyVideoCredential = async (id: string): Promise<void> => {
    const row = videoRowsState[id]
    if (!row || row.saving || row.testing || !settingsWritable) return
    const source = imageCredentialRefForVideo(row, snapshot.value)
    const replaceActive = await videoSlotInUse(row)
    const target = videoCredentialRefForWrite(row.provider, row.channel, row.keyRef, replaceActive)
    if (source === undefined || target === undefined || target === source) {
      updateVideoRow(id, { message: t('videoCredentialCopyUnavailable'), messageIsError: true })
      return
    }
    const replacing = row.keyInput ? 'copyOverwrite' : replaceActive ? 'copyReplaceSaved' : undefined
    if (replacing && !window.confirm(t(replacing))) return
    updateVideoRow(id, { saving: true, message: '', messageIsError: false, testResult: undefined })
    try {
      // Copy only the credential. Unsaved endpoint/model edits still require Save.
      const initial = persistedVideoRows.current[id] ?? row
      const config = (props.scope.getSnapshot().value ?? {}) as Config
      const currentEntry: VideoChannelSettings = config.videoChannels?.[id] ?? {
        label: initial.label, model: initial.model, baseURL: initial.baseURL,
        keyRef: undefined,
        extraBody: parseExtraFields(initial.extraText, t('editExtraInvalid')),
      }
      assertUniqueVideoCredentialRefs(videoRows({ ...config,
        videoChannels: { ...(config.videoChannels ?? {}), [id]: { ...currentEntry, keyRef: target! } },
      }))
      const response = await fetch(VIDEO_CREDENTIAL_COPY_ROUTE, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ from: source, to: target }),
      })
      const result = await response.json().catch(() => ({})) as { ok?: boolean; error?: string }
      if (!response.ok || result.ok !== true) throw new Error(t(result.error === 'source-credential-missing' ? 'copySourceMissing' : 'videoCredentialCopyFailed'))
      // A fresh target keeps the active row and credential untouched if the
      // settings writer fails after the copy succeeds.
      updateVideoRow(id, { keyInput: '' })
      try {
        await writeVideoChannel(id, previous => ({ ...(previous ?? currentEntry), keyRef: target }))
      } catch (cause) {
        if (target !== row.keyRef) await releaseVideoSlot(target)
        throw cause
      }
      if (target !== row.keyRef) await releaseVideoSlot(row.keyRef)
      updateVideoRow(id, { keyRef: target, keyStatus: 'configured', message: t('videoCredentialCopied'), messageIsError: false })
    } catch (cause) {
      updateVideoRow(id, { message: cause instanceof Error ? cause.message : String(cause), messageIsError: true })
    } finally {
      updateVideoRow(id, { saving: false })
    }
  }

  const saveVideoRow = async (id: string): Promise<void> => {
    const row = videoRowsState[id]
    if (!row || row.saving || row.testing || !settingsWritable) return
    updateVideoRow(id, { saving: true, message: '', messageIsError: false })
    try {
      if (row.provider === 'openai-compat') {
        if (id !== DEFAULT_VIDEO_RELAY && !row.label.trim()) throw new Error(t('channelNameRequired'))
        // Check before writing a key. Include other drafts and the actual saved
        // names in case a conflicting rename has not been committed yet.
        const name = videoLabelKey(row.label)
        const persisted = videoRows((props.scope.getSnapshot().value ?? {}) as Config)
        const previous = persisted.find(other => other.id === id)
        if ((!previous || videoLabelKey(previous.label) !== name)
          && [...persisted, ...Object.values(videoRowsState)].some(other => other.id !== id && videoLabelKey(other.label) === name)) {
          throw new Error(t('videoChannelNameDuplicate'))
        }
      }
      // The host refuses to send a key to a plaintext remote endpoint. Say so at
      // save time instead of at the first test or paid submission.
      const endpointProblem = row.baseURL.trim() ? videoEndpointProblem(row.baseURL, row.provider !== 'comfyui') : undefined
      if (endpointProblem !== undefined) throw new Error(t(endpointProblem === 'insecure' ? 'videoEndpointInsecure' : 'videoEndpointInvalid'))
      const extraBody = parseExtraFields(row.extraText, t('editExtraInvalid'))
      if (row.provider === 'seedream' || row.provider === 'dashscope') {
        checkVideoDuration(row.provider, row.model, extraBody.duration)
      }
      let customProtocol: CustomVideoProtocol | undefined
      if (row.provider === 'openai-compat' && row.customProtocolText.trim().length > 0) {
        try {
          customProtocol = validateCustomVideoProtocol(JSON.parse(row.customProtocolText))
        } catch {
          throw new Error(t('videoCustomProtocolInvalid'))
        }
      }
      const independentKeyRef = defaultVideoKeyRef(row.provider, row.channel)
      // Keep a legacy image-side reference usable until the user enters a new
      // key or explicitly uses the copy action. Saving an unrelated video
      // field must not silently point the row at an empty credential slot.
      const hasNewKey = row.keyInput.trim().length > 0
      const previousAddress = persistedVideoRows.current[id]?.baseURL
      if (!hasNewKey && row.provider !== 'comfyui' && previousAddress !== undefined && !sameRelayEndpoint(previousAddress, row.baseURL)
        && ((row.keyRef && !row.keyRef.startsWith('DSH_VIDEO_GEN_') && row.keyStatus !== 'missing') || await videoSlotInUse(row))) throw new Error(t('apiKeyRequiredForEndpointChange'))
      const replaceActive = hasNewKey && await videoSlotInUse(row)
      const keyRef = hasNewKey
        ? videoCredentialRefForWrite(row.provider, row.channel, row.keyRef, replaceActive)
        : row.keyRef ?? independentKeyRef
      const entry: VideoChannelSettings = {
        model: row.model.trim(),
        label: row.label.trim(),
        baseURL: row.baseURL.trim(),
        keyRef,
        extraBody,
        ...(customProtocol !== undefined ? { customProtocol } : {}),
        ...(row.provider === 'comfyui' ? {
          workflows: checkedWorkflows(row.workflows, row.model.trim()),
          timeoutMs: Math.min(3600, Math.max(600, Math.round(row.timeoutSeconds))) * 1000,
        } : {}),
      }
      const config = (props.scope.getSnapshot().value ?? {}) as Config
      const nextChannels = { ...(config.videoChannels ?? {}), [id]: entry }
      // A credential slot must have one enabled video owner before either row
      // can save or clear it.
      assertUniqueVideoCredentialRefs(videoRows({ ...config, videoChannels: nextChannels }))
      // Write a replacement credential into a fresh slot. The old active slot
      // stays untouched if either the credential service or settings writer
      // rejects the save.
      if (hasNewKey) {
        if (keyRef === undefined) throw new Error(t('comfyuiNoKey'))
        if (!credentialsAvailable()) throw new Error(t('credentialsUnavailable'))
        const response = await props.credentials.set(keyRef, row.keyInput.trim())
        if (!response.ok) throw new Error(response.error?.message ?? t('saveKeyFailed'))
      }
      try {
        await writeVideoChannel(id, () => entry)
      } catch (cause) {
        // The settings were not saved, so nothing refers to a newly written slot.
        if (hasNewKey && keyRef !== row.keyRef) await releaseVideoSlot(keyRef)
        throw cause
      }
      // The replaced key must not stay readable after the user rotated it.
      if (hasNewKey && keyRef !== row.keyRef) await releaseVideoSlot(row.keyRef)
      updateVideoRow(id, {
        keyRef, dirty: false, workflowIndex: undefined, draftOnly: false, message: t('saved'), messageIsError: false, testResult: undefined,
        ...(hasNewKey ? { keyInput: '', keyStatus: 'configured' as const } : {}),
      })
    } catch (cause) {
      updateVideoRow(id, { message: cause instanceof Error ? cause.message : String(cause), messageIsError: true })
    } finally {
      updateVideoRow(id, { saving: false })
    }
  }

  // Leave destinations, credentials, custom protocols and new channels under explicit control.
  const [typing, setTyping] = useState('')
  const editing = (id: string) => ({
    onFocusCapture: (event: { target: EventTarget }) => {
      if ((event.target as HTMLElement).matches('textarea, input:not([type=checkbox]):not([type=radio])')) setTyping(id)
    },
    onBlurCapture: () => setTyping(''),
  })
  const automatic = (row: ProviderRowState | VideoRowState, baseline?: Partial<ProviderRowState | VideoRowState>) =>
    settingsWritable && !!baseline && row.keyStatus === 'configured' && !row.keyInput
    && row.baseURL === baseline.baseURL && row.customProtocolText === (baseline.customProtocolText ?? '')
    && !('draftOnly' in row && row.draftOnly) && !row.messageIsError
  useEffect(() => {
    if (!settingsWritable) return
    const pending: Array<() => Promise<void>> = []
    for (const target of Object.keys(rows) as ProviderRowTarget[]) {
      const row = rows[target]
      if (!row?.dirty || row.saving || row.testing || row.fetchingModels || typing === 'image/' + target
        || !automatic(row, persistedRows.current[target])) continue
      const channel = compatChannels.find(entry => compatChannelRowKey(entry.id) === target)
      if (target.includes(':') && !channel) continue
      pending.push(() => saveProviderRow(channel ? 'openai-compat' : target as Provider, channel, true))
    }
    for (const row of Object.values(videoRowsState)) {
      if (row.provider === 'comfyui' || !row.dirty || row.saving || row.testing || typing === 'video/' + row.id
        || !automatic(row, persistedVideoRows.current[row.id])) continue
      pending.push(() => saveVideoRow(row.id))
    }
    if (!pending.length) return
    const timer = setTimeout(() => { for (const save of pending) void save() }, 350)
    return () => clearTimeout(timer)
  }, [rows, videoRowsState, typing, settingsWritable, compatChannels])

  const saveControl = (row: ProviderRowState | VideoRowState, auto: boolean, busy: boolean) => {
    const label = pickLocaleText(lang, { zh: '保存连接', en: 'Save connection', fr: 'Enregistrer la connexion', ru: 'Сохранить подключение' })
    return auto && !row.saving ? <span className="dsh-ig-auto-note">
      {pickLocaleText(lang, { zh: '参数自动保存', en: 'Auto-save on', fr: 'Enregistrement automatique', ru: 'Автосохранение' })}
    </span> : <button className="dsh-ig-save" type="submit" disabled={busy || !settingsWritable}>
      {row.saving ? t('saving') : row.keyInput ? label : t('save')}
    </button>
  }

  const selectDefaultVideoSource = (id: string): void => {
    const previous = defaultVideoSource
    setDefaultVideoSource(id)
    setVideoMessage(''); setVideoMessageIsError(false)
    void saveSetting('videoSource', id).catch((cause: unknown) => {
      setDefaultVideoSource(previous)
      setVideoMessage(cause instanceof Error ? cause.message : String(cause))
      setVideoMessageIsError(true)
    })
  }

  const newChannelId = () => `channel-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

  const persistedChannelIds = (): Set<string> => new Set((props.scope.getSnapshot().value?.openaiCompatChannels ?? []).map(entry => entry.id))

  const addVideoChannel = (): void => {
    const channel = newChannelId()
    const id = compatChannelRowKey(channel)
    const taken = new Set([...savedVideoRows, ...Object.values(videoRowsState)].map(row => videoLabelKey(row.label)))
    let number = 2
    while (taken.has(videoLabelKey('OpenAI 兼容 ' + number))) number++
    const label = localizeChannelLabel('OpenAI 兼容 ' + number, lang)
    const row = videoRowsFromSettings({ videoChannels: { [id]: { label, model: '', baseURL: '' } } })[id]!
    setVideoChannelFilter('all')
    setVideoRowsState(current => ({ ...current, [id]: { ...row, draftOnly: true, dirty: true, expanded: true } }))
  }

  const removeVideoChannel = async (row: VideoRowState): Promise<void> => {
    const { id, channel } = row
    if (!settingsWritable || row.saving || !channel || id === DEFAULT_VIDEO_RELAY) return
    if (!window.confirm(t('removeVideoChannelConfirm', { label: row.label }))) return
    updateVideoRow(id, { saving: true, message: '' })
    try {
      if (!row.draftOnly) {
        await writeVideoChannel(id, () => {
          const legacy = props.scope.getSnapshot().value?.openaiCompatChannels?.some(entry =>
            entry.id.trim() === channel && (entry.videoModel?.trim() || Object.keys(entry.videoExtraBody ?? {}).length))
          return legacy ? { removed: true } : undefined
        })
      }
      setVideoRowsState(current => {
        const next = { ...current }
        delete next[id]
        return next
      })
    } catch (cause) {
      updateVideoRow(id, { expanded: true, saving: false, message: cause instanceof Error ? cause.message : String(cause), messageIsError: true })
    }
  }

  const addCompatChannel = (): void => {
    const id = newChannelId()
    const label = `OpenAI 兼容 ${compatChannelsRef.current.filter(channel => channel.id !== MODELGO_CHANNEL_ID).length + 2}`
    const channel: OpenAICompatChannel = {
      id,
      label,
      keyRef: openAICompatKeyRef(id),
      baseURL: '',
      model: '',
      models: [],
      qualityOptions: [...DEFAULT_COMPAT_QUALITIES],
    }
    // A new channel starts without a key, so the configured-only view would
    // hide it as soon as the credential probe reports "missing". Keep the
    // newly created draft visible and expanded for the user to finish setup.
    setImageChannelFilter('all')
    setCompatChannelsNow(current => [...current, channel])
    setRows(current => ({
      ...current,
      [compatChannelRowKey(id)]: { ...emptyProviderRow(), ...compatRowFields(channel), dirty: true, expanded: true },
    }))
  }

  const removeCompatChannel = async (channel: OpenAICompatChannel): Promise<void> => {
    if (!window.confirm(t('removeChannelConfirm', { label: channel.label }))) return
    const target = compatChannelRowKey(channel.id)
    const persisted = persistedChannelIds().has(channel.id) || pendingChannelIds.current.has(channel.id)
    if (!persisted) {
      setCompatChannelsNow(current => current.filter(entry => entry.id !== channel.id))
      setRows(current => {
        const next = { ...current }
        delete next[target]
        return next
      })
      return
    }
    let removed = false
    updateRow(target, { saving: true, message: '', messageIsError: false })
    try {
      await writeCompatChannels(latest => latest.filter(entry => entry.id !== channel.id))
      if (snapshot.value?.openaiCompatActiveChannel === channel.id) await saveSetting('openaiCompatActiveChannel', 'default')
      removed = true
      setRows(current => {
        const next = { ...current }
        delete next[target]
        return next
      })
    } catch (cause) {
      updateRow(target, { message: cause instanceof Error ? cause.message : String(cause), messageIsError: true })
    } finally {
      if (!removed) updateRow(target, { saving: false })
    }
  }

  const draftAddressProblem = (address: string): string | undefined => {
    if (!address.trim()) return t('endpointRequired')
    const problem = videoEndpointProblem(address, true)
    if (problem) return t(problem === 'insecure' ? 'videoEndpointInsecure' : 'videoEndpointInvalid')
    const url = new URL(address)
    return url.username || url.password || url.search || url.hash ? t('videoEndpointInvalid') : undefined
  }

  const providerActionBlockMessage = (provider: Provider, channel?: OpenAICompatChannel): string | undefined => {
    const target = channel === undefined ? provider : compatChannelRowKey(channel.id)
    const row = rows[target]!
    if (isSubscriptionProvider(provider)) return undefined
    const address = row.baseURL.trim()
    if (row.keyInput.trim()) return draftAddressProblem(address)
    if (channel?.id === MODELGO_CHANNEL_ID && !persistedChannelIds().has(MODELGO_CHANNEL_ID)) return t('saveKeyFirst')
    if (!address) return t('endpointRequired')
    const savedAddress = channel === undefined ? baseURLOf(provider, props.scope.getSnapshot().value) : channel.baseURL
    if (address !== savedAddress.trim()) return t('saveEndpointFirst')
    if (provider === 'google' && row.googleNative !== (props.scope.getSnapshot().value?.googleNative === true)) return t('saveGoogleProtocolFirst')
    return undefined
  }

  const probeErrorMessage = ({ reason, message }: ProbeOutcome): string => {
    if (reason === 'host-unreachable') return t('hostUnreachable')
    if (reason === 'missing-key') return t('badgeMissing')
    if (reason === 'unauthorized') return t('testUnauthorized')
    if (reason === 'invalid-response') return t('testInvalidResponse')
    if (message === 'Base URL is not configured') return t('savedEndpointMissing')
    if (message === 'fetch failed' || message === 'Failed to fetch') return t('providerUnreachable')
    return message ?? t('testFailed')
  }

  // Omitting the relay id means "the current chat channel" to the host.
  // Settings actions always belong to the specific row the user opened.
  const imageProbeTarget = (provider: Provider, channel?: OpenAICompatChannel) => {
    const row = rows[channel === undefined ? provider : compatChannelRowKey(channel.id)]!
    return {
      provider,
      ...(provider === 'openai-compat' ? { channel: channel?.id ?? DEFAULT_OPENAI_COMPAT_CHANNEL_ID } : {}),
      ...(row.keyInput.trim() ? { draft: { key: row.keyInput.trim(), address: row.baseURL.trim() }, native: row.googleNative } : {}),
    }
  }

  /** Probe through the host route so the browser side never touches credential values. */
  const testConnection = async (provider: Provider, channel?: OpenAICompatChannel): Promise<void> => {
    const target = channel === undefined ? provider : compatChannelRowKey(channel.id)
    const blocked = providerActionBlockMessage(provider, channel)
    if (blocked !== undefined) {
      updateRow(target, { message: blocked, messageIsError: false, testResult: undefined })
      return
    }
    updateRow(target, { testing: true, testResult: undefined, message: '', messageIsError: false })
    const testResult = await requestProbe(imageProbeTarget(provider, channel))
    if (testResult.reason === 'host-unreachable') {
      updateRow(target, { testing: false, message: t('hostUnreachable'), messageIsError: true })
      return
    }
    updateRow(target, { testing: false, testResult })
  }

  const testVideoConnection = async (row: VideoRowState): Promise<void> => {
    if (row.testing || row.saving) return
    const { id } = row
    const saved = videoRowsFromSettings(props.scope.getSnapshot().value)[id]
    const blocked = row.keyInput.trim() ? draftAddressProblem(row.baseURL) : !row.baseURL.trim() ? t('videoAddressRequired')
      : row.draftOnly || saved?.baseURL !== row.baseURL.trim() ? t('videoSaveAddressFirst') : undefined
    if (blocked) {
      updateVideoRow(id, { message: blocked, messageIsError: false, testResult: undefined })
      return
    }
    updateVideoRow(id, { testing: true, message: '', messageIsError: false, testResult: undefined })
    const result = await requestProbe({
      action: 'video', sourceId: id,
      ...(row.keyInput.trim() ? { draft: { key: row.keyInput.trim(), address: row.baseURL.trim() } } : {}),
    })
    setVideoRowsState(current => {
      const latest = current[id]
      if (!latest) return current
      const testResult = latest.keyInput === row.keyInput && latest.baseURL === row.baseURL && latest.keyRef === row.keyRef ? result : undefined
      return { ...current, [id]: { ...latest, testing: false, testResult } }
    })
  }

  /** Pull the provider's image-capable model ids through the host route (Google and the OpenAI family). */
  const fetchProviderModels = async (provider: CloudImageProvider, channel?: OpenAICompatChannel): Promise<void> => {
    const target = channel === undefined ? provider : compatChannelRowKey(channel.id)
    const generation = (modelFetchGenerations.current[target] ?? 0) + 1
    modelFetchGenerations.current[target] = generation
    const isCurrentRequest = (): boolean => modelFetchGenerations.current[target] === generation
    const blocked = providerActionBlockMessage(provider, channel)
    if (blocked !== undefined) {
      updateRow(target, { modelFetchMessage: blocked, modelFetchIsError: false })
      return
    }
    updateRow(target, { fetchingModels: true, modelFetchMessage: '', modelFetchIsError: false })
    try {
      const payload = await requestProbe({ ...imageProbeTarget(provider, channel), action: 'models' })
      if (!isCurrentRequest()) return
      if (payload.ok && Array.isArray(payload.models)) {
        const official = provider === 'openai-compat' ? undefined : provider
        const normalize = (id: string): string => official === undefined ? id.trim() : canonicalOfficialModelId(official, id)
        const models = [...new Set(payload.models
          .filter((id): id is string => typeof id === 'string')
          .map(normalize)
          .filter(Boolean))]
        const otherModels = Array.isArray(payload.otherModels)
          ? [...new Set(payload.otherModels
            .filter((id): id is string => typeof id === 'string')
            .map(normalize)
            .filter(Boolean))]
          : []
        const found = models.length > 0 ? t('modelsFound', { n: String(models.length) }) : t('modelsNone')
        updateRow(target, current => {
          const excluded = new Set(current.excludedModels.map(normalize).filter(Boolean))
          const currentModels = [...new Set(current.models.map(normalize).filter(Boolean))]
            .filter(id => !excluded.has(id))
          const currentDefault = normalize(current.model)
          return {
            modelOptions: models,
            otherModelOptions: otherModels,
            models: resolveOpenAICompatModels({
              ...(currentDefault.length > 0 ? { openaiCompatModel: currentDefault } : {}),
              openaiCompatModels: [...currentModels, ...models.filter(id => !excluded.has(id))],
            }),
            modelFetchMessage: otherModels.length > 0 ? found + t('otherModelsFound', { n: String(otherModels.length) }) : found,
            modelFetchIsError: models.length === 0 && otherModels.length === 0,
          }
        })
      } else {
        updateRow(target, { modelFetchMessage: probeErrorMessage(payload), modelFetchIsError: true })
      }
    } catch (cause) {
      if (!isCurrentRequest()) return
      updateRow(target, { modelFetchMessage: cause instanceof Error ? cause.message : String(cause), modelFetchIsError: true })
    } finally {
      if (isCurrentRequest()) updateRow(target, { fetchingModels: false })
    }
  }

  const clearProviderKey = async (provider: CloudImageProvider, channel?: OpenAICompatChannel): Promise<void> => {
    const target = channel === undefined ? provider : compatChannelRowKey(channel.id)
    const keyRef = channel !== undefined ? channel.keyRef : cloudCredentialRef(provider)
    if (keyRef === undefined) return
    if (typeof props.credentials.unset !== 'function') {
      updateRow(target, { message: t('clearKeyUnsupported'), messageIsError: true })
      return
    }
    updateRow(target, { saving: true, message: '', messageIsError: false })
    try {
      const response = await props.credentials.unset(keyRef)
      if (!response.ok) throw new Error(response.error?.message ?? t('clearKeyFailed'))
      updateRow(target, { keyStatus: 'missing', keyInput: '', testResult: undefined, message: t('keyCleared'), messageIsError: false })
    } catch (cause) {
      updateRow(target, { message: cause instanceof Error ? cause.message : String(cause), messageIsError: true })
    } finally {
      updateRow(target, { saving: false })
    }
  }

  const clearVideoKey = async (id: string): Promise<void> => {
    const row = videoRowsState[id]
    if (!row || !canClearVideoKey(row) || row.keyRef === undefined || row.saving || !settingsWritable) return
    if (typeof props.credentials.unset !== 'function') {
      updateVideoRow(id, { message: t('clearKeyUnsupported'), messageIsError: true })
      return
    }
    updateVideoRow(id, { saving: true, message: '', messageIsError: false })
    try {
      assertUniqueVideoCredentialRefs(videoRows((props.scope.getSnapshot().value ?? {}) as Config))
      const response = await props.credentials.unset(row.keyRef)
      if (!response.ok) throw new Error(response.error?.message ?? t('clearKeyFailed'))
      updateVideoRow(id, { keyStatus: 'missing', keyInput: '', testResult: undefined, message: t('keyCleared'), messageIsError: false })
    } catch (cause) {
      updateVideoRow(id, { message: cause instanceof Error ? cause.message : String(cause), messageIsError: true })
    } finally {
      updateVideoRow(id, { saving: false })
    }
  }

  const testResultText = (result: ProbeOutcome | undefined): string => {
    if (result === undefined) return ''
    if (result.ok) return t(result.reachableOnly ? 'testReachableOnly' : 'testOk')
    if (result.reason === 'error' && result.message) return `${t('testFailed')}: ${probeErrorMessage(result)}`
    return probeErrorMessage(result)
  }

  const [suggestion, setSuggestion] = useState<{
    text: string
    undo?: () => void
    canUndo?: (images: ProviderRows, videos: VideoRows) => boolean
  }>()
  const dirty = Object.values(rows).some(hasChanges) || Object.values(videoRowsState).some(hasChanges)
  const assist = (mode: 'image' | 'video', provider: string, id: string, row: ProviderRowState | VideoRowState) => {
    const failure = row.testResult?.ok === false ? row.testResult.message?.match(/^HTTP [45]\d\d/)?.[0] ?? row.testResult.reason ?? 'error'
      : 'modelFetchIsError' in row && row.modelFetchIsError ? 'error' : undefined
    return <AssistantAction mode={mode} lang={lang} assistant={props.assistant}
      blocked={dirty || row.saving || row.testing} task={taskForRow(mode, provider, id, row, failure)} />
  }

  // Consume the single-use selection on mount or while the settings page is
  // retained by DSH. Run the same validators and save path as a manual edit.
  useEffect(() => {
    const assistant = props.assistant
    if (!assistant || !settingsWritable) return
    const receive = () => {
      const result = assistant.take()
      if (!result) return
      const { task, changes } = result
      const { mode, target, provider } = task
      const row = mode === 'video' ? videoRowsState[target] : rows[target as ProviderRowTarget]
      if (!row || row.saving || row.testing || hasChanges(row)
        || taskForRow(mode, provider, target, row).baseline !== task.baseline) {
        setSuggestion({ text: lang === 'zh' ? '渠道已变化，未应用建议。请重新检查。' : 'Channel changed. Request a new suggestion.' })
        return
      }
      setSettingsTab(mode)
      const patch: Record<string, unknown> = {}
      if (mode === 'video') {
        const { model, ...extra } = changes
        if (model) patch.model = model
        if (Object.keys(extra).length) patch.extraText = JSON.stringify({
          ...parseExtraFields((row as VideoRowState).extraText, t('editExtraInvalid')), ...extra,
        }, null, 2)
        setVideoChannelFilter('all')
      } else {
        Object.assign(patch, changes)
        const image = row as ProviderRowState
        // Saving a new default also changes the available and excluded lists.
        // Include both in the undo snapshot and the subsequent edit guard.
        if (typeof changes.model === 'string') {
          const official = isOfficialImageProvider(provider) ? provider : undefined
          const model = official ? canonicalOfficialModelId(official, changes.model) : changes.model
          const models = selectableModelsOf({ model, models: image.models }, official)
          Object.assign(patch, { model, models, excludedModels: resolveModelExclusions(image.excludedModels, models) })
        }
        setImageChannelFilter('all')
      }
      const applyPatch = (values: Record<string, unknown>) => {
        const next = { ...values, expanded: true, advancedExpanded: true }
        if (mode === 'video') updateVideoRow(target, next)
        else updateRow(target as ProviderRowTarget, next)
      }
      const previous = Object.fromEntries(Object.keys(patch).map(k => [k, row[k as keyof typeof row]]))
      applyPatch(patch)
      setSuggestion({
        text: [lang === 'zh' ? '已填入建议' : 'Suggested values filled', provider,
          ...(Object.keys(changes) as (keyof typeof changes)[]).map(k => changeSummary(k, task.values, changes, lang === 'zh')),
        ].join(' · '),
        canUndo: (images, videos) => {
          const latest = mode === 'video' ? videos[target] : images[target as ProviderRowTarget]
          return !!latest && !latest.keyInput && latest.baseURL === row.baseURL &&
            Object.entries(patch).every(([k, v]) => sameDraftValue(latest[k as keyof typeof latest], v))
        },
        undo: () => applyPatch(previous),
      })
    }
    receive()
    return assistant.listen(receive)
  }, [props.assistant, settingsWritable, rows, videoRowsState, lang])

  const renderRowStatus = (row: ProviderRowState | VideoRowState) => (
    <p className={`dsh-ig-status${row.messageIsError || row.testResult?.ok === false ? ' dsh-ig-status-error' : ''}`} role="status">
      {[row.message || testResultText(row.testResult), !row.saving && hasChanges(row) ? t('unsavedChanges') : ''].filter(Boolean).join(' · ')}
    </p>
  )

  const badgeOf = (provider: Provider, channel?: OpenAICompatChannel): { text: string; className: string } => {
    const target = channel === undefined ? provider : compatChannelRowKey(channel.id)
    const row = rows[target]!
    if (row.testResult?.ok === false) return { text: t('testFailed'), className: 'dsh-ig-badge dsh-ig-badge-missing' }
    if (!row.expanded && hasChanges(row)) return { text: t('unsavedChanges'), className: 'dsh-ig-badge dsh-ig-badge-neutral' }
    if (provider === 'comfyui') return { text: t('comfyuiNoKey'), className: 'dsh-ig-badge dsh-ig-badge-neutral' }
    if (isSubscriptionProvider(provider)) {
      const status = subStatus[provider].state
      if (status === 'logged-in') return { text: t('subBadgeLoggedIn'), className: 'dsh-ig-badge dsh-ig-badge-ok' }
      if (status === 'logged-out') return { text: t('subBadgeLoggedOut'), className: 'dsh-ig-badge dsh-ig-badge-missing' }
      return { text: t('subBadgeUnknown'), className: 'dsh-ig-badge dsh-ig-badge-neutral' }
    }
    const status = row.keyStatus
    if (status === 'checking') return { text: t('badgeChecking'), className: 'dsh-ig-badge dsh-ig-badge-neutral dsh-ig-badge-checking' }
    if (status === 'configured') return { text: t('badgeConfigured'), className: 'dsh-ig-badge dsh-ig-badge-ok' }
    if (status === 'missing') return { text: t('badgeMissing'), className: 'dsh-ig-badge dsh-ig-badge-missing' }
    if (status === 'unavailable') return { text: t('badgeUnavailable'), className: 'dsh-ig-badge dsh-ig-badge-neutral' }
    return { text: t('badgeUnknown'), className: 'dsh-ig-badge dsh-ig-badge-neutral' }
  }

  // Both tabs edit the same workflow fields. Video stores its active name as the model and allows disabling it.
  const renderWorkflowEditor = (kind: 'image' | 'video') => {
    const video = kind === 'video'
    const row = video ? videoRowsState.comfyui! : rows.comfyui
    const active = video ? videoRowsState.comfyui!.model : rows.comfyui.activeWorkflow
    const disabled = !settingsWritable || row.saving || row.testing
    // Names are editable, and can be empty or duplicated until validation on save.
    // Track the selected row through those transient states, persisting only its name.
    const selectedIndex = (state: typeof row, name: string) =>
      state.workflowIndex ?? (name ? state.workflows.findIndex(entry => entry.name === name) : -1)
    const selected = selectedIndex(row, active)
    const selectedWorkflow = row.workflows[selected]
    const outputStatus = video && selectedWorkflow ? videoWorkflowStatus(selectedWorkflow) : undefined
    type Draft = { workflows: ComfyUIWorkflowEntry[]; active: string; workflowIndex: number }
    const change = (edit: (draft: Draft) => Draft & { message?: string }) => {
      const apply = (previous: typeof row, name: string) => {
        const { active, ...patch } = edit({ workflows: previous.workflows, active: name, workflowIndex: selectedIndex(previous, name) })
        const saved = video ? persistedVideoRows.current.comfyui : persistedRows.current.comfyui
        const dirty = !saved || !sameDraftValue(patch.workflows, saved.workflows)
          || active !== (video ? persistedVideoRows.current.comfyui?.model : persistedRows.current.comfyui?.activeWorkflow)
          || previous.baseURL !== saved.baseURL || previous.timeoutSeconds !== saved.timeoutSeconds
        return { message: '', messageIsError: false, testResult: undefined, dirty, ...patch, active }
      }
      if (video) {
        setVideoRowsState(current => {
          const previous = current.comfyui!
          const { active, ...patch } = apply(previous, previous.model)
          return { ...current, comfyui: { ...previous, ...patch, model: active } }
        })
      } else {
        setRows(current => {
          const previous = current.comfyui
          const { active, ...patch } = apply(previous, previous.activeWorkflow)
          return { ...current, comfyui: { ...previous, ...patch, activeWorkflow: active } }
        })
      }
    }

    const importWorkflow = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
      const file = event.target.files?.[0]
      event.target.value = ''
      if (!file || disabled) return
      try {
        if (file.size > MAX_COMFYUI_WORKFLOW_BYTES) throw new Error(t('workflowTooLarge'))
        const json = await file.text()
        if (video) {
          if (checkVideoWorkflow(json) === 'custom' && !window.confirm(t('videoWorkflowCustomConfirm'))) return
        } else validateComfyUIWorkflowJson(json)
        change(({ workflows, active, workflowIndex }) => {
          const name = uniqueComfyUIWorkflowName(file.name, workflows.map(entry => entry.name.trim()))
          const keepSelection = workflowIndex >= 0 || (video && !active && workflows.length > 0)
          return { workflows: [...workflows, { name, json }], active: keepSelection ? active : name,
            workflowIndex: keepSelection ? workflowIndex : workflows.length, message: t('workflowImported', { name }) }
        })
      } catch (cause) {
        // Import failed without editing anything. Keep the existing dirty flag even if
        // the host has not yet echoed a successful save back to the settings card.
        const error = { message: cause instanceof Error ? cause.message : String(cause), messageIsError: true, testResult: undefined }
        if (video) updateVideoRow('comfyui', error)
        else updateRow('comfyui', error)
      }
    }

    const selectWorkflow = (workflowIndex: number) => change(draft => ({
      ...draft, workflowIndex, active: draft.workflows[workflowIndex]?.name ?? '',
    }))
    const editWorkflow = (index: number, patch: Partial<ComfyUIWorkflowEntry> | undefined) => {
      change(({ workflows, active, workflowIndex }) => {
        const next = patch ? workflows.map((entry, i) => i === index ? { ...entry, ...patch } : entry)
          : workflows.filter((_, i) => i !== index)
        if (!patch && workflowIndex === index) workflowIndex = next.length ? 0 : -1
        else if (!patch && workflowIndex > index) workflowIndex--
        return { workflows: next, workflowIndex, active: next[workflowIndex]?.name ?? (next.length ? active : '') }
      })
    }

    return (
      <div className="dsh-ig-field">
        <span className="dsh-ig-label">{t(video ? 'comfyuiVideoWorkflow' : 'workflow')}</span>
        <div className="dsh-ig-file-row">
          <label className="dsh-ig-file-button">
            <input className="dsh-ig-file-input" type="file" accept=".json,application/json" disabled={disabled} onChange={event => { void importWorkflow(event) }} />
            {t('workflowImport')}
          </label>
          {row.workflows.length === 0 ? <span className="dsh-ig-file-name">{t('workflowMissing')}</span> : null}
        </div>
        {video && row.workflows.length > 0 && (
          <label className="dsh-ig-field">
            <span className="dsh-ig-sr-only">{t('comfyuiVideoWorkflow')}</span>
            <select className="dsh-ig-input" value={selected >= 0 ? String(selected) : active ? 'missing' : ''} disabled={disabled}
              onChange={event => selectWorkflow(event.target.value === '' ? -1 : Number(event.target.value))}>
              <option value="">{t('comfyuiVideoWorkflowNone')}</option>
              {active && selected < 0 && <option disabled value="missing">{active} · {t('workflowMissing')}</option>}
              {row.workflows.map((entry, index) => <option key={index} value={String(index)}>{entry.name}</option>)}
            </select>
            {outputStatus === 'custom' && <span className="dsh-ig-hint">{t('videoWorkflowCustomHint')}</span>}
            {outputStatus === 'no-video' && <span className="dsh-ig-hint dsh-ig-hint-error">{t('videoWorkflowNoOutput')}</span>}
          </label>
        )}
        {row.workflows.length > 0 ? (
          <ul className="dsh-ig-workflow-list">
            {row.workflows.map((entry, index) => (
              <li className="dsh-ig-workflow-row" key={String(index)}>
                <div className="dsh-ig-workflow-main">
                  {!video && <label className="dsh-ig-workflow-active" title={t('workflowActiveTitle')}>
                    <input
                      type="radio"
                      name="dsh-ig-active-workflow"
                      aria-label={t('workflowActiveTitle')}
                      checked={index === selected} disabled={disabled}
                      onChange={() => selectWorkflow(index)}
                    />
                  </label>}
                  <input
                    className="dsh-ig-input dsh-ig-workflow-name"
                    value={entry.name} disabled={disabled}
                    title={entry.name}
                    onChange={event => { editWorkflow(index, { name: event.target.value }) }}
                  />
                  <button type="button" className="dsh-ig-btn-reset" disabled={disabled} onClick={() => editWorkflow(index, undefined)}>{t('workflowRemove')}</button>
                </div>
                <input
                  className="dsh-ig-input dsh-ig-workflow-preset"
                  value={entry.presetPrompt ?? ''} disabled={disabled}
                  placeholder={t('workflowPresetPlaceholder')}
                  title={t('workflowPresetTitle')}
                  onChange={event => { editWorkflow(index, { presetPrompt: event.target.value }) }}
                />
              </li>
            ))}
          </ul>
        ) : null}
        <span className="dsh-ig-hint">{t(video ? 'comfyuiVideoWorkflowHint' : 'workflowHint')}</span>
      </div>
    )
  }

  const commitCloudTimeout = (): void => {
    if (!Number.isInteger(cloudTimeoutSeconds) || cloudTimeoutSeconds < 5 || cloudTimeoutSeconds > 3600) {
      setCloudTimeoutSeconds((snapshot.value?.cloudTimeoutMs ?? DEFAULT_CLOUD_TIMEOUT_MS) / 1000)
      return
    }
    const next = cloudTimeoutSeconds * 1000
    if (next === (snapshot.value?.cloudTimeoutMs ?? DEFAULT_CLOUD_TIMEOUT_MS)) return
    setCloudTimeoutMessage('')
    void saveSetting('cloudTimeoutMs', next).catch((cause: unknown) => {
      setCloudTimeoutSeconds((snapshot.value?.cloudTimeoutMs ?? DEFAULT_CLOUD_TIMEOUT_MS) / 1000)
      setCloudTimeoutMessage(cause instanceof Error ? cause.message : String(cause))
    })
  }

  /** Workspace checkbox persists immediately, like every other toggle on this card. */
  const toggleSaveToWorkspace = (field: 'saveToWorkspace' | 'saveVideoToWorkspace', next: boolean): void => {
    const setEnabled = field === 'saveToWorkspace' ? setSaveToWorkspace : setSaveVideoToWorkspace
    setEnabled(next)
    setWorkspaceMessage(''); setWorkspaceMessageIsError(false)
    void saveSetting(field, next).catch((cause: unknown) => {
      setEnabled(snapshot.value?.[field] ?? true)
      setWorkspaceMessage(cause instanceof Error ? cause.message : String(cause))
      setWorkspaceMessageIsError(true)
    })
  }

  /** Folder input persists on Enter or blur; no save button needed. */
  const commitWorkspaceFolder = (): void => {
    const next = workspaceFolder.trim()
    if (next === (snapshot.value?.workspaceFolder ?? 'dsh-image-gen')) return
    setWorkspaceMessage(''); setWorkspaceMessageIsError(false)
    void saveSetting('workspaceFolder', next).then(() => {
      setWorkspaceMessage(t('saved'))
    }).catch((cause: unknown) => {
      setWorkspaceFolder(snapshot.value?.workspaceFolder ?? 'dsh-image-gen')
      setWorkspaceMessage(cause instanceof Error ? cause.message : String(cause))
      setWorkspaceMessageIsError(true)
    })
  }

  /** The pill toggle saves immediately, like the default-provider radio. */
  const toggleShowPill = (next: boolean): void => {
    setShowPill(next)
    setUiMessage(''); setUiMessageIsError(false)
    void saveSetting('showProviderPill', next).catch((cause: unknown) => {
      setShowPill(snapshot.value?.showProviderPill === true)
      setUiMessage(cause instanceof Error ? cause.message : String(cause))
      setUiMessageIsError(true)
    })
  }

  const renderCloudBody = (provider: CloudImageProvider, channel?: OpenAICompatChannel, builtIn = false) => {
    const target = channel === undefined ? provider : compatChannelRowKey(channel.id)
    const allowCompatPresets = provider === 'openai-compat' && !builtIn
    const row = rows[target]!
    const update = (patch: Partial<ProviderRowState>): void => { updateRow(target, patch) }
    const officialEditFormat = provider === 'openai-compat' ? automaticCompatFormat(row) : 'multipart'
    const automaticEditFormat = officialEditFormat !== 'multipart'
    const editFormat = automaticEditFormat ? officialEditFormat : row.editFormat
    const keyRef = channel === undefined ? cloudCredentialRef(provider) : channel.keyRef
    const keyReadOnly = row.keyInfo?.writable === false
    const keyUnavailable = !credentialsAvailable()
    const providerLabel = provider === 'openai-compat' && row.label.trim().length > 0 ? row.label.trim() : providerLabels[provider]
    // The selectable list is the row's draft list plus its default. Recognized
    // discoveries are merged into row.models when a fetch lands.
    const modelListProvider = isModelListProvider(provider) ? provider : undefined
    const selectableModels = selectableModelsOf(row, modelListProvider)
    const defaultModel = modelListProvider === undefined ? row.model.trim() : canonicalOfficialModelId(modelListProvider, row.model)
    const normalizeModelInput = (): void => {
      if (provider === 'openai-compat') {
        updateRow(target, current => {
          const model = current.model.trim()
          return {
            models: resolveOpenAICompatModels({ openaiCompatModel: model, openaiCompatModels: current.models }),
            excludedModels: current.excludedModels.filter(value => value.trim() !== model),
          }
        })
      } else if (modelListProvider !== undefined) {
        updateRow(target, current => {
          const model = canonicalOfficialModelId(modelListProvider, current.model)
          return {
            model,
            excludedModels: current.excludedModels.filter(value => canonicalOfficialModelId(modelListProvider, value) !== model),
          }
        })
      }
    }
    const recommendedSeedreamModel = DEFAULT_MODELS.seedream
    const apiKeyConsoleURL = allowCompatPresets
      ? matchOpenAICompatPreset(row.baseURL)?.apiKeyConsoleURL
      : (channel === undefined ? API_KEY_CONSOLE_URLS[provider] : undefined)
    return (
      <div className="dsh-ig-provider-body">
        <form {...editing('image/' + target)} onSubmit={(event) => { event.preventDefault(); void saveProviderRow(provider, channel) }}>
          {allowCompatPresets && OPENAI_COMPAT_PRESETS.length > 0 ? (
            <div className="dsh-ig-field">
              <span className="dsh-ig-label">{t('compatPresets')}</span>
              <div className="dsh-ig-row-buttons">
                {OPENAI_COMPAT_PRESETS.map(preset => {
                  const presetLabel = lang === 'zh' ? (preset.labelZh ?? preset.label) : preset.label
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className="dsh-ig-btn-secondary"
                      data-compat-preset={preset.id}
                      disabled={row.saving || row.testing || !settingsWritable}
                      onClick={() => {
                        updateCompatEndpoint(target, preset.baseURL)
                        update({
                          label: presetLabel,
                          model: preset.defaultModel,
                          models: [...preset.models],
                          editModel: preset.defaultEditModel ?? '',
                        })
                      }}
                    >{presetLabel}</button>
                  )
                })}
              </div>
              <span className="dsh-ig-hint">{t('compatPresetHint')}</span>
            </div>
          ) : null}
          {provider === 'openai-compat' ? (
            <label className="dsh-ig-field">
              <span className="dsh-ig-label">{t('channelName')}</span>
              <input className="dsh-ig-input" value={row.label} onChange={event => { update({ label: event.target.value }) }} placeholder={providerLabels[provider]} required={channel !== undefined} disabled={row.saving || row.testing || !settingsWritable} />
            </label>
          ) : null}
          <div className="dsh-ig-connection">
          {provider === 'qwen-token-plan' ? <>
            {row.keyStatus === 'missing' ? (
              <p className="dsh-ig-hint dsh-ig-hint-error">{t('qwenTokenPlanMissing')}</p>
            ) : row.keyStatus === 'configured' ? (
              <p className="dsh-ig-hint">{t('qwenTokenPlanHint')}</p>
            ) : (
              <p className="dsh-ig-hint" role="status">{t(
                row.keyStatus === 'checking' ? 'badgeChecking'
                  : row.keyStatus === 'unavailable' ? 'badgeUnavailable'
                  : 'badgeUnknown',
              )}</p>
            )}
          </> : <>
          <label className="dsh-ig-field">
            <span className="dsh-ig-label">{t('apiKeyLabel', { provider: providerLabel })}</span>
            <input
              className="dsh-ig-input"
              type="password"
              autoComplete="off"
              value={row.keyInput}
              onChange={event => {
                modelFetchGenerations.current[target] = (modelFetchGenerations.current[target] ?? 0) + 1
                update({ keyInput: event.target.value, fetchingModels: false, modelFetchMessage: '', modelFetchIsError: false })
              }}
              placeholder={row.keyStatus === 'configured' ? t('apiKeyPlaceholder') : ''}
              disabled={row.saving || row.testing || !settingsWritable || keyReadOnly || keyUnavailable}
            />
            <span className="dsh-ig-hint" title={keyRef}>
              {keyUnavailable ? t('credentialsUnavailable')
                : keyReadOnly ? t('keyReadOnly', { source: row.keyInfo?.source ?? '' })
                : t('apiKeyHint')}
              {apiKeyConsoleURL !== undefined ? (
                <>
                  {' '}
                  <a className="dsh-ig-link" href={apiKeyConsoleURL} target="_blank" rel="noopener noreferrer">{t('getApiKey')}</a>
                </>
              ) : null}
            </span>
            {channel?.id === MODELGO_CHANNEL_ID ? (
              <p className="dsh-ig-sponsor-line">
                <span className="dsh-ig-sponsor-tag">{t('sponsorTag')}</span>
                {t('sponsorPitch')}
                {' '}
                <a className="dsh-ig-link" href={MODELGO_SPONSOR_URL} target="_blank" rel="noopener noreferrer">{t('getApiKey')}</a>
              </p>
            ) : null}
          </label>
          <label className="dsh-ig-field">
            <span className="dsh-ig-label">{t('endpoint')}</span>
            <div className="dsh-ig-input-group">
              <input className="dsh-ig-input" type="url" value={row.baseURL} onChange={event => { updateCompatEndpoint(target, event.target.value) }} required disabled={row.saving || row.testing || !settingsWritable} />
              {provider !== 'openai-compat' ? (
                <button type="button" className="dsh-ig-btn-reset" title={t('resetTitle')} onClick={() => { updateCompatEndpoint(target, DEFAULT_BASE_URLS[provider]) }} disabled={row.saving || row.testing || !settingsWritable}>{t('reset')}</button>
              ) : null}
            </div>
            <span className="dsh-ig-hint">{t(provider === 'google' && row.googleNative ? 'endpointHintGoogleNative' : CLOUD_HINT_KEYS[provider])}</span>
          </label>
          </>}
          </div>
          <label className="dsh-ig-field">
            <span className="dsh-ig-label">{t(provider === 'openai-compat' ? 'defaultModel' : 'model')}</span>
            {modelPullSupported(provider) ? (
              <div className="dsh-ig-input-group">
                <input
                  className="dsh-ig-input"
                  value={row.model}
                  onChange={event => { update({ model: event.target.value }) }}
                  onBlur={normalizeModelInput}
                  required={provider !== 'openai-compat' && !(row.model.trim().length === 0 && selectableModels.length === 0)}
                  disabled={row.saving || row.testing || !settingsWritable}
                />
                <button
                  type="button"
                  className="dsh-ig-btn-secondary"
                  disabled={row.fetchingModels || row.testing || row.saving || !settingsWritable}
                  onClick={() => { void fetchProviderModels(provider, channel) }}
                >{row.fetchingModels ? t('fetchingModels') : t('fetchModels')}</button>
                {provider === 'seedream' && row.model.trim() !== recommendedSeedreamModel ? (
                  <button
                    type="button"
                    className="dsh-ig-btn-secondary"
                    title={t('recommendedModelTitle')}
                    onClick={() => { update({ model: recommendedSeedreamModel }) }}
                    disabled={row.saving || row.testing || !settingsWritable}
                  >{t('useRecommendedModel')}</button>
                ) : null}
              </div>
            ) : (
              <input className="dsh-ig-input" value={row.model} onChange={event => { update({ model: event.target.value }) }} onBlur={normalizeModelInput} required={provider !== 'openai-compat' && !(row.model.trim().length === 0 && selectableModels.length === 0)} disabled={row.saving || row.testing || !settingsWritable} />
            )}
            {modelPullSupported(provider) ? (
              row.modelFetchMessage.length > 0 ? (
                <span className={`dsh-ig-hint${row.modelFetchIsError ? ' dsh-ig-hint-error' : ''}`} role="status">{row.modelFetchMessage}</span>
              ) : (
                <span className="dsh-ig-hint">{t('fetchModelsHint')}</span>
              )
            ) : null}
          </label>
          {selectableModels.length > 0 ? (
            <details className="dsh-ig-model-list" data-model-selection={target} open={selectableModels.length > 1 || row.modelOptions.length > 0}>
              <summary className="dsh-ig-label">{t('selectedModels', { n: String(selectableModels.length) })}</summary>
              <div className="dsh-ig-fetched-model-picker" role="list">
                {selectableModels.map(id => {
                  const isDefault = defaultModel === id
                  return (
                    <span className={`dsh-ig-selected-model${isDefault ? ' is-active' : ''}`} key={id} role="listitem" data-selected-model={id}>
                      <button
                        type="button"
                        className="dsh-ig-selected-model-pick"
                        title={id}
                        aria-pressed={isDefault}
                        disabled={row.saving || row.testing || !settingsWritable}
                        onClick={() => { selectModelAsDefault(target, id) }}
                      >
                        <span>{id}</span>
                        {isDefault ? <span className="dsh-ig-model-default">{t('defaultModelTag')}</span> : null}
                      </button>
                      <button
                        type="button"
                        className="dsh-ig-selected-model-remove"
                        title={t('removeModelTitle')}
                        aria-label={`${t('removeModelTitle')} ${id}`}
                        disabled={row.saving || row.testing || !settingsWritable}
                        onClick={() => { removeSelectableModel(target, id) }}
                      >×</button>
                    </span>
                  )
                })}
              </div>
              <span className="dsh-ig-hint">{t('selectedModelsHint')}</span>
            </details>
          ) : null}
          {row.modelOptions.length > 0 ? (
            <div className="dsh-ig-field">
              <span className="dsh-ig-label">{t('fetchedModels')}</span>
              <div className="dsh-ig-fetched-model-picker" role="list">
                {row.modelOptions.map(id => {
                  const optionId = modelListProvider === undefined ? id.trim() : canonicalOfficialModelId(modelListProvider, id)
                  const isSelected = selectableModels.includes(optionId)
                  return (
                    <button
                      type="button"
                      className="dsh-ig-fetched-model-option"
                      key={id}
                      title={id}
                      aria-pressed={isSelected}
                      disabled={row.saving || row.testing || !settingsWritable}
                      onClick={() => {
                        if (isSelected) revealModelSelection(target, optionId)
                        else addSelectableModel(target, optionId)
                      }}
                    >
                      <span>{id}</span>
                      {isSelected ? <span className="dsh-ig-model-default">{t('modelAddedTag')}</span> : null}
                    </button>
                  )
                })}
              </div>
              <span className="dsh-ig-hint">{t('fetchedModelsHint')}</span>
            </div>
          ) : null}
          {row.otherModelOptions.length > 0 ? (
            <details className="dsh-ig-field">
              <summary className="dsh-ig-label">{t('otherModels', { n: String(row.otherModelOptions.length) })}</summary>
              <div className="dsh-ig-fetched-model-picker" role="list">
                {row.otherModelOptions.map(id => {
                  const optionId = modelListProvider === undefined ? id.trim() : canonicalOfficialModelId(modelListProvider, id)
                  const isSelected = selectableModels.includes(optionId)
                  return (
                    <button
                      type="button"
                      className="dsh-ig-fetched-model-option"
                      key={id}
                      title={id}
                      aria-pressed={isSelected}
                      disabled={row.saving || row.testing || !settingsWritable}
                      onClick={() => {
                        if (isSelected) revealModelSelection(target, optionId)
                        else addSelectableModel(target, optionId)
                      }}
                    >
                      <span>{id}</span>
                      {isSelected ? <span className="dsh-ig-model-default">{t('modelAddedTag')}</span> : null}
                    </button>
                  )
                })}
              </div>
              <span className="dsh-ig-hint">{t('otherModelsHint')}</span>
            </details>
          ) : null}
          <div className="dsh-ig-provider-advanced">
            <button
              type="button"
              className="dsh-ig-inline-disclosure"
              data-provider-advanced-disclosure=""
              aria-expanded={row.advancedExpanded}
              onClick={() => { update({ advancedExpanded: !row.advancedExpanded }) }}
            >
              <span className="dsh-ig-inline-disclosure-copy">
                <span className="dsh-ig-inline-disclosure-title">{t('providerAdvancedSection')}</span>
                <span className="dsh-ig-inline-disclosure-hint">{t('providerAdvancedHint')}</span>
              </span>
              <span className={`dsh-ig-provider-chevron${row.advancedExpanded ? ' dsh-ig-provider-chevron-open' : ''}`} aria-hidden="true">
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6l4 4 4-4" /></svg>
              </span>
            </button>
            {row.advancedExpanded ? <div className="dsh-ig-advanced-body">
          {provider === 'google' ? (
            <label className="dsh-ig-field">
              <span className="dsh-ig-label">{t('googleProtocol')}</span>
              <select className="dsh-ig-input" value={row.googleNative ? 'native' : 'interactions'} onChange={event => { modelFetchGenerations.current[target] = (modelFetchGenerations.current[target] ?? 0) + 1
                update({ googleNative: event.target.value === 'native', fetchingModels: false, modelOptions: [], otherModelOptions: [] }) }} disabled={row.saving || row.testing || !settingsWritable}>
                <option value="interactions">{t('googleInteractions')}</option>
                <option value="native">{t('googleNative')}</option>
              </select>
              <span className="dsh-ig-hint">{t('googleProtocolAdvancedHint')}</span>
            </label>
          ) : null}
          {provider === 'openai-compat' ? (
            <label className="dsh-ig-field">
              <span className="dsh-ig-label"><input type="checkbox" checked={row.supportsGif} disabled={row.saving || row.testing || !settingsWritable} onChange={event => update({ supportsGif: event.target.checked })} /> {t('supportsGif')}</span>
            </label>
          ) : null}
          {null}
          {provider === 'openai-compat' ? (
            <label className="dsh-ig-field">
              <span className="dsh-ig-label">{t('editModel')}</span>
              <input className="dsh-ig-input" value={row.editModel} onChange={event => { update({ editModel: event.target.value }) }} disabled={row.saving || row.testing || !settingsWritable} />
              <span className="dsh-ig-hint">{t('editModelHint')}</span>
            </label>
          ) : null}
          {provider === 'openai-compat' ? (
            <label className="dsh-ig-field">
              <span className="dsh-ig-label">{t('editFormat')}</span>
              <select
                className="dsh-ig-input"
                value={automaticEditFormat ? '__official__' : row.editFormat}
                onChange={event => { update({ editFormat: parseEditFormat(event.target.value) }) }}
                disabled={row.saving || row.testing || !settingsWritable || automaticEditFormat}
              >
                {automaticEditFormat ? <option value="__official__">{t('editFormatAutomatic')}</option> : null}
                <option value="multipart">{t('editFormatMultipart')}</option>
                <option value="jsonImageUrlArray">{t('editFormatJsonImageUrlArray')}</option>
                <option value="formReferenceImages">{t('editFormatFormReferenceImages')}</option>
                <option value="siliconflowJson">{t('editFormatSiliconFlow')}</option>
                <option value="openrouterJson">{t('editFormatOpenRouter')}</option>
              </select>
              <span className="dsh-ig-hint">{t(editFormat === 'siliconflowJson' ? 'editFormatSiliconFlowHint' : editFormat === 'modelscopeAsync' ? 'editFormatModelScopeHint' : editFormat === 'openrouterJson' ? 'editFormatOpenRouterHint' : 'editFormatHint')}</span>
            </label>
          ) : null}
          {provider === 'seedream' ? (
            <>
              <label className="dsh-ig-field">
                <span className="dsh-ig-label">{t('arkOutputFormat')}</span>
                <select
                  className="dsh-ig-input"
                  value={row.outputFormat}
                  onChange={event => { update({ outputFormat: event.target.value === 'png' ? 'png' : 'jpeg' }) }}
                  disabled={row.saving || row.testing || !settingsWritable}
                >
                  <option value="jpeg">{t('arkOutputFormatJpeg')}</option>
                  <option value="png">{t('arkOutputFormatPng')}</option>
                </select>
                <span className="dsh-ig-hint">{t('arkOutputFormatHint')}</span>
              </label>
              <label className="dsh-ig-field">
                <span className="dsh-ig-label">{t('arkWatermark')}</span>
                <select
                  className="dsh-ig-input"
                  value={row.watermark ? 'on' : 'off'}
                  onChange={event => { update({ watermark: event.target.value === 'on' }) }}
                  disabled={row.saving || row.testing || !settingsWritable}
                >
                  <option value="on">{t('arkWatermarkOn')}</option>
                  <option value="off">{t('arkWatermarkOff')}</option>
                </select>
                <span className="dsh-ig-hint">{t('arkWatermarkHint')}</span>
              </label>
              <label className="dsh-ig-field">
                <span className="dsh-ig-label">{t('arkBackground')}</span>
                <select
                  className="dsh-ig-input"
                  value={row.background}
                  onChange={event => { update({ background: event.target.value === 'transparent' ? 'transparent' : 'opaque' }) }}
                  disabled={row.saving || row.testing || !settingsWritable}
                >
                  <option value="opaque">{t('arkBackgroundOpaque')}</option>
                  <option value="transparent">{t('arkBackgroundTransparent')}</option>
                </select>
                <span className="dsh-ig-hint">{t('arkBackgroundHint')}</span>
              </label>
            </>
          ) : null}
          {provider === 'openai' || provider === 'openai-compat' ? (
            <label className="dsh-ig-field">
              <span className="dsh-ig-label">{t('sizeTable')}</span>
              <textarea className="dsh-ig-input dsh-ig-textarea" value={row.sizeTableText} onChange={event => { update({ sizeTableText: event.target.value }) }} rows={3} disabled={row.saving || row.testing || !settingsWritable} />
              <span className="dsh-ig-hint">{t('sizeTableHint')}</span>
            </label>
          ) : null}
          {provider === 'openai-compat' ? (
            <>
              <label className="dsh-ig-field">
                <span className="dsh-ig-label">{t('defaultQuality')}</span>
                <input className="dsh-ig-input" value={row.generationQuality} onChange={event => { update({ generationQuality: event.target.value }) }} placeholder="high" disabled={row.saving || row.testing || !settingsWritable} />
                <span className="dsh-ig-hint">{t('defaultQualityHint')}</span>
              </label>
              <label className="dsh-ig-field">
                <span className="dsh-ig-label">{t('qualityOptions')}</span>
                <input className="dsh-ig-input" value={row.qualityOptionsText} onChange={event => { update({ qualityOptionsText: event.target.value }) }} disabled={row.saving || row.testing || !settingsWritable} />
              </label>
              <label className="dsh-ig-field">
                <span className="dsh-ig-label">{t('generateExtra')}</span>
                <textarea className="dsh-ig-input dsh-ig-textarea" value={row.generateExtraText} onChange={event => { update({ generateExtraText: event.target.value }) }} placeholder={'{"watermark":false}'} rows={2} disabled={row.saving || row.testing || !settingsWritable} />
                <span className="dsh-ig-hint">{t('generateExtraHint')}</span>
              </label>
              <label className="dsh-ig-field">
                <span className="dsh-ig-label">{t('customProtocolLabel')}</span>
                <textarea className="dsh-ig-input dsh-ig-textarea" value={row.customProtocolText} onChange={event => { update({ customProtocolText: event.target.value }) }} placeholder={'{"generatePath":"images/generations","generateBody":{"model":"{{model}}","prompt":"{{prompt}}","size":"{{size}}"}}'} rows={4} disabled={row.saving || row.testing || !settingsWritable} />
                <span className="dsh-ig-hint">{t('customProtocolHint')}</span>
              </label>
            </>
          ) : null}
          {provider === 'openai-compat' && (editFormat === 'jsonImageUrlArray' || editFormat === 'qwenJson' || editFormat === 'siliconflowJson' || editFormat === 'modelscopeAsync' || editFormat === 'openrouterJson') ? (
            <>
            {editFormat === 'jsonImageUrlArray' ? (
            <label className="dsh-ig-field">
              <span className="dsh-ig-label">{t('editSizeMode')}</span>
              <select className="dsh-ig-input" value={row.editSizeMode} onChange={event => { update({ editSizeMode: event.target.value === 'selected' ? 'selected' : 'auto' }) }} disabled={row.saving || row.testing || !settingsWritable}>
                <option value="auto">{t('editSizeAuto')}</option><option value="selected">{t('editSizeSelected')}</option>
              </select>
            </label>
            ) : null}
            <label className="dsh-ig-field">
              <span className="dsh-ig-label">{t('editExtra')}</span>
              <textarea
                className="dsh-ig-input dsh-ig-textarea"
                value={row.editExtraText}
                onChange={event => { update({ editExtraText: event.target.value }) }}
                placeholder={t('editExtraPlaceholder')}
                rows={2}
                disabled={row.saving || row.testing || !settingsWritable}
              />
              <span className="dsh-ig-hint">{t('editExtraHint')}</span>
            </label>
            </>
          ) : null}
            </div> : null}
          </div>
          <div className="dsh-ig-row-actions">
            {renderRowStatus(row)}
            {assist('image', provider, target, row)}
            <span className="dsh-ig-row-buttons">
              <button type="button" className="dsh-ig-btn-secondary" disabled={row.testing || row.saving} onClick={() => { void testConnection(provider, channel) }}>{row.testing ? t('testing') : t('testConnection')}</button>
              {row.keyStatus === 'configured' && !keyReadOnly && provider !== 'qwen-token-plan' ? (
                <button type="button" className="dsh-ig-btn-secondary dsh-ig-btn-danger" disabled={row.saving || row.testing} onClick={() => { void clearProviderKey(provider, channel) }}>{t('clearKey')}</button>
              ) : null}
              {saveControl(row, automatic(row, persistedRows.current[target]), row.saving || row.testing || row.fetchingModels)}
            </span>
          </div>
        </form>
      </div>
    )
  }

  const renderComfyUIBody = () => {
    const row = rows.comfyui
    return (
      <div className="dsh-ig-provider-body">
        <form onSubmit={(event) => { event.preventDefault(); void saveProviderRow('comfyui') }}>
          <label className="dsh-ig-field">
            <span className="dsh-ig-label">{t('endpoint')}</span>
            <div className="dsh-ig-input-group">
              <input className="dsh-ig-input" type="url" value={row.baseURL} onChange={event => { updateRow('comfyui', { baseURL: event.target.value }) }} required disabled={row.saving || row.testing || !settingsWritable} />
              <button type="button" className="dsh-ig-btn-reset" title={t('resetTitle')} onClick={() => { updateRow('comfyui', { baseURL: DEFAULT_BASE_URLS.comfyui }) }} disabled={row.saving || row.testing || !settingsWritable}>{t('reset')}</button>
            </div>
            <span className="dsh-ig-hint">{t('endpointHintComfyUI')}</span>
          </label>
          {renderWorkflowEditor('image')}
          <div className="dsh-ig-provider-advanced">
            <button
              type="button"
              className="dsh-ig-inline-disclosure"
              data-provider-advanced-disclosure=""
              aria-expanded={row.advancedExpanded}
              onClick={() => { updateRow('comfyui', { advancedExpanded: !row.advancedExpanded }) }}
            >
              <span className="dsh-ig-inline-disclosure-copy">
                <span className="dsh-ig-inline-disclosure-title">{t('providerAdvancedSection')}</span>
                <span className="dsh-ig-inline-disclosure-hint">{t('providerAdvancedHint')}</span>
              </span>
              <span className={`dsh-ig-provider-chevron${row.advancedExpanded ? ' dsh-ig-provider-chevron-open' : ''}`} aria-hidden="true">
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6l4 4 4-4" /></svg>
              </span>
            </button>
            {row.advancedExpanded ? <div className="dsh-ig-advanced-body">
              <label className="dsh-ig-field">
                <span className="dsh-ig-label">{t('timeout')}</span>
                <input className="dsh-ig-input" type="number" min="1" max="3600" step="1" value={row.timeoutSeconds} onChange={event => { updateRow('comfyui', { timeoutSeconds: Number(event.target.value) }) }} required disabled={row.saving || row.testing || !settingsWritable} />
                <span className="dsh-ig-hint">{t('timeoutHint')}</span>
              </label>
            </div> : null}
          </div>
          <div className="dsh-ig-row-actions">
            {renderRowStatus(row)}
            <span className="dsh-ig-row-buttons">
              <button type="button" className="dsh-ig-btn-secondary" disabled={row.testing} onClick={() => { void testConnection('comfyui') }}>{row.testing ? t('testing') : t('testConnection')}</button>
              <button className="dsh-ig-save" type="submit" disabled={row.saving || !settingsWritable || row.workflows.length === 0}>{row.saving ? t('saving') : t('save')}</button>
            </span>
          </div>
        </form>
      </div>
    )
  }

  /** Subscription rows: account login/logout, fixed model, edit limitation. */
  const renderSubscriptionBody = (provider: SubscriptionProvider) => {
    const row = rows[provider]
    const status = subStatus[provider]
    const busy = subBusy[provider]
    return (
      <div className="dsh-ig-provider-body">
        <div className="dsh-ig-subscription">
          <div className="dsh-ig-field">
            <span className="dsh-ig-label">{t('subSectionTitle')}</span>
            <p className="dsh-ig-hint">{t('subHint')}</p>
            <p className="dsh-ig-hint" role="note">{t('subProxyHint')}</p>
          </div>
          <div className="dsh-ig-field">
            <span className="dsh-ig-label">{t('subAccountLabel')}</span>
            <p className="dsh-ig-hint">{status.state === 'logged-in'
              ? t('subAccountEmail', { email: status.email ?? '' })
              : status.state === 'logged-out' ? t('subAccountNone') : t('subBadgeUnknown')}</p>
            <span className="dsh-ig-row-buttons">
              {status.state === 'logged-in'
                ? <button type="button" className="dsh-ig-btn-secondary" disabled={busy !== undefined} onClick={() => { void subscriptionLogout(provider) }}>{busy === 'logout' ? t('subLoggingOut') : t('subLogout')}</button>
                : <button type="button" className="dsh-ig-save" disabled={busy !== undefined} onClick={() => { void subscriptionLogin(provider); setSubTick(tick => tick + 1) }}>{busy === 'login' ? t('subLoggingIn') : t('subLogin')}</button>}
            </span>
          </div>
          <label className="dsh-ig-field">
            <span className="dsh-ig-label">{t('subModelLabel')}</span>
            <input className="dsh-ig-input" type="text" value={row.model} readOnly disabled />
            <span className="dsh-ig-hint">{t('subModelHint')}</span>
          </label>
          <div className="dsh-ig-field">
            <span className="dsh-ig-hint">{t('subEditCapability')}</span>
          </div>
          <div className="dsh-ig-row-actions">
            {renderRowStatus(row)}
            <span className="dsh-ig-row-buttons">
              <button type="button" className="dsh-ig-btn-secondary" disabled={row.testing} onClick={() => { void testConnection(provider); setSubTick(tick => tick + 1) }}>{row.testing ? t('testing') : t('testConnection')}</button>
            </span>
          </div>
        </div>
      </div>
    )
  }

  // Providers keep their collapse: the plugin page is the settings surface now,
  // and a dozen providers expanded at once would make it far too long. The row
  // carries no card chrome — the header is a plain row and the body sits
  // directly under it on the page.
  const rowMeta = (model: string, endpoint: string, fallback = ''): string => {
    const compactEndpoint = endpoint.trim().replace(/^https?:\/\//, '').replace(/\/$/, '')
    return [model.trim(), compactEndpoint].filter(Boolean).join(' · ') || fallback
  }

  const renderAddChannel = (add: () => void) => (
    <button type="button" className="dsh-ig-btn-secondary dsh-ig-channel-add" title={t('addCompatChannel')} aria-label={t('addCompatChannel')} onClick={add} disabled={!settingsWritable}>
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>
    </button>
  )

  const renderProviderRow = (provider: Provider) => {
    const row = rows[provider]
    const badge = badgeOf(provider)
    const label = provider === 'openai-compat' && row.label.trim().length > 0 ? localizeChannelLabel(row.label.trim(), lang) : providerLabels[provider]
    const meta = isSubscriptionProvider(provider)
      ? rowMeta(row.model, '', t('subscriptionChannelMeta'))
      : provider === 'comfyui'
        ? rowMeta(row.activeWorkflow, row.baseURL, t('workflowMissing'))
        : rowMeta(row.model, row.baseURL)
    return (
      <div key={provider} className="dsh-ig-provider-row" data-current={provider === activeImageTarget}>
        <div className="dsh-ig-provider-head-row">
          <button type="button" className="dsh-ig-provider-head" aria-expanded={row.expanded} onClick={() => { setImageChannelFilter(imageChannelFilter); updateRow(provider, { expanded: !row.expanded }) }}>
            <span className="dsh-ig-provider-mark" aria-hidden="true">{label.slice(0, 1)}</span>
            <span className="dsh-ig-provider-main">
              <span className="dsh-ig-provider-name">
                {label}
                {provider === 'openai-compat' && row.customProtocolText.trim().length > 0 ? <span className="dsh-ig-badge dsh-ig-badge-neutral" style={{ marginLeft: 6 }}>{t('customProtocolBadge')}</span> : null}
              </span>
              <span className="dsh-ig-provider-meta">{meta}</span>
            </span>
            <span className={badge.className} title={badge.text}><span className="dsh-ig-badge-dot" aria-hidden="true" />{badge.text}</span>
            <span className={`dsh-ig-provider-chevron ${row.expanded ? 'dsh-ig-provider-chevron-open' : ''}`} aria-hidden="true">
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6l4 4 4-4"/></svg>
            </span>
          </button>
          {provider === 'openai-compat' && renderAddChannel(addCompatChannel)}
        </div>
        {row.expanded ? (provider === 'comfyui' ? renderComfyUIBody() : isSubscriptionProvider(provider) ? renderSubscriptionBody(provider) : renderCloudBody(provider)) : null}
      </div>
    )
  }

  const proxyFilterLabels: Record<ProviderProxyFilter, string> = {
    configured: t('proxyFilterConfigured'), unconfigured: t('proxyFilterUnconfigured'), all: t('proxyFilterAll'),
  }

  // Filter by the Provider's saved setup, not by whether proxying is enabled.
  const proxyReadiness = (provider: Provider): 'configured' | 'unconfigured' | 'unknown' => {
    if (provider === 'comfyui') return activeComfyUIWorkflow(snapshot.value ?? {}) === undefined ? 'unconfigured' : 'configured'
    if (isSubscriptionProvider(provider)) {
      const status = subStatus[provider].state
      return status === 'logged-in' ? 'configured' : status === 'logged-out' ? 'unconfigured' : 'unknown'
    }
    const statuses = [rows[provider].keyStatus]
    if (provider === 'openai-compat') {
      for (const channel of compatChannels) statuses.push(rows[compatChannelRowKey(channel.id)]?.keyStatus ?? 'checking')
    }
    return statuses.includes('configured') ? 'configured' : statuses.every(status => status === 'missing') ? 'unconfigured' : 'unknown'
  }

  const renderProxyPanel = () => {
    const providers = IMAGE_PROVIDERS.map(provider => ({ provider, readiness: proxyReadiness(provider) }))
    const visible = providers.filter(({ readiness }) => proxyFilter === 'all' || readiness === proxyFilter)
    const unknown = providers.some(({ readiness }) => readiness === 'unknown')
    const count = providers.filter(({ readiness }) => readiness === 'configured').length
    const disabled = !settingsWritable || providerProxyBusy !== undefined
    return (
      <>
        <div className="dsh-ig-proxy-panel-head">
          <span className="dsh-ig-section-title">{t('providerProxySection')}</span>
          <span className="dsh-ig-badge dsh-ig-badge-neutral">{t('proxyConfiguredCount', { count: String(count) })}</span>
        </div>
        <div className="dsh-ig-proxy-toolbar">
          <div className="dsh-ig-radios" role="radiogroup" aria-label={t('proxyFilterLabel')}>
            {PROVIDER_PROXY_FILTERS.map(filter => <label key={filter} className={`dsh-ig-radio${proxyFilter === filter ? ' dsh-ig-radio-checked' : ''}`}>
              <input type="radio" name={`${proxyPanelId}-filter`} data-proxy-filter={filter} checked={proxyFilter === filter} onChange={() => setProxyFilter(filter)} />
              {proxyFilterLabels[filter]}
            </label>)}
          </div>
          <p className="dsh-ig-hint">{t('proxyFilterHint')}</p>
        </div>
        {visible.length === 0 ? <p className="dsh-ig-status" role="status">{t(unknown ? 'proxyFilterUnknown' : proxyFilter === 'configured' ? 'proxyFilterEmptyConfigured' : 'proxyFilterEmptyUnconfigured')}</p> : null}
        {visible.map(({ provider, readiness }) => {
          const draft = proxyDraft(provider)
          const saved = snapshot.value?.providerProxies?.[provider]
          const dirty = draft.mode !== (saved?.mode ?? 'inherit') || (draft.mode === 'proxy' && draft.url.trim() !== (saved?.url ?? ''))
          const message = providerProxyMessages[provider]
          const label = providerLabels[provider]
          const change = (patch: Partial<typeof draft>) => {
            setProviderProxyDrafts(current => ({ ...current, [provider]: { ...draft, ...patch } }))
            setProviderProxyMessages(current => ({ ...current, [provider]: { text: '', error: false } }))
          }
          return <form className="dsh-ig-proxy-row" key={provider} data-provider-proxy={provider} noValidate onSubmit={event => { event.preventDefault(); if (!disabled && dirty) void saveProviderProxy(provider) }}>
            <div className="dsh-ig-proxy-label">
              <span className="dsh-ig-label">{label}</span>
              {proxyFilter === 'all' ? <span className={`dsh-ig-badge ${readiness === 'configured' ? 'dsh-ig-badge-ok' : 'dsh-ig-badge-neutral'}`}>{readiness === 'unknown' ? t('badgeUnknown') : proxyFilterLabels[readiness]}</span> : null}
            </div>
            <div className="dsh-ig-proxy-controls">
              <select className="dsh-ig-input dsh-ig-proxy-mode" aria-label={`${label} — ${t('providerProxyMode')}`} value={draft.mode} onChange={event => change({ mode: event.target.value as ProviderProxyMode })} disabled={disabled}>
                <option value="inherit">{t('proxyInherit')}</option>
                <option value="direct">{t('proxyDirect')}</option>
                <option value="proxy">{t('proxyMode')}</option>
              </select>
              {draft.mode === 'proxy' ? <input className="dsh-ig-input dsh-ig-proxy-url" type="url" aria-label={`${label} — ${t('proxyURL')}`} placeholder="http://127.0.0.1:7890" value={draft.url} onChange={event => change({ url: event.target.value })} disabled={disabled} required /> : null}
              <button className="dsh-ig-btn-secondary" type="submit" disabled={disabled || !dirty}>{providerProxyBusy === provider ? t('saving') : t('save')}</button>
            </div>
            {message?.text ? <p className={`dsh-ig-status dsh-ig-proxy-status${message.error ? ' dsh-ig-status-error' : ''}`} role="status">{message.text}</p> : null}
          </form>
        })}
      </>
    )
  }

  const renderCompatChannelRow = (channel: OpenAICompatChannel, builtIn = false) => {
    const target = compatChannelRowKey(channel.id)
    const row = rows[target]!
    const badge = badgeOf('openai-compat', channel)
    const name = localizeChannelLabel(channel.label, lang)
    return (
      <div key={target} className="dsh-ig-provider-row dsh-ig-compat-channel-row" data-current={target === activeImageTarget}>
        <div className="dsh-ig-provider-head-row">
          <button type="button" className="dsh-ig-provider-head" aria-expanded={row.expanded} onClick={() => { setImageChannelFilter(imageChannelFilter); updateRow(target, { expanded: !row.expanded }) }}>
            <span className="dsh-ig-provider-mark" aria-hidden="true">{builtIn || lang !== 'zh' ? (name.slice(0, 1) || 'O') : '中'}</span>
            <span className="dsh-ig-provider-main">
              <span className="dsh-ig-provider-name">
                {name}
                {channel.customProtocol && Object.keys(channel.customProtocol).length > 0 ? <span className="dsh-ig-badge dsh-ig-badge-neutral" style={{ marginLeft: 6 }}>{t('customProtocolBadge')}</span> : null}
              </span>
              <span className="dsh-ig-provider-meta">{rowMeta(row.model, row.baseURL)}</span>
            </span>
            <span className={badge.className} title={badge.text}><span className="dsh-ig-badge-dot" aria-hidden="true" />{badge.text}</span>
            <span className={`dsh-ig-provider-chevron ${row.expanded ? 'dsh-ig-provider-chevron-open' : ''}`} aria-hidden="true">
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6l4 4 4-4"/></svg>
            </span>
          </button>
          {builtIn ? null : <button type="button" className="dsh-ig-btn-secondary dsh-ig-btn-danger" disabled={row.saving || !settingsWritable} onClick={() => { void removeCompatChannel(channel) }}>{t('removeChannel')}</button>}
        </div>
        {row.expanded ? renderCloudBody('openai-compat', channel, builtIn) : null}
      </div>
    )
  }

  const renderVideoRow = (id: string) => {
    const row = videoRowsState[id]
    if (row === undefined) return null
    const relay = row.provider === 'openai-compat'
    const label = showVideoName(row)
    const capability = videoCapability(row.provider, row.model)
    const readiness = videoRowReadiness(row)
    const failed = row.testResult?.ok === false
    const configured = failed ? t('testFailed') : !row.expanded && hasChanges(row) ? t('unsavedChanges') : row.provider === 'comfyui'
      ? t(readiness === 'configured' ? 'channelsFilterConfigured' : row.model ? 'videoWorkflowUnavailable' : 'comfyuiVideoWorkflowNone')
      : t(row.keyStatus === 'configured' ? 'badgeConfigured' : row.keyStatus === 'missing' ? 'badgeMissing' : row.keyStatus === 'unavailable' ? 'badgeUnavailable' : 'badgeUnknown')
    const legacyKey = isLegacyVideoKeyRef(row.provider, row.channel, row.keyRef)
    const busy = row.saving || row.testing
    const keyReadOnly = busy || (row.keyInfo?.writable === false && !legacyKey)
    const targetKey = defaultVideoKeyRef(row.provider, row.channel)
    const imageKey = imageCredentialRefForVideo(row, snapshot.value)
    const canCopy = imageKey !== undefined && targetKey !== undefined && imageKey !== targetKey
    const meta = row.provider === 'comfyui'
      ? rowMeta(row.model, row.baseURL, t('comfyuiVideoWorkflowNone'))
      : rowMeta(row.model, row.baseURL, t('videoModelNotConfigured'))
    return (
      <div key={id} className="dsh-ig-provider-row" data-current={id === defaultVideoSource} ref={id === defaultVideoSource ? defaultVideoEditor : undefined}>
        <div className="dsh-ig-provider-head-row">
          <button type="button" className="dsh-ig-provider-head" aria-expanded={row.expanded} onClick={() => { setVideoChannelFilter(videoChannelFilter); updateVideoRow(id, { expanded: !row.expanded }) }}>
            <span className="dsh-ig-provider-mark" aria-hidden="true">{row.label.trim().slice(0, 1) || 'O'}</span>
            <span className="dsh-ig-provider-main">
              <span className="dsh-ig-provider-name">
                {label}
                {relay && row.customProtocolText.trim().length > 0 ? <span className="dsh-ig-badge dsh-ig-badge-neutral" style={{ marginLeft: 6 }}>{t('customProtocolBadge')}</span> : null}
              </span>
              <span className="dsh-ig-provider-meta">{meta}</span>
            </span>
            <span className={`dsh-ig-badge ${failed ? 'dsh-ig-badge-missing' : hasChanges(row) || readiness === 'unknown' ? 'dsh-ig-badge-neutral' : readiness === 'configured' ? 'dsh-ig-badge-ok' : 'dsh-ig-badge-missing'}`}><span className="dsh-ig-badge-dot" aria-hidden="true" />{configured}</span>
            <span className={`dsh-ig-provider-chevron ${row.expanded ? 'dsh-ig-provider-chevron-open' : ''}`} aria-hidden="true"><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6l4 4 4-4"/></svg></span>
          </button>
          {id === DEFAULT_VIDEO_RELAY ? renderAddChannel(addVideoChannel) : relay ? (
            <button type="button" className="dsh-ig-btn-secondary dsh-ig-btn-danger" disabled={!settingsWritable || row.saving || row.testing} onClick={() => { void removeVideoChannel(row) }}>{t('removeChannel')}</button>
          ) : null}
        </div>
        {row.expanded ? (
          <div className="dsh-ig-provider-body">
            <form {...editing('video/' + id)} onSubmit={event => { event.preventDefault(); void saveVideoRow(id) }}>
              {relay && <label className="dsh-ig-field">
                <span className="dsh-ig-label">{t('channelName')}</span>
                <input className="dsh-ig-input" value={row.label} onChange={event => updateVideoRow(id, { label: event.target.value })} placeholder={providerLabels['openai-compat']} required={id !== DEFAULT_VIDEO_RELAY} disabled={!settingsWritable || busy} />
              </label>}
              <div className="dsh-ig-connection">
              {row.provider !== 'comfyui' ? (
                <div className="dsh-ig-field">
                  <span className="dsh-ig-label">{t('apiKeyLabel', { provider: label })}</span>
                  <input className="dsh-ig-input" type="password" autoComplete="off" value={row.keyInput} onChange={event => updateVideoRow(id, { keyInput: event.target.value })} placeholder={row.keyStatus === 'configured' ? t('apiKeyPlaceholder') : ''} disabled={busy || !settingsWritable || keyReadOnly || !credentialsAvailable()} />
                  <span className="dsh-ig-hint" title={row.keyRef}>{row.keyRef ? t('apiKeyHint') : t('credentialsUnavailable')}</span>
                  {legacyKey ? <span className="dsh-ig-hint">{t('legacyVideoCredential')} <code>{row.keyRef}</code></span> : null}
                  {canCopy ? <button type="button" className="dsh-ig-btn-secondary" onClick={() => { void copyVideoCredential(id) }} disabled={!settingsWritable || busy}>{t('copyImageCredential')}</button> : null}
                </div>
              ) : null}
              <label className="dsh-ig-field">
                <span className="dsh-ig-label">{t('endpoint')}</span>
                <div className="dsh-ig-input-group">
                  <input className="dsh-ig-input" type="url" value={row.baseURL} onChange={event => updateVideoRow(id, { baseURL: event.target.value })} required disabled={!settingsWritable || busy} />
                  {!relay && <button type="button" className="dsh-ig-btn-reset" title={t('resetTitle')} onClick={() => updateVideoRow(id, { baseURL: VIDEO_ENDPOINTS[row.provider] })} disabled={!settingsWritable || busy}>{t('reset')}</button>}
                </div>
                <span className="dsh-ig-hint">{t('videoEndpointHint')}</span>
              </label>
              </div>
              {row.provider === 'comfyui' ? renderWorkflowEditor('video') : (
                <label className="dsh-ig-field">
                  <span className="dsh-ig-label">{t('videoModel')}</span>
                  <input className="dsh-ig-input" value={row.model} onChange={event => updateVideoRow(id, { model: event.target.value })} disabled={!settingsWritable || busy} />
                  <span className="dsh-ig-hint">{t(row.provider === 'google' ? 'videoModelHintOmni' : row.provider === 'seedream' ? 'videoModelHintSeedance' : row.provider === 'dashscope' ? 'videoModelHintWan' : row.provider === 'kling' ? 'videoModelHintKling' : 'videoModelHint')}</span>
                  {capability?.requiresFirstFrame && <span className="dsh-ig-hint">{lang === 'zh' ? '此模型需要起始图。仅用文字生成时请选择文生视频模型。' : 'Add a first frame or choose a text-to-video model.'}</span>}
                  {capability?.followFrameRatio && <span className="dsh-ig-hint">{lang === 'zh' ? '使用起始图时，视频比例跟随图片。' : 'The video uses the aspect ratio of the first frame.'}</span>}
                </label>
              )}
              <div className="dsh-ig-provider-advanced">
                <button
                  type="button"
                  className="dsh-ig-inline-disclosure"
                  data-provider-advanced-disclosure=""
                  aria-expanded={row.advancedExpanded}
                  onClick={() => { updateVideoRow(id, { advancedExpanded: !row.advancedExpanded }) }}
                >
                  <span className="dsh-ig-inline-disclosure-copy">
                    <span className="dsh-ig-inline-disclosure-title">{t('providerAdvancedSection')}</span>
                    <span className="dsh-ig-inline-disclosure-hint">{t(row.provider === 'comfyui' ? 'timeout' : 'videoExtra')}</span>
                  </span>
                  <span className={`dsh-ig-provider-chevron${row.advancedExpanded ? ' dsh-ig-provider-chevron-open' : ''}`} aria-hidden="true">
                    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6l4 4 4-4" /></svg>
                  </span>
                </button>
                {row.advancedExpanded ? <div className="dsh-ig-advanced-body">
                  {row.provider === 'comfyui' ? (
                    <label className="dsh-ig-field">
                      <span className="dsh-ig-label">{t('timeout')}</span>
                      <input className="dsh-ig-input" type="number" min="600" max="3600" step="1" value={row.timeoutSeconds} onChange={event => updateVideoRow(id, { timeoutSeconds: Number(event.target.value) })} required disabled={!settingsWritable || busy} />
                      <span className="dsh-ig-hint">{t('videoTimeoutHint')}</span>
                    </label>
                  ) : (
                    <>
                    <label className="dsh-ig-field">
                      <span className="dsh-ig-label">{t('videoExtra')}</span>
                      <textarea className="dsh-ig-input dsh-ig-textarea" value={row.extraText} onChange={event => updateVideoRow(id, { extraText: event.target.value })} rows={3} disabled={!settingsWritable || busy} />
                      <span className="dsh-ig-hint">{t(row.provider === 'google' ? 'videoExtraHintOmni' : row.provider === 'seedream' ? 'videoExtraHintSeedance' : row.provider === 'dashscope' ? 'videoExtraHintWan' : row.provider === 'kling' ? 'videoExtraHintKling' : 'videoExtraHintCompat')}</span>
                    </label>
                    {relay ? (
                      <label className="dsh-ig-field">
                        <span className="dsh-ig-label">{t('videoCustomProtocolLabel')}</span>
                        <textarea className="dsh-ig-input dsh-ig-textarea" value={row.customProtocolText} onChange={event => updateVideoRow(id, { customProtocolText: event.target.value })} placeholder={'{"submitPath":"video/submit","submitBody":{"model":"{{model}}","prompt":"{{prompt}}"},"taskIdPath":"requestId","pollMethod":"POST","pollPath":"video/status","pollBody":{"requestId":"{{id}}"},"statusPath":"status","videoUrlPath":"results.videos.0.url"}'} rows={4} disabled={!settingsWritable || busy} />
                        <span className="dsh-ig-hint">{t('videoCustomProtocolHint')}</span>
                      </label>
                    ) : null}
                    </>
                  )}
                </div> : null}
              </div>
              <div className="dsh-ig-row-actions">
                {renderRowStatus(row)}
                {row.provider !== 'comfyui' && assist('video', row.provider, id, row)}
                <span className="dsh-ig-row-buttons">
                  <button type="button" className="dsh-ig-btn-secondary" title={t('videoTestHint')} disabled={busy} onClick={() => { void testVideoConnection(row) }}>{row.testing ? t('testing') : t('testConnection')}</button>
                  {canClearVideoKey(row) ? <button type="button" className="dsh-ig-btn-secondary dsh-ig-btn-danger" onClick={() => { void clearVideoKey(id) }} disabled={!settingsWritable || busy}>{t('clearKey')}</button> : null}
                  {row.provider === 'comfyui' ? <button className="dsh-ig-save" type="submit" disabled={busy || !settingsWritable}>{row.saving ? t('saving') : t('save')}</button> : saveControl(row, automatic(row, persistedVideoRows.current[id]), busy)}
                </span>
              </div>
            </form>
          </div>
        ) : null}
      </div>
    )
  }

  interface SettingsChannelEntry {
    id: string
    readiness: ChannelReadiness
    render: () => ReactNode
  }
  interface SettingsChannelGroup {
    id: string
    title: string
    entries: SettingsChannelEntry[]
  }
  const readinessFromKeyStatus = (status: KeyStatus): ChannelReadiness => {
    if (status === 'configured') return 'configured'
    if (status === 'checking' || status === 'unknown' || status === 'unavailable') return 'unknown'
    return 'unconfigured'
  }
  const imageReadiness = (target: ProviderRowTarget): ChannelReadiness => {
    const row = rows[target]
    if (row === undefined) return 'unknown'
    if (target === 'comfyui') return row.workflows.length > 0 && row.activeWorkflow.length > 0 ? 'configured' : 'unconfigured'
    if (!target.includes(':') && isSubscriptionProvider(target as Provider)) {
      const status = subStatus[target as SubscriptionProvider].state
      return status === 'logged-in' ? 'configured' : status === 'logged-out' ? 'unconfigured' : 'unknown'
    }
    return readinessFromKeyStatus(row.keyStatus)
  }
  // A pin must never silently fall back to another (potentially paid) source.
  // Evaluate the saved endpoint and model, even while the user edits their draft.
  const savedVideoRows = videoRows((snapshot.value ?? {}) as Config)
  const displayLabels = videoDisplayLabels(savedVideoRows)
  const showVideoName = (row: { id: string; label: string }) => {
    const name = row.label.trim() || 'OpenAI 兼容'
    const saved = savedVideoRows.find(source => source.id === row.id)
    return localizeChannelLabel(saved?.label === name ? displayLabels.get(row.id) ?? name : name, lang)
  }
  const videoSourceIssue = (source: typeof savedVideoRows[number] | undefined): DictKey | undefined => {
    if (!source) return 'videoDefaultRemoved'
    const row = videoRowsState[source.id]
    if (source.provider === 'comfyui' && !source.model) return 'videoDefaultDisabled'
    if (!source.baseURL || !source.model || (source.provider === 'comfyui' && !source.workflows?.some(w => w.name === source.model && usableVideoWorkflow(w)))) return 'videoDefaultIncomplete'
    if (source.provider !== 'comfyui' && row?.keyStatus === 'missing') return 'videoDefaultKeyMissing'
    return undefined
  }
  const pinnedVideo = savedVideoRows.find(row => row.id === defaultVideoSource)
  const defaultIssue = defaultVideoSource ? videoSourceIssue(pinnedVideo) : undefined
  const openDefaultVideo = () => {
    setVideoChannelFilter('all')
    updateVideoRow(defaultVideoSource, { expanded: true })
    requestAnimationFrame(() => {
      const editor = defaultVideoEditor.current
      editor?.scrollIntoView({ block: 'center' })
      const control = pinnedVideo?.provider === 'comfyui' && defaultIssue !== 'videoDefaultProbeFailed' ? 'select'
        : defaultIssue === 'videoDefaultKeyMissing' ? 'input[autocomplete="off"]' : 'input[type=url]'
      editor?.querySelector<HTMLElement>(control)?.focus({ preventScroll: true })
    })
  }
  const videoSourceRows = savedVideoRows.filter(source => !videoSourceIssue(source)
    && (source.id === defaultVideoSource || source.provider === 'comfyui' || videoRowsState[source.id]?.keyStatus === 'configured'))
  const imageGroupEntries = (providers: readonly Provider[]): SettingsChannelEntry[] => providers.map(provider => ({
    id: provider,
    readiness: imageReadiness(provider),
    render: () => renderProviderRow(provider),
  }))
  const modelgoChannel = compatChannels.find(channel => channel.id === MODELGO_CHANNEL_ID) ?? MODELGO_CHANNEL
  const modelgoEntry: SettingsChannelEntry = {
    id: compatChannelRowKey(MODELGO_CHANNEL_ID),
    readiness: imageReadiness(compatChannelRowKey(MODELGO_CHANNEL_ID)),
    render: () => renderCompatChannelRow(modelgoChannel, true),
  }
  const nativeEntries = imageGroupEntries(CLOUD_IMAGE_PROVIDERS.filter(provider => provider !== 'openai-compat'))
  nativeEntries.splice(nativeEntries.findIndex(entry => entry.id === 'openai') + 1, 0, modelgoEntry)
  const imageGroups: SettingsChannelGroup[] = [
    { id: 'native', title: t('imageGroupNative'), entries: nativeEntries },
    {
      id: 'compat', title: t('imageGroupCompat'), entries: [
        { id: 'openai-compat', readiness: imageReadiness('openai-compat'), render: () => renderProviderRow('openai-compat') },
        ...compatChannels.filter(channel => channel.id !== MODELGO_CHANNEL_ID).map(channel => ({ id: compatChannelRowKey(channel.id), readiness: imageReadiness(compatChannelRowKey(channel.id)), render: () => renderCompatChannelRow(channel) })),
      ],
    },
    { id: 'subscription', title: t('imageGroupSubscription'), entries: imageGroupEntries(SUBSCRIPTION_PROVIDERS) },
    { id: 'local', title: t('imageGroupLocal'), entries: [{ id: 'comfyui', readiness: imageReadiness('comfyui'), render: () => renderProviderRow('comfyui') }] },
  ]
  const videoGroups: SettingsChannelGroup[] = [
    {
      id: 'native', title: t('videoGroupNative'), entries: Object.values(videoRowsState)
        .filter(row => row.provider !== 'openai-compat' && row.provider !== 'comfyui')
        .map(row => ({ id: row.id, readiness: videoRowReadiness(row), render: () => renderVideoRow(row.id) })),
    },
    {
      id: 'compat', title: t('videoGroupCompat'), entries: Object.values(videoRowsState)
        .filter(row => row.provider === 'openai-compat')
        .map(row => ({ id: row.id, readiness: videoRowReadiness(row), render: () => renderVideoRow(row.id) })),
    },
    {
      id: 'local', title: t('videoGroupLocal'), entries: Object.values(videoRowsState)
        .filter(row => row.provider === 'comfyui')
        .map(row => ({ id: row.id, readiness: videoRowReadiness(row), render: () => renderVideoRow(row.id) })),
    },
  ]
  const totalCount = (groups: SettingsChannelGroup[]): number => groups.reduce((count, group) => count + group.entries.length, 0)
  const visibleEntries = (entries: SettingsChannelEntry[], filter: SettingsChannelFilter): SettingsChannelEntry[] => filter === 'all'
    ? entries
    : entries.filter(entry => entry.readiness !== 'unconfigured' || (settingsTab === 'video' ? videoRowsState[entry.id]?.expanded : rows[entry.id as ProviderRowTarget]?.expanded))
  const renderChannelGroups = (groups: SettingsChannelGroup[], filter: SettingsChannelFilter) => {
    const visibleCount = groups.reduce((count, group) => count + visibleEntries(group.entries, filter).length, 0)
    if (visibleCount === 0) return <p className="dsh-ig-status dsh-ig-empty-channels" role="status">{t('channelsEmptyConfigured')}</p>
    return groups.map(group => {
      const entries = visibleEntries(group.entries, filter)
      if (entries.length === 0) return null
      return <section className="dsh-ig-provider-group" key={group.id} data-channel-group={group.id}>
        <div className="dsh-ig-provider-group-head">
          <span className="dsh-ig-section-title">{group.title}</span>
          <span className="dsh-ig-count">{entries.length}</span>
        </div>
        <div className="dsh-ig-providers">{entries.map(entry => <Fragment key={entry.id}>{entry.render()}</Fragment>)}</div>
      </section>
    })
  }
  const renderChannelFilter = (filter: SettingsChannelFilter, setFilter: (value: SettingsChannelFilter) => void, total: number, label: string) => (
    <div className="dsh-ig-channel-filter" role="group" aria-label={label}>
      {SETTINGS_CHANNEL_FILTERS.map(option => <button key={option} type="button" aria-pressed={filter === option} className={filter === option ? 'dsh-ig-filter-active' : ''} onClick={() => setFilter(option)}>
        {option === 'configured' ? t('channelsFilterConfigured') : t('channelsFilterAll', { count: String(total) })}
      </button>)}
    </div>
  )
  const initialFilter = (groups: SettingsChannelGroup[]): SettingsChannelFilter =>
    groups.some(group => group.entries.some(entry => entry.readiness !== 'unconfigured')) ? 'configured' : 'all'
  const imageChannelFilter = chosenImageFilter ?? initialFilter(imageGroups)
  const videoChannelFilter = chosenVideoFilter ?? initialFilter(videoGroups)
  const imageTotalCount = totalCount(imageGroups)
  const videoTotalCount = totalCount(videoGroups)

  return (
    <li className="dsh-ig-card">
      <div className="dsh-ig-head">
        <span className="dsh-ig-head-text">
          <span className="dsh-ig-title">{t('title')}</span>
          <span className="dsh-ig-desc">{t('description')}</span>
        </span>
      </div>
      <div className="dsh-ig-body">
          {settingsMessage !== undefined ? <p className="dsh-ig-status dsh-ig-status-readonly" role="note">{settingsMessage}</p> : null}
          <div className="dsh-ig-tabs" role="tablist" aria-label={t('settingsTabs')}>
            <button type="button" role="tab" aria-selected={settingsTab === 'image'} className={`dsh-ig-tab${settingsTab === 'image' ? ' dsh-ig-tab-active' : ''}`} onClick={() => setSettingsTab('image')}>{t('imageGenerationTab')}</button>
            <button type="button" role="tab" aria-selected={settingsTab === 'video'} className={`dsh-ig-tab${settingsTab === 'video' ? ' dsh-ig-tab-active' : ''}`} onClick={() => setSettingsTab('video')}>{t('videoGenerationTab')}</button>
          </div>
          {suggestion && (!suggestion.canUndo || suggestion.canUndo(rows, videoRowsState)) && <div className="dsh-ig-channel-notice" role="status">
            <span>{suggestion.text}</span>
            {suggestion.undo && <button type="button" className="dsh-ig-btn-secondary"
              disabled={Object.values(rows).some(row => row.saving) || Object.values(videoRowsState).some(row => row.saving)}
              onClick={() => { suggestion.undo?.(); setSuggestion(undefined) }}>{lang === 'zh' ? '撤销' : 'Undo'}</button>}
          </div>}
          <div className="dsh-ig-channel-toolbar">
            {settingsTab === 'image' ? (
              <select className="dsh-ig-default-select" aria-label={t('defaultProvider')} value={activeImageTarget}
                onChange={event => { void selectDefaultProvider(event.target.value as ProviderRowTarget) }} disabled={!settingsWritable || switchingDefault}>
                {IMAGE_PROVIDERS.map(provider => <option key={provider} value={provider}>{t('defaultOptionPrefix')} {provider === 'openai-compat' ? snapshot.value?.openaiCompatLabel || providerLabels[provider] : providerLabels[provider]}</option>)}
                {savedRelays.map(channel => <option key={channel.id} value={compatChannelRowKey(channel.id)}>{t('defaultOptionPrefix')} {channel.label}</option>)}
              </select>
            ) : (
              <select className="dsh-ig-default-select" aria-label={t('defaultVideoSource')} value={defaultVideoSource} onChange={event => { selectDefaultVideoSource(event.target.value) }} disabled={!settingsWritable}>
                <option value="">{t('defaultOptionEmpty')}</option>
                {defaultIssue && <option value={defaultVideoSource} disabled>{pinnedVideo ? showVideoName(pinnedVideo) + ' · ' : ''}{t('videoDefaultInvalid')}</option>}
                {videoSourceRows.map(row => <option key={row.id} value={row.id}>{t('defaultOptionPrefix')} {showVideoName(row)}</option>)}
              </select>
            )}
            {settingsTab === 'image'
              ? renderChannelFilter(imageChannelFilter, setImageChannelFilter, imageTotalCount, t('channelsFilterLabel'))
              : renderChannelFilter(videoChannelFilter, setVideoChannelFilter, videoTotalCount, t('channelsFilterLabel'))}
            <AssistantAction key={settingsTab} mode={settingsTab} lang={lang} assistant={props.assistant} blocked={dirty} />
          </div>
          {settingsTab === 'image' ? <>
            {renderChannelGroups(imageGroups, imageChannelFilter)}
            <label className="dsh-ig-field dsh-ig-shared-timeout-field">
              <span className="dsh-ig-label">{t('cloudTimeout')}</span>
              <input
                className="dsh-ig-input"
                type="number" min="5" max="3600" step="1"
                value={cloudTimeoutSeconds}
                onChange={event => { setCloudTimeoutSeconds(Number(event.target.value)) }}
                onBlur={() => { commitCloudTimeout() }}
                onKeyDown={event => { if (event.key === 'Enter') commitCloudTimeout() }}
                required disabled={!settingsWritable}
              />
              <span className="dsh-ig-hint">{t('cloudTimeoutHint')}</span>
              {cloudTimeoutMessage.length > 0 ? <span className="dsh-ig-status dsh-ig-status-error" role="status">{cloudTimeoutMessage}</span> : null}
            </label>
            {providerMessage.length > 0 ? <p className={`dsh-ig-status${providerMessageIsError ? ' dsh-ig-status-error' : ''}`} role="status">{providerMessage}</p> : null}
          </> : <>
            {defaultIssue && <div className="dsh-ig-status dsh-ig-status-error dsh-ig-default-warning" role="alert">
              <span>{t(defaultIssue)}</span>
              {pinnedVideo && <button type="button" className="dsh-ig-btn-secondary" onClick={openDefaultVideo}>{t('videoEditDefault')}</button>}
            </div>}
            {renderChannelGroups(videoGroups, videoChannelFilter)}
            <span className="dsh-ig-hint dsh-ig-default-hint">{t('defaultVideoSourceHint')}</span>
            {videoMessage.length > 0 ? <p className={`dsh-ig-status${videoMessageIsError ? ' dsh-ig-status-error' : ''}`} role="status">{videoMessage}</p> : null}
          </>}
          <div className="dsh-ig-section">
            <span className="dsh-ig-section-title">{t('workspaceSection')}</span>
            <div className="dsh-ig-field">
              <label className="dsh-ig-check-row">
                <input type="checkbox" checked={saveToWorkspace} onChange={event => { toggleSaveToWorkspace('saveToWorkspace', event.target.checked) }} disabled={!settingsWritable} />
                <span className="dsh-ig-label">{t('saveToWorkspace')}</span>
              </label>
              <span className="dsh-ig-hint">{t('saveToWorkspaceHint')}</span>
            </div>
            <div className="dsh-ig-field">
              <label className="dsh-ig-check-row">
                <input type="checkbox" checked={saveVideoToWorkspace} onChange={event => { toggleSaveToWorkspace('saveVideoToWorkspace', event.target.checked) }} disabled={!settingsWritable} />
                <span className="dsh-ig-label">{t('saveVideoToWorkspace')}</span>
              </label>
              <span className="dsh-ig-hint">{t('saveVideoToWorkspaceHint')}</span>
            </div>
            {saveToWorkspace || saveVideoToWorkspace ? (
              <label className="dsh-ig-field">
                <span className="dsh-ig-label">{t('folder')}</span>
                <input
                  className="dsh-ig-input"
                  value={workspaceFolder}
                  onChange={event => { setWorkspaceFolder(event.target.value) }}
                  onBlur={() => { commitWorkspaceFolder() }}
                  onKeyDown={event => { if (event.key === 'Enter') commitWorkspaceFolder() }}
                  placeholder="dsh-image-gen"
                  disabled={!settingsWritable}
                />
                <span className="dsh-ig-hint">{t('folderHint')}</span>
              </label>
            ) : null}
            {workspaceMessage.length > 0 ? <p className={`dsh-ig-status${workspaceMessageIsError ? ' dsh-ig-status-error' : ''}`} role="status">{workspaceMessage}</p> : null}
          </div>
          {settingsTab === 'image' ? <>
          <div className="dsh-ig-section">
            <span className="dsh-ig-section-title">{t('uiSection')}</span>
            <div className="dsh-ig-field">
              <label className="dsh-ig-check-row">
                <input
                  type="checkbox"
                  checked={showPill}
                  onChange={event => { toggleShowPill(event.target.checked) }}
                  disabled={!settingsWritable}
                />
                <span className="dsh-ig-label">{t('showPill')}</span>
              </label>
              <span className="dsh-ig-hint">{t('showPillHint')}</span>
              {uiMessage.length > 0 ? <p className={`dsh-ig-status${uiMessageIsError ? ' dsh-ig-status-error' : ''}`} role="status">{uiMessage}</p> : null}
            </div>
          </div>
          <div className="dsh-ig-providers">
            <div className="dsh-ig-provider-row">
              <div className="dsh-ig-provider-head-row">
                <button type="button" className="dsh-ig-provider-head" data-advanced-disclosure="" aria-expanded={advancedExpanded} aria-controls={advancedPanelId} onClick={() => setAdvancedExpanded(current => !current)}>
                  <span className="dsh-ig-provider-name">{t('advancedSection')}</span>
                  <span className={`dsh-ig-provider-chevron${advancedExpanded ? ' dsh-ig-provider-chevron-open' : ''}`} aria-hidden="true">
                    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6l4 4 4-4"/></svg>
                  </span>
                </button>
              </div>
              <div id={advancedPanelId} hidden={!advancedExpanded} className="dsh-ig-provider-body">
                {advancedExpanded ? renderProxyPanel() : null}
              </div>
            </div>
          </div>
          </> : null}
        </div>
    </li>
  )
}

/** Keep the legacy Tool row for old DSH and hand modern results to the independent Chat node. */
function modelOf(provider: Provider, value: ImageSettings | undefined): string {
  const stored = provider === 'comfyui'
    ? activeComfyUIWorkflow(value ?? {})?.name
    : isSubscriptionProvider(provider)
      ? DEFAULT_MODELS[provider]
      : value?.[CLOUD_MODEL_FIELDS[provider as CloudImageProvider]]
  // A retired Seedream model runs on its replacement; show that one (saving rewrites it).
  if (provider === 'seedream') return currentSeedreamModel(typeof stored === 'string' ? stored : undefined)
  return typeof stored === 'string' && stored.length > 0 ? stored : DEFAULT_MODELS[provider]
}

function baseURLOf(provider: Provider, value: ImageSettings | undefined): string {
  const stored = provider === 'comfyui'
    ? value?.comfyuiBaseURL
    : isSubscriptionProvider(provider)
      ? ''
      : value?.[CLOUD_URL_FIELDS[provider as CloudImageProvider]]
  return typeof stored === 'string' && stored.length > 0 ? stored : DEFAULT_BASE_URLS[provider]
}
