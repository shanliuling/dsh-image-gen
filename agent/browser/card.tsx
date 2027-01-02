import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState } from 'react'
import { FolderOpen, PanelsTopLeft } from 'lucide-react'
import { PromotedImageResultNode, StoredImages, type StoredImageHost } from '../../src/client/image-result-view.js'
import { VideoResultNode } from '../../src/client/video-view.js'
import { ChatDialog } from '../../src/client/chat-create.js'
import { copyStudioText } from '../../src/client/studio-dialog.js'
import type { ConversationImageRevisionChain } from '../../src/client/conversation-image-revisions.js'
import { PLUGIN_STYLE } from '../../src/client/plugin-style.js'
import { GIF_STYLE } from '../../src/client/gif-style.js'
import { STUDIO_STYLE } from '../../src/client/studio-style.js'
import { STUDIO_SYSTEM } from '../../src/client/studio-system.js'
import { STUDIO_CHROME } from '../../src/client/studio-chrome.js'
import { CHAT_MEDIA_STYLE } from '../../src/client/chat-media-style.js'
import type { manifest } from '../src/media.js'
import { embeddedDownloads } from './downloads.js'

type Data = Awaited<ReturnType<typeof manifest>>
type Versions = Data['versions'][number] & { warning?: string }
type Action = <T>(payload: object) => Promise<T>
const locale = { getSnapshot: () => ({ active: 'zh-CN' }), subscribe: () => () => {} }
const relay = (kind: string, data = {}) => parent.postMessage({ kind, ...data }, '*')

// Avoid vh-dependent resize loops inside an auto-sized iframe.
const css = `
*{box-sizing:border-box}
body{font:14px/1.5 system-ui,"Microsoft YaHei",sans-serif;margin:0;background:transparent;color:var(--dsw-alias-label-primary,#20232a)}
button,input,textarea,select{font:inherit;color:inherit}
#app{max-width:652px;padding:6px;margin:auto;overflow-wrap:anywhere}
.dsh-ig-result .dsh-ig-image,.ig-compare img{max-height:460px}
.ig-chat-movie{width:100%!important;max-height:460px}
.ig-chat-body>select{width:100%;padding:6px;border-radius:8px;background:var(--chat-base);border:1px solid var(--chat-brd)}
.ig-card-footer{margin-top:6px}
.ig-card-footer button{font-size:12px}
.ig-viewer .dsh-ig-lightbox-topbar{flex-wrap:wrap;gap:6px}
@media(prefers-color-scheme:dark){:root{color-scheme:dark;--dsw-alias-bg-layer-1:#23252b;--dsw-alias-label-primary:#eee;--dsw-alias-label-secondary:#bdc0cd;--dsw-alias-border-l2:#41454e;--dsw-alias-link:#96baff}}
`

function Card({ data, action }: { data: Data; action: Action }) {
  const [notice, inform] = useState('')
  const [draft, setDraft] = useState('')
  const pending = useRef('')
  const timer = useRef<number>()
  const chains = useRef(new Map<string, ConversationImageRevisionChain>())
  const canvas = useRef(false)
  async function openBrowser(kind: 'gallery' | 'video-settings', preview?: string) {
    try {
      const { opened } = await action<{ opened: boolean }>({ kind, preview })
      inform(opened ? kind === 'gallery' ? '已请求在浏览器打开素材库。' : '已请求打开视频设置。配置完成后请重新选择「做成视频」。'
        : '未能启动浏览器，请在原项目打开工作台。')
    } catch (error) { inform((error as Error).message) }
  }
  function collect({ id, revisions, warning }: Versions) {
    const chain = { originId: id, currentIndex: revisions.length, revisions }
    chains.current.set(id, chain)
    if (warning) inform(warning)
    return chain
  }
  const [host] = useState<StoredImageHost>(() => {
    data.versions.forEach(collect)
    return {
      history: id => chains.current.get(id)!,
      preview: id => void openBrowser('gallery', id.slice(8)),
      select(id, currentIndex) {
        const chain = { ...chains.current.get(id)!, currentIndex }
        chains.current.set(id, chain)
        return chain
      },
      targets(id, edit) {
        if (!id.startsWith('gallery:')) return []
        const item = data.results.find(r => r.attachment?.attachmentId === id) ??
          [...chains.current.values()].flatMap(c => c.revisions).find(r => r.attachment.attachmentId === id)
        if (!item) return []
        return data.targets.filter(c => c.provider === item.provider).map(c => ({
          id: c.id, label: edit ? c.editLabel : c.label, model: edit ? c.editModel : c.model,
          selected: c.channel === item.channel && c.model === item.model,
        }))
      },
      async regenerate(id, target, prompt, edit) {
        const requestId = crypto.randomUUID()
        inform('')
        const result = await action<Versions>({ kind: 'regenerate', id, target, prompt, edit, requestId })
        return collect(result)
      },
      actions(id) {
        if (!id.startsWith('gallery:')) return null
        return <button type="button" title="发送到画布" aria-label="发送到画布" onClick={async () => {
          if (canvas.current) return
          canvas.current = true
          try {
            await action({ kind: 'canvas', id })
            inform('已发送到当前画布。')
          } catch (error) { inform((error as Error).message) }
          finally { canvas.current = false }
        }}><PanelsTopLeft size={15}/></button>
      },
    }
  })
  useEffect(() => {
    function receive(event: MessageEvent) {
      if (event.source !== parent) return
      const kind = event.data?.kind
      if (!pending.current || (kind !== 'draft-filled' && kind !== 'copy-draft')) return
      clearTimeout(timer.current)
      if (kind === 'draft-filled') inform('已放入对话，请核对后发送。')
      else setDraft(pending.current)
      pending.current = ''
    }
    window.addEventListener('message', receive)
    return () => { window.removeEventListener('message', receive); clearTimeout(timer.current) }
  }, [])
  async function stageMedia(text: string, ids: readonly string[]) {
    if (ids.some(id => !id.startsWith('gallery:'))) return inform('未能登记这张图片，请先下载并手动添加。')
    if (pending.current) return
    const message = ids.length ? text + '\n按顺序使用以下素材编号（assetId）：' + ids.join('、') : text
    pending.current = message
    try { await action({ kind: 'draft', ids }) }
    catch (error) { pending.current = ''; inform((error as Error).message); return }
    timer.current = window.setTimeout(() => { setDraft(message); pending.current = '' }, 5000)
    relay('media-draft', { text: message })
  }
  return <>
    {!!data.results.length && <StoredImages.Provider value={host}>
      <PromotedImageResultNode locale={locale} node={{ data }} stageMedia={stageMedia}
        openSettings={() => void openBrowser('video-settings')}/>
    </StoredImages.Provider>}
    {!!data.assets.length && <VideoResultNode stored locale={locale}
      node={{ data: { seq: 0, assets: data.assets, ...(data.film ? { film: data.film } : {}) } }}/>}
    <div data-download-slot=""/>
    <div className="ig-chat ig-chat-row ig-card-footer">
      {notice && <span role="status">{notice}</span>}
      <button type="button" onClick={() => void openBrowser('gallery')}><FolderOpen size={14}/>在浏览器打开素材库</button>
    </div>
    {draft && <ChatDialog title="对话草稿" close={() => setDraft('')}>
      <strong>复制到原对话，补充要求后发送</strong>
      <textarea aria-label="对话草稿" rows={5} value={draft} onChange={e => setDraft(e.target.value)}/>
      <div className="ig-chat-row">
        <button className="ig-chat-end" onClick={() => setDraft('')}>关闭</button>
        <button className="ig-chat-primary" onClick={async e => {
          const area = e.currentTarget.closest('dialog')?.querySelector('textarea')
          try { await copyStudioText(draft); setDraft(''); inform('草稿已复制。') }
          catch { area?.select() }
        }}>复制草稿</button>
      </div>
    </ChatDialog>}
  </>
}

export async function mount(base: string, token: string) {
  const response = await fetch('./manifest')
  if (!response.ok) throw new Error()
  const data: Data = await response.json()
  const action: Action = async payload => {
    const result = await fetch('/api/panel/media', {
      method: 'POST', credentials: 'omit', redirect: 'error',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ base, payload }),
    }).catch(() => { throw new Error('连接中断，请核对任务，勿重复提交。' +
      ('requestId' in payload ? ' image_result ' + payload.requestId : '')) })
    if (result.status === 403) {
      relay('failed')
      throw new Error('卡片已过期，请在原对话重新查询任务。')
    }
    const value = await result.json()
    if (!result.ok) throw new Error(value.error ?? '请检查原项目中的任务。')
    return value
  }
  embeddedDownloads(preview => action({ kind: 'gallery', preview }))
  const style = document.createElement('style')
  style.textContent = [PLUGIN_STYLE, GIF_STYLE, STUDIO_STYLE, STUDIO_SYSTEM, STUDIO_CHROME, CHAT_MEDIA_STYLE, css].join('\n')
  document.head.appendChild(style)
  const container = document.getElementById('app')!
  const root = createRoot(container)
  root.render(<Card data={data} action={action}/>)
  let height = 0
  const measure = () => {
    if (!container.offsetWidth) return
    const next = Math.max(container.offsetHeight, document.querySelector('dialog[open],.ig-viewer') ? 640 : 0)
    if (next !== height) relay('height', { height: height = next })
  }
  const resize = new ResizeObserver(measure)
  const mutation = new MutationObserver(measure)
  resize.observe(container)
  mutation.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] })
  window.addEventListener('message', event => {
    if (event.source !== parent) return
    if (event.data?.kind === 'visible') measure()
    if (event.data?.kind === 'close') { resize.disconnect(); mutation.disconnect(); root.unmount() }
  })
  relay('loaded')
}
