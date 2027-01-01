import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState, type ComponentProps } from 'react'
import { Settings2, ArrowLeft } from 'lucide-react'
import { ImageGenerationSettingsCard } from '../../src/client/index.js'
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
import { hydrateFavorites } from './favorites.js'
import { hasTlLandingConsumer, subscribeTlLandingAvailability, pushTlLandingsLive, sendTlVideoLanding, type TlLandingItem, type TlVideoLandingItem } from '../../src/client/tl/tl-canvas-bridge.js'

const embedded = window.parent !== window && location.pathname === '/panel'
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
const initialTab = (['canvas', 'inspiration', 'gallery', 'favorites', 'video-studio'].includes(tab) ? tab : 'canvas') as TabKey
type Workspace = { title: string; path: string; workspaceId: string; sessionIds: string[] }
let workspace: Workspace
async function handoff(_id: string, files: File[], prompt: string) {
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
  await local('handoff', { prompt, images })
  window.dispatchEvent(new Event('workbench-draft'))
  relay('draft')
}
const bridge: Partial<ComponentProps<typeof GalleryViewTab>> = {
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
  const [show, setShow] = useState(tab === 'settings')
  const [mounted, setMounted] = useState(!show)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState(false)
  const [allowed, setAllowed] = useState<boolean>()
  const [savingAccess, setSavingAccess] = useState(false)
  const [reopen, setReopen] = useState(false)
  const accessVersion = useRef(0)
  useEffect(() => {
    if (!mounted && !embedded) return
    let disposed = false
    let timer: number
    let selection = ''
    let polling = false
    let queued = false
    let visibleCanvas = false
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
        const foreground = embedded && visible && canvas && (!visibleCanvas || interacting)
        interacting = false
        const result = await local<{ allowed: boolean; reopen?: boolean; items: (TlLandingItem | TlVideoLandingItem)[] }>(
          'events', { visible, canvas, foreground })
        if (disposed) return
        setReopen(!!result.reopen)
        visibleCanvas = visible && canvas
        if (result.allowed && !connected) window.dispatchEvent(new Event('focus'))
        connected = result.allowed
        if (version === accessVersion.current) setAllowed(result.allowed)
        const images = result.items.filter((item): item is TlLandingItem => 'attachment' in item)
        if (images.length) pushTlLandingsLive(images.map(item => ({ ...item, fromConversation: true, focus: true })))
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
        if (!disposed) { setAllowed(false); notifyError(error) }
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
    setSavingAccess(true)
    accessVersion.current++
    try {
      const state = await local<{ allowed: boolean }>('access', { allowed: next })
      setAllowed(state.allowed)
      setError('')
    } catch (e) { setAllowed(false); notifyError(e) }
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
      <strong>dsh-image-gen</strong>
      <small title={workspace.path}>{title}</small>
      {mounted && !show && !reopen && allowed !== undefined && <label title="画布打开时默认允许 AI 读取选中素材和编辑画布。手动关闭后本项目会记住选择。客户端未提供会话标识时，同一连接的对话共享权限。">
        <input type="checkbox" checked={allowed} disabled={savingAccess} onChange={e => void access(e.target.checked)}/>允许 AI 操作画布
      </label>}
      <button onClick={() => { if (show) { setShow(false); setMounted(true) } else void open() }}>
        {show ? <><ArrowLeft size={15}/>工作台</> : <><Settings2 size={15}/>设置</>}
      </button>
    </header>
    {reopen && <div className="ig-hostalert" role="status">智能体的项目已切换，此页仍保留原画布。请在对应对话说「打开 dsh-image-gen 工作台」以连接新项目。</div>}
    {error && <div className="ig-hostalert" role="alert">{error}</div>}
    {draft && <div className="ig-draft" role="status">草稿已准备好，请回到打开本页的智能体说「读取工作台草稿」。<button onClick={() => setDraft(false)}>知道了</button></div>}
    <div className="ig-hostmain">
      {mounted && <GalleryViewTab {...bridge} sessionId={workspace.workspaceId} locale={locale} credentialEvents={credentialEvents} defaultTab={initialTab} onOpenSettings={() => void open()}/>}
      {show && <div className="ig-hostsettings"><h1>设置</h1><ul><ImageGenerationSettingsCard {...settings}
        renderStorageLocation={(images, videos) => <StorageLocation images={images} videos={videos}/>}/></ul></div>}
    </div>
  </>
}

const element = document.getElementById('app')!
async function init() {
  ;[workspace, snapshot] = await Promise.all([local<Workspace>('workspace'), read()])
  await hydrateFavorites(workspace.workspaceId)
  localStorage.setItem('dsh-ig-vault-profile-v1', workspace.workspaceId)
  localStorage.setItem('dsh-ig-active-tab-main', initialTab)
  localStorage.setItem('dsh-ig-infinite-canvas-hint-dismissed', 'true')
  document.title = workspace.title + ' · 图像工作台'
  createRoot(element).render(<Shell title={workspace.title}/>)
  relay('loaded')
}
void init().catch(e => { element.textContent = e.message; relay('failed') })
