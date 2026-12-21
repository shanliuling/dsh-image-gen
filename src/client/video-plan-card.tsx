import { useEffect, useRef, useState } from 'react'
import { CircleCheck, Clapperboard, PanelsTopLeft, RotateCw, Sparkles } from 'lucide-react'
import { thumbUrlFor } from '../shared.js'
import { durationRange, splitDuration, totalSeconds, type VideoPlan } from '../video-plan.js'
import type { ConversationNodeDefinitionLike } from './image-result-node.js'
import type { LocaleService } from './gallery-view.js'
import { uiLanguage } from './locale-language.js'
import { VideoStudio } from './video-studio.js'
import { planRequest, running, usePlanStatus } from './video-studio-state.js'
import { ShotTimeline } from './video-board.js'
import { VideoResultNode } from './video-view.js'

interface PlanNode { id: string; revision: number; seq: number }

function meta(event: Parameters<typeof videoPlanDefinition.match>[0]): PlanNode | undefined {
  if (!['tool/result', 'tool/ptc-dispatch'].includes(event.type) || event.data.isError) return
  const data = event.data
  const info = data.meta as { kind?: string; planId?: string; revision?: number } | undefined
  let id = info?.planId
  let revision = info?.revision
  if (info?.kind !== 'dsh-video-plan') {
    if (data.name !== 'plan_video' || !Array.isArray(data.content)) return
    try {
      const value = JSON.parse(data.content.find(b => b?.type === 'text')?.text)
      id = value.card_id ?? value.plan_id
      revision = value.revision
    } catch { return }
  }
  if (typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id) && typeof revision === 'number') return { id, revision, seq: event.seq }
}

export const videoPlanDefinition: ConversationNodeDefinitionLike<PlanNode> = {
  kind: 'dsh-video-plan', target: 'chat',
  match(event) {
    const plan = meta(event)
    return plan ? { id: plan.id, role: 'start' } : null
  },
  start(_, { event }) { return meta(event)! },
  update({ state }, { event }) { return { ...state, revision: Math.max(state.revision, meta(event)!.revision) } },
  buildViewNode({ key, id, state }) {
    return state ? { key, id, kind: 'dsh-video-plan', target: 'chat', location: { kind: 'session' },
      anchorSeq: state.seq, visibility: 'visible', data: state } : null
  },
}

export function StudioDialog({ zh, initialPlan, initialPrompt, close }: {
  zh: boolean; initialPlan?: VideoPlan; initialPrompt?: string; close: (plan?: VideoPlan) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  return <dialog ref={dialog} className="ig-film-dialog" aria-label={zh ? '视频工作台' : 'Video Studio'}
    onCancel={e => { e.preventDefault(); close() }} onClick={e => e.stopPropagation()}>
    <VideoStudio lang={zh ? 'zh' : 'en'} {...(initialPlan ? { initialPlan } : {})}
      initialPrompt={initialPrompt ?? ''} workspaceId={initialPlan?.input.workspaceId} onReturn={close} />
  </dialog>
}

export function VideoPlanCard({ node, locale, sessionId }: {
  node: { data: PlanNode }; locale?: LocaleService; sessionId?: string
}) {
  const zh = uiLanguage(locale?.getSnapshot?.().active) === 'zh'
  const [editing, setEditing] = useState<VideoPlan>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { plan, reload, error: readError } = usePlanStatus(node.data.id, node.data.revision)
  const [choice, setChoice] = useState<number[]>()
  useEffect(() => { setChoice(undefined) }, [plan?.revision, plan?.id])
  if (!plan) return <button type="button" onClick={reload}>{readError || (zh ? '正在读取方案…' : 'Loading draft…')}</button>
  const { input, model, revision, id, task } = plan
  const range = durationRange(input.provider, model)
  const total = totalSeconds(input)
  const times = choice ?? input.shotSeconds ?? (total ? [total] : [])
  const count = input.shots?.length ?? 1
  const even = splitDuration(range, total, count)
  const alternate = even && even.length > 1 && even[0]! + range.step <= range.max && even[1]! - range.step >= range.min
    ? even.map((t,i) => i === 0 ? t + range.step : i === 1 ? t - range.step : t) : undefined
  const version = choice ? { ...plan, input: { ...input, shotSeconds: choice } } : plan
  const body = version.input
  async function run(redo?: number) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (task) {
        const next = await planRequest(id, { action: 'fork', revision, ...(redo === undefined ? {} : { redo }) })
        setEditing(next)
      } else {
        const saved = choice ? await planRequest(id, { action: 'save', revision, input: body, model }) : version
        await planRequest(id, { action: 'generate', revision: saved.revision })
      }
    } catch (cause) { setError((cause as Error).message) }
    finally { setBusy(false); reload() }
  }
  // Finishing accepted upstream work is free, so it is offered before any paid retry.
  async function resume() {
    if (busy) return
    setBusy(true)
    setError('')
    try { await planRequest(id, { action: 'resume' }) } catch (cause) { setError((cause as Error).message) }
    finally { setBusy(false); reload() }
  }
  const done = task?.asset
  const active = task && running(task)
  const clips = task?.clips ?? []
  const resumable = !!task?.resumable && !active
  const missing = task?.error && !resumable && clips.length > 0 && clips.length < count
  const details = <>
    <div className="ig-plan-summary">{input.prompt}</div>
    {input.shots?.map((text,i) => <div className="ig-summary-shot" key={i}>
      <small>{String(i + 1).padStart(2, '0')}</small><span>{text}</span><strong>{times[i]}s</strong>
    </div>)}
  </>
  return <section className="dsh-ig-workbench ig-plan-card">
    <div className="ig-film-row">
      <b><Clapperboard size={17}/>{zh ? '视频方案' : 'Video plan'}</b>
      {done && <span role="status" className="ig-film-complete"><CircleCheck size={14}/>
        {zh ? '成片已完成' : 'Film ready'} · {done.seconds}s</span>}
      <small>{model} · {input.size}</small>
    </div>
    {input.reference && <div className="ig-film-row">
      <img src={thumbUrlFor(input.reference, 128)} alt={zh ? '参考图' : 'Reference'} width={44} height={44} style={{ objectFit: 'contain', borderRadius: 6 }}/>
      <small>{zh ? '参考图随提示词发送至每一镜' : 'Image reference sent with every shot'}</small>
    </div>}
    {times.length > 0 && <ShotTimeline times={times} zh={zh}/>}
    {task ? <details className="ig-plan-details">
      <summary>{zh ? '查看生成提示词' : 'View prompts'}</summary>{details}
    </details> : details}
    {!task && alternate && even && count <= 4 && !plan.reuse?.length && <div className="ig-film-row ig-options">
      {[even, alternate].map(values => <button key={values.join()} type="button" disabled={busy}
        aria-pressed={times.join() === values.join()} onClick={() => setChoice(values)}>{values.join(' + ')}s</button>)}
    </div>}
    {!task && <small>{total ? total + 's · ' : ''}{count - (plan.reuse?.length ?? 0)} {zh ? '次生成请求' : 'generation requests'}
      {count > 1 && (zh ? ' · 独立生成再拼接，动作可能不连续' : ' · Separate clips may differ in motion')}</small>}
    {active && <div role="status">{zh ? '正在生成' : 'Generating'} · {task.finished_shots ?? 0}/{count}</div>}
    {missing && <div role="status">{zh ? '仅完成部分分镜' : 'Partial result'} · {clips.length}/{count}
      {zh ? '，下方为已完成的片段' : ' · Showing completed clips'}</div>}
    {resumable && <div role="status">{zh ? '上游已受理的任务还可以继续完成，不会再次扣费。' : 'The provider accepted this work. It can be finished without paying again.'}</div>}
    {task && !active && (done || clips.length > 0) && <VideoResultNode key={task.task_id} input={input}
      {...(locale ? { locale } : {})} {...(sessionId ? { sessionId } : {})}
      node={{ data: { assets: clips.length ? clips : [done!], ...(done && clips.length ? { film: done } : {}), seq: node.data.seq } }}/>}
    {(error || readError || task?.error) && <div role="alert">
      {error || readError || <details><summary>{zh ? '生成失败 · 查看原因' : 'Generation failed · Details'}</summary>{task?.error}</details>}
      <button type="button" onClick={reload}>{zh ? '刷新' : 'Reload'}</button></div>}
    {!active && <div className="ig-film-row ig-plan-actions">
      {task ? <>
        {clips.map(c => <button type="button" disabled={busy} key={c.id} onClick={() => void run(c.shotIndex! - 1)}>
          <RotateCw size={13}/>{zh ? '重做第 ' + c.shotIndex + ' 段' : 'Redo ' + c.shotIndex}</button>)}
        <button type="button" disabled={busy} onClick={() => void run()}>{zh ? '另存为草稿' : 'New version'}</button>
        {resumable && <button type="button" className="ig-primary" disabled={busy} onClick={() => void resume()}>{zh ? '继续完成（不重新生成）' : 'Finish without regenerating'}</button>}
        {missing && <button type="button" className="ig-primary" disabled={busy} onClick={() => void run(-1)}>{zh ? '补齐缺失片段' : 'Fill gaps'}</button>}
      </> : <>
        <button type="button" disabled={busy} onClick={() => setEditing(version)}><PanelsTopLeft size={15}/>{zh ? '去工作台微调' : 'Open in Studio'}</button>
        <button type="button" className="ig-primary" disabled={busy} onClick={() => void run()}><Sparkles size={15}/>
          {busy ? '…' : zh ? '生成 ' + (count - (plan.reuse?.length ?? 0)) + ' 段' : 'Generate'}</button>
      </>}
    </div>}
    {editing && <StudioDialog initialPlan={editing} zh={zh} close={() => {
      setEditing(undefined)
      setChoice(undefined)
      reload()
    }}/>}
  </section>
}
