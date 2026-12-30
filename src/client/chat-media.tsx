import { useEffect, useState } from 'react'
import { ChevronsLeftRight, Images, TriangleAlert } from 'lucide-react'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { imageUrlFor } from '../shared.js'
import { usePluginLanguage } from './plugin-i18n.js'
import type { LocaleService } from './gallery-view.js'
import type { ToolCallBlock } from './image-ref.js'
import type { BatchFailure } from './image-result-node.js'
import { ChatGrid, pictureSlots } from './chat-picture-grid.js'

function requested(block: ToolCallBlock) {
  if (!('argsRaw' in block) || !block.argsRaw) return 1
  try {
    const args = JSON.parse(block.argsRaw)
    return Array.isArray(args?.prompts) ? Math.max(1, Math.min(args.prompts.length, 10)) : 1
  } catch { return 1 }
}

/** Track time on screen, never infer completed work or a percentage. */
export function Elapsed({ since }: { since?: number | undefined }) {
  const [start] = useState(() => since && since > 1e12 && since <= Date.now() ? since : Date.now())
  const [seconds, set] = useState(0)
  useEffect(() => {
    const timer = window.setInterval(() => set(Math.max(0, Math.floor((Date.now() - start) / 1000))), 1000)
    return () => window.clearInterval(timer)
  }, [start])
  return <span className="ig-chat-clock" aria-hidden="true">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
}

export function ImagePending({ block, locale, error, failures }: {
  block: ToolCallBlock; locale?: LocaleService | undefined; error?: string | undefined; failures?: readonly BatchFailure[]
}) {
  const zh = usePluginLanguage(locale) === 'zh'
  const count = requested(block)
  if (error || failures?.length || 'kind' in block) return <div className="ig-chat">
    {error ? <details className="ig-chat-error"><summary><TriangleAlert size={15}/>{zh ? '图片生成失败' : 'Image generation failed'}</summary>{error}</details>
      : <span className="ig-chat-error">{zh ? '没有可展示的图片' : 'No images available'}</span>}
    {!!failures?.length && <ChatGrid slots={pictureSlots([], failures)} current={-1} zh={zh} compact={false} select={() => {}}/>}
  </div>
  return <div className="ig-chat ig-chat-pending" role="status">
    <Images size={16}/>{zh ? '正在生成 ' + count + ' 张图片' : 'Generating ' + count + (count === 1 ? ' image' : ' images')}
    <Elapsed since={'time' in block ? block.time : undefined}/>
  </div>
}

export function VersionCompare({ original, url, version, zh }: {
  original: ImageAttachmentRef; url: string; version: number; zh: boolean
}) {
  const [amount, move] = useState(50)
  const [missing, fail] = useState(false)
  if (missing) return <div role="alert">{zh ? '原图不可用' : 'Original unavailable'}</div>
  return <div className="ig-compare">
    <img src={url} alt={'V' + version}/>
    <img src={imageUrlFor(original)} alt={zh ? '原图' : 'Original'} onError={() => fail(true)}
      style={{ clipPath: 'inset(0 ' + (100 - amount) + '% 0 0)' }}/>
    <span>{zh ? '原图' : 'Original'}</span><span>V{version}</span>
    <div style={{ left: amount + '%' }}><ChevronsLeftRight size={17}/></div>
    <input type="range" min="0" max="100" value={amount} onChange={e => move(Number(e.target.value))}
      aria-label={zh ? '拖动对比原图和新版' : 'Compare with original'}/>
  </div>
}
