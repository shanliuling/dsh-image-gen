import { useEffect, useRef, useState } from 'react'
import { AlertCircle, Clapperboard, Copy, Download, Film, LoaderCircle, Play, RefreshCw, Sparkles } from 'lucide-react'
import { VIDEO_RATIOS, videoUrl, type VideoAsset, type VideoStudioTask } from '../shared.js'
import { running, useStudioVideos, videoRequest } from './video-studio-state.js'
import { VIDEO_STUDIO_STYLE } from './video-studio-style.js'

interface Clip {
  id: string
  prompt: string
  createdAt: number
  task?: VideoStudioTask
  asset?: VideoAsset
}

function Elapsed({ task }: { task: VideoStudioTask }) {
  const [now, setNow] = useState(Date.now)
  const start = useRef(now - task.elapsed_seconds * 1000)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const seconds = Math.max(0, Math.floor((now - start.current) / 1000))
  return <span>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
}

export function VideoStudio({ lang, initialPrompt = '', workspaceId }: {
  lang: 'zh' | 'en'; initialPrompt?: string; workspaceId?: string | undefined
}) {
  const zh = lang === 'zh'
  const { items, tasks, channels, defaultSource, error, reload } = useStudioVideos(zh)
  const [selected, select] = useState('')
  const [channel, setChannel] = useState('')
  const [prompt, setPrompt] = useState(initialPrompt)
  const [size, setSize] = useState('9:16')
  const [seconds, setSeconds] = useState('8')
  const [submitting, setSubmitting] = useState(false)
  const [failure, setFailure] = useState('')
  const [broken, setBroken] = useState('')
  const lock = useRef(false)
  const editor = useRef<HTMLTextAreaElement>(null)
  const preferred = channel || defaultSource
  const current = preferred ? channels?.find(c => c.id === preferred) : channels?.find(c => c.configured) ?? channels?.[0]
  const duplicate = tasks.some(t => running(t) && t.prompt === prompt.trim() && (t.provider ?? 'openai-compat') === current?.provider
    && t.channel === current.channel && t.size === size && (t.seconds ?? '') === seconds)
  const ready = current?.configured && prompt.trim() && /^([1-9]\d?)?$/.test(seconds) && !submitting && !duplicate && !error
  const clips: Clip[] = items.map(asset => ({ ...asset, asset }))
  for (const task of tasks) {
    if (!task.asset) clips.push({ ...task, task, id: task.task_id })
  }
  clips.sort((a, b) => b.createdAt - a.createdAt)
  const clip = clips.find(c => c.id === selected) ?? clips[0]
  const asset = clip?.asset
  const task = clip?.task
  const states = zh
    ? { submitting: '正在提交', processing: '视频生成中', downloading: '正在保存', failed: '生成失败', timeout: '生成超时', completed: '已完成' }
    : { submitting: 'Submitting', processing: 'Generating', downloading: 'Saving', failed: 'Failed', timeout: 'Timed out', completed: 'Completed' }
  const example = zh ? '一只戴着红色领结的橘猫，在洒满阳光的木地板上跳舞，镜头缓缓推近。'
    : 'A ginger kitten wearing a red bow tie dances on a sunlit wooden floor. The camera slowly moves closer.'

  function usePrompt(text: string) {
    setPrompt(text)
    editor.current?.focus()
  }

  async function submit() {
    if (!current || !ready || lock.current) return
    lock.current = true
    setSubmitting(true)
    setFailure('')
    try {
      const created = await videoRequest<VideoStudioTask>('', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ provider: current.provider, channel: current.channel, requestId: crypto.randomUUID(), prompt, size, workspaceId, ...(seconds ? { seconds } : {}) }),
      })
      select(created.task_id)
    } catch (cause) {
      setFailure((cause as Error).message + (zh ? '。请先检查左侧任务，避免重复提交。' : '. Check recent tasks before resubmitting.'))
    } finally {
      reload()
      setSubmitting(false)
      lock.current = false
    }
  }

  return <section className="dsh-ig-workbench ig-vs">
    <style>{VIDEO_STUDIO_STYLE}</style>
    <div className="ig-vs-grid">
      <aside className="ig-vs-history">
        <header>{zh ? '最近' : 'Recent'}<button type="button" aria-label={zh ? '刷新' : 'Refresh'} onClick={reload}><RefreshCw size={14} /></button></header>
        <div className="ig-vs-list">
          {!clips.length && <span className="ig-vs-none">{zh ? '暂无记录' : 'No clips'}</span>}
          {clips.map(({ id, asset, task, prompt }, index) =>
            <button type="button" key={id} title={prompt} aria-label={prompt} aria-pressed={id === clip?.id} onClick={() => select(id)}>
              {asset ? <>
                <video muted playsInline preload={index < 12 ? 'metadata' : 'none'} src={videoUrl(id) + '#t=0.1'} />
                <span><Play size={10} fill="currentColor" />{asset.seconds}s</span>
              </> : task && <>
                {running(task) ? <LoaderCircle className="ig-vs-spin" size={18} /> : <AlertCircle size={18} />}
                {states[task.status]}
              </>}
            </button>)}
        </div>
      </aside>
      <div className="ig-vs-preview">
        <header>
          <b><Film size={16} />{zh ? '视频预览' : 'Preview'}</b>
          {clip && <button type="button" onClick={() => usePrompt(clip.prompt)}><Copy size={14} />{zh ? '复用提示词' : 'Use prompt'}</button>}
          {asset && <a href={videoUrl(asset.id) + '&download=1'} download={'video-' + asset.id + '.mp4'}><Download size={15} />{zh ? '下载' : 'Download'}</a>}
        </header>
        <div className="ig-vs-stage">
          {asset ? <video key={asset.id} src={videoUrl(asset.id)} controls playsInline preload="metadata" aria-label={asset.prompt} onError={() => setBroken(asset.id)} />
            : task ? <div className="ig-vs-message" role="status">
              {running(task) ? <LoaderCircle className="ig-vs-spin" size={34} /> : <AlertCircle size={34} />}
              <strong>{states[task.status]} {task.progress !== undefined && task.progress + '%'} · {running(task) ? <Elapsed key={task.task_id} task={task} /> : task.elapsed_seconds + 's'}</strong>
              <span>{task.error ?? (task.status === 'downloading'
                ? (zh ? '正在保存到素材库' : 'Saving to your library') + (task.downloadedBytes ? ' · ' + (task.downloadedBytes / 1048576).toFixed(2) + ' MB' : '')
                : (zh ? '可以离开此页面，DSH 会继续生成。' : 'DSH will keep working if you leave this page.'))}</span>
              <small>{task.model} · {task.size}{task.seconds ? ' · ' + task.seconds + 's' : ''}</small>
            </div> : <div className="ig-vs-message">
              <div className="ig-vs-frame"><Play fill="currentColor" size={26} /></div>
              <strong>{zh ? '从一段描述开始' : 'Start with a scene'}</strong>
              <span>{zh ? '写下画面里的动作和镜头变化，生成后在这里播放。' : 'Describe the action and camera movement. Play the result here.'}</span>
              <button type="button" onClick={() => usePrompt(example)}><Sparkles size={14} />{zh ? '试试「小猫跳舞」' : 'Try “Dancing kitten”'}</button>
            </div>}
        </div>
        {clip && <div className="ig-vs-info">
          {asset && <span>{asset.model} · {asset.width} × {asset.height} · {asset.seconds}s · {(asset.bytes / 1048576).toFixed(1)} MB</span>}
          {asset && broken === asset.id && <div role="alert">{zh ? '视频加载失败，请检查源文件是否已移动、删除或修改。' : 'Check whether the video was moved, deleted or changed.'}</div>}
          <div>{clip.prompt}</div>
          {(asset ?? task)?.warnings.map((warning, i) => <div key={i} role="note">{zh ? warning.replace(/^Requested (.+), received (.+)\.$/, '请求 $1，实际生成 $2。') : warning}</div>)}
        </div>}
      </div>
      <form onSubmit={event => { event.preventDefault(); void submit() }}>
        <header><b><Clapperboard size={16} />{zh ? '文生视频' : 'Text to video'}</b></header>
        <div className="ig-vs-settings">
          <label>{zh ? '生成渠道' : 'Channel'}
            <select disabled={!channels?.length} value={current?.id ?? ''} onChange={event => setChannel(event.target.value)}>
              {!current && <option value="">{channels?.length ? (zh ? '请选择生成渠道' : 'Choose a channel') : channels ? (zh ? '未配置渠道' : 'No channels') : (zh ? '加载中…' : 'Loading…')}</option>}
              {channels?.map(c => <option value={c.id} key={c.id}>{c.label} · {c.model}</option>)}
            </select>
          </label>
          {channels && !current?.configured && <div role="note">{zh ? '请在插件设置中为一个渠道或厂商填写视频模型、地址和 API Key。' : 'Set a video model, address and API key for a channel or provider in the plugin settings.'}</div>}
          <label>{zh ? '提示词' : 'Prompt'}
            <textarea ref={editor} rows={6} maxLength={8000} value={prompt} onChange={e => setPrompt(e.target.value)}
              placeholder={zh ? '描述主体、动作、环境和镜头运动…' : 'Subject, action, setting and camera movement…'}
              onKeyDown={e => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  void submit()
                }
              }} />
          </label>
          <div className="ig-vs-count"><button type="button" onClick={() => usePrompt(example)}>{zh ? '填入示例' : 'Use example'}</button>{prompt.length} / 8000</div>
          <fieldset>
            <legend>{zh ? '画面比例' : 'Aspect ratio'}</legend>
            <div>{VIDEO_RATIOS.map(ratio => <button type="button" key={ratio} aria-pressed={size === ratio} onClick={() => setSize(ratio)}>
              <i style={{ aspectRatio: ratio.replace(':', '/'), width: ratio === '9:16' ? 9 : 15 }} />{ratio}
            </button>)}</div>
          </fieldset>
          <label>{zh ? '期望时长（秒）' : 'Requested duration (s)'}
            <input type="number" min={1} max={99} value={seconds} placeholder={zh ? '跟随模型' : 'Model default'} onChange={e => setSeconds(e.target.value)} />
          </label>
          <small>{zh ? '实际时长和比例由模型决定，如有差异会在视频下方提示。' : 'Actual duration and ratio depend on the model. Differences appear under the video.'}</small>
          {(error || failure) && <div role="alert">{error || failure}</div>}
        </div>
        <footer>
          <small>{zh ? '通常需要 1–4 分钟，按渠道计费' : 'Usually 1–4 min. Provider charges may apply.'}</small>
          <button disabled={!ready} type="submit"><Sparkles size={17} />{duplicate ? (zh ? '此视频正在生成' : 'Already generating') : submitting ? (zh ? '提交中…' : 'Submitting…') : (zh ? '生成视频' : 'Generate video')}</button>
        </footer>
      </form>
    </div>
  </section>
}
