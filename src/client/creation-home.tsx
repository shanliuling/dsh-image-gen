import { stageCreation, type HomeDraft, type CanvasRequest } from './creation-draft.js'
import { motion, AnimatePresence, Pill, Overlay } from './studio-motion.js'
import { useState, useRef, useEffect, useLayoutEffect, useContext, createContext } from 'react'
import {
  Plus,
  Library,
  ArrowUpRight,
  ArrowUp,
  Image,
  Video,
  ShoppingBag,
  MessagesSquare,
  X,
  Shirt,
  MessageCircle,
  Sparkles,
} from 'lucide-react'
import { IMPORT_ROUTE, VIDEO_STUDIO_ROUTE, type VideoStudioState } from '../shared.js'
import { activeVideoChannel, videoParameters } from './canvas/canvas-composer.js'
import { ImageChoice } from './image-choice.js'
import { fetchAttachmentBlob } from './image-cache.js'
import { jacketSvg } from './creation-sample.js'
import type { GalleryItem } from './gallery-store.js'
import type { GalleryViewTabProps } from './gallery-view.js'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type { Dispatch, SetStateAction } from 'react'

const modes = {
  ai: ['AI 助手', MessagesSquare],
  image: ['生成图片', Image],
  video: ['生成视频', Video],
  product: ['商品营销', ShoppingBag],
} as const
export type CanvasHandoff = CanvasRequest & { owner: string | undefined; taken?: boolean; complete: () => void }
export interface SessionHandoff {
  session: string
  current: () => boolean
  deliver: NonNullable<GalleryViewTabProps['onUseCharacterRecipeToSession']>
  files: File[]
  prompt: string
  done: () => void
  taken?: boolean
}
export interface HomeBridge {
  draft: HomeDraft
  setDraft: Dispatch<SetStateAction<HomeDraft>>
  items: GalleryItem[]
  session: string | undefined
  title: string
  workspace: string | undefined
  disabled: boolean
  createDraft: (job: CanvasRequest) => void
  toChat: (files: File[], prompt: string) => Promise<void>
}
export const StudioDraft = createContext<SessionHandoff | null>(null)
export const CanvasDraftContext = createContext<CanvasHandoff | null>(null)

export function useCanvasDraft(ready: boolean, place: (job: CanvasRequest) => void) {
  const job = useContext(CanvasDraftContext)
  useEffect(() => {
    if (!ready || !job || job.taken) return
    job.taken = true
    place(job)
    job.complete()
  }, [ready, job])
}

export function Transfer({
  inputActions,
  value,
  phase,
}: {
  inputActions: GalleryViewTabProps['inputActions']
  value: string
  phase: string
}) {
  const job = useContext(StudioDraft)
  const [error, setError] = useState('')

  function accept() {
    if (!job || job.taken || !job.current() || phase !== 'plain') return
    job.taken = true
    const merged = value === job.prompt ? value : [value, job.prompt].filter(Boolean).join('\n\n')
    job
      .deliver(job.session, job.files, merged, inputActions)
      .then(() => job.done())
      .catch(() => {
        job.taken = false
        setError('暂时无法添加参考图，需求仍保存在灵感中。')
      })
  }
  useEffect(() => {
    if (job && !value && !error) accept()
  }, [job, value, phase])
  if (!job || (!value && !error && phase === 'plain')) return null
  return (
    <div className="ig-home-conflict">
      {error || (phase !== 'plain' ? '正在等待会话输入框就绪。' : '当前会话已有草稿。要把创作需求追加在后面吗？')}
      <div>
        <button
          onClick={() => {
            job.done()
          }}
        >
          保留原稿
        </button>
        <button disabled={phase !== 'plain'} onClick={accept}>
          {error ? '重试' : '追加到草稿'}
        </button>
      </div>
    </div>
  )
}
const sample = '保留酒红领口，背景换成巴黎街道'
const source = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(jacketSvg)
function load(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new window.Image()
    el.onload = () => resolve(el)
    el.onerror = reject
    el.src = url
  })
}
function toFile(c: HTMLCanvasElement, name: string) {
  return new Promise<File>((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(new File([b], name, { type: 'image/png' })) : reject()), 'image/png'),
  )
}
async function sampleFile() {
  const c = document.createElement('canvas')
  c.width = 600
  c.height = 620
  c.getContext('2d')!.drawImage(await load(source), 0, 0, 600, 620)
  return toFile(c, '米白夹克.png')
}
function Chip({ file, remove, style }: { file: File; remove: () => void; style?: string }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const u = URL.createObjectURL(file)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [file])
  return (
    <motion.div
      initial={{ scale: 0.58, opacity: 0, y: 5 }}
      animate={{ scale: 1, opacity: 1, y: 0 }}
      exit={{ scale: 0.66, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 390, damping: 23, delay: style ? 0.16 : 0 }}
      className="ig-home-thumb"
      title={style || file.name}
    >
      {url && <img src={url} />}
      {style && <small>风格</small>}
      <button onClick={remove} title={style ? '移除风格参考' : '移除图片'}>
        <X size={11} />
      </button>
    </motion.div>
  )
}
async function upload(files: File[]): Promise<ImageAttachmentRef[]> {
  if (!files.length) return []
  const form = new FormData()
  for (const f of files) form.append('images', f, f.name)
  const r = await fetch(IMPORT_ROUTE, { method: 'POST', body: form, credentials: 'same-origin' })
  if (!r.ok) throw Error('上传失败')
  const data = (await r.json()) as { images?: { attachment: ImageAttachmentRef }[] }
  if (data.images?.length !== files.length) throw Error('图片格式不兼容，请换一张图片')
  return data.images.map((item) => item.attachment)
}
async function previewImage(d: HomeDraft) {
  const [a = 1, b = 1] = d.ir.split(':').map(Number)
  const c = document.createElement('canvas')
  c.width = Math.round((1050 * a) / Math.max(a, b))
  c.height = Math.round((1050 * b) / Math.max(a, b))
  const g = c.getContext('2d')!,
    w = c.width,
    h = c.height
  const paint = async (file: File, cover: boolean) => {
    const url = URL.createObjectURL(file)
    try {
      const i = await load(url),
        k = cover ? Math.max(w / i.width, h / i.height) * 1.08 : Math.min((0.82 * w) / i.width, (0.72 * h) / i.height)
      g.save()
      if (cover && d.files.length) {
        g.filter = d.files[0]?.name === '米白夹克.png' ? 'blur(1px)' : 'blur(10px)'
        g.globalAlpha = 0.86
      }
      if (!cover) {
        g.shadowColor = '#131c3c52'
        g.shadowBlur = 24
        g.shadowOffsetY = 15
      }
      g.drawImage(
        i,
        (w - i.width * k) / 2,
        (h - i.height * k) / 2 + (!cover && d.style && file.name === '米白夹克.png' ? h * 0.09 : 0),
        i.width * k,
        i.height * k,
      )
      g.restore()
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  g.fillStyle = '#e2e4dc'
  g.fillRect(0, 0, w, h)
  if (d.style) await paint(d.style.file, true)
  else if (d.files[0]?.name === '米白夹克.png') {
    const grad = g.createLinearGradient(0, 0, w * 0.45, h)
    grad.addColorStop(0, '#eae4d8')
    grad.addColorStop(1, '#a9b8bd')
    g.fillStyle = grad
    g.fillRect(0, 0, w, h)
    g.fillStyle = '#592a36'
    g.textAlign = 'center'
    g.font = 'italic ' + Math.floor(w * 0.073) + 'px Georgia'
    g.fillText('Paris, au printemps', w / 2, h * 0.13)
    g.font = '500 ' + Math.floor(w * 0.02) + 'px sans-serif'
    g.fillText('R I V E     /     S P R I N G     C O L L E C T I O N', w / 2, h * 0.913)
  }
  if (d.files.length) await paint(d.files[0]!, false)
  else if (!d.style) {
    g.textAlign = 'center'
    g.fillStyle = '#293949'
    g.font = '600 ' + Math.floor(w / 22) + 'px "Microsoft YaHei"'
    const lines =
      Array.from(d.text.trim())
        .slice(0, 56)
        .join('')
        .match(/.{1,14}/gu) || []
    lines.forEach((str: string, i: number) =>
      g.fillText(str, w / 2, h * 0.5 + (i - (lines.length - 1) / 2) * w * 0.068),
    )
  }
  g.fillStyle = '#162538c0'
  g.fillRect(16, h - 47, 110, 31)
  g.fillStyle = 'white'
  g.font = '16px sans-serif'
  g.textAlign = 'center'
  g.fillText('本地预览', 71, h - 25)
  return toFile(c, '构图预览.png')
}
export function Creation({
  home,
  intent,
  paris,
  pending,
}: {
  home: HomeBridge
  intent: { mode: string; key: string; hint: string; brief: string } | undefined
  paris?: () => void
  pending: boolean
}) {
  const { draft: d, setDraft, items, session, title } = home
  const [panel, setPanel] = useState(''),
    [q, setQ] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  // Only the operation that started in this draft and session owns its UI state.
  const operation = useRef(0)
  const [proof, setProof] = useState('')
  const begin = () => {
    const ticket = ++operation.current
    setBusy(true)
    setError('')
    return () => ticket === operation.current
  }
  useLayoutEffect(() => {
    setBusy(false)
    setError('')
    setProof('')
    return () => { operation.current++ }
  }, [home.workspace, session, d.identity])
  // The opener loses focus while disabled during async preview rendering.
  const libraryFocus = useRef<HTMLElement | null>(null)
  const proofButton = useRef<HTMLButtonElement>(null)
  useEffect(
    () => () => {
      if (proof) URL.revokeObjectURL(proof)
    },
    [proof],
  )
  const picker = useRef<HTMLInputElement>(null),
    box = useRef<HTMLTextAreaElement>(null)
  const update = (patch: Partial<HomeDraft>) => {
    setError('')
    setDraft(old => ({ ...old, fileLimit: false, ...patch }))
  }
  const ai = d.mode === 'ai' || d.mode === 'product',
    video = d.mode === 'video',
    shop = d.mode === 'product'
  const [videoConfig, setVideoConfig] = useState<VideoStudioState>()
  useEffect(() => {
    if (!video) return
    let active = true
    void fetch(VIDEO_STUDIO_ROUTE + '?channels=1', { credentials: 'same-origin' })
      .then(res => res.ok ? res.json() : undefined)
      .then(config => { if (active) setVideoConfig(config) })
      .catch(() => { if (active) setVideoConfig(undefined) })
    return () => { active = false }
  }, [video])
  const channel = activeVideoChannel(videoConfig?.channels, videoConfig?.defaultSource, {})
  const timing = videoParameters(channel, { size: d.vr, seconds: d.seconds ? String(d.seconds) : '' })
  const add = (files: File[]) => {
    if (
      files.some(
        (f) => !['image/webp', 'image/png', 'image/jpeg', 'image/gif'].includes(f.type) || f.size > 20 * 1024 * 1024,
      )
    )
      return setError('请选择小于 20 MB 的 PNG、JPG、WebP 或 GIF 图片。')
    setError('')
    setDraft(old => {
      if (old.identity !== d.identity) return old
      if (old.files.length + files.length > 4) return { ...old, fileLimit: true }
      return { ...old, files: [...old.files, ...files], fileLimit: false }
    })
    libraryFocus.current = box.current
    setPanel('')
    box.current?.focus()
  }
  const pick = async (item: GalleryItem) => {
    const current = begin()
    try {
      const b = await fetchAttachmentBlob(item.attachment)
      if (!current()) return
      add([new File([b], item.attachment.name || '素材库图片.png', { type: b.type })])
    } catch {
      if (current()) setError('无法读取这张图片，请重新选择。')
    } finally {
      if (current()) setBusy(false)
    }
  }
  const viewProof = async () => {
    if (!d.text.trim() && !d.style && !d.files.length) return setError('先写下想法，或添加一张参考图。')
    const current = begin()
    try {
      const file = await previewImage({ ...d, ir: video ? d.vr : d.ir })
      if (current()) setProof(URL.createObjectURL(file))
    } catch {
      if (current()) setError('图片暂时无法预览，请更换素材。')
    } finally {
      if (current()) setBusy(false)
    }
  }

  const run = async () => {
    if (busy) return
    const current = begin()
    setPanel('')
    try {
      await stageCreation(video ? { ...d, seconds: Number(timing.seconds) } : d, intent, {
        ...home, createDraft: job => { if (current()) home.createDraft(job) },
      }, upload)
    } catch (e) {
      if (current()) setError(e instanceof Error ? e.message : '未能交接，原稿已保留。')
    } finally {
      if (current()) setBusy(false)
    }
  }
  const list = items.filter((x) =>
    (x.prompt + ' ' + x.model + ' ' + (x.attachment.name || '')).toLowerCase().includes(q.toLowerCase()),
  )
  return (
    <>
      <AnimatePresence>
        {proof && (
          <Overlay returnFocus={proofButton} label="本地排版预览" key="proof" close={() => setProof('')}>
            <div className="ig-idea-proof" onClick={(e) => e.stopPropagation()}>
              <button className="ig-home-x" aria-label="关闭预览" onClick={() => setProof('')}>
                <X size={18} />
              </button>
              <img src={proof} alt="本地构图示意" />
              <div>
                <h3>
                  {video ? '首帧与镜头' : '构图预览'} · {video ? d.vr + ' / ' + (timing.seconds ? timing.seconds + ' 秒' : '自动') : d.ir}
                </h3>
                <p>{d.text || intent?.brief || '使用所选图片'}</p>
                {d.style && <p>风格参考 · {d.style.title}</p>}
                <small>本地排版示意，未调用模型。创建草稿后，在当前工作区的画布上确认模型和参数，再点击生成。</small>
                <button
                  className="ig-home-remix"
                  onClick={() => {
                    setProof('')
                    void run()
                  }}
                >
                  创建{video ? '视频' : '图片'}草稿 <ArrowUpRight size={16} />
                </button>
                <button className="ig-idea-back" onClick={() => setProof('')}>
                  返回修改
                </button>
              </div>
            </div>
          </Overlay>
        )}
      </AnimatePresence>

      <div
        className="ig-home-editor nokey"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          add(Array.from(e.dataTransfer.files))
        }}
        onPaste={(e) => {
          if (e.clipboardData.files.length) {
            e.preventDefault()
            e.stopPropagation()
            add(Array.from(e.clipboardData.files))
          }
        }}
      >
        <input
          ref={picker}
          hidden
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={(e) => {
            add(Array.from(e.target.files || []))
            e.target.value = ''
          }}
        />
        <div className="ig-home-row">
          <div className="ig-home-files">
            <AnimatePresence initial={false}>
              {d.files.map((f: File, index: number) => (
                <Chip
                  key={f.name + ':' + f.lastModified + ':' + index}
                  file={f}
                  remove={() => {
                    setError('')
                    setDraft(old => ({ ...old, fileLimit: false, files: old.files.filter((_, i) => i !== index) }))
                  }}
                />
              ))}
              {d.style && (
                <Chip
                  key={'style:' + d.style.title}
                  file={d.style.file}
                  style={d.style.title}
                  remove={() => update({ style: null })}
                />
              )}
            </AnimatePresence>
            <button className="ig-home-drop" onClick={() => picker.current?.click()} title="上传图片">
              <Plus size={21} />
            </button>
          </div>
          <textarea
            rows={2}
            aria-label="创作需求"
            ref={box}
            placeholder={
              intent?.hint ||
              (shop
                ? '选择商品图，再告诉我你要做什么…'
                : video
                  ? '描述画面、动作和镜头，或拖入首帧图…'
                  : ai
                    ? '说说你的想法，或从素材库选一张图开始…'
                    : '描述要生成的画面，或添加参考图…')
            }
            value={d.text}
            onChange={(e) => update({ text: e.target.value })}
            onKeyDown={(e) => {
              e.stopPropagation()
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.repeat && !e.nativeEvent.isComposing) void run()
            }}
          />
          <div className="ig-home-pick">
            <button
              onClick={() => {
                libraryFocus.current = null
                setPanel('library')
                setQ('')
              }}
            >
              <Library size={15} />
              从素材库选图
            </button>
            {!d.files.length && !d.text && (
              <button
                className="ig-home-example"
                onClick={async () => {
                  const f = await sampleFile()
                  update({ text: sample, files: [f], mode: d.mode === 'ai' && !intent ? 'image' : d.mode })
                }}
              >
                <Shirt size={14} />
                试试夹克示例
              </button>
            )}
          </div>
        </div>
        <AnimatePresence initial={false}>
          {shop && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="ig-home-extra"
            >
              <input placeholder="用途（选填）" value={d.use} onChange={(e) => update({ use: e.target.value })} />
              <input placeholder="卖点（选填）" value={d.point} onChange={(e) => update({ point: e.target.value })} />
            </motion.div>
          )}
        </AnimatePresence>
        {(error || d.fileLimit || (shop && !d.files.length) || (video && d.files.length > 1)) && (
          <div className="ig-home-error">
            {error || (d.fileLimit ? '最多添加四张图片，原图已保留。' : shop ? '请先添加一张商品图。' : '请保留一张首帧图，多余的图片不会自动删除。')}
          </div>
        )}
        {d.files[0]?.name === '米白夹克.png' && (
          <div className="ig-idea-guide">
            {!d.style && paris ? (
              <>
                <span>试着给夹克换个背景</span>
                <button onClick={paris} disabled={pending}>
                  <Sparkles size={14} />
                  {pending ? '正在添加…' : '搭配巴黎街景'} <ArrowUpRight size={14} />
                </button>
              </>
            ) : (
              <>
                <span>已选原图和风格参考</span>
                <span>
                  {ai
                    ? '带到对话后，由你确认发送。'
                    : video
                      ? '预览首帧，或在画布上调整镜头。'
                      : '先预览构图，满意后再带到画布。'}
                </span>
              </>
            )}
          </div>
        )}

        <div className="ig-home-foot">
          <div className="ig-home-modes">
            {Object.entries(modes).map(([k, [label, Icon]]) => (
              <button
                key={k}
                aria-pressed={d.mode === k}
                onClick={() =>
                  update({
                    mode: k as HomeDraft['mode'],
                    ...(k !== 'ai' && intent && intent.mode !== k ? { scene: '' } : {}),
                  })
                }
              >
                {d.mode === k && <Pill id="mode" />}
                <Icon size={15} />
                {label}
              </button>
            ))}
          </div>
          <motion.div
            key={d.mode}
            initial={{ opacity: 0, x: -7 }}
            animate={{ opacity: 1, x: 0 }}
            className="ig-home-right"
          >
            {ai ? (
              <span title={title}>
                <MessageCircle size={13} />
                {session ? '当前对话' : '未选择会话'}
              </span>
            ) : (
              <>
                <select
                  aria-label="画面比例"
                  value={video ? d.vr : d.ir}
                  onChange={(e) => update({ [video ? 'vr' : 'ir']: e.target.value })}
                >
                  {(video ? ['16:9', '9:16', '1:1'] : ['3:4', '1:1', '4:3', '9:16', '16:9']).map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
                {video && (
                  <select aria-label="时长" value={timing.seconds} onChange={(e) => update({ seconds: +e.target.value })}>
                    <option value="">自动</option>
                    {timing.durations.map(n => <option key={n} value={n}>{n} 秒</option>)}
                    {timing.custom.length > 0 && <optgroup label="自定义秒数（渠道未声明范围）">
                      {timing.custom.map(n => <option key={n} value={n}>{n} 秒</option>)}
                    </optgroup>}
                  </select>
                )}
              </>
            )}
            {!ai && (
              <button ref={proofButton} className="ig-idea-preview" disabled={busy} onClick={() => void viewProof()}>
                {video ? '预览分镜' : '预览构图'}
              </button>
            )}
            <motion.button
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.95 }}
              disabled={busy}
              className="ig-home-primary"
              onClick={run}
            >
              {busy ? '正在准备…' : ai ? '带到对话' : video ? '创建视频草稿' : '创建图片草稿'}
              {ai ? <ArrowUpRight size={16} /> : <ArrowUp size={16} />}
            </motion.button>
          </motion.div>
        </div>
      </div>
      <AnimatePresence>
        {panel === 'library' && (
          <Overlay returnFocus={libraryFocus} label="从素材库选图" key="library" close={() => setPanel('')}>
            <section
              className="ig-home-library"
              onClick={(e) => e.stopPropagation()}
            >
              <header>
                <b>从素材库选图</b>
                <span>{list.length} 张</span>
                <input placeholder="搜索提示词、模型、文件名" value={q} onChange={(e) => setQ(e.target.value)} />
                <button aria-label="关闭素材库" onClick={() => setPanel('')}>
                  <X size={18} />
                </button>
              </header>
              {error && <div className="ig-home-error">{error}</div>}
              <div>
                {list.map((item: GalleryItem) => (
                  <ImageChoice key={item.id + item.attachment.attachmentId} attachment={item.attachment} width={320}
                    zh disabled={busy} title={item.prompt || item.model || '素材图片'}
                    choose={() => pick(item)} upload={() => picker.current?.click()} />
                ))}
              </div>
              {!list.length && <p>没有匹配的素材</p>}
            </section>
          </Overlay>
        )}
      </AnimatePresence>
    </>
  )
}
