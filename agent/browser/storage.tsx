import { useEffect, useState } from 'react'
import { FolderOpen, FolderSearch } from 'lucide-react'
import { local } from './api.js'
import type { Storage, storageView } from '../src/storage.js'

type Location = ReturnType<typeof storageView>
const describe = (e: unknown) => e instanceof Error ? e.message : '保存位置不可用。'

export function StorageLocation({ images, videos }: { images: boolean; videos: boolean }) {
  const [saved, setSaved] = useState<Location>()
  const [draft, setDraft] = useState<Storage>({ mode: 'custom', directory: '' })
  const [preview, setPreview] = useState<Location>()
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const dirty = saved && (draft.mode !== saved.mode || draft.directory !== saved.directory)
  const follow = draft.mode === 'follow'
  const view = dirty ? preview : saved
  function load(value: Location) {
    setSaved(value)
    setDraft({ mode: value.mode, directory: value.directory })
  }
  function change(patch: Partial<Storage>) {
    setDraft(prev => ({ ...prev, ...patch }))
    setError('')
    setMessage('')
    setPreview(undefined)
  }
  useEffect(() => {
    let active = true
    void local<Location>('storage', { action: 'read' }).then(v => {
      if (active) load(v)
    }).catch(e => { if (active) setError(describe(e)) })
    return () => { active = false }
  }, [])
  useEffect(() => {
    if (!dirty) return
    let active = true
    const timer = setTimeout(() => {
      void local<Location>('storage', { action: 'preview', value: draft }).then(v => {
        if (active) setPreview(v)
      }).catch(e => { if (active) setError(describe(e)) })
    }, 220)
    return () => { clearTimeout(timer); active = false }
  }, [draft, dirty])
  async function act(action: 'choose' | 'open' | 'write') {
    if (busy || !saved) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      if (action === 'choose') {
        const result = await local<{ directory?: string }>('storage', { action })
        if (result.directory) change({ directory: result.directory })
      } else if (action === 'open') {
        await local('storage', { action, revision: saved.revision, effective: saved.effective })
      } else {
        load(await local<Location>('storage', { action, value: draft, revision: saved.revision, effective: preview?.effective }))
        setMessage('已保存，新任务将使用此设置。')
      }
    } catch (e) { setError(describe(e)) }
    finally { setBusy(false) }
  }
  if (!saved) return <span className="dsh-ig-hint" role="status">{error || '正在读取保存位置…'}</span>
  return <div className="ig-storage">
    <span className="dsh-ig-label">保存位置（同一用户的所有客户端共用）</span>
    <div className="ig-storage-modes" role="group" aria-label="保存方式">
      <button type="button" disabled={busy} aria-pressed={!follow} onClick={() => change({ mode: 'custom' })}>固定目录</button>
      <button type="button" disabled={busy} aria-pressed={follow} onClick={() => change({ mode: 'follow' })}>跟随智能体工作区</button>
    </div>
    <span className="dsh-ig-hint">{follow
      ? '按当前项目分开保存画布和素材。智能体没有提供唯一的本机工作区时，使用备用目录。'
      : '成品统一放在指定文件夹。留空时保存到各自启动时绑定的项目。'}</span>
    <div className="ig-storage-row">
      <label><span className="dsh-ig-label">{follow ? '备用目录' : '保存目录'}</span>
        <input className="dsh-ig-input" placeholder={saved.defaultDirectory} value={draft.directory}
          disabled={busy} onChange={e => change({ directory: e.target.value })} spellCheck={false}/>
      </label>
      <button type="button" disabled={busy} onClick={() => void act('choose')}><FolderSearch size={14}/>选择目录</button>
      {draft.directory && <button type="button" disabled={busy} onClick={() => change({ directory: '' })}>恢复默认</button>}
    </div>
    {view && <div className="ig-storage-paths">
      {follow && <span className={view.fallback ? 'ig-storage-warning' : ''}>
        {view.fallback ? '未识别到唯一工作区，正在使用备用目录' : view.source + ' · ' + view.workspace}
      </span>}
      <div><b>图片</b><span>{images ? view.images : '仅保留在本机素材库'}</span></div>
      <div><b>视频</b><span>{videos ? view.videos : '仅保留在本机素材库'}</span></div>
    </div>}
    <span className="dsh-ig-hint">修改位置不会搬动已有文件。切换项目后，请在对应对话中重新打开画布。</span>
    <div className="ig-storage-row">
      <button type="button" className="ig-storage-save" disabled={busy || !dirty || !preview} onClick={() => void act('write')}>保存位置</button>
      <button type="button" disabled={busy || !!dirty} onClick={() => void act('open')}><FolderOpen size={14}/>打开文件夹</button>
      {error ? <span className="dsh-ig-status-error" role="alert">{error}</span> : <span role="status">{message || (dirty && '尚未保存')}</span>}
    </div>
  </div>
}
