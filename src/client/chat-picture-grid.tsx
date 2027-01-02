import { Check, ImageOff, RotateCw, TriangleAlert } from 'lucide-react'
import { useContext, useEffect, useRef, useState, type CSSProperties } from 'react'
import { imageUrlFor, thumbUrlFor } from '../shared.js'
import { ChatContext, DraftButton } from './chat-create.js'
import { canStage } from './chat-draft.js'
import { resultIdentity, type BatchFailure, type ImageResultPresentation } from './image-result-node.js'

export function pictureSlots(results: readonly ImageResultPresentation[], failures: readonly BatchFailure[]) {
  const gaps = new Map(failures.map(f => [f.index, f]))
  const count = results.length + gaps.size
  if (failures.some(f => !Number.isInteger(f.index) || f.index < 0 || f.index >= count)) gaps.clear()
  let cursor = 0
  return Array.from({ length: results.length + gaps.size }, (_, index) => {
    const failure = gaps.get(index)
    return failure ? { failure, position: index + 1 } : { result: results[cursor]!, at: cursor++, position: index + 1 }
  })
}

function Thumbnail({ item, zh }: { item: ImageResultPresentation; zh: boolean }) {
  const [error, fail] = useState(0)
  const src = item.attachment
    ? error ? imageUrlFor(item.attachment) : thumbUrlFor(item.attachment, 640)
    : 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(item.svg ?? '')
  return error < 2 ? <img src={src} alt="" loading="lazy" decoding="async" onError={() => fail(n => n + 1)}/>
    : <span className="ig-grid-missing"><ImageOff size={18}/>{zh ? '预览不可用' : 'Preview unavailable'}</span>
}

function Failure({ failure, position, zh, report }: { report(message: string): void; failure: BatchFailure; position: number; zh: boolean }) {
  const chat = useContext(ChatContext)
  const [copied, copy] = useState(false)
  return <div className="ig-grid-failed" title={failure.prompt}>
    <span className="ig-grid-index">{position}</span>
    <TriangleAlert size={17}/><span>{zh ? '生成失败' : 'Failed'}</span>
    {!failure.prompt ? null : canStage(chat) ? <DraftButton zh={zh} report={report} text={(zh ? '请仅补生成第 ' + position + ' 张，沿用原来的生成设置。提示词为 ' : 'Retry only image ' + position + ' with the original settings and prompt ') + failure.prompt}>
      <RotateCw size={13}/>{zh ? '补这张' : 'Retry'}
    </DraftButton> : <button type="button" onClick={() => {
      void navigator.clipboard?.writeText(failure.prompt).then(() => copy(true), () => copy(false))
    }}>{copied ? '✓' : zh ? '复制提示词' : 'Copy prompt'}</button>}
  </div>
}

export function ChatGrid({ slots, current, select, zh, compact }: {
  slots: ReturnType<typeof pictureSlots>; current: number; select(i: number): void; zh: boolean; compact: boolean
}) {
  const [expanded, expand] = useState(false)
  const limit = 6
  const count = slots.length
  const selected = slots.find(slot => slot.at === current)
  const hidden = !compact && !expanded && count > limit && (selected?.position ?? 0) <= limit
  const grid = useRef<HTMLDivElement>(null)
  const [note, report] = useState('')
  useEffect(() => {
    if (!compact) return
    const row = grid.current
    const tile = row?.querySelector('[aria-pressed=true]')
    if (!row || !tile) return
    const item = tile.getBoundingClientRect()
    const box = row.getBoundingClientRect()
    if (item.left < box.left) row.scrollLeft += item.left - box.left - 5
    else if (item.right > box.right) row.scrollLeft += item.right - box.right + 5
  }, [compact, current])
  useEffect(() => {
    if (!note) return
    const timer = window.setTimeout(() => report(''), 3200)
    return () => window.clearTimeout(timer)
  }, [note])
  const display = hidden ? slots.slice(0, limit) : slots
  // One ratio per collection keeps the next click target still as selection changes.
  const ratios = slots.flatMap(s => s.result?.attachment ? [s.result.attachment.width / s.result.attachment.height] : [])
  const size = ratios.length ? Math.max(.8, Math.min(1.78, ...ratios)) : 1.65
  return <><div ref={grid} className={'ig-chat-grid' + (compact ? ' is-strip' : '')} data-columns={count === 3 || count > 4 ? 3 : 2}
    style={{ '--ig-grid-ratio': size } as CSSProperties} role="group" aria-label={zh ? '本轮生成的图片' : 'Generated images'}>
    {display.map((slot, i) => slot.failure
      ? <Failure key={'gap-' + i} failure={slot.failure} position={slot.position} zh={zh} report={report}/>
      : <button key={slot.position} className="ig-grid-tile" type="button" aria-pressed={current === slot.at}
        aria-label={zh ? '第 ' + slot.position + ' 张图片' : 'Image ' + slot.position} title={slot.result.prompt}
        style={{ '--ig-delay': Math.min(i, 5) * 34 + 'ms' } as CSSProperties}
        onClick={() => select(slot.at)}
        onKeyDown={e => {
          if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
          const buttons = Array.from(e.currentTarget.parentElement!.querySelectorAll<HTMLButtonElement>('.ig-grid-tile'))
          const next = buttons[buttons.indexOf(e.currentTarget) + (e.key === 'ArrowRight' ? 1 : -1)]
          if (!next) return
          e.preventDefault()
          next.focus()
          if (next.getAttribute('aria-pressed') !== 'true') next.click()
        }}>
        <Thumbnail key={resultIdentity(slot.result)} item={slot.result} zh={zh}/>
        <span className="ig-grid-index">{slot.position}</span>
        {current === slot.at && <span className="ig-grid-check"><Check size={13} strokeWidth={2.8}/></span>}
      </button>)}
    {!compact && count > limit && <button className="ig-grid-toggle" type="button" aria-expanded={!hidden} onClick={() => {
      if (!hidden && selected && selected.position > limit) select(0)
      expand(hidden)
    }}>{!hidden ? zh ? '收起' : 'Show less' : zh ? '展开全部 ' + count + ' 张' : 'View all ' + count}</button>}
  </div>{note && <span className="ig-chat-note" role="status">{note}</span>}</>
}
