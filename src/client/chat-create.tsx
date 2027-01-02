import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDownToLine, ArrowRight, ArrowRightLeft, ChevronDown, Clock3, Clapperboard, Frame, ImagePlus, Layers, PencilLine, Plus, Proportions, RotateCw, Settings2, Video, X } from 'lucide-react'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { STUDIO_ROUTE, studioModelForMode, studioModelOptionsForMode, studioProfileConfigured, VIDEO_RATIOS, VIDEO_STUDIO_ROUTE, thumbUrlFor, type StudioConfigResponse, type VideoStudioState } from '../shared.js'
import { clipDurations, durationRange } from '../video-plan.js'
import { canStage, stageDraft, videoBrief, videoRole, type ChatBindings } from './chat-draft.js'
import { fetchAttachmentBlob } from './image-cache.js'
import { extensionFor } from './gallery-media.js'
import type { LocaleService } from './gallery-view.js'
import { usePluginLanguage } from './plugin-i18n.js'

export const ChatContext = createContext<ChatBindings>({})
export interface Picture { attachment: ImageAttachmentRef; position: number }

/** Minimal settings-scope shape the launcher gate reads; structural by design. */
interface LauncherScope {
  getSnapshot(): { value?: { showChatLauncher?: boolean } | undefined }
  subscribe(listener: () => void): () => void
}

/** Whether the composer launcher button is visible; hidden only when off. */
export function launcherVisible(value: { showChatLauncher?: boolean } | undefined): boolean {
  return value?.showChatLauncher !== false
}

function file(blob: Blob, name: string) {
  return new File([blob], name + '.' + extensionFor(blob.type), { type: blob.type })
}

/** No auto-submit: even a paid retry is only a draft in the native composer. */
export function DraftButton({ zh, text, files, children, done, className, disabled, report, references = [] }: {
  references?: readonly string[]
  zh: boolean; text: string; files?: readonly File[]; children: ReactNode; done?(): void
  className?: string; disabled?: boolean; report?(message: string): void
}) {
  const chat = useContext(ChatContext)
  if (chat.stageMedia) return <button type="button" className={className} disabled={disabled}
    onClick={() => { chat.stageMedia?.(text, references); done?.() }}>{children}</button>
  return canStage(chat, !!files?.length) ? <StageButton {...{ chat, zh, text, files, children, done, className, disabled, report }} /> : null
}

function StageButton({ chat, zh, text, files, children, done, className, disabled, report }: {
  chat: ChatBindings; zh: boolean; text: string; files: readonly File[] | undefined; children: ReactNode
  done: (() => void) | undefined; className: string | undefined; disabled: boolean | undefined; report: ((message: string) => void) | undefined
}) {
  const useInput = chat.useInput!
  const busy = useInput(s => s.phase !== 'plain')
  const occupied = useInput(s => !!s.attachmentIds?.length)
  const hasText = useInput(s => !!s.draft)
  const [msg, setMsg] = useState('')
  const timer = useRef<number>()
  useEffect(() => () => window.clearTimeout(timer.current), [])
  function notify(message: string) {
    if (report) return report(message)
    setMsg(message)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMsg(''), 3800)
  }
  function stage() {
    if (occupied) return notify(zh ? '输入框已有附件，请先处理，避免混用图片' : 'Clear existing attachments first to avoid mixing images.')
    try {
      if (stageDraft(chat, text, files ?? [], hasText)) {
        if (done) done()
        else notify(zh ? '已放入对话，可继续补充要求' : 'Added to the composer. Review before sending.')
        return
      }
    } catch { /* The host may reject a stale session or draft. */ }
    notify(zh ? '未能写入当前对话，请稍后再试' : 'Could not update this draft. Try again.')
  }
  return <>
    <button type="button" className={className} disabled={disabled || busy} onClick={stage}>{children}</button>
    {msg && <span className="ig-chat-note" role="status">{msg}</span>}
  </>
}

export function PictureActions({ zh, current, blob, pictures }: {
  zh: boolean; current: Picture; blob: Blob; pictures?: readonly Picture[] | undefined
}) {
  const chat = useContext(ChatContext)
  const [open, show] = useState(false)
  if (!canStage(chat, true)) return null
  const title = zh ? '继续改图' : 'Edit image'
  return <>
    <DraftButton zh={zh} className="ig-chat-word" references={[current.attachment.attachmentId]} files={[file(blob, 'image-' + current.position)]}
      text={zh ? '请编辑这张图，保留未提及的部分。' : 'Edit this image, preserving everything else. '}>
      <PencilLine size={15}/>{title}
    </DraftButton>
    <button type="button" className="ig-chat-word" onClick={() => show(true)}><Video size={16}/>{zh ? '做成视频' : 'Make video'}</button>
    {open && <CreateDialog zh={zh} current={current} blob={blob} pictures={pictures} close={() => show(false)}/>}
  </>
}

/** A native dialog stays above the host's clipped chat and sidebar scrollers. */
export function ChatLauncher(props: ChatBindings & { locale?: LocaleService; scope?: LauncherScope }) {
  const [open, show] = useState(false)
  const zh = usePluginLanguage(props.locale) === 'zh'
  const [hidden, setHidden] = useState(() => !launcherVisible(props.scope?.getSnapshot().value))
  useEffect(() => {
    const { scope } = props
    const sync = (): void => setHidden(!launcherVisible(scope?.getSnapshot().value))
    sync()
    return scope?.subscribe(sync)
  }, [props.scope])
  if (!canStage(props)) return null
  const label = zh ? '创作图片或视频' : 'Create an image or video'
  return <ChatContext.Provider value={props}>
    {!hidden && <button className="ig-chat-launch" type="button" aria-label={label} title={label} aria-haspopup="dialog"
      onClick={() => show(true)}><ImagePlus size={16}/></button>}
    {open && <CreateDialog key={props.sessionId} zh={zh} close={() => show(false)} />}
  </ChatContext.Provider>
}

export function ChatDialog({ title, close, children }: { title: string; close(): void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog className="ig-chat-dialog" ref={ref} aria-label={title} onCancel={close}
    onClick={e => { if (e.target === ref.current) close() }}>
    <div className="ig-chat-body">{children}</div>
  </dialog>
}

function CreateDialog({ zh, current, blob, pictures, close }: {
  zh: boolean; current?: Picture; blob?: Blob; pictures?: readonly Picture[] | undefined; close(): void
}) {
  const chat = useContext(ChatContext)
  const [video, mode] = useState(!!current)
  const [images, setImages] = useState<StudioConfigResponse>()
  const [videos, setVideos] = useState<VideoStudioState>()
  const [failed, fail] = useState(false)
  const [attempt, retry] = useState(0)
  const [source, choose] = useState('')
  const [seconds, setSeconds] = useState(5)
  const [count, setCount] = useState(1)
  const [ratio, setRatio] = useState('')
  const [tail, setTail] = useState('')
  const [picking, pick] = useState(false)
  const [reversed, reverse] = useState(false)
  const [end, setEnd] = useState<{ key: string; file?: File }>()
  const [prompt, setPrompt] = useState('')
  useEffect(() => {
    const ctrl = new AbortController()
    fail(false)
    void (async () => {
      try {
        const res = await fetch(video ? VIDEO_STUDIO_ROUTE + '?channels' : STUDIO_ROUTE, { credentials: 'same-origin', signal: ctrl.signal })
        if (!res.ok) throw Error()
        const value = await res.json()
        if (ctrl.signal.aborted) return
        if (video && Array.isArray(value?.channels)) setVideos(value)
        else if (!video && Array.isArray(value?.providers)) setImages(value)
        else fail(true)
      } catch { if (!ctrl.signal.aborted) fail(true) }
    })()
    return () => ctrl.abort()
  }, [video, attempt])

  const channels = videos?.channels.filter(v => videoRole(v, current?.attachment)) ?? []
  const channel = channels.find(v => v.id === (source || videos?.defaultSource)) ?? (channels.length === 1 ? channels[0] : undefined)
  const role = channel && videoRole(channel, current?.attachment)
  const ends = role === 'first-last' && channel ? pictures?.filter(p => p.attachment.attachmentId !== current?.attachment.attachmentId
    && videoRole(channel, p.attachment) === 'first-last') ?? [] : []
  const tailPicture = ends.find(p => p.attachment.attachmentId === tail)
  const tailRef = tailPicture?.attachment
  const swap = reversed && !!tailPicture
  const first = swap ? tailPicture : current
  useEffect(() => {
    if (!tailRef) return
    let live = true
    void fetchAttachmentBlob(tailRef).then(data => {
      if (live) setEnd({ key: tail, file: file(data, 'last-frame') })
    }, () => { if (live) setEnd({ key: tail }) })
    return () => { live = false }
  }, [tail, tailRef?.attachmentId, attempt])

  const range = durationRange(channel?.provider, channel?.model)
  const { options: times, custom } = clipDurations(range, seconds)
  const duration = seconds === 0 || times.includes(seconds) ? seconds : range.min
  const aspect = first ? first.attachment.width / first.attachment.height : 1.78
  const ratios = VIDEO_RATIOS.filter(r => r !== '1:1' || channel?.provider !== 'google')
  const size = ratios.find(r => r === ratio) ?? (aspect < .8 ? '9:16' : aspect < 1.25 && ratios.includes('1:1') ? '1:1' : '16:9')
  const profiles = images?.providers.filter(p => studioProfileConfigured(p)).flatMap(p =>
    studioModelOptionsForMode(p, 'generate').map(m => ({
      ...p, model: m.value, modelLabel: m.label, primary: m.value === studioModelForMode(p, 'generate'),
    }))) ?? []
  const profileKey = (v: typeof profiles[number]) => JSON.stringify([v.provider, v.channel, v.model])
  const profile = profiles.find(p => source ? profileKey(p) === source
    : p.primary && p.provider === images?.activeProvider && p.channel === images.activeChannel) ?? (profiles.length === 1 ? profiles[0] : undefined)
  const sourceLabel = profile && [profile.provider, profile.channel, profile.model].filter(Boolean).join(' / ')
  const imageSize = profile?.ratioOptions.find(s => s.value === ratio)?.value || profile?.defaultRatio
  const requested = imageSize && imageSize !== 'auto' ? imageSize + ' ' : ''
  const brief = video && channel ? videoBrief(channel, role, size, duration, !!tailRef, zh)
    : zh ? '使用 ' + sourceLabel + ' 生成 ' + count + ' 张 ' + requested + '图片。'
      : 'Use ' + sourceLabel + ' to create ' + count + ' ' + requested + (count === 1 ? 'image. ' : 'images. ')
  const ready = video ? !!videos : !!images
  const available = video ? channels.length : profiles.length
  const tailFile = end?.key === tail && tailRef ? end.file : undefined
  const files = blob && swap && tailFile
    ? [file(tailFile, 'first-frame'), file(blob, 'last-frame')]
    : blob ? [file(blob, role === 'reference' ? 'reference' : 'first-frame'), ...(tailFile ? [tailFile] : [])] : []
  const firstLabel = zh ? '首帧' : 'First frame'
  const lastLabel = zh ? '尾帧' : 'Last frame'
  const swapLabel = zh ? '交换首尾帧' : 'Swap frames'
  function reset(asVideo: boolean) { if (video === asVideo) return; mode(asVideo); choose(''); setRatio(''); setTail(''); reverse(false); pick(false); fail(false) }
  const title = current ? zh ? '做成视频' : 'Make video' : zh ? '对话创作' : 'Create in chat'
  return <ChatDialog title={title} close={close}>
      <div className="ig-chat-row">
        {current ? <><Clapperboard size={19}/><strong>{title}</strong></> : <div className="ig-chat-switch" data-video={video}>
          <button type="button" aria-pressed={!video} onClick={() => reset(false)}><ImagePlus size={16}/>{zh ? '图片' : 'Image'}</button>
          <button type="button" aria-pressed={video} onClick={() => reset(true)}><Video size={16}/>{zh ? '视频' : 'Video'}</button>
        </div>}
        <button className="ig-chat-end" type="button" aria-label={zh ? '关闭' : 'Close'} onClick={close}><X size={17}/></button>
      </div>
      {current && <div className="ig-chat-frames" style={{ flexDirection: swap ? 'row-reverse' : 'row' }}>
        <div className="ig-chat-frame">
          <img src={thumbUrlFor(current.attachment, 640)} alt=""/>
          <span>{zh ? '图 ' : 'Image '}{current.position}{role && ' · '}{role && (role === 'reference' ? zh ? '参考图' : 'Reference' : swap ? lastLabel : firstLabel)}</span>
        </div>
        {!!ends.length && <>
          {tailRef ? <button type="button" className="ig-chat-swap" aria-label={swapLabel}
            title={swapLabel} onClick={() => { reverse(!swap); pick(false) }}>
            <ArrowRightLeft size={15}/></button> : <ArrowRight size={16}/>}

          <button type="button" className="ig-chat-frame" aria-expanded={picking} onClick={() => pick(!picking)}>
            {tailPicture ? <><img key={tail} src={thumbUrlFor(tailPicture.attachment, 640)} alt=""/><span>{zh ? '图 ' : 'Image '}{tailPicture.position} · {swap ? firstLabel : lastLabel}</span></>
              : <><Plus size={20}/>{zh ? '添加尾帧' : 'Add last frame'}</>}
          </button>
        </>}
      </div>}
      {picking && !!ends.length && <div className="ig-chat-choices" role="group" aria-label={swap ? zh ? '选择首帧' : 'Choose first frame' : zh ? '选择尾帧' : 'Choose last frame'}>
        {ends.map(({ attachment, position }) => <button type="button" key={position} aria-pressed={tail === attachment.attachmentId}
          onClick={() => { setTail(attachment.attachmentId); pick(false) }}>
          <img src={thumbUrlFor(attachment, 192)} alt={zh ? '图 ' + position : 'Image ' + position}/>
          <span aria-hidden="true">{position}</span></button>)}
        {tail && <button type="button" onClick={() => { setTail(''); reverse(false); pick(false) }}>{swap ? zh ? '移除首帧' : 'Remove' : zh ? '移除尾帧' : 'Remove'}</button>}
      </div>}
      {failed || (tailRef && end?.key === tail && !end.file) ? <div role="alert" className="ig-chat-row">
        {zh ? '加载失败，请重试' : 'Unable to load.'}<button type="button" onClick={() => { setEnd(undefined); retry(n => n + 1) }}><RotateCw size={14}/>{zh ? '重试' : 'Retry'}</button>
      </div> : !ready ? <div className="ig-chat-pending" role="status">{zh ? '正在读取可用模型…' : 'Loading models…'}</div> : !available ? <div className="ig-chat-row">
        <span>{current ? zh ? '没有能接收这张图的视频模型，请检查渠道和图片格式' : 'No configured video model accepts this image.'
          : zh ? '请先配置可用的生成模型' : 'Configure a model to start.'}</span>
        {chat.openSettings && <button type="button" onClick={() => { close(); chat.openSettings?.() }}><Settings2 size={15}/>{zh ? '打开设置' : 'Settings'}</button>}
      </div> : <>
        <div className="ig-chat-brief"><textarea rows={3} value={prompt} onChange={e => setPrompt(e.target.value)} aria-label={zh ? '创作描述' : 'Creative brief'}
          placeholder={video ? zh ? '描述主体动作和镜头运动，也可以在对话中补充' : 'Describe the action and camera movement' : zh ? '描述画面，也可以在对话中补充' : 'Describe your image'}/>
        <div className="ig-chat-fields">
          <label><Frame size={15}/><span className="ig-chat-sr">{zh ? '本次模型' : 'Model for this request'}</span>
            <select value={video ? channel?.id ?? '' : profile ? profileKey(profile) : ''}
              onChange={e => { choose(e.target.value); setRatio(''); setTail(''); reverse(false); pick(false) }}>
              <option value="" disabled>{zh ? '选择模型' : 'Choose model'}</option>
              {video ? channels.map(v => <option key={v.id} value={v.id}>{v.label} · {v.model}</option>)
                : profiles.map(p => <option key={profileKey(p)} value={profileKey(p)}>{p.label} · {p.modelLabel}</option>)}
            </select><ChevronDown size={13}/>
          </label>
          <label><Proportions size={15}/><span className="ig-chat-sr">{zh ? '比例' : 'Ratio'}</span>
            <select value={video ? size : imageSize ?? ''} onChange={e => setRatio(e.target.value)} disabled={!video && !profile?.ratioOptions.length}>
              {video ? ratios.map(r => <option key={r}>{r}</option>) : profile?.ratioOptions.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select><ChevronDown size={13}/>
          </label>
          <label>{video ? <Clock3 size={15}/> : <Layers size={15}/>}<span className="ig-chat-sr">{video ? zh ? '时长' : 'Length' : zh ? '张数' : 'Images'}</span>
            <select value={video ? duration : count} onChange={e => (video ? setSeconds : setCount)(Number(e.target.value))}>
              {video && <option value={0}>{zh ? '自动' : 'Auto'}</option>}
              {(video ? times : [1,2,3,4,5,6,7,8,9,10]).map(n => <option key={n} value={n}>{n}{video ? 's' : zh ? ' 张' : ''}</option>)}
              {video && custom.length > 0 && <optgroup label={zh ? '自定义秒数（渠道未声明范围）' : 'Custom seconds (limits unknown)'}>
                {custom.map(n => <option key={n} value={n}>{n}s</option>)}
              </optgroup>}
            </select><ChevronDown size={13}/>
          </label>
        </div></div>
        <div className="ig-chat-row"><small>{zh ? '发送前可在对话中修改' : 'Review in chat before sending'}</small>
          <DraftButton className="ig-chat-primary ig-chat-end" zh={zh} files={files} done={close} text={brief + prompt.trim()}
            references={[first, swap ? current : tailPicture].flatMap(p => p ? [p.attachment.attachmentId] : [])}
            disabled={(video ? !channel : !profile) || (!!tailRef && !tailFile)}>
            <ArrowDownToLine size={15}/>{zh ? '放入对话' : 'Add to chat'}
          </DraftButton>
        </div>
      </>}
  </ChatDialog>
}
