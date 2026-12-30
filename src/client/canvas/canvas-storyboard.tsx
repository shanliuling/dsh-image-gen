import { useEffect, useState } from 'react'
import { Film, ImagePlus, X } from 'lucide-react'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { thumbUrlFor, videoUrl, type VideoAsset, type VideoStudioInput, type VideoStudioState } from '../../shared.js'
import { videoCapability } from '../../video-capabilities.js'
import { durationRange, splitDuration, totalSeconds } from '../../video-plan.js'
import { lintStoryboard } from '../../video-lint.js'
import { DurationPicker, ShotBoard, repartition, type ShotFrames } from '../video-board.js'
import { VIDEO_BOARD_STYLE } from '../video-board-style.js'
import { grabVideoFrame } from '../frame-grab.js'
import { planRequest } from '../video-studio-state.js'
import type { VideoDraft } from './canvas-composer.js'
import { draftFromInput, reusableShots, videoIssue, type FrameLinks } from './canvas-output.js'
import { CanvasDialog, PickImage, type MediaPicker } from './canvas-dialog.js'

type Slot = 'firstFrame' | 'lastFrame' | 'reference'
type Props = {
  picker: MediaPicker
  input: VideoStudioInput
  channel: VideoStudioState['channels'][number]
  reuse: VideoDraft['reuseDraft']
  planId: string | undefined
  initialBoard: boolean
  linked: FrameLinks
  apply(draft: VideoDraft): void
  close(): void
}

export function CanvasStoryboard({ picker, input, channel, planId, reuse, initialBoard, linked, apply, close }: Props) {
  const zh = picker.lang === 'zh'
  const range = durationRange(channel.provider, channel.model)
  const cap = channel.capabilities ?? videoCapability(channel.provider, channel.model)
  const supports = !!cap && cap.frames !== 'none'
  const startBoard = (value: VideoStudioInput) => {
    const seconds = Number(value.seconds) || 5
    const times = splitDuration(range, 2 * seconds, 2) ?? [range.min, range.min]
    return repartition(value, times, zh)
  }
  const [draft, setDraft] = useState(() => initialBoard && !input.shots && !input.lastFrame && !linked.lastFrame ? startBoard(input) : input)
  const [custom, setCustom] = useState<string>()
  const [target, pick] = useState<number | Slot>()
  const [clips, setClips] = useState<VideoAsset[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [origins, setOrigins] = useState<Record<string, string>>({})
  const total = totalSeconds(draft)
  const issue = videoIssue({ ...draft, prompt: draft.prompt.trim() || '-' }, channel, zh, linked)
  const pending = custom !== undefined && Number(custom) !== total
  const reused = reusableShots(reuse, draft, channel.model)
  const previous = (i: number) => clips.find(clip => clip.shotIndex === i)
  useEffect(() => {
    if (!planId) return
    let active = true
    void planRequest(planId, { action: 'read' }).then(plan => {
      if (active) setClips(plan.task?.clips ?? [])
    }).catch(() => {})
    return () => { active = false }
  }, [planId])
  const frame = (slot: number | Slot, image?: ImageAttachmentRef) => {
    setDraft(prev => {
      const next = { ...prev }
      if (typeof slot === 'number') {
        if (prev.shots?.[slot] === undefined) return prev
        const frames = prev.shots.map((_, i) => i === slot ? image ?? null : prev.shotFrames?.[i] ?? null)
        if (frames.some(Boolean)) next.shotFrames = frames
        else delete next.shotFrames
      } else if (image) next[slot] = image
      else delete next[slot]
      return next
    })
  }
  async function continueShot(index: number) {
    const clip = previous(index)
    if (!clip) return
    setBusy(true)
    setError('')
    try {
      const { blob } = await grabVideoFrame(videoUrl(clip.id))
      const image = await picker.resolveImage(new File([blob], 'tail.jpg', { type: blob.type }))
      setOrigins(prev => ({ ...prev, [image.attachmentId]: clip.id }))
      frame(index, image)
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) }
    finally { setBusy(false) }
  }
  const frames: ShotFrames = {
    supported: !draft.reference && (supports || !!draft.shotFrames?.some(Boolean)),
    busy, upload: pick, frameOf: i => draft.shotFrames?.[i] ?? undefined, clear: i => frame(i),
    canContinue: i => !!previous(i), fromPrevious: i => { void continueShot(i) },
    stale: i => {
      const ref = draft.shotFrames?.[i]
      return !!ref && !!origins[ref.attachmentId] && origins[ref.attachmentId] !== previous(i)?.id
    },
  }
  const slot = (id: Slot, label: string, enabled: boolean) => {
    const image = draft[id]
    if (id !== 'reference' && linked[id] && !image) return <div className="ig-create-slot">
      <button type="button" disabled>{label}{zh ? '已连接' : ' connected'}</button>
    </div>
    if (!image && !enabled) return null
    return <div className="ig-create-slot">
      <button type="button" disabled={busy} onClick={() => pick(id)}>
        {image ? <img src={thumbUrlFor(image, 100)} alt="" /> : <ImagePlus size={16}/>}{label}
      </button>
      {image && <button type="button" aria-label={(zh ? '移除' : 'Remove ') + label} onClick={() => frame(id)}><X size={14}/></button>}
    </div>
  }
  const update = (next: VideoStudioInput) => { setDraft(next); setCustom(undefined) }
  const props = { zh, input: draft, range, update }
  return <CanvasDialog lang={picker.lang} variant="story" label={zh ? '镜头与分镜' : 'Shots and timing'} onClose={close}>
    <style>{VIDEO_BOARD_STYLE}</style>
    <div className="ig-vs ig-create-board">
      <div className="ig-create-board-grid" data-multi={!!draft.shots}>
        <div className="ig-create-body">
          <div className="ig-create-meta">{channel.label} · {channel.model} · {input.size}</div>
          <div className="ig-create-pair">
            <button type="button" aria-pressed={!draft.shots} disabled={busy || !draft.shots}
              onClick={() => update({ prompt: draft.prompt, size: draft.size, provider: channel.provider,
                ...(draft.channel && { channel: draft.channel }), ...(draft.firstFrame && { firstFrame: draft.firstFrame }),
                ...(draft.reference && { reference: draft.reference }), seconds: String(draft.shotSeconds?.[0] ?? range.min) })}>
              {zh ? '单镜头' : 'Single clip'}</button>
            <button type="button" aria-pressed={!!draft.shots} disabled={busy || !!draft.lastFrame || linked.lastFrame}
              onClick={() => { if (!draft.shots) update(startBoard(draft)) }}>{zh ? '多镜头' : 'Storyboard'}</button>
          </div>
          <label>{zh ? '全局提示词' : 'Global prompt'}
            <textarea rows={3} maxLength={8000} placeholder={zh ? '写下主体、场景和整体风格…' : 'Subject, setting and style…'}
              value={draft.prompt} onChange={e => setDraft({ ...draft, prompt: e.target.value })}/>
          </label>
          {(linked.firstFrame || linked.lastFrame) && <small>{zh ? '更换已连接的图片前，请先在画布上解除对应连线。' : 'Detach a linked frame on the canvas to replace it.'}</small>}
          <div className="ig-create-slots">
            {slot('firstFrame', zh ? '首帧' : 'First', supports && !draft.reference)}
            {slot('lastFrame', zh ? '尾帧' : 'Last', cap?.frames === 'first-last' && !draft.reference && !draft.shots)}
            {slot('reference', zh ? '参考图' : 'Reference', !linked.firstFrame && !linked.lastFrame && !!cap?.reference && !draft.firstFrame && !draft.lastFrame && !draft.shotFrames?.some(Boolean))}
          </div>
          {draft.lastFrame && <small>{zh ? '移除尾帧后可编排多镜头' : 'Remove the last frame to add shots'}</small>}
          <DurationPicker {...props} custom={custom} setCustom={setCustom}/>
          {(error || issue) && <div role="alert">{error || issue}</div>}
        </div>
        {draft.shots && draft.shotSeconds && <fieldset className="ig-create-timeline" disabled={busy}>
          <ShotBoard {...props} reused={reused} frames={frames} issues={lintStoryboard(draft, range)}/>
        </fieldset>}
      </div>
    </div>
    <footer><span><Film size={14}/>{draft.shots?.length ?? 1} {zh ? '镜' : 'clips'} · {total || 'Auto'}{total ? 's' : ''}</span>
      <button type="button" onClick={close}>{zh ? '取消' : 'Cancel'}</button>
      <button type="button" className="is-primary" disabled={!!issue || pending || busy}
        onClick={() => apply(draftFromInput(draft, channel.model))}>{zh ? '应用到画布' : 'Apply to canvas'}</button>
    </footer>
    {target !== undefined && <PickImage picker={picker} close={() => pick(undefined)}
      onPick={image => { frame(target, image); pick(undefined) }}/>}
  </CanvasDialog>
}
