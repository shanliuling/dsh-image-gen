import { useState } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronDown, ImagePlus, Lock, Minus, Plus, Trash2, Unlock } from 'lucide-react'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { thumbUrlFor, type VideoStudioInput } from '../shared.js'
import { acceptsDuration, MAX_SHOTS, shiftDuration, splitDuration, totalSeconds, type DurationRange } from '../video-plan.js'
import type { VideoLintIssue } from '../video-lint.js'

type Draft = VideoStudioInput
export function repartition(input: Draft, times: number[], zh: boolean): Draft {
  const { shots, shotSeconds: _times, seconds: _seconds, shotFrames, lastFrame, ...base } = input
  const prompt = input.prompt
  if (times.length < 2) return {
    ...base, prompt: [prompt, ...shots ?? []].filter(Boolean).join('\n'),
    ...(times[0] ? { seconds: String(times[0]) } : {}), ...(lastFrame ? { lastFrame } : {}),
  }
  const next = times.map((_, i) => shots?.[i] ?? (zh
    ? i === 0 ? '全景交代环境，镜头缓慢推近。' : i === times.length - 1 ? '切入近景，动作自然收束。' : '中景跟随主体，动作逐渐展开。'
    : i === 0 ? 'Wide establishing shot, slowly push in.' : i === times.length - 1 ? 'Cut closer as the action settles.' : 'Medium shot tracking the subject.'))
  if (shots && shots.length > next.length) next[next.length - 1] = shots.slice(next.length - 1).join('\n')
  return {
    ...base, shots: next, shotSeconds: times,
    ...(shotFrames ? { shotFrames: times.map((_, i) => shotFrames[i] ?? null) } : {}),
  }
}

export function lintText(issue: VideoLintIssue, zh: boolean): string {
  if (issue.code === 'dialogue') return zh
    ? `台词约需 ${issue.spoken} 秒，超过这一镜的 ${issue.seconds} 秒。`
    : `Spoken lines need about ${issue.spoken}s, more than the ${issue.seconds}s of this shot.`
  if (issue.code === 'short') return zh ? '分镜描述过短，画面容易跑偏。' : 'This shot is very short, so the result may drift.'
  if (issue.code === 'cut') return zh ? '这是硬切，而这一镜没有首帧，衔接可能跳。' : 'A hard cut without a first frame may jump.'
  return zh ? `时长贴着模型上限 ${issue.seconds} 秒。` : `Length sits at the model maximum of ${issue.seconds}s.`
}

/** Per-shot first frames, owned by the studio so uploads and continuation stay there. */
export interface ShotFrames {
  supported: boolean
  busy: boolean
  frameOf(index: number): ImageAttachmentRef | undefined
  upload(index: number): void
  fromPrevious(index: number): void
  canContinue(index: number): boolean
  clear(index: number): void
  stale(index: number): boolean
}

export function ShotTimeline({ times, active, select, zh }: {
  times: number[]; active?: number; select?: (i: number) => void; zh: boolean
}) {
  let cursor = 0
  return <div className="ig-film-line">
    {times.map((seconds, index) => {
      const start = cursor
      cursor += seconds
      const content = <><span>{String(index + 1).padStart(2, '0')}</span><strong>{seconds}s</strong><small>{start}s</small></>
      const title = (zh ? '分镜 ' : 'Shot ') + (index + 1) + ' · ' + start + '–' + cursor + 's'
      return select ? <button key={index} type="button" title={title} aria-label={title} aria-pressed={index === active}
        style={{ flexGrow: seconds }} onClick={() => select(index)}>{content}</button>
        : <div key={index} title={title} style={{ flexGrow: seconds }}>{content}</div>
    })}
    <em>{cursor}s</em>
  </div>
}

interface EditorProps {
  zh: boolean
  input: Draft
  range: DurationRange
  update: (value: Draft) => void
}

export function DurationPicker({ zh, range, input, update, custom, setCustom }: EditorProps & {
  custom: string | undefined; setCustom: (value: string | undefined) => void
}) {
  const total = totalSeconds(input)
  const target = Number(custom)
  const split = target > 0 ? splitDuration(range, target, input.shots?.length) ?? splitDuration(range, target) : undefined
  const valid = !!split && split.length >= (input.shots?.length ?? 1)
  const presets = [...new Set([range.min, 5, 8, 10, 15, ...(range.known ? [range.max] : [])])].filter(t => acceptsDuration(range, t)).sort((a,b) => a-b)
  const count = input.shots?.length
  function change(times: number[]) {
    update(repartition(input, times, zh))
    setCustom(undefined)
  }
  return <div className="ig-duration">
    <div className="ig-film-row"><b>{zh ? '目标时长' : 'Target length'}</b>
      <span>{total ? total + (zh ? ' 秒' : 's') : zh ? '跟随模型' : 'Auto'}</span></div>
    {!count && <div className="ig-times">
      <button type="button" aria-pressed={!total} onClick={() => change([])}>{zh ? '自动' : 'Auto'}</button>
      {presets.map(s => <button type="button" key={s} aria-pressed={total === s} onClick={() => change([s])}>{s}s</button>)}
    </div>}
    <small>{range.known ? (zh ? '单段 ' : 'Per clip ') + (range.min === range.max ? range.max : range.step > 1 ? presets.join(' / ') : range.min + '–' + range.max) + 's'
      : zh ? '渠道未声明时长范围，实际以成片为准。' : 'Duration limits unknown. Results may vary.'}</small>
    <button type="button" className="ig-extra-time" aria-expanded={custom !== undefined} onClick={() => setCustom(custom === undefined ? String(total || '') : undefined)}>
      {zh ? '自定义总时长' : 'Custom duration'}<ChevronDown size={14} /></button>
    {custom !== undefined && <div className="ig-target">
      <input aria-label={zh ? '总秒数' : 'Total seconds'} type="number" min="1" max={range.max * MAX_SHOTS} value={custom} onChange={e => setCustom(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (valid) change(split!) } }} />
      <span>{zh ? '秒' : 's'}</span>
      <button type="button" disabled={!valid} onClick={() => change(split!)}>{valid && split!.length > 1
        ? zh ? '拆成 ' + split!.length + ' 段' : 'Split into ' + split!.length : zh ? '应用' : 'Apply'}</button>
      {custom && !valid && <small>{zh ? '当前分镜数或模型不支持这个总时长。' : 'Incompatible duration or shot count.'}</small>}
      {valid && split!.length > 1 && <small>{split!.join('s + ')}s</small>}
    </div>}
  </div>
}

export function ShotBoard({ zh, range, input, update, reused, frames, issues }: EditorProps & {
  reused: number[]; frames?: ShotFrames; issues?: VideoLintIssue[]
}) {
  const [locked, setLocked] = useState(true)
  const [selected, setSelected] = useState(0)
  const times = input.shotSeconds!
  const shots = input.shots!
  const current = Math.min(selected, shots.length - 1)
  const total = totalSeconds(input)
  const add = locked ? splitDuration(range, total, times.length + 1) : [...times, times.at(-1)!]
  const remove = locked ? splitDuration(range, total, times.length - 1) : times.filter((_, i) => i !== current)
  const minus = shiftDuration(range, times, current, -range.step, locked)
  const plus = shiftDuration(range, times, current, range.step, locked)
  const frame = frames?.frameOf(current)
  const shotIssues = (issues ?? []).filter(issue => issue.shot === current)
  function move(to: number) {
    const reordered = [...shots], durations = [...times]
    reordered.splice(to, 0, ...reordered.splice(current, 1))
    durations.splice(to, 0, ...durations.splice(current, 1))
    const moved = input.shotFrames ? [...input.shotFrames] : undefined
    if (moved) moved.splice(to, 0, ...moved.splice(current, 1))
    update({ ...input, shots: reordered, shotSeconds: durations, ...(moved ? { shotFrames: moved } : {}) })
    setSelected(to)
  }
  return <div className="ig-board">
    <div className="ig-film-row">
      <b>{zh ? '分镜编排' : 'Storyboard'} <small>{times.length} · {total}s</small></b>
      <button type="button" aria-pressed={locked} onClick={() => setLocked(!locked)}>{locked ? <Lock size={13}/> : <Unlock size={13}/>}{zh ? '锁定总长' : 'Lock total'}</button>
    </div>
    <ShotTimeline times={times} active={current} select={setSelected} zh={zh} />
    <div className="ig-film-row ig-shot-tools">
      <b>{zh ? '分镜 ' : 'Shot '}{String(current + 1).padStart(2, '0')}{reused.includes(current) && <small><Check size={12}/>{zh ? '复用' : 'Reused'}</small>}</b>
      <div className="ig-step">
        <button type="button" aria-label={zh ? '缩短' : 'Shorten'} disabled={!minus} onClick={() => update({ ...input, shotSeconds: minus! })}><Minus size={13}/></button>
        <strong>{times[current]}s</strong>
        <button type="button" aria-label={zh ? '延长' : 'Lengthen'} disabled={!plus} onClick={() => update({ ...input, shotSeconds: plus! })}><Plus size={13}/></button>
      </div>
      <button type="button" aria-label={zh ? '前移' : 'Earlier'} disabled={!current} onClick={() => move(current - 1)}><ArrowLeft size={15}/></button>
      <button type="button" aria-label={zh ? '后移' : 'Later'} disabled={current === times.length - 1} onClick={() => move(current + 1)}><ArrowRight size={15}/></button>
      <button type="button" aria-label={zh ? '移除此镜' : 'Remove shot'} disabled={!remove} onClick={() => {
        const remaining = shots.filter((_, i) => i !== current)
        const remainingFrames = input.shotFrames?.filter((_, i) => i !== current)
        update(repartition({ ...input, shots: remaining, ...(remainingFrames ? { shotFrames: remainingFrames } : {}) }, remove!, zh))
        setSelected(Math.max(current - 1, 0))
      }}><Trash2 size={14}/></button>
    </div>
    <textarea key={current} rows={2} maxLength={2000} aria-label={zh ? '分镜描述' : 'Shot description'} value={shots[current]}
      onChange={e => update({ ...input, shots: shots.map((s, i) => current === i ? e.target.value : s) })}/>
    {shotIssues.length > 0 && <ul className="ig-lint">
      {shotIssues.map((issue, index) => <li key={index} role="note">{lintText(issue, zh)}</li>)}
    </ul>}
    {frames?.supported && <div className="ig-shot-frame">
      {frame && <img src={thumbUrlFor(frame, 96)} alt="" />}
      <div>
        <strong>{frame ? (zh ? '本镜首帧' : 'First frame') : (zh ? '未设置首帧' : 'No first frame')}</strong>
        <small>{frames.stale(current)
          ? (zh ? '上一镜已重做，这一帧可能对不上。' : 'The previous shot was redone, so this frame may not match.')
          : frame ? (zh ? '这一段从这张图开始。' : 'This clip starts on this image.')
            : (zh ? '可上传图片，或直接接上一镜的尾帧。' : 'Upload an image, or continue from the previous shot.')}</small>
      </div>
      <button type="button" disabled={frames.busy} onClick={() => frames.upload(current)}><ImagePlus size={13}/>{zh ? '上传' : 'Upload'}</button>
      {current > 0 && <button type="button" disabled={frames.busy || !frames.canContinue(current)} onClick={() => frames.fromPrevious(current)}>
        {zh ? '用上一镜尾帧' : 'Use previous tail'}</button>}
      {frame && <button type="button" disabled={frames.busy} onClick={() => frames.clear(current)}>{zh ? '移除' : 'Remove'}</button>}
    </div>}
    <div className="ig-film-row">
      <button type="button" className="ig-add" disabled={!add || times.length >= MAX_SHOTS}
        onClick={() => { update(repartition(input, add!, zh)); setSelected(times.length) }}>
        <Plus size={14}/>{zh ? '添加分镜' : 'Add shot'}</button>
      <small>{locked ? zh ? '相邻段自动调整，增删时均分总长' : 'Lock on · neighbors adjust' : zh ? '各段独立计时' : 'Independent lengths'}</small>
    </div>
    <div className="ig-overview">
      <small>{zh ? '镜头清单' : 'Shot list'}</small>
      {shots.map((shot, index) => {
        const found = (issues ?? []).filter(issue => issue.shot === index)
        const title = found.map(issue => lintText(issue, zh)).join('\n')
        return <button type="button" key={index} aria-pressed={current === index} title={title || undefined} onClick={() => setSelected(index)}>
          <b>{String(index + 1).padStart(2, '0')}</b><span>{shot || (zh ? '待填写' : 'Empty shot')}</span>
          <small>{times.slice(0,index).reduce((a,b) => a+b,0)}–{times.slice(0,index+1).reduce((a,b) => a+b,0)}s</small>
          {found.length > 0 && <i className="ig-lint-dot" role="img" aria-label={title} />}
        </button>
      })}
    </div>
  </div>
}
