import { useState, type ReactNode } from 'react'
import { ImageOff } from 'lucide-react'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { imageUrlFor, thumbUrlFor } from '../shared.js'

/** Try the original once when the thumbnail is missing. Never select an unreadable attachment. */
export function ImageChoice({ attachment, width, title, zh, disabled, className, choose, upload, children }: {
  attachment: ImageAttachmentRef; width: number; title: string; zh: boolean; disabled?: boolean
  className?: string; choose(): void; upload(): void; children?: ReactNode
}) {
  const [state, setState] = useState<'thumb' | 'original' | 'missing'>('thumb')
  const missing = state === 'missing'
  const hint = zh ? '图片暂不可用，点击重新上传' : 'Image unavailable. Click to upload again.'
  return <button type="button" className={className} disabled={disabled} title={missing ? hint : title}
    onClick={missing ? upload : choose}>
    {missing ? <span className="ig-image-missing">
      <ImageOff size={18}/>{zh ? '图片暂不可用' : 'Image unavailable'}
      <u>{zh ? '重新上传' : 'Upload again'}</u>
    </span> : <>
      <img loading="lazy" src={state === 'thumb' ? thumbUrlFor(attachment, width) : imageUrlFor(attachment)}
        alt={title} onError={() => setState(state === 'thumb' ? 'original' : 'missing')} />
      {children}
    </>}
  </button>
}
