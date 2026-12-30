import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { parseUpdate, type Parameter, type ParameterChanges } from '../channel-update.js'
import { UPDATE_KIND } from '../shared.js'
import { instruction, validGoal, type ChannelAssistant, type ChannelTask, type DispatchState } from './channel-assistant.js'
import type { ConversationNodeDefinitionLike } from './image-result-node.js'
import type { LocaleService } from './gallery-view.js'
import { pickLocaleText, uiLanguage, type UiLanguage } from './locale-language.js'

const labels: Record<Parameter, [string, string]> = {
  model: ['模型', 'Model'], editModel: ['编辑模型', 'Edit model'], editFormat: ['编辑格式', 'Edit format'],
  editSizeMode: ['编辑尺寸', 'Edit size'], outputFormat: ['输出格式', 'Output format'], background: ['背景', 'Background'],
  generationQuality: ['生成质量', 'Quality'], resolution: ['分辨率', 'Resolution'], googleNative: ['Google 原生协议', 'Google native API'],
  watermark: ['水印', 'Watermark'], prompt_extend: ['提示词扩写', 'Prompt expansion'], seed: ['随机种子', 'Seed'],
}

function formatValue(value: ParameterChanges[Parameter], zh: boolean) {
  if (typeof value === 'boolean') return value ? (zh ? '开' : 'On') : (zh ? '关' : 'Off')
  if (value === 'opaque' || value === 'transparent') return zh ? (value === 'opaque' ? '不透明' : '透明') : value
  if (value === 'jpeg' || value === 'png') return value.toUpperCase()
  return String(value ?? (zh ? '默认' : 'Default'))
}

export function changeSummary(key: Parameter, before: ParameterChanges, after: ParameterChanges, zh: boolean) {
  return labels[key][zh ? 0 : 1] + ' ' + formatValue(before[key], zh) + ' → ' + formatValue(after[key], zh)
}

interface LaunchProps {
  assistant?: ChannelAssistant | undefined
  mode: 'image' | 'video'
  lang: UiLanguage
  task?: ChannelTask | undefined
  repair?: { proposalId: string; channel: string; revision: number; status: string }
  blocked?: boolean | undefined
}

export function AssistantAction({ assistant, mode, lang, task, repair, blocked }: LaunchProps) {
  const [open, setOpen] = useState(false)
  const [doc, setDoc] = useState('')
  const [goal, setGoal] = useState('')
  const [workspace, setWorkspace] = useState('')
  const [state, setState] = useState<DispatchState | 'invalid' | 'copied' | 'manual' | 'insecure'>()
  const [manual, setManual] = useState('')
  const zh = lang === 'zh'
  const title = !task && !repair
    ? pickLocaleText(lang, { zh: '让 AI 自动适配新渠道', en: 'Ask AI to add provider', fr: "Demander à l’IA d’ajouter un canal", ru: 'Попросить ИИ добавить канал' })
    : task?.failure || repair ? pickLocaleText(lang, { zh: 'AI 排查', en: 'Diagnose with AI', fr: 'Diagnostic IA', ru: 'Диагностика ИИ' })
      : pickLocaleText(lang, { zh: 'AI 帮我配置', en: 'Set up with AI', fr: 'Configurer avec l’IA', ru: 'Настроить с ИИ' })
  const spaces = open ? assistant?.workspaces() : undefined
  const selected = workspace || spaces?.selected || ''
  const busy = state === 'pending'
  const invalidGoal = !!task && !validGoal(goal)
  const submitted = state === 'submitted' || state === 'draft' || state === 'check-session'
  const messages = {
    insecure: zh ? '当前浏览器无法安全创建请求。请用 HTTPS 或本机地址打开 DSH。' : 'Cannot create a secure request. Open DSH over HTTPS or localhost.',
    invalid: zh ? '请填写公开 HTTPS 文档链接，去掉账号、查询参数和锚点。' : 'Use a public HTTPS docs URL without credentials, query or fragment.',
    unavailable: zh ? '当前 DSH 无法直接发送，可复制请求。' : 'Direct send unavailable. Copy the request instead.',
    occupied: zh ? '目标会话已有内容，已停止发送。' : 'Session in use. Nothing sent.',
    pending: zh ? '正在打开新会话…' : 'Opening a session…',
    submitted: zh ? '已提交，请在新会话中查看建议。' : 'Submitted. See the new conversation.',
    draft: zh ? '已填入新会话，请在对话中发送。' : 'Review and send the draft in the new conversation.',
    'check-session': zh ? '未收到确认，请查看新会话，避免重复发送。' : 'Check the new conversation before retrying.',
    copied: zh ? '已复制请求' : 'Request copied',
    manual: zh ? '请手动复制请求' : 'Copy the request below',
  }
  const send = async (copy: boolean) => {
    if (busy || blocked || submitted || invalidGoal) return
    let text: string
    if (typeof globalThis.crypto?.randomUUID !== 'function') { setState('insecure'); return }
    const request = globalThis.crypto.randomUUID()
    try {
      text = instruction(mode, request, task, doc.trim(), { lang, goal }) + (zh ? '' : '\nReply in ' + lang + '.')
      if (repair && /^[a-z0-9_-]{1,80}$/i.test(repair.channel) && /^[a-f0-9-]{36}$/i.test(repair.proposalId)) {
        text += ' This is a failed setup. Ask for public docs if needed and use propose_custom_channel to revise it. ' +
          JSON.stringify({ proposal_id: repair.proposalId, channel_id: repair.channel, revision: repair.revision, status: repair.status })
      }
    } catch { setState('invalid'); return }
    if (copy || !assistant) {
      if (task) assistant?.remember(request, task)
      try { await navigator.clipboard.writeText(text); setState('copied') }
      catch { setState('manual'); setManual(text) }
      return
    }
    setState('pending')
    setState(await assistant.send(selected, text, request, task))
  }
  const copy = state === 'unavailable' || !assistant || !spaces?.items.length
  return <>
    <button type="button" className="dsh-ig-btn-secondary dsh-ig-ai-trigger" aria-expanded={open}
      onClick={() => { setOpen(!open); if (!submitted) setState(undefined) }}>
      <Sparkles size={13} aria-hidden="true" />{title}
    </button>
    {open && <div className="dsh-ig-ai-guide" role="region" aria-label={title}>
      {blocked ? <span>{zh ? '请先完成当前修改，避免切换会话时丢失草稿。' : 'Finish pending edits before leaving settings.'}</span> : <>
        <span>{zh ? '会将以下内容发到 DSH 新会话，可能消耗对话额度。请勿填写密钥、接口地址或报错原文。' : 'Sends the details below to a new DSH chat. Usage may be billed. Omit keys, endpoints and raw errors.'}</span>
        {task && <span>{[task.provider, ...(Object.keys(task.values) as Parameter[]).map(k =>
          labels[k][zh ? 0 : 1] + ' ' + formatValue(task.values[k], zh)), task.failure].filter(Boolean).join(' · ')}</span>}
        {task && !submitted && <input type="text" className="dsh-ig-input" aria-label={zh ? '配置目标' : 'Configuration goal'}
          maxLength={180} value={goal} disabled={busy} aria-invalid={invalidGoal} autoComplete="off"
          placeholder={task.provider === 'seedream' && mode === 'image'
            ? (zh ? '想怎么改？例如，只把输出格式改成 PNG' : 'What should change? For example, only switch to PNG')
            : (zh ? '想达到什么效果？留空让 AI 先问你' : 'Describe your goal or leave blank for AI to ask')}
          onKeyDown={e => { if (e.key === 'Enter') e.preventDefault() }}
          onChange={e => { setGoal(e.target.value); setState(undefined) }} />}
        {invalidGoal && <span role="alert">{zh ? '请只描述目标，移除疑似密钥、链接或日志。' : 'Describe the goal without possible keys, links or logs.'}</span>}
        {!submitted && <div className="dsh-ig-assistant-controls">
          {!!spaces?.items.length && !spaces.selected && <select className="dsh-ig-input" value={selected} onChange={e => setWorkspace(e.target.value)} aria-label={zh ? '工作空间' : 'Workspace'}>
            <option value="">{zh ? '选择工作空间' : 'Select workspace'}</option>
            {spaces.items.map(w => <option key={w.workspaceId} value={w.workspaceId}>{w.title}</option>)}
          </select>}
          <input type="text" inputMode="url" onKeyDown={e => { if (e.key === 'Enter') e.preventDefault() }} className="dsh-ig-input" aria-label={zh ? '公开文档链接' : 'Public documentation URL'} value={doc} disabled={busy}
            placeholder={zh ? '厂商公开文档链接（选填）' : 'Provider documentation URL (optional)'}
            onChange={e => { setDoc(e.target.value); setState(undefined) }} />
          <button className="dsh-ig-save" type="button" disabled={busy || invalidGoal || (!copy && !selected)} onClick={() => { void send(copy) }}>
            {copy ? (zh ? '复制请求' : 'Copy request') : (zh ? '发送给 DSH' : 'Send to DSH')}
          </button>
        </div>}
        {state && <span role="status">{messages[state]}</span>}
        {state === 'manual' && <textarea readOnly value={manual} className="dsh-ig-input" />}
      </>}
    </div>}
  </>
}

type Proposal = ReturnType<typeof parseUpdate> & { seq: number }
function extract(event: Parameters<typeof channelUpdateDefinition.match>[0]): Proposal | undefined {
  const data = event.data
  if (!['tool/result', 'tool/ptc-dispatch'].includes(event.type) || data.isError) return
  try {
    const meta = data.meta as { kind?: string } | undefined
    if (meta?.kind === UPDATE_KIND) return { ...parseUpdate(meta), seq: event.seq }
    if (data.name === 'propose_channel_update' && Array.isArray(data.content)) {
      const text = data.content.find(b => b?.type === 'text')?.text
      if (typeof text === 'string') return { ...parseUpdate(JSON.parse(text)), seq: event.seq }
    }
  } catch { return }
}

export const channelUpdateDefinition: ConversationNodeDefinitionLike<Proposal> = {
  kind: UPDATE_KIND, target: 'chat',
  match(event) {
    const parsed = extract(event)
    return parsed ? { id: parsed.request, role: 'start' } : null
  },
  start(_prev, { event }) { return extract(event)! },
  update({ state }, { event }) { return extract(event) ?? state },
  buildViewNode({ key, id, state }) {
    return state ? { key, id, kind: UPDATE_KIND, target: 'chat', location: { kind: 'session' },
      anchorSeq: state.seq, visibility: 'visible', data: state } : null
  },
}

export function ChannelUpdateCard({ node, assistant, locale }: { node: { data: Proposal }; assistant: ChannelAssistant; locale?: LocaleService }) {
  return <Review key={node.data.seq} proposal={node.data} assistant={assistant} zh={uiLanguage(locale?.getSnapshot?.().active) === 'zh'} />
}

function Review({ proposal, assistant, zh }: { proposal: Proposal; assistant: ChannelAssistant; zh: boolean }) {
  const { request, changes } = proposal
  const task = assistant.lookup(request)
  const [skip, setSkip] = useState<string[]>([])
  const [status, setStatus] = useState('')
  const fields = (Object.keys(changes) as Parameter[]).filter(k => !task ||
    (task.allowed.includes(k) && task.values[k] !== changes[k]))
  const selected: ParameterChanges = Object.fromEntries(fields.filter(k => !skip.includes(k)).map(k => [k, changes[k]]))
  const formatConflict = task?.hasFormatConflict(selected)
  return <section className="dsh-ig-ai-guide">
    <strong>{zh ? '建议修改' : 'Suggested settings'}{task && ' · ' + task.provider}</strong>
    {fields.map(k => <label key={k} className="dsh-ig-change">
      <input type="checkbox" checked={!skip.includes(k)} disabled={!task || !!status}
        onChange={e => setSkip(e.target.checked ? skip.filter(v => v !== k) : [...skip, k])} />
      {task ? changeSummary(k, task.values, changes, zh) : labels[k][zh ? 0 : 1] + ' ' + formatValue(changes[k], zh)}
    </label>)}
    {task && fields.length > 0 && !status && <button type="button" className="dsh-ig-save" disabled={formatConflict || !Object.keys(selected).length}
      onClick={() => setStatus(assistant.review(request, selected)
        ? (zh ? '已送回设置页' : 'Returned to settings')
        : (zh ? '无法打开设置，未应用。' : 'Unable to open settings. No changes applied.'))}>
      {zh ? '应用所选并返回设置' : 'Apply selected and open settings'}
    </button>}
    <span role="status">{status || (!task ? (zh ? '请求已结束，无法重复应用。' : 'Request closed.') :
      formatConflict ? (zh ? '所选模型会自动选择编辑格式。请取消勾选「编辑格式」后再应用。'
        : 'The selected model sets the edit format automatically. Uncheck “Edit format” to apply the model.') :
      !fields.length ? (zh ? '没有可应用的改动' : 'No applicable changes') : '')}</span>
  </section>
}
