import { useState, useRef, useEffect, type DragEvent, type ClipboardEvent } from 'react'
import { ArrowLeft, Columns2, ImagePlus, SlidersHorizontal, X } from 'lucide-react'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { STUDIO_MAX_REFERENCES, thumbUrlFor } from '../../shared.js'
import { studioProfileLabel } from '../studio-helpers.js'
import { WatermarkControl } from '../watermark-control.js'
import { readGalleryImageDrop } from '../tl/gallery-image-transfer.js'
import { CanvasDialog, PickImage, type MediaPicker } from './canvas-dialog.js'
import { compareOutput, type ModelChoice, type imageOutput } from './canvas-output.js'
import type { ImageGenerationOptions, ImageDraft } from './canvas-composer.js'
import type { CanvasImageSettings } from './canvas-types.js'

export function useReferenceInput(picker: MediaPicker, key: string, current: ImageAttachmentRef[], total: number,
  update: (images: ImageAttachmentRef[]) => void) {
  const zh = picker.lang === 'zh'
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const generation = useRef(0)
  useEffect(() => {
    setBusy(false)
    setError('')
    return () => { generation.current++ }
  }, [key])
  async function add(sources: (File | ImageAttachmentRef)[]) {
    if (busy || !sources.length) return
    setError('')
    if (total + sources.length > STUDIO_MAX_REFERENCES) {
      setError(zh ? '最多添加 5 张参考图（含连线）' : 'Use up to five references including connected nodes')
      return
    }
    const token = ++generation.current
    setBusy(true)
    try {
      const refs = await Promise.all(sources.map(async source => {
        if (!(source instanceof File)) {
          if (source.mediaType === 'image/gif') throw new Error(zh ? '参考图不支持 GIF' : 'GIF references are unsupported')
          return source
        }
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(source.type)) throw new Error(zh ? '请使用 PNG、JPEG 或 WebP 图片' : 'Use PNG, JPEG or WebP')
        return picker.resolveImage(source)
      }))
      if (generation.current === token) update([...current, ...refs])
    } catch (e) {
      if (generation.current === token) setError(e instanceof Error ? e.message : String(e))
    } finally {
      if (generation.current === token) setBusy(false)
    }
  }
  return {
    error, busy, add, clearError: () => setError(''),
    onDrop(e: DragEvent) {
      e.preventDefault()
      e.stopPropagation()
      const image = readGalleryImageDrop(e.dataTransfer)
      void add(image ? [image.attachment] : [...e.dataTransfer.files])
    },
    onPaste(e: ClipboardEvent) {
      const images = [...e.clipboardData.files].filter(file => file.type.startsWith('image/'))
      if (images.length) { e.preventDefault(); e.stopPropagation(); void add(images) }
    },
  }
}

type Props = {
  picker: MediaPicker
  choices: ModelChoice[]
  active: ModelChoice | undefined
  base: ImageGenerationOptions | undefined
  output: ReturnType<typeof imageOutput>
  refs: number
  seed: number | undefined
  locked: boolean
  promptReady: boolean
  add(images: ImageAttachmentRef[]): Promise<void>
  update(patch: ImageDraft): void
  compare(options: ImageGenerationOptions[]): void
}

export function ImageTools({ picker, choices, active, base, output, refs, seed, locked, promptReady, update, compare, add }: Props) {
  const { lang } = picker
  const zh = lang === 'zh'
  const [panel, setPanel] = useState<'images' | 'settings' | 'compare'>()
  const [selection, choose] = useState<string[]>([])
  const [search, filter] = useState('')
  const close = () => setPanel(undefined)
  const settings = base?.imageSettings ?? {}
  const gif = settings.gif
  const patch = (value: CanvasImageSettings) => update({ imageSettings: { ...settings, ...value } })
  const rows = panel === 'compare' && base ? choices.map(choice => {
    const name = studioProfileLabel(choice.profile, lang) + ' · ' + choice.label
    return { id: JSON.stringify([choice.target, choice.model]), name, target: compareOutput(choice, base, refs, zh) }
  }) : []
  const selected = rows.filter(row => selection.includes(row.id))
  const ready = promptReady && selected.length >= 2 && selected.every(row => row.target && !row.target.issue)
  const advanced = zh ? '高级参数' : 'Output settings'
  const compareLabel = zh ? '多模型对比' : 'Compare models'
  const reference = zh ? '添加参考图' : 'Add reference'
  return <>
    <button type="button" title={reference} aria-label={reference} disabled={locked || refs >= STUDIO_MAX_REFERENCES}
      onClick={() => setPanel('images')}><ImagePlus size={15}/><span>{zh ? '参考图' : 'Reference'}</span></button>
    <button type="button" title={advanced} aria-label={advanced} disabled={locked || !active}
      onClick={() => setPanel('settings')}><SlidersHorizontal size={15}/><span>{zh ? '参数' : 'Settings'}</span></button>
    {choices.length > 1 && <button type="button" title={compareLabel} aria-label={compareLabel}
      disabled={locked || output.single} onClick={() => {
        choose([active, choices.find(c => c !== active)].filter(Boolean).map(c => JSON.stringify([c!.target, c!.model])))
        filter('')
        setPanel('compare')
      }}><Columns2 size={15}/><span>{zh ? '对比' : 'Compare'}</span></button>}
    {panel === 'images' && <PickImage picker={picker} close={close} onPick={img => { close(); void add([img]) }} />}
    {panel === 'settings' && active && <CanvasDialog lang={lang} label={advanced} variant="options" onClose={close}>
      <div className="ig-create-body">
        <div className="ig-create-meta">{studioProfileLabel(active.profile, lang)} · {active.label} · {base?.ratio}</div>
        {active.profile.provider === 'openai' && output.resolutions.length > 0 && <label>{zh ? '像素分辨率' : 'Resolution'}
          <select value={output.resolution} onChange={e => patch({ resolution: e.target.value })}>
            {output.resolutions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
          </select></label>}
        {!!active.profile.generationQualityOptions?.length && active.profile.provider === 'openai-compat' &&
          <label>{zh ? '生成质量' : 'Generation quality'}
            <select value={output.generationQuality} onChange={e => patch({ generationQuality: e.target.value })}>
              {active.profile.generationQualityOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
            </select></label>}
        <WatermarkControl capability={output.watermark} lang={lang} value={settings.watermark ?? 'default'} onChange={watermark => patch({ watermark })}/>
        {output.seedEnabled && <>
          <label>{zh ? '固定种子' : 'Seed'}<input inputMode="numeric" value={settings.seed ?? ''} placeholder={zh ? '留空随机生成' : 'Random'}
            onChange={e => patch({ seed: e.target.value })}/></label>
          {seed !== undefined && <button type="button" onClick={() => patch({ seed: String(seed) })}>{zh ? '复用上次种子 ' : 'Use previous seed '}{seed}</button>}
        </>}
        {output.gifEnabled && <>
          <label className="ig-create-check"><input type="checkbox" checked={!!gif}
            onChange={e => patch({ gif: e.target.checked ? { frames: '8', duration: '100' } : undefined })}/>
            {zh ? '输出 GIF 动图' : 'Generate GIF'}</label>
          {gif && <div className="ig-create-pair">
            <label>{zh ? '帧数' : 'Frames'}<input type="number" min={2} max={16} value={gif.frames}
              onChange={e => patch({ gif: { ...gif, frames: e.target.value } })}/></label>
            <label>{zh ? '每帧毫秒数' : 'Frame duration (ms)'}<input type="number" min={20} step={10} max={2000} value={gif.duration}
              onChange={e => patch({ gif: { ...gif, duration: e.target.value } })}/></label>
          </div>}
        </>}
        {output.issue && <div role="alert">{output.issue}</div>}
      </div>
      <footer><button type="button" onClick={() => update({ imageSettings: { inheritSaved: false } })}>{zh ? '恢复默认' : 'Reset'}</button>
        <button type="button" className="is-primary" onClick={close}>{zh ? '完成' : 'Done'}</button></footer>
    </CanvasDialog>}
    {panel === 'compare' && <CanvasDialog lang={lang} label={compareLabel} variant="options" onClose={close}>
      <div className="ig-create-body">
        <input type="search" placeholder={zh ? '搜索模型或渠道' : 'Search models and channels'} value={search} onChange={e => filter(e.target.value)}/>
        <div className="ig-create-list">{rows.filter(row => row.name.toLowerCase().includes(search.trim().toLowerCase())).map(({ id, name, target }) =>
          <label key={id} className="ig-create-check">
            <input type="checkbox" checked={selection.includes(id)} onChange={e => choose(e.target.checked ? [...selection, id] : selection.filter(v => v !== id))}/>
            <span>{name}<small>{target?.issue || [target?.options.ratio, target?.options.quality, target?.options.imageSettings?.resolution, target?.options.imageSettings?.generationQuality].filter(Boolean).join(' · ')}</small></span>
          </label>)}</div>
        <small>{!promptReady ? (zh ? '请先填写提示词' : 'Enter a prompt first') : zh ? '同一提示词与参考图，每个模型生成一张，分别计费。' : 'One separately billed image per model with shared prompt and references.'}</small>
      </div>
      <footer><span>{zh ? '已选 ' : 'Selected '}{selected.length}</span>
        <button type="button" className="is-primary" disabled={!ready || locked}
          onClick={() => { close(); compare(selected.map(row => row.target!.options)) }}>{zh ? '对比生成 ' + selected.length + ' 张' : 'Generate ' + selected.length + ' images'}</button>
      </footer>
    </CanvasDialog>}
  </>
}

export function InputImages({ images, update, zh, locked }: {
  images: ImageAttachmentRef[]; update(images: ImageAttachmentRef[]): void; zh: boolean; locked: boolean
}) {
  return <div className="ig-create-thumbs">
    {images.map((image, i) => <span key={i}>
      <img src={thumbUrlFor(image, 96)} alt={(zh ? '参考图 ' : 'Reference ') + (i + 1)}/>
      {i > 0 && <button type="button" disabled={locked} aria-label={(zh ? '前移参考图 ' : 'Move left ') + (i + 1)} onClick={() => {
        const next = [...images]
        next.splice(i - 1, 0, ...next.splice(i, 1))
        update(next)
      }}><ArrowLeft size={11}/></button>}
      <button type="button" disabled={locked} aria-label={(zh ? '移除参考图 ' : 'Remove reference ') + (i + 1)}
        onClick={() => update(images.filter((_, index) => index !== i))}><X size={11}/></button>
    </span>)}
  </div>
}
