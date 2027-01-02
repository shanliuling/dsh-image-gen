import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState, type ComponentProps } from 'react'
import { Settings2, ArrowLeft } from 'lucide-react'
import { ImageGenerationSettingsCard } from '../../src/client/index.js'
import { DICT, type DictKey } from '../../src/client/plugin-i18n.js'
import { GalleryViewTab, type TabKey } from '../../src/client/gallery-view.js'
import { PLUGIN_STYLE } from '../../src/client/plugin-style.js'
import { GIF_STYLE } from '../../src/client/gif-style.js'
import { STUDIO_STYLE } from '../../src/client/studio-style.js'
import { INSPIRATION_STYLE } from '../../src/client/inspiration-style.js'
import { PROVIDER_PILL_STYLE } from '../../src/client/provider-pill.js'
import { RF_CSS } from '../../src/client/canvas/rf-css.js'
import { CANVAS_THEME_CSS } from '../../src/client/canvas/canvas-theme-css.js'
import { VIDEO_BOARD_STYLE } from '../../src/client/video-board-style.js'
import { ASSISTANT_STYLE } from '../../src/client/studio-assistant-style.js'
import { CREATION_STYLE } from '../../src/client/creation-style.js'
import { GALLERY_STYLE } from '../../src/client/gallery-style.js'
import { STUDIO_SYSTEM } from '../../src/client/studio-system.js'
import { STUDIO_CHROME } from '../../src/client/studio-chrome.js'
import { CHAT_MEDIA_STYLE } from '../../src/client/chat-media-style.js'
import { IMPORT_ROUTE } from '../../src/shared.js'
import { local, notifyError } from './api.js'
import { StorageLocation } from './storage.js'
import { hydrateFavorites, refreshVideoHistory } from './favorites.js'
import { regeneration, syncGallery, workspaceDeletion } from './gallery.js'
import { embeddedDownloads } from './downloads.js'
import { hasTlLandingConsumer, subscribeTlLandingAvailability, pushTlLandingsLive, sendTlVideoLanding, type TlLandingItem, type TlVideoLandingItem } from '../../src/client/tl/tl-canvas-bridge.js'

const embedded = window.parent !== window && location.pathname === '/panel'
// Only this standalone bundle has a local vault and independent export paths.
Object.assign(DICT.zh, {
  apiKeyHint: '密钥在本机加密保存，页面不回显。',
  saveToWorkspace: '自动保存图片到文件夹',
  saveVideoToWorkspace: '自动保存视频到文件夹',
  saveToWorkspaceHint: '关闭后，图片仍保留在本机素材库。',
  saveVideoToWorkspaceHint: '关闭后，视频仍保留在本机素材库。',
  subProxyHint: '需要代理时，请在登录前开启代理软件的 TUN（虚拟网卡）模式。普通系统代理可能无法覆盖本机工作台请求。',
  endpointHintComfyUI: '正在运行且本机工作台可以访问的 ComfyUI 地址，默认使用本机 8188 端口。',
  hostUnreachable: '无法连接到工作台。请确认本机服务正在运行，重新连接后再试。',
  providerUnreachable: '工作台无法连接到服务商，请检查接口地址、网络和代理设置。',
} satisfies Partial<Record<DictKey, string>>)
function relay(kind: string, data: object = {}) {
  if (embedded) parent.postMessage({ kind, ...data }, '*')
}

const style = document.createElement('style')
style.textContent = [PLUGIN_STYLE, GIF_STYLE, STUDIO_STYLE, INSPIRATION_STYLE, PROVIDER_PILL_STYLE,
  RF_CSS, CANVAS_THEME_CSS, VIDEO_BOARD_STYLE, ASSISTANT_STYLE, CREATION_STYLE, GALLERY_STYLE,
  STUDIO_SYSTEM, STUDIO_CHROME, CHAT_MEDIA_STYLE].join('\n')
document.head.appendChild(style)

type Settings = ComponentProps<typeof ImageGenerationSettingsCard>
type Snapshot = { revision: string; value: Record<string, unknown> }
const listeners = new Set<() => void>()
const events = new Set<() => void>()
const locale = { getSnapshot: () => ({ active: 'zh-CN' }), subscribe: () => () => {} }
const credentialEvents = { listen(fn: () => void) { events.add(fn); return () => { events.delete(fn) } } }
const read = () => local<Snapshot>('settings', { action: 'read' })
let snapshot: Snapshot
let tail = Promise.resolve()
function write<T>(body: object) {
  const next = tail.then(() => local<T>('settings', { ...body, revision: snapshot.revision }))
  tail = next.then(() => {}, () => {})
  return next
}
async function credential(action: string, ref: string, value?: string) {
  try {
    await write({ action, ref, value })
    events.forEach(fn => fn())
    return { ok: true }
  } catch (e) {
    notifyError(e)
    return { ok: false, error: { message: (e as Error).message } }
  }
}
const settings = {
  locale, credentialEvents, credentialsAvailable: () => true,
  scope: {
    getSnapshot: () => ({ value: snapshot.value, writable: true, status: 'ready' as const }),
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn) } },
    async set(key: string, value: unknown) {
      snapshot = await write<Snapshot>({ action: 'write', key, value })
      listeners.forEach(fn => fn())
      events.forEach(fn => fn())
      return true
    },
  },
  credentials: {
    describe: (refs: string[]) => local('settings', { action: 'describe', refs }),
    set: (ref: string, value: string) => credential('set', ref, value),
    unset: (ref: string) => credential('unset', ref),
  },
} as Settings

const tab = new URLSearchParams(location.search).get('page') ?? 'canvas'
const preview = !embedded && tab === 'gallery' ? new URLSearchParams(location.hash.slice(1)).get('preview') : null
if (preview) history.replaceState(null, '', location.pathname + location.search)
const initialTab = (['canvas', 'inspiration', 'gallery', 'favorites', 'video-studio'].includes(tab) ? tab : 'canvas') as TabKey
declare const __BUILD_ID__: string
type Workspace = { sharedConnection: boolean; title: string; path: string; workspaceId: string; sessionIds: string[]; version?: string; buildId?: string }
let workspace: Workspace
function confirmDraft() {
  const dialog = document.createElement('dialog')
  const question = document.createElement('p')
  question.textContent = '客户端没有提供会话标识。同一连接内其他任务也可能读取本次草稿和参考图路径。确认交给当前连接吗？'
  dialog.append(question)
  for (const label of ['取消', '交给当前连接']) {
    const button = document.createElement('button')
    button.textContent = label
    button.onclick = () => dialog.close(label)
    dialog.append(button)
  }
  document.body.append(dialog)
  return new Promise<boolean>(resolve => {
    dialog.onclose = () => { dialog.remove(); resolve(dialog.returnValue === '交给当前连接') }
    dialog.showModal()
  })
}
async function handoff(_id: string, files: File[], prompt: string) {
  if (workspace.sharedConnection && !await confirmDraft()) return
  let images: unknown[] = []
  if (files.length) {
    const form = new FormData()
    files.forEach(file => form.append('images', file))
    const response = await fetch(IMPORT_ROUTE, { method: 'POST', body: form })
    if (!response.ok) throw new Error('参考图导入失败。')
    const result = await response.json()
    images = result.images.map((row: { attachment: unknown }) => row.attachment)
    if (images.length !== files.length) throw new Error('部分参考图导入失败。')
  }
  await local('handoff', { prompt, images, shareWithConnection: workspace.sharedConnection })
  window.dispatchEvent(new Event('workbench-draft'))
  relay('draft')
}
const bridge: Partial<ComponentProps<typeof GalleryViewTab>> = {
  regeneration, syncGallery,
  useWorkspaces: select => select({ items: [workspace] }),
  useSessions: select => select({ current: workspace.workspaceId, byId: { [workspace.workspaceId]: { title: '当前智能体' } } }),
  useInput: select => select({ draft: '', phase: 'plain' }),
  inputActions: {
    setDraft(text) { void handoff(workspace.workspaceId, [], text).catch(notifyError) },
    addAttachments() { return false },
  },
  onUseCharacterRecipeToSession: handoff,
}
function Shell({ title }: { title: string }) {
  const [show, setShow] = useState(tab === 'settings' || tab === 'video-settings')
  const [mounted, setMounted] = useState(!show)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState(false)
  const [canvasAccess, setCanvasAccess] = useState<'connected' | 'disabled' | 'busy'>()
  const [savingAccess, setSavingAccess] = useState(false)
  const [reopen, setReopen] = useState(false)
  const [connectionError, setConnectionError] = useState('')
  const [interrupted, setInterrupted] = useState(false)
  const accessVersion = useRef(0)
  useEffect(() => {
    if (!mounted && !embedded) return
    let disposed = false
    let timer: number
    let selection = ''
    let polling = false
    let queued = false
    let visibleCanvas = false
    let galleryRevision: string | undefined
    let videoRevision: string | undefined
    let loadingGallery = false
    let connected = false
    let interacting = false
    const poll = async () => {
      if (disposed) return
      if (polling) { queued = true; return }
      window.clearTimeout(timer)
      polling = true
      const version = accessVersion.current
      try {
        const visible = !document.hidden
        const canvas = hasTlLandingConsumer()
        const interaction = embedded && visible && canvas && interacting
        const foreground = embedded && visible && canvas && (!visibleCanvas || interaction)
        interacting = false
        const result = await local<{ allowed: boolean; busy?: boolean; reopen?: boolean; interrupted?: boolean; galleryRevision?: string; videoRevision?: string; items: (TlLandingItem | TlVideoLandingItem)[] }>(
          'events', { visible, canvas, foreground, interaction, gallery: visible, connection: true })
        if (disposed || version !== accessVersion.current) return
        if (result.videoRevision && result.videoRevision !== videoRevision) {
          if (videoRevision !== undefined) refreshVideoHistory()
          videoRevision = result.videoRevision
        }
        if (!loadingGallery && result.galleryRevision && result.galleryRevision !== galleryRevision) {
          const revision = result.galleryRevision
          loadingGallery = true
          void syncGallery().then(() => { galleryRevision = revision }, () => {}).finally(() => { loadingGallery = false })
        }
        setReopen(!!result.reopen)
        setConnectionError('')
        if (result.interrupted) setInterrupted(true)
        visibleCanvas = visible && canvas
        if (result.allowed && !connected) window.dispatchEvent(new Event('focus'))
        connected = result.allowed
        setCanvasAccess(!canvas || !visible ? undefined : result.allowed ? 'connected' : result.busy ? 'busy' : 'disabled')
        const images = result.items.filter((item): item is TlLandingItem => 'attachment' in item)
        if (images.length) pushTlLandingsLive(images.map(item => ({ ...item, fromConversation: true, focus: true, requiresStateAck: true })))
        for (const item of result.items) if ('video' in item) sendTlVideoLanding({ ...item, onlyWhileCanvasOpen: true, focus: true })
        if (embedded) {
          // Hint only. The server mirror is authoritative for rendered pixels, geometry and edits.
          const ids = result.allowed ? Array.from(document.querySelectorAll<HTMLElement>('.react-flow__node.selected[data-id]'), node => node.dataset.id).slice(0, 16) : []
          if (ids.join(',') !== selection) {
            selection = ids.join(',')
            relay('selection', { ids })
          }
        }
      } catch (error) {
        if (!disposed && version === accessVersion.current) {
          connected = false
          setCanvasAccess(undefined)
          setConnectionError(error instanceof Error ? error.message : '画布连接异常，正在重试。')
        }
      } finally {
        polling = false
        if (!disposed) timer = window.setTimeout(poll, queued ? 0 : 1200)
        queued = false
      }
    }
    const close = () => {
      if (disposed) return
      disposed = true
      window.clearTimeout(timer)
      if (selection) relay('selection', { ids: [] })
      if (embedded || hasTlLandingConsumer()) void local('release').catch(() => {})
    }
    const receive = (e: MessageEvent) => {
      if (!embedded || e.source !== window.parent) return
      if (e.data?.kind === 'close') close()
      if (e.data?.kind === 'draft-filled') setDraft(false)
    }
    const activate = (e: PointerEvent) => {
      if (!e.isTrusted || !embedded || connected || document.hidden || !hasTlLandingConsumer()) return
      if (!(e.target instanceof Element) || !e.target.closest('.react-flow')) return
      interacting = true
      void poll()
    }
    void poll()
    const unsubscribe = subscribeTlLandingAvailability(poll)
    document.addEventListener('visibilitychange', poll)
    document.addEventListener('pointerdown', activate, true)
    window.addEventListener('message', receive)
    window.addEventListener('pagehide', close)
    return () => {
      disposed = true
      window.clearTimeout(timer)
      unsubscribe()
      document.removeEventListener('visibilitychange', poll)
      document.removeEventListener('pointerdown', activate, true)
      window.removeEventListener('pagehide', close)
      window.removeEventListener('message', receive)
    }
  }, [mounted])
  const access = async (next: boolean) => {
    if (next && (document.hidden || !hasTlLandingConsumer())) return
    setSavingAccess(true)
    accessVersion.current++
    try {
      const state = await local<{ allowed: boolean }>('access', { allowed: next })
      setCanvasAccess(state.allowed ? 'connected' : 'disabled')
      if (state.allowed) window.dispatchEvent(new Event('focus'))
      setError('')
    } catch (e) { setCanvasAccess(undefined); notifyError(e) }
    finally { accessVersion.current++; setSavingAccess(false) }
  }
  useEffect(() => {
    const ready = () => setDraft(true)
    window.addEventListener('workbench-draft', ready)
    const handler = (e: Event) => setError((e as CustomEvent<string>).detail)
    window.addEventListener('workbench-error', handler)
    return () => {
      window.removeEventListener('workbench-error', handler)
      window.removeEventListener('workbench-draft', ready)
    }
  }, [])
  const open = async () => {
    try { snapshot = await read(); setShow(true) } catch (e) { notifyError(e) }
  }
  return <>
    <header className="ig-hostbar">
      <strong title={document.title}>dsh-image-gen</strong>
      <small title={workspace.path}>{title}</small>
      {mounted && !show && !reopen && canvasAccess && (canvasAccess === 'busy'
        ? <span title={workspace.sharedConnection ? '请先关闭已连接的画布，然后在当前页授权。' : '点一下当前画布以接手联动。若浏览器中也打开了画布，请先关闭占用中的页面。'}>另一页已连接画布</span>
        : <label title={workspace.sharedConnection ? '客户端没有提供会话标识。开启后同一连接的任务均可读取选中素材和编辑此画布。关闭页面后需重新授权。' : '允许当前对话读取选中素材和编辑画布。关闭后本项目会记住选择。'}>
          <input type="checkbox" checked={canvasAccess === 'connected'} disabled={savingAccess} onChange={e => void access(e.target.checked)}/>{workspace.sharedConnection ? '允许同一连接的 AI 共享画布' : '允许 AI 操作画布'}
        </label>)}
      <button onClick={() => { if (show) { setShow(false); setMounted(true) } else void open() }}>
        {show ? <><ArrowLeft size={15}/>工作台</> : <><Settings2 size={15}/>设置</>}
      </button>
    </header>
    {reopen && <div className="ig-hostalert" role="status">智能体的项目已切换，此页仍保留原画布。请在对应对话说「打开 dsh-image-gen 工作台」以连接新项目。</div>}
    {connectionError && <div className="ig-hostalert" role="alert">{connectionError}</div>}
    {interrupted && !connectionError && <div className="ig-hostalert" role="status">
      画布连接曾中断，请核对授权。未上画布的成品可从素材库找回，勿重复生成。
      <button onClick={() => setInterrupted(false)}>知道了</button>
    </div>}
    {error && <div className="ig-hostalert" role="alert">{error}</div>}
    {draft && <div className="ig-draft" role="status">草稿已准备好，请回到打开本页的智能体说「读取工作台草稿」。<button onClick={() => setDraft(false)}>知道了</button></div>}
    <div className="ig-hostmain">
      {mounted && <GalleryViewTab {...bridge} sessionId={workspace.workspaceId} locale={locale} credentialEvents={credentialEvents} defaultTab={initialTab}
        initialPreviewId={preview ?? undefined} onOpenSettings={() => void open()}/>}
      {show && <div className="ig-hostsettings"><h1>设置 <small>通用版 {workspace.version} · 构建 {__BUILD_ID__}</small></h1>
        <p className="dsh-ig-hint">使用渠道代理时，请优先选择直接返回图片数据的接口。严格下载不支持通过代理读取外部图片链接。命令行旧渠道不继承这里的代理。</p>
        <ul><ImageGenerationSettingsCard {...settings} initialSettingsTab={tab === 'video-settings' ? 'video' : 'image'}
        renderStorageLocation={(images, videos) => <StorageLocation images={images} videos={videos}/>}/></ul></div>}
    </div>
  </>
}

const element = document.getElementById('app')!
async function init() {
  ;[workspace, snapshot] = await Promise.all([local<Workspace>('workspace'), read()])
  if (workspace.buildId !== __BUILD_ID__) {
    element.textContent = '工作台与本机服务的构建不一致。请在智能体中重新连接 dsh-image-gen-agent，再打开工作台。'
    // Display the same recovery guidance inside a verified embedded frame.
    relay('loaded')
    return
  }
  await hydrateFavorites(workspace.workspaceId)
  if (embedded) embeddedDownloads(preview => local('open-gallery', { kind: 'gallery', preview }))
  bridge.workspaceDeletion = workspaceDeletion(workspace.path)
  localStorage.setItem('dsh-ig-active-tab-main', initialTab)
  localStorage.setItem('dsh-ig-infinite-canvas-hint-dismissed', 'true')
  document.title = workspace.title + ' · 图像工作台 ' + workspace.version + ' · ' + __BUILD_ID__
  createRoot(element).render(<Shell title={workspace.title}/>)
  relay('loaded')
}
void init().catch(e => { element.textContent = e.message; relay('failed') })
