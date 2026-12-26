import type { UiLanguage } from './locale-language.js'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, ChevronDown, Clapperboard, Copy, Download, Film, Frame, Layers, LoaderCircle, Play, RefreshCw, Sparkles, PanelsTopLeft, ArrowLeft, RotateCw } from 'lucide-react'
import { IMPORT_ROUTE, imageUrlFor, previewUrlFor, thumbUrlFor, VIDEO_RATIOS, videoUrl, type VideoHistoryAsset, type VideoStudioInput, type VideoStudioTask } from '../shared.js'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { running, studioEntries, studioSelection, useStudioVideos, planRequest, usePlanStatus, videoInputFromAsset, videoRequest } from './video-studio-state.js'
import { VideoClipStrip, VideoThumbnail } from './video-view.js'
import { VIDEO_STUDIO_STYLE } from './video-studio-style.js'
import { FrameGrabFailure, grabVideoFrame } from './frame-grab.js'

import { durationRange, inputError, sameShot, splitDuration, totalSeconds, type VideoPlan } from '../video-plan.js'
import { videoCapability } from '../video-capabilities.js'
import { lintStoryboard } from '../video-lint.js'
import { DurationPicker, ShotBoard, repartition, type ShotFrames } from './video-board.js'
import { buildInitialFramesDraft } from './canvas/canvas-video-workflow.js'

type Slot = 'reference' | 'firstFrame' | 'lastFrame'
type ModeId = 'text' | 'first' | 'first-last' | 'reference'
type PickTarget = { slot: Slot } | { shot: number }

function Elapsed({ task }: { task: VideoStudioTask }) {
  const [now, setNow] = useState(Date.now)
  const start = useRef(now - task.elapsed_seconds * 1000)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const seconds = Math.max(0, Math.floor((now - start.current) / 1000))
  return <span>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
}

interface StudioProps {
  lang: UiLanguage
  initialImage?: VideoStudioInput['reference']
  initialFrames?: ImageAttachmentRef[] | undefined
  initialPrompt?: string
  initialSource?: { asset: VideoHistoryAsset; parentId?: string }
  workspaceId?: string | undefined
  initialPlan?: VideoPlan
  onReturn?: ((plan?: VideoPlan) => void) | undefined
  onSendFrameToCanvas?: ((attachment: ImageAttachmentRef, prompt: string) => void) | undefined
}

function localDraft(key: string, fallback: VideoStudioInput): VideoStudioInput {
  try {
    const input = JSON.parse(sessionStorage.getItem(key) ?? 'null') as VideoStudioInput | null
    if (input && typeof input.prompt === 'string' && typeof input.size === 'string'
      && (!input.shots || Array.isArray(input.shots) && Array.isArray(input.shotSeconds) && input.shotSeconds.length === input.shots.length)) return input
  } catch { /* storage may be disabled */ }
  return fallback
}

export function VideoStudio({ lang, initialImage, initialFrames, initialPrompt = '', initialSource, workspaceId, initialPlan, onReturn, onSendFrameToCanvas }: StudioProps) {
  const zh = lang === 'zh'
  const { items, tasks, channels, defaultSource, error, reload } = useStudioVideos(zh)
  const storageKey = 'dsh-ig-video-draft:' + (workspaceId ?? 'local')
  const destination = workspaceId ? { workspaceId } : {}
  const empty = { prompt: initialPrompt, size: '9:16', ...destination }
  const [previous, setPrevious] = useState<{ draft: VideoStudioInput; plan?: VideoPlan | undefined } | undefined>(() =>
    initialSource || initialImage || (initialFrames && initialFrames.length > 0) ? { draft: localDraft(storageKey, empty) } : undefined)
  const [draft, update] = useState<VideoStudioInput>(() => initialPlan?.input ?? (initialImage
    ? { ...empty, reference: initialImage, provider: 'google', size: initialImage.width >= initialImage.height ? '16:9' : '9:16' }
    : initialFrames && initialFrames.length > 0
    ? buildInitialFramesDraft(initialFrames, workspaceId)
    : initialSource
    ? { ...videoInputFromAsset(initialSource.asset), ...destination }
    : initialPrompt || onReturn ? empty : localDraft(storageKey, empty)))
  const [plan, setPlan] = useState(initialPlan)
  const [custom, setCustom] = useState<string>()
  const [selected, setSelected] = useState(initialSource?.parentId ?? initialSource?.asset.id ?? '')
  const [partId, setPartId] = useState(initialSource?.parentId ? initialSource.asset.id : '')
  function select(id: string) {
    setSelected(id)
    setPartId('')
  }
  const [editing, edit] = useState(!!draft.shots)
  const [submitting, setSubmitting] = useState(false)
  const [failure, setFailure] = useState('')
  const [referenceBusy, setReferenceBusy] = useState(false)
  const [broken, setBroken] = useState('')
  const lock = useRef(false)
  const draftRef = useRef<VideoStudioInput>(draft)
  const editor = useRef<HTMLTextAreaElement>(null)
  const referenceInput = useRef<HTMLInputElement>(null)
  const videoElRef = useRef<HTMLVideoElement | null>(null)
  const preferred = draft.provider ? draft.provider === 'openai-compat' ? 'openai-compat:' + draft.channel : draft.provider : defaultSource
  const current = preferred ? channels?.find(c => c.id === preferred) : channels?.length === 1 ? channels[0] : undefined
  const range = durationRange(current?.provider, current?.model)
  const { prompt, size, shots, shotSeconds } = draft
  const input: VideoStudioInput = current
    ? (() => {
      const { channel: _channel, ...withoutChannel } = draftRef.current
      return { ...withoutChannel, provider: current.provider, ...(current.provider === 'openai-compat' && current.channel ? { channel: current.channel } : {}) }
    })()
    : draft
  const total = totalSeconds(input)
  const invalid = inputError(input, range)
  const reused = plan?.model === current?.model ? (plan?.reuse ?? []).filter(i => sameShot(plan!.input, input, i)) : []
  const requests = (shots?.length ?? 1) - reused.length
  const tracked = usePlanStatus(plan?.task ? plan.id : undefined)
  const result = tracked.plan ?? plan
  const latest = result?.task
  const duplicate = tasks.some(t => running(t) && t.prompt === prompt.trim() && (t.provider ?? 'openai-compat') === current?.provider
    && t.reference?.attachmentId === draft.reference?.attachmentId
    && t.firstFrame?.attachmentId === draft.firstFrame?.attachmentId
    && t.lastFrame?.attachmentId === draft.lastFrame?.attachmentId
    && t.channel === current.channel && t.size === size && t.seconds === draft.seconds && JSON.stringify(t.shots) === JSON.stringify(shots)
    && JSON.stringify(t.shotSeconds) === JSON.stringify(shotSeconds))
  const pendingChange = custom !== undefined && Number(custom) !== total
  const reference = draft.reference
  const image = reference ?? draft.firstFrame ?? draft.lastFrame
  const [unreadable, setUnreadable] = useState('')
  const [pick, setPick] = useState<PickTarget>({ slot: 'reference' })
  const [continuations, setContinuations] = useState<Record<number, string>>({})
  const [mode, setMode] = useState<ModeId>()
  const channelCapability = (channel: { provider?: VideoStudioInput['provider']; model: string; capabilities?: { frames: 'none' | 'first' | 'first-last'; reference: boolean } } | undefined) => {
    if (channel?.capabilities) {
      return {
        duration: { min: 1, max: 99, step: 1 },
        frames: channel.capabilities.frames,
        reference: channel.capabilities.reference,
        imageTypes: ['image/jpeg', 'image/png', 'image/webp'] as const,
      }
    }
    return videoCapability(channel?.provider, channel?.model)
  }
  const slotSupported = (channel: { provider?: VideoStudioInput['provider']; model: string; capabilities?: { frames: 'none' | 'first' | 'first-last'; reference: boolean } } | undefined, slot: Slot) => {
    const support = channelCapability(channel)
    return slot === 'reference' ? support?.reference === true
      : slot === 'lastFrame' ? support?.frames === 'first-last'
      : support !== undefined && support.frames !== 'none'
  }
  const slotMode: ModeId = reference ? 'reference' : draft.lastFrame ? 'first-last'
    : draft.firstFrame || draft.shotFrames?.some(Boolean) ? 'first' : 'text'
  // An explicit choice stays until the draft holds an image it cannot take.
  const modeKept = mode === undefined ? false
    : mode === 'text' ? slotMode === 'text'
    : mode === 'reference' ? slotMode === 'reference' || slotMode === 'text'
    : mode === 'first' ? slotMode === 'first' || slotMode === 'text'
    : slotMode !== 'reference' && !draft.shotFrames?.some(Boolean)
  const frameMode: ModeId = modeKept ? mode! : slotMode
  const modeMissing = frameMode === 'first-last' ? !draft.lastFrame
    : frameMode === 'first' ? !draft.firstFrame && !draft.shotFrames?.some(Boolean)
    : frameMode === 'reference' ? !reference : false
  const slotLabel = (slot: Slot) => slot === 'reference' ? (zh ? '参考图' : 'reference images')
    : slot === 'firstFrame' ? (zh ? '首帧' : 'a first frame') : (zh ? '尾帧' : 'a last frame')
  function fallbackImage(img: HTMLImageElement) {
    if (!image) return
    const src = imageUrlFor(image)
    if (img.getAttribute('src') === src) setUnreadable(image.attachmentId)
    else img.src = src
  }
  const slotIssue = (slot: Slot) => {
    const value = draft[slot]
    if (!value) return ''
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(value.mediaType)) return zh ? '请使用 PNG、JPEG 或 WebP 图片。' : 'Use a PNG, JPEG or WebP image.'
    if (value.attachmentId === unreadable) return zh ? '图片加载失败，请移除后重新选择。' : 'Remove and reselect the unavailable image.'
    if (channels && !slotSupported(current, slot)) {
      const capable = channels.filter(channel => channel.configured && slotSupported(channel, slot)).map(channel => channel.label)
      const label = slotLabel(slot)
      return capable.length
        ? (zh ? '请切换到支持' + label + '的渠道：' : 'Choose a channel that supports ' + label + ': ') + capable.join(zh ? '、' : ', ') + (zh ? '，或移除该图片。' : ', or remove the image.')
        : (zh ? '当前渠道不支持' + label + '，请移除该图片。' : 'This channel does not support ' + label + '. Remove the image.')
    }
    return ''
  }
  const combinationIssue = reference && (draft.firstFrame || draft.lastFrame)
    ? (zh ? '首帧或尾帧不能和参考图同时使用。' : 'A first or last frame cannot be combined with a reference image.')
    : draft.lastFrame && !draft.firstFrame ? (zh ? '尾帧需要同时提供首帧。' : 'A last frame needs a first frame as well.')
    : draft.lastFrame && shots ? (zh ? '尾帧只适用于单段视频，请改用每镜首帧。' : 'A last frame needs a single clip. Give each shot its own first frame.') : ''
  const imageIssue = slotIssue('reference') || slotIssue('firstFrame') || slotIssue('lastFrame') || combinationIssue
  const ready = !imageIssue && !modeMissing && current?.configured && !invalid && !pendingChange && !submitting && !referenceBusy && !duplicate && !error
  const clips = useMemo(() => studioEntries(items, latest ? [latest, ...tasks] : tasks), [items, latest, tasks])
  const { entry, partIndex } = studioSelection(clips, selected, partId)
  const showReference = !!image && !selected
  const clip = entry ?? (onReturn || showReference ? undefined : clips[0])
  const task = clip?.task
  const parts = clip?.parts
  const activeIndex = clip?.asset || task ? partIndex : Math.max(0, partIndex)
  const asset = parts?.[activeIndex] ?? clip?.asset
  const previewPrompt = parts?.[activeIndex]?.prompt ?? clip?.asset?.storyboard?.prompt ?? asset?.prompt ?? clip?.prompt ?? ''
  const board = editing && !!shots
  const states = zh
    ? { submitting: '正在提交', processing: '视频生成中', downloading: '正在保存', failed: '生成失败', timeout: '生成超时', completed: '已完成' }
    : { submitting: 'Submitting', processing: 'Generating', downloading: 'Saving', failed: 'Failed', timeout: 'Timed out', completed: 'Completed' }
  const example = zh ? '一列红色小火车沿海岸驶过，夕阳洒在海面，镜头从山坡缓缓拉远。'
    : 'A little red train travels along the coast. The camera pulls back from the hillside at sunset.'
  useEffect(() => {
    if (!onReturn) {
      try { sessionStorage.setItem(storageKey, JSON.stringify(draft)) } catch { /* optional */ }
    }
  }, [storageKey, draft, onReturn])
  useEffect(() => {
    if (latest && !running(latest)) reload()
  }, [latest?.status])
  function change(value: VideoStudioInput) {
    draftRef.current = value
    setPrevious(undefined)
    if (value.shots !== shots || value.shotSeconds !== shotSeconds || value.provider !== draft.provider) setCustom(undefined)
    update(value)
    setFailure('')
    if (value.shots !== shots) edit(!!value.shots)
  }
  function usePrompt(text: string) {
    change({ ...draft, prompt: text })
    editor.current?.focus()
  }
  async function uploadImage(file: File): Promise<ImageAttachmentRef> {
    const form = new FormData()
    form.append('images', file, file.name || 'video-image.' + file.type.slice('image/'.length))
    const response = await fetch(IMPORT_ROUTE, { method: 'POST', credentials: 'same-origin', body: form })
    if (!response.ok) throw new Error('HTTP ' + String(response.status))
    const payload = await response.json() as { images?: { attachment?: ImageAttachmentRef }[] }
    const attachment = payload.images?.[0]?.attachment
    if (!attachment) throw new Error(zh ? '图片上传失败，请重试。' : 'The image could not be uploaded. Try again.')
    return attachment
  }
  async function addReferenceFile(file: File | undefined, target: PickTarget = { slot: 'reference' }) {
    if (!file || referenceBusy || lock.current) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setFailure(zh ? '请选择 PNG、JPEG 或 WebP 图片。' : 'Choose a PNG, JPEG, or WebP image.')
      return
    }
    if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
      setFailure(zh ? '图片不能超过 10MB。' : 'The image must be 10 MB or smaller.')
      return
    }
    lock.current = true
    setReferenceBusy(true)
    setFailure('')
    const uploadStart = { provider: draft.provider, channel: draft.channel, size: draft.size }
    try {
      const attachment = await uploadImage(file)
      const ratio = attachment.width === attachment.height ? '16:9' : attachment.width > attachment.height ? '16:9' : '9:16'
      const now = draftRef.current
      if ('shot' in target) {
        const frames = [...now.shotFrames ?? (now.shots ?? []).map(() => null)]
        frames[target.shot] = attachment
        change({ ...now, shotFrames: frames })
        return
      }
      const slot = target.slot
      const next: VideoStudioInput = { ...now }
      next[slot] = attachment
      if (now.size === uploadStart.size) next.size = ratio
      const refChannel = channels?.find(channel => channel.configured && slotSupported(channel, slot))
      const latestChannel = channels?.find(channel => channel.id === (now.provider === 'openai-compat' ? 'openai-compat:' + now.channel : now.provider))
      if (refChannel && uploadStart.provider === now.provider && uploadStart.channel === now.channel
        && !slotSupported(latestChannel, slot)) {
        delete next.channel
        Object.assign(next, { provider: refChannel.provider, ...(refChannel.channel ? { channel: refChannel.channel } : {}) })
      }
      change(next)
      setSelected('')
    } catch (cause) {
      setFailure((cause as Error).message || (zh ? '图片上传失败，请重试。' : 'Image upload failed.'))
    } finally {
      setReferenceBusy(false)
      lock.current = false
    }
  }
  const previousClip = (index: number) => latest?.clips?.find(clip => clip.shotIndex === index)
  const staleFrame = (index: number) => continuations[index] !== undefined && previousClip(index)?.id !== continuations[index]
  function frameFailure(cause: unknown): string {
    const code = cause instanceof FrameGrabFailure ? cause.code : ''
    if (code === 'cross-origin') return zh ? '视频不在当前站点，无法抽帧。' : 'The video is not on this origin, so its frames cannot be read.'
    if (code === 'size') return zh ? '抽出的画面超过 10MB，无法保存。' : 'The frame is larger than 10 MB.'
    if (code === 'load' || code === 'seek') return zh ? '视频加载或定位超时，请重试。' : 'The video did not load or seek in time. Try again.'
    return (cause as Error).message || (zh ? '抽帧失败。' : 'Could not read a frame.')
  }
  function setShotFrame(index: number, attachment: ImageAttachmentRef | null) {
    const now = draftRef.current
    const frames = [...now.shotFrames ?? (now.shots ?? []).map(() => null)]
    frames[index] = attachment
    change({ ...now, shotFrames: frames })
  }
  // Manual continuation: read the last frame of the previous shot's finished clip.
  async function continueFromPrevious(index: number) {
    const source = previousClip(index)
    if (!source) {
      setFailure(zh ? '上一镜还没有生成完成。' : 'The previous shot is not finished yet.')
      return
    }
    if (referenceBusy || lock.current) return
    lock.current = true
    setReferenceBusy(true)
    setFailure('')
    try {
      const { blob } = await grabVideoFrame(videoUrl(source.id))
      const attachment = await uploadImage(new File([blob], 'shot-' + (index + 1) + '-tail.jpg', { type: blob.type }))
      setShotFrame(index, attachment)
      setContinuations(current => ({ ...current, [index]: source.id }))
    } catch (cause) {
      setFailure(frameFailure(cause))
    } finally {
      setReferenceBusy(false)
      lock.current = false
    }
  }
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null
      const plainText = event.clipboardData?.getData('text/plain') ?? ''
      if (target?.matches('textarea, input, [contenteditable="true"]') || target?.isContentEditable) {
        if (plainText.trim()) return
      }
      const image = Array.from(event.clipboardData?.items ?? [])
        .filter(item => item.kind === 'file' && ['image/png', 'image/jpeg', 'image/webp'].includes(item.type))
        .map(item => item.getAsFile()).find((item): item is File => item !== null)
      if (!image) return
      event.preventDefault()
      void addReferenceFile(image, frameMode === 'first-last' ? { slot: draft.firstFrame ? 'lastFrame' : 'firstFrame' } : frameMode === 'first' ? { slot: 'firstFrame' } : { slot: 'reference' })
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  })
  function reuseSettings(source: VideoHistoryAsset) {
    change({ ...videoInputFromAsset(source), ...destination })
    setPrevious({ draft, plan })
    setCustom(undefined)
    setPlan(undefined)
  }
  function setChannel(id: string) {
    const next = channels?.find(c => c.id === id)
    if (!next) return
    const { channel: _channel, ...base } = draft
    change({ ...base, provider: next.provider, ...(next.provider === 'openai-compat' && next.channel ? { channel: next.channel } : {}) })
  }
  async function submit(generate = true) {
    if (!current || !ready || lock.current) return
    lock.current = true
    setPrevious(undefined)
    setSubmitting(true)
    setFailure('')
    let saved: VideoPlan | undefined
    try {
      const prior = plan?.task ? undefined : plan
      saved = await planRequest(prior?.id ?? crypto.randomUUID(), { action: 'save', input, model: current.model, revision: prior?.revision ?? 0 })
      setPlan(saved)
      if (generate) {
        const created = await planRequest(saved.id, { action: 'generate', revision: saved.revision })
        setPlan(created)
        select(created.task!.task_id)
        edit(false)
        if (!onReturn) {
          try { sessionStorage.setItem(storageKey + ':last', created.id) } catch { /* optional */ }
        }
      }
      onReturn?.(saved)
    } catch (cause) {
      if (saved) {
        const recovered = await planRequest(saved.id, { action: 'read' }).catch(() => undefined)
        if (recovered?.task) {
          setPlan(recovered)
          select(recovered.task.task_id)
          edit(false)
          onReturn?.(recovered)
          return
        }
      }
      setFailure((cause as Error).message + (zh ? '。请先检查任务，避免重复提交。' : '. Check recent tasks before resubmitting.'))
    } finally {
      reload()
      setSubmitting(false)
      lock.current = false
    }
  }
  // Finishing accepted upstream work is free and never submits a request.
  async function resumeTask(target: VideoStudioTask) {
    try {
      if (target.planId) await planRequest(target.planId, { action: 'resume' })
      else await videoRequest('?resume=' + encodeURIComponent(target.task_id), { method: 'POST' })
      setFailure('')
    } catch (cause) { setFailure((cause as Error).message) }
    finally {
      reload()
      tracked.reload()
    }
  }
  async function fork(old: VideoPlan, redo?: number) {
    try {
      const next = await planRequest(old.id, { action: 'fork', revision: old.revision, ...(redo === undefined ? {} : { redo }) })
      setPlan(next)
      change(next.input)
      edit(!!next.input.shots)
    } catch (cause) { setFailure((cause as Error).message) }
  }
  const support = channelCapability(current)
  const modeOptions: { id: ModeId; label: string; enabled: boolean; reason: string }[] = [
    { id: 'text', label: zh ? '文生' : 'Text', enabled: true, reason: '' },
    { id: 'first', label: zh ? '首帧' : 'First frame', enabled: support !== undefined && support.frames !== 'none',
      reason: zh ? '当前渠道不支持首帧图生视频。' : 'This channel does not support a first frame.' },
    { id: 'first-last', label: zh ? '首尾帧' : 'First + last', enabled: support?.frames === 'first-last' && !shots,
      reason: shots ? (zh ? '首尾帧只适用于单段视频。' : 'A last frame needs a single clip.')
        : (zh ? '当前渠道不支持尾帧。' : 'This channel does not support a last frame.') },
    { id: 'reference', label: zh ? '参考图' : 'Reference', enabled: support?.reference === true,
      reason: zh ? '当前渠道不支持参考图。' : 'This channel does not support reference images.' },
  ]
  const chosen = modeOptions.find(option => option.id === frameMode)
  const modeReason = chosen && !chosen.enabled ? chosen.reason : ''
  const slots = (['reference', 'firstFrame', 'lastFrame'] as const).filter(slot => draft[slot])
  const missingSlot: Slot | undefined = frameMode === 'first-last' ? (draft.lastFrame ? undefined : 'lastFrame')
    : frameMode === 'first' ? (draft.firstFrame ? undefined : 'firstFrame')
    : reference ? undefined : 'reference'
  const slotTitle = (slot: Slot) => slot === 'reference'
    ? (shots ? (zh ? '所有分镜共用参考图' : 'Reference for all shots') : (zh ? '视频参考图' : 'Video reference'))
    : slot === 'firstFrame' ? (shots ? (zh ? '未单独设置首帧的分镜共用' : 'Shared first frame') : (zh ? '首帧' : 'First frame'))
    : (zh ? '尾帧' : 'Last frame')
  const slotHint = (slot: Slot) => slot === 'reference' ? (zh ? '生成时随提示词发送，不锁定首帧' : 'Sent with your prompt. First frame may vary.')
    : slot === 'firstFrame' ? (zh ? '这一段从这张图开始。' : 'The clip starts on this image.')
    : (zh ? '这一段在这张图结束。' : 'The clip ends on this image.')
  function chooseMode(id: ModeId) {
    setMode(id)
    const { reference: _reference, firstFrame: _firstFrame, lastFrame: _lastFrame, shotFrames, ...rest } = draftRef.current
    const carried = draftRef.current.reference ?? draftRef.current.firstFrame
    const next: VideoStudioInput = { ...rest }
    if (id === 'first' && shotFrames) next.shotFrames = shotFrames
    if (carried && id === 'reference') next.reference = carried
    if (carried && (id === 'first' || id === 'first-last')) next.firstFrame = carried
    change(next)
  }
  function removeSlot(slot: Slot) {
    const next: VideoStudioInput = { ...draft }
    delete next[slot]
    change(next)
  }
  function clearShotFrame(index: number) {
    setShotFrame(index, null)
    setContinuations(current => {
      const { [index]: _dropped, ...rest } = current
      return rest
    })
  }
  const issues = useMemo(() => lintStoryboard(input, range), [input, range])
  const shotFrames: ShotFrames = {
    supported: support !== undefined && support.frames !== 'none',
    busy: referenceBusy,
    frameOf: index => draft.shotFrames?.[index] ?? draft.firstFrame,
    upload: index => { setPick({ shot: index }); referenceInput.current?.click() },
    fromPrevious: index => { void continueFromPrevious(index) },
    canContinue: index => !!previousClip(index),
    clear: clearShotFrame,
    stale: staleFrame,
  }
  const multiTimes = splitDuration(range, total || Math.max(10, range.min * 2), 2) ?? [range.min, range.min]
  const props = { zh, input: draft, range, update: change }

  return <section className="dsh-ig-workbench ig-vs">
    <style>{VIDEO_STUDIO_STYLE}</style>
    <div className="ig-vs-grid">
      <aside className="ig-vs-history">
        <header>{zh ? '最近' : 'Recent'}<button type="button" aria-label={zh ? '刷新' : 'Refresh'} onClick={reload}><RefreshCw size={14} /></button></header>
        <div className="ig-vs-list">
          {!clips.length && <span className="ig-vs-none">{zh ? '暂无记录' : 'No clips'}</span>}
          {clips.map(({ id, asset, parts, task, prompt }) => {
            const cover = asset ?? (!task ? parts?.[0] : undefined)
            const count = parts?.length ? parts.length + (zh ? ' 段' : ' clips') : ''
            const label = count ? count + ' · ' + prompt : prompt
            return <button type="button" key={id} title={label} aria-label={label} aria-pressed={id === clip?.id} onClick={() => { select(id); edit(false) }}>
              {cover ? <>
                <VideoThumbnail asset={cover} />
                {count && <span className="ig-vs-stack"><Layers size={11} />{count}</span>}
                {asset && <span><Play size={10} fill="currentColor" />{Number(asset.seconds.toFixed(1))}s</span>}
              </> : task && <>
                {running(task) ? <LoaderCircle className="ig-vs-spin" size={18} /> : <AlertCircle size={18} />}
                {states[task.status]}
              </>}
            </button>
          })}
        </div>
      </aside>
      <div className="ig-vs-preview">
        {board ? <>
          <header><b><PanelsTopLeft size={16}/>{zh ? '镜头设计' : 'Shots'}</b>
            {clip && <button type="button" onClick={() => edit(false)}><Play size={14}/>{zh ? '查看作品' : 'Preview'}</button>}
          </header>
          <ShotBoard {...props} reused={reused} frames={shotFrames} issues={issues}/>
        </> : <>
        <header>
          <b><Film size={16} />{showReference ? zh ? '参考图预览' : 'Reference' : zh ? '视频预览' : 'Preview'}</b>
          {shots && <button type="button" onClick={() => edit(true)}><PanelsTopLeft size={14}/>{zh ? '分镜' : 'Shots'}</button>}
          {asset && !onReturn ? <button type="button" disabled={submitting} onClick={() => reuseSettings(asset)}>
            <Copy size={14} />{zh ? '复用设置' : 'Reuse settings'}</button>
            : clip && <button type="button" onClick={() => usePrompt(previewPrompt)}><Copy size={14} />{zh ? '复用提示词' : 'Use prompt'}</button>}
          {asset && onSendFrameToCanvas !== undefined && (
            <button
              type="button"
              disabled={referenceBusy}
              onClick={() => {
                if (referenceBusy || lock.current) return
                lock.current = true
                setReferenceBusy(true)
                setFailure('')
                const atSeconds = videoElRef.current && Number.isFinite(videoElRef.current.currentTime) && videoElRef.current.currentTime > 0.05
                  ? videoElRef.current.currentTime
                  : undefined
                void grabVideoFrame(videoUrl(asset.id), atSeconds)
                  .then(({ blob }) => uploadImage(new File([blob], `frame-${asset.id}.jpg`, { type: blob.type || 'image/jpeg' })))
                  .then(attachment => onSendFrameToCanvas(attachment, asset.prompt))
                  .catch(cause => setFailure(frameFailure(cause)))
                  .finally(() => { setReferenceBusy(false); lock.current = false })
              }}
            >
              <Frame size={14} />{zh ? '抽帧到画布' : 'Frame to canvas'}
            </button>
          )}
          {asset && <a href={videoUrl(asset.id) + '&download=1'} download={'video-' + asset.id + '.mp4'}><Download size={15} />{zh ? '下载' : 'Download'}</a>}
        </header>
        <div className="ig-vs-stage">
          {showReference ? <img key={image!.attachmentId} className="ig-vs-still" src={previewUrlFor(image!)} onError={e => fallbackImage(e.currentTarget)} alt={zh ? '视频参考图' : 'Video reference'} />
            : asset ? <video ref={videoElRef} key={asset.id} src={videoUrl(asset.id)} controls playsInline preload="metadata" aria-label={asset.prompt} onError={() => setBroken(asset.id)} />
            : task ? <div className="ig-vs-message" role="status">
              {running(task) ? <LoaderCircle className="ig-vs-spin" size={34} /> : <AlertCircle size={34} />}
              <strong>{states[task.status]} {task.progress !== undefined && task.progress + '%'} · {running(task) ? <Elapsed key={task.task_id} task={task} /> : task.elapsed_seconds + 's'}</strong>
              {task.shot_count && <span>{zh ? '分镜' : 'Shots'} {task.finished_shots ?? 0} / {task.shot_count}</span>}
              <span>{task.error ?? (task.status === 'downloading'
                ? (zh ? '正在保存到素材库' : 'Saving to your library') + (task.downloadedBytes ? ' · ' + (task.downloadedBytes / 1048576).toFixed(2) + ' MB' : '')
                : (zh ? '可以离开此页面，DSH 会继续生成。' : 'DSH will keep working if you leave this page.'))}</span>
              {task.resumable && !running(task) && <button type="button" onClick={() => void resumeTask(task)}>
                <RotateCw size={14} />{zh ? '继续完成（不重新生成）' : 'Finish without regenerating'}</button>}
              <small>{task.model} · {task.size}{task.seconds ? ' · ' + task.seconds + 's' : ''}</small>
            </div> : <div className="ig-vs-message">
              <div className="ig-coast" aria-hidden="true">
                <svg viewBox="0 0 320 160" fill="none">
                  <circle cx="215" cy="67" r="35" fill="#ffe9b0"/>
                  <path d="M0 83L76 46 124 67 150 65 205 90 291 45 320 51V110H0" fill="#af7982"/>
                  <path d="M0 83L46 68 104 91 149 78 191 96 269 73 320 79V105H0" fill="#6c6481"/>
                  <path d="M0 96H320V160H0" fill="#7591a0"/>
                  <path d="M177 100h59m-51 6h31m-11 10h27m-20 5h36M138 115h26" stroke="#ffd6a0" strokeWidth="2"/>
                  <path d="M0 90L31 95 60 124 130 156H0M320 87L277 106 253 135 190 160H320" fill="#454562"/>
                  <path d="M-12 92H330M32 94V160M92 96V160M152 96V160M212 96V160M272 95V160" stroke="#30364f" strokeWidth="5"/>
                  <path d="M0 105L44 130 105 144 145 160H0M320 116L270 125 196 160H320" fill="#2e344b"/>
                  {[73,104,135,166].map(x=><g key={x}><rect x={x} y="78" width="30" height="12" rx="2" fill="#b93b34"/><path d={'M'+(x+3)+' 83h22'} stroke="#ffe0a5" strokeWidth="4" strokeDasharray="5 3"/></g>)}
                  <path d="M86 30l6 3 7-5m8 12 5 2 5-4" stroke="#593844" strokeWidth="1.8"/>
                </svg>
              </div>
              <strong>{zh ? '从一段描述开始' : 'Start with a scene'}</strong>
              <span>{zh ? '写下画面里的动作和镜头变化，生成后在这里播放。' : 'Describe the action and camera movement. Play the result here.'}</span>
              <button type="button" onClick={() => usePrompt(example)}><Sparkles size={14} />{zh ? '试试「海边列车」' : 'Try “Coastal train”'}</button>
            </div>}
        </div>
        {clip && parts && <VideoClipStrip key={clip.id} assets={parts} index={activeIndex} zh={zh}
          select={id => { setSelected(clip.id); setPartId(id) }}
          overview={clip.asset || task ? {
            label: clip.asset ? (zh ? '成片' : 'Film') : (zh ? '任务' : 'Task'),
            show: () => select(clip.id),
          } : undefined} />}
        {clip && <div className="ig-vs-info">
          {asset && <span>{asset.model} · {asset.width} × {asset.height} · {asset.seconds}s · {(asset.bytes / 1048576).toFixed(1)} MB</span>}
          {asset && broken === asset.id && <div role="alert">{zh ? '视频加载失败，请检查源文件是否已移动、删除或修改。' : 'Check whether the video was moved, deleted or changed.'}</div>}
          {parts ? <details key={asset?.id ?? clip.id} className="ig-vs-prompt">
            <summary><span>{zh ? '提示词' : 'Prompt'}</span><span>{previewPrompt}</span><ChevronDown size={14} /></summary>
            <div>{previewPrompt}</div>
          </details> : <div>{previewPrompt}</div>}
          {(asset ?? task)?.warnings.map((warning, i) => <div key={i} role="note">{zh ? warning.replace(/^Requested (.+), received (.+)\.$/, '请求 $1，实际生成 $2。') : warning}</div>)}
        </div>}
        {result?.task && clip?.id === result.task.task_id && !running(result.task) && <div className="ig-takes">
          {result.task.clips?.map(c => <button type="button" key={c.id} onClick={() => void fork(result, c.shotIndex! - 1)}>
            <RotateCw size={12}/>{zh ? '重做第 ' + c.shotIndex + ' 段' : 'Redo shot ' + c.shotIndex}</button>)}
          {result.task.error && !result.task.resumable && !!result.task.clips?.length && (result.task.finished_shots ?? 0) < (result.task.shot_count ?? 0) &&
            <button type="button" onClick={() => void fork(result, -1)}>{zh ? '只补未完成片段' : 'Retry missing shots'}</button>}
        </div>}
        </>}
      </div>
      <form onSubmit={event => { event.preventDefault(); void submit() }}>
        <header><b><Clapperboard size={16} />{zh ? '视频创作' : 'Create video'}</b>
          {onReturn && <button type="button" onClick={() => onReturn()}><ArrowLeft size={14}/>{zh ? '返回对话' : 'Back to chat'}</button>}</header>
        {previous && <div className="ig-vs-handoff" role="status">
          <span>{reference && !shots ? zh ? '已带入参考图' : 'Reference loaded' : shots ? zh ? '已带入 ' + shots.length + ' 段分镜' : shots.length + ' shots loaded'
            : zh ? '已带入视频设置' : 'Video settings loaded'}</span>
          <small>{size}{total ? ' · ' + total + 's' : ''}</small>
          <button type="button" onClick={() => {
            setPlan(previous.plan)
            setCustom(undefined)
            change(previous.draft)
          }}>{zh ? '撤销' : 'Undo'}</button>
        </div>}
        <div className="ig-vs-settings">
          <input ref={referenceInput} type="file" accept="image/png,image/jpeg,image/webp" hidden
            onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; void addReferenceFile(file, pick) }} />
          <div className="ig-modes">
            <button type="button" aria-pressed={!shots} onClick={() => change(repartition(draft, total ? [Math.min(total, range.max)] : [], zh))}>
              <Film size={15}/>{zh ? '单段' : 'Single'}</button>
            <button type="button" aria-pressed={!!shots} onClick={() => shots ? edit(true) : change(repartition(draft, multiTimes, zh))}>
              <PanelsTopLeft size={15}/>{zh ? '分镜' : 'Storyboard'}</button>
          </div>
          <label>{zh ? '生成渠道' : 'Channel'}
            <select disabled={!channels?.length} value={current?.id ?? ''} onChange={event => setChannel(event.target.value)}>
              {!current && <option value="">{channels?.length ? (zh ? '请选择生成渠道' : 'Choose a channel') : channels ? (zh ? '未配置渠道' : 'No channels') : (zh ? '加载中…' : 'Loading…')}</option>}
              {channels?.map(c => <option value={c.id} key={c.id}>{c.label} · {c.model}</option>)}
            </select>
          </label>
          {channels && !current?.configured && <div role="note">{preferred && !current
            ? zh ? '原生成渠道已不可用，请重新选择。' : 'The original channel is unavailable. Choose another.'
            : !current && channels.length > 1
            ? zh ? '请为本次生成选择视频渠道，或在设置中指定默认渠道。' : 'Choose a video channel for this request or set a default in settings.'
            : zh ? '请在插件设置中为一个渠道或厂商填写视频模型、地址和 API Key。' : 'Set a video model, address and API key for a channel or provider in the plugin settings.'}</div>}
          <div className="ig-modes ig-frame-modes">
            {modeOptions.map(option => <button type="button" key={option.id} aria-pressed={frameMode === option.id}
              disabled={!option.enabled && frameMode !== option.id} title={option.enabled ? undefined : option.reason}
              onClick={() => chooseMode(option.id)}>
              {option.label}</button>)}
          </div>
          {modeReason && <div role="note">{modeReason}</div>}
          {modeMissing && <div role="note">{zh ? '这个模式还需要添加图片，添加后才能生成。' : 'This mode still needs an image before you can generate.'}</div>}
          {slots.map(slot => <div className="ig-vs-reference" key={slot}>
            <button type="button" title={zh ? '预览图片' : 'Preview image'} onClick={() => { select(''); edit(false) }}>
              <img key={draft[slot]!.attachmentId} src={thumbUrlFor(draft[slot]!, 128)} alt={slotLabel(slot)}
                onLoad={() => setUnreadable('')} onError={e => fallbackImage(e.currentTarget)} />
            </button>
            <div><strong>{slotTitle(slot)}</strong><small>{slotHint(slot)}</small></div>
            <button type="button" onClick={() => removeSlot(slot)}>{zh ? '移除' : 'Remove'}</button>
          </div>)}
          {imageIssue && <div role="alert">{imageIssue}</div>}
          {missingSlot && <div className="ig-vs-reference-add">
            <button type="button" disabled={referenceBusy} onClick={() => { setPick({ slot: missingSlot }); referenceInput.current?.click() }}>
              {referenceBusy ? <LoaderCircle className="ig-vs-spin" size={14} /> : <Sparkles size={14} />}
              {missingSlot === 'lastFrame' ? (zh ? '添加尾帧' : 'Add last frame')
                : missingSlot === 'firstFrame' ? (zh ? '添加首帧' : 'Add first frame')
                : (zh ? '添加参考图' : 'Add reference image')}
            </button>
            <small>{missingSlot === 'reference'
              ? (zh ? '也可以直接 Ctrl+V 粘贴。当前图片会随提示词发送，暂不保证严格首帧。' : 'You can also paste with Ctrl+V. The image is sent with the prompt and is not guaranteed to be an exact first frame.')
              : (zh ? '也可以直接 Ctrl+V 粘贴。这一段从这张图开始。' : 'You can also paste with Ctrl+V. The clip starts on this image.')}</small>
          </div>}
          <label>{shots ? zh ? '公共提示词' : 'Shared prompt' : zh ? '提示词' : 'Prompt'}
            <textarea ref={editor} rows={4} maxLength={8000} value={prompt} onChange={e => change({ ...draft, prompt: e.target.value })}
              placeholder={zh ? '描述主体、动作、环境和镜头运动…' : 'Subject, action, setting and camera movement…'}
              onKeyDown={e => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  void submit()
                }
              }} />
          </label>
          <div className="ig-vs-count">
            {asset && !board && !onReturn ? <button type="button" onClick={() => usePrompt(previewPrompt)}>{zh ? '仅复用提示词' : 'Use prompt only'}</button>
              : <button type="button" onClick={() => usePrompt(example)}>{zh ? '填入示例' : 'Use example'}</button>}
            {prompt.length} / 8000</div>
          <fieldset>
            <legend>{zh ? '画面比例' : 'Aspect ratio'}</legend>
            <div>{VIDEO_RATIOS.filter(ratio => current?.provider !== 'google' || ratio === '16:9' || ratio === '9:16').map(ratio => <button type="button" key={ratio} aria-pressed={size === ratio} onClick={() => change({ ...draft, size: ratio })}>
              <i style={{ aspectRatio: ratio.replace(':', '/'), width: ratio === '9:16' ? 9 : 15 }} />{ratio}
            </button>)}</div>
          </fieldset>
          <DurationPicker key={current?.id} {...props} custom={custom} setCustom={setCustom}/>
          {shots && !board && <button type="button" className="ig-edit-shots" onClick={() => edit(true)}>
            <PanelsTopLeft size={14}/>{zh ? '编辑分镜' : 'Edit shots'} · {shotSeconds?.join(' + ')}s</button>}
          {invalid === 'ratio' && current?.provider === 'google' && <div role="alert">{zh ? 'Gemini Omni 只支持 16:9 或 9:16，请重新选择画面比例。' : 'Gemini Omni supports only 16:9 or 9:16. Choose one of them.'}</div>}
          {invalid === 'time' && <div role="alert">{zh ? '时长超出当前模型范围，请调整秒数或分镜数。' : 'Adjust the duration or number of shots for this model.'}</div>}
          {invalid === 'shot' && <div role="alert">{zh ? '请为每段填写 1–2000 字的描述。' : 'Provide 1–2000 characters per shot.'}</div>}
          {tracked.error && <button type="button" onClick={tracked.reload}>{zh ? '重新查询任务' : 'Check task again'}</button>}
          {(error || failure) && <div role="alert">{error || failure}</div>}
        </div>
        <footer>
          <small>{pendingChange ? (zh ? '请应用自定义时长，或收起取消' : 'Apply or close custom duration first') : shots ? (shotFrames.supported
            ? (zh ? '各段独立生成后拼接；给每镜设首帧，衔接会更稳。' : 'Joined clips may differ in motion. A first frame per shot keeps them closer.')
            : (zh ? '各段独立生成后拼接，动作可能不连续。' : 'Joined clips may differ in motion.')) : (zh ? '实际时长以成片为准，按渠道计费' : 'Actual length and cost depend on the provider.')}</small>
          {onReturn && initialPlan && <button className="ig-save" type="button" disabled={!ready} onClick={() => void submit(false)}>
            {zh ? '保存并返回对话' : 'Save and return to chat'}</button>}
          <button disabled={!ready} type="submit"><Sparkles size={16} />{duplicate ? (zh ? '此视频正在生成' : 'Already generating') : submitting ? (zh ? '正在提交…' : 'Submitting…')
            : shots ? (zh ? '生成 ' + requests + ' 段 · ' + requests + ' 次请求' : 'Generate · ' + requests + ' requests') : (zh ? '生成视频' : 'Generate video')}</button>
        </footer>
      </form>
    </div>
  </section>
}
