import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ImagePlus, X } from 'lucide-react'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type { UiLanguage } from '../locale-language.js'
import type { CanvasImageNode } from './canvas-types.js'
import { CanvasImagePicker } from './canvas-image-picker.js'

export interface MediaPicker {
  lang: UiLanguage
  canvasImages: readonly CanvasImageNode[]
  resolveImage(source: CanvasImageNode | File): Promise<ImageAttachmentRef>
}

export function CanvasDialog({ label, onClose, children, variant, lang }: {
  label: string; onClose(): void; children: ReactNode; variant: string; lang: UiLanguage
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => { dialog.close() }
  }, [])
  return <dialog ref={ref} aria-label={label} className={'ig-create-dialog ig-create-' + variant}
    onCancel={e => { e.preventDefault(); onClose() }}
    onKeyDown={e => e.stopPropagation()}
    onPointerDown={e => { e.stopPropagation(); if (e.target === e.currentTarget) onClose() }}>
    <div className="ig-create-inner">
      <header className="ig-create-title"><strong>{label}</strong>
        <button type="button" className="ig-create-icon" aria-label={lang === 'zh' ? '关闭' : 'Close'} onClick={onClose}><X size={16} /></button>
      </header>
      {children}
    </div>
  </dialog>
}

export function PickImage({ picker, onPick, close }: {
  picker: MediaPicker; onPick(ref: ImageAttachmentRef): void; close(): void
}) {
  const zh = picker.lang === 'zh'
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  async function resolve(source: File | CanvasImageNode) {
    if (busy) return
    setBusy(true)
    try {
      const image = await picker.resolveImage(source)
      if (ref.current) onPick(image)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(false) }
  }
  return <CanvasDialog lang={picker.lang} label={zh ? '选择图片' : 'Choose image'} variant="pick" onClose={close}>
    <div ref={ref} className="ig-create-pick-content">
      {busy ? <div role="status"><ImagePlus size={18}/>{zh ? '正在读取图片…' : 'Loading image…'}</div> :
        <CanvasImagePicker lang={picker.lang} canvasImages={picker.canvasImages} onClose={close}
          onPickAttachment={attachment => onPick(attachment)}
          onUploadFile={file => void resolve(file)} onPickCanvasImage={node => void resolve(node)} />}
    </div>
    {error && <p role="alert">{error}</p>}
  </CanvasDialog>
}
