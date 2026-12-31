import { FloatingFocusManager, FloatingPortal } from '@floating-ui/react'
import { useStudioPanel } from '../studio-panel.js'
import { useEffect, useMemo, useRef, useState, type FC, type ReactNode } from 'react'
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  Clapperboard,
  ListVideo,
  PanelsTopLeft,
  Image as ImageIcon,
  ImagePlus,
  LoaderCircle,
  Plus,
  RotateCw,
  Scissors,
  Settings2,
  Sparkles,
  Star,
  X,
} from 'lucide-react'
import {
  studioProfileForModel,
  thumbUrlFor,
  type StudioConfigResponse,
  type VideoStudioState,
} from '../../shared.js'
import { videoCapability } from '../../video-capabilities.js'
import {
  activeImageChoice,
  activeVideoChannel,
  imageModelChoices,
  videoParameters,
  type ImageDraft,
  type ImageGenerationOptions,
  type VideoDraft,
} from './canvas-composer.js'
import {
  deleteFavoritePrompt,
  getFavoriteFolders,
  getFavoritePrompts,
  subscribeFavorites,
  type FavoriteFolder,
  type FavoritePrompt,
} from '../gallery-store.js'
import { pickLocaleText, type UiLanguage } from '../locale-language.js'
import { studioProfileLabel } from '../studio-helpers.js'
import type {
  CanvasImageNode,
  CanvasImageNodeData,
  CanvasPromptNode,
  CanvasVideoNode,
  CanvasVideoNodeData,
} from './canvas-types.js'
import {
  composeEffectivePrompt,
  resolveUpstreamInputs,
  type ResolvedUpstreamInputs,
} from './canvas-video-workflow.js'

import { ImageTools, InputImages, useReferenceInput } from './canvas-image-tools.js'
import { CanvasStoryboard } from './canvas-storyboard.js'
import type { MediaPicker } from './canvas-dialog.js'
import { clipInput, imageOutput, reusableShots, videoImageIssue, videoIssue } from './canvas-output.js'

const IMAGE_RATIOS = ['1:1', '16:9', '9:16', '4:3', '3:4'] as const

function imageNodeThumb(node: CanvasImageNode): string | undefined {
  if (node.data.src.length > 0) return node.data.src
  if (node.data.attachment !== undefined) return thumbUrlFor(node.data.attachment, 64)
  return undefined
}

function promptNodeThumb(node: CanvasPromptNode): string | undefined {
  if (node.data.imageSrc && node.data.imageSrc.length > 0) return node.data.imageSrc
  if (node.data.attachment !== undefined) return thumbUrlFor(node.data.attachment, 64)
  return undefined
}

const emptyInputs = resolveUpstreamInputs('', [], [])

function channelSupportsFrames(
  channel: NonNullable<VideoStudioState['channels']>[number] | undefined,
  slot: 'first' | 'last',
): boolean {
  if (channel === undefined) return false
  if (channel.capabilities) {
    return slot === 'last' ? channel.capabilities.frames === 'first-last' : channel.capabilities.frames !== 'none'
  }
  const cap = videoCapability(channel.provider, channel.model)
  if (cap === undefined) return false
  return slot === 'last' ? cap.frames === 'first-last' : cap.frames !== 'none'
}

const StylePickerTrigger: FC<{
  lang: UiLanguage
  allPromptNodes: readonly CanvasPromptNode[]
  attachedIds: ReadonlySet<string>
  onToggle(promptNodeId: string): void
}> = ({ lang, allPromptNodes, attachedIds, onToggle }) => {
  const { open, trigger, panel, context, root } = useStudioPanel('top-start')

  if (allPromptNodes.length === 0) return null

  return (
    <div className="dsh-ig-rf-style-picker-wrap">
      <button
        type="button"
        className={`dsh-ig-rf-chip-add${open ? ' is-open' : ''}`}
        {...trigger}
      >
        <Plus size={10} />
        <span>{pickLocaleText(lang, { zh: '角色/风格', en: 'Style' })}</span>
      </button>
      {open && (
        <FloatingPortal root={root}>
          <FloatingFocusManager context={context} modal={false}>
            <div {...panel} className="dsh-ig-rf-style-popover" aria-label={pickLocaleText(lang, { zh: '挂载角色 / 风格卡', en: 'Attach character / style' })}>
              <div className="dsh-ig-rf-style-popover-title">
                {pickLocaleText(lang, { zh: '挂载角色 / 风格卡', en: 'Attach character / style' })}
              </div>
              {allPromptNodes.map(p => {
                const active = attachedIds.has(p.id)
                const thumb = promptNodeThumb(p)
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={active}
                    className={active ? 'is-active' : ''}
                    onClick={() => onToggle(p.id)}
                  >
                    <span className="dsh-ig-rf-style-popover-thumb">
                      {thumb !== undefined ? <img src={thumb} alt="" /> : <Sparkles size={12} />}
                    </span>
                    <span className="dsh-ig-rf-style-popover-copy">
                      <strong>{p.data.title || pickLocaleText(lang, { zh: '未命名设定卡', en: 'Untitled' })}</strong>
                      <small>{p.data.prompt.trim() || pickLocaleText(lang, { zh: '暂无设定词', en: 'No prompt' })}</small>
                    </span>
                    <span className="dsh-ig-rf-style-popover-check">
                      {active ? <Check size={12} /> : null}
                    </span>
                  </button>
                )
              })}
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </div>
  )
}

const FavoritePromptPopover: FC<{
  lang: UiLanguage
  currentPrompt: string
  pickDisabled?: boolean | undefined
  onSave(text: string): void
  onPick(text: string): void
}> = ({ lang, currentPrompt, pickDisabled = false, onSave, onPick }) => {
  const panel = useStudioPanel('top-end')
  const [prompts, setPrompts] = useState<FavoritePrompt[]>([])
  const [folders, setFolders] = useState<FavoriteFolder[]>([])
  const [activeFolder, setActiveFolder] = useState('')

  useEffect(() => {
    if (!panel.open) return
    let active = true
    const load = () => {
      void Promise.all([getFavoritePrompts(), getFavoriteFolders()]).then(([nextPrompts, nextFolders]) => {
        if (!active) return
        const promptFolders = nextFolders.filter(folder => folder.kind === 'prompt')
        setPrompts(nextPrompts)
        setFolders(promptFolders)
        setActiveFolder(prev => (prev !== '' && !promptFolders.some(folder => folder.id === prev) ? '' : prev))
      })
    }
    load()
    const unsubscribe = subscribeFavorites(load)
    return () => { active = false; unsubscribe() }
  }, [panel.open])

  const trimmed = currentPrompt.trim()
  const filtered = activeFolder === '' ? prompts : prompts.filter(item => item.folderId === activeFolder)
  const label = pickLocaleText(lang, { zh: '收藏提示词', en: 'Saved prompts', fr: 'Prompts enregistrés', ru: 'Сохранённые промпты' })
  const short = pickLocaleText(lang, { zh: '收藏', en: 'Saved', fr: 'Favoris', ru: 'Избранное' })

  return (
    <>
      <button
        type="button"
        {...panel.trigger}
        title={label}
        aria-label={label}
        aria-expanded={panel.open}
      >
        <Star size={14} aria-hidden="true" />
        <span>{short}</span>
      </button>
      {panel.open && (
        <FloatingPortal root={panel.root}>
          <FloatingFocusManager context={panel.context} modal={false}>
            <div {...panel.panel} className="dsh-ig-rf-fav-popover nodrag nopan" aria-label={label}>
              <div className="dsh-ig-rf-fav-head">
                <strong>{label}</strong>
                {trimmed.length > 0 && (
                  <button
                    type="button"
                    className="dsh-ig-rf-fav-save-action"
                    onClick={() => { onSave(trimmed) }}
                  >
                    <Star size={12} aria-hidden="true" />
                    <span>{pickLocaleText(lang, { zh: '收藏当前', en: 'Save current', fr: 'Enregistrer', ru: 'Сохранить' })}</span>
                  </button>
                )}
              </div>
              {folders.length > 0 && (
                <div className="dsh-ig-rf-fav-folders">
                  <button
                    type="button"
                    aria-pressed={activeFolder === ''}
                    onClick={() => setActiveFolder('')}
                  >
                    {pickLocaleText(lang, { zh: '全部', en: 'All', fr: 'Tous', ru: 'Все' })}
                  </button>
                  {folders.map(folder => (
                    <button
                      type="button"
                      key={folder.id}
                      aria-pressed={activeFolder === folder.id}
                      onClick={() => setActiveFolder(activeFolder === folder.id ? '' : folder.id)}
                    >
                      {folder.name}
                    </button>
                  ))}
                </div>
              )}
              <div className="dsh-ig-rf-fav-list">
                {filtered.length === 0 ? (
                  <div className="dsh-ig-rf-fav-empty">
                    {trimmed.length > 0
                      ? pickLocaleText(lang, { zh: '暂无收藏，点右上角「收藏当前」即可保存', en: 'No saved prompts yet. Click Save current above.', fr: 'Aucun prompt enregistré.', ru: 'Нет сохранённых промптов.' })
                      : pickLocaleText(lang, { zh: '暂无收藏提示词，写好后可在此一键收藏与复用', en: 'No saved prompts yet. Write a prompt to save and reuse it here.', fr: 'Aucun prompt enregistré pour le moment.', ru: 'Пока нет сохранённых промптов.' })}
                  </div>
                ) : filtered.map(item => (
                  <div key={item.id} className="dsh-ig-rf-fav-item">
                    <button
                      type="button"
                      className="dsh-ig-rf-fav-pick"
                      disabled={pickDisabled}
                      title={item.text}
                      onClick={() => {
                        if (pickDisabled) return
                        onPick(item.text)
                        panel.setOpen(false)
                      }}
                    >
                      {item.text}
                    </button>
                    <button
                      type="button"
                      className="dsh-ig-rf-fav-del"
                      title={pickLocaleText(lang, { zh: '删除', en: 'Delete', fr: 'Supprimer', ru: 'Удалить' })}
                      aria-label={pickLocaleText(lang, { zh: '删除', en: 'Delete', fr: 'Supprimer', ru: 'Удалить' })}
                      onClick={() => { void deleteFavoritePrompt(item.id) }}
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  )
}

export interface CanvasCapsuleProps {
  storyEditorNode?: string | undefined
  onEditorOpened(): void
  picker: MediaPicker
  onCompare(nodeId: string | undefined, prompt: string, options: ImageGenerationOptions[]): void
  onOpenTasks(): void
  runningCount: number
  hidden: boolean
  lang: UiLanguage
  node: CanvasImageNode | CanvasVideoNode | CanvasPromptNode | undefined
  upstream: ResolvedUpstreamInputs | undefined
  allPromptNodes: readonly CanvasPromptNode[]
  downstreamCount: number
  studioConfig: StudioConfigResponse | null
  videoChannels: VideoStudioState['channels'] | undefined
  defaultVideoSource: string | undefined
  selectedImageTarget: string
  onClearSelection(): void
  onCreateImage(prompt: string, options: ImageGenerationOptions): void
  onCreateVideo(draft: VideoDraft): void
  focusTrigger: number
  onUpdateImageNode(nodeId: string, patch: Partial<CanvasImageNodeData>): void
  onUpdateVideoNode(nodeId: string, patch: Partial<CanvasVideoNodeData>): void
  onUpdatePromptNode(nodeId: string, patch: { title?: string | undefined; prompt?: string | undefined }): void
  onOpenPromptImagePicker(nodeId: string): void
  onClearPromptImage(nodeId: string): void
  onToggleStyleLink(promptNodeId: string, targetNodeId: string): void
  onDetachEdge(edgeId: string): void
  onSwapVideoFrames(nodeId: string): void
  onGenerateImage(nodeId: string, options: ImageGenerationOptions): void
  onGenerateVideo(nodeId: string): void
  onResumeVideo(nodeId: string): void
  onQuickCreateVideoFromImage(nodeId: string): void
  onExtractVideoFrame(nodeId: string, mode: 'tail' | 'current', chainNextVideo: boolean): void
  onOpenSettings?: (() => void) | undefined
  /** Jump to the inspiration / creation-home tab. */
  onOpenInspiration?: (() => void) | undefined
  /** Save the current prompt into the user's favorite prompts list. */
  onSaveFavoritePrompt?: ((text: string) => void) | undefined
  /** One-shot prompt injected from favorite prompts or inspiration handoff. */
  externalPrompt?: { id: number; text: string } | undefined
  /** Acknowledge that the one-shot external prompt was consumed so it is not replayed. */
  onExternalPromptApplied?: ((id: number) => void) | undefined
}

export const CanvasCapsule: FC<CanvasCapsuleProps> = ({
  hidden,
  picker,
  storyEditorNode,
  onEditorOpened,
  onCompare,
  onOpenTasks,
  runningCount,
  lang,
  node,
  upstream = emptyInputs,
  allPromptNodes,
  downstreamCount,
  studioConfig,
  videoChannels,
  defaultVideoSource,
  selectedImageTarget,
  onClearSelection,
  onCreateImage,
  onCreateVideo,
  focusTrigger,
  onUpdateImageNode,
  onUpdateVideoNode,
  onUpdatePromptNode,
  onOpenPromptImagePicker,
  onClearPromptImage,
  onToggleStyleLink,
  onDetachEdge,
  onSwapVideoFrames,
  onGenerateImage,
  onGenerateVideo,
  onResumeVideo,
  onQuickCreateVideoFromImage,
  onExtractVideoFrame,
  onOpenSettings,
  onOpenInspiration,
  onSaveFavoritePrompt,
  externalPrompt,
  onExternalPromptApplied,
}) => {
  // Unsubmitted prompts belong to the composer, not to the graph or its undo history.
  const [mode, setMode] = useState<'image' | 'video'>('image')
  const [imageDraft, setImageDraft] = useState<ImageDraft>({})
  const [videoDraft, setVideoDraft] = useState<VideoDraft>({ prompt: '', size: '16:9', seconds: '5' })
  const promptRef = useRef<HTMLTextAreaElement | null>(null)
  const previousFocusTrigger = useRef(focusTrigger)
  const appliedExternalPromptIdRef = useRef<number | null>(null)
  useEffect(() => {
    if (previousFocusTrigger.current === focusTrigger) return
    previousFocusTrigger.current = focusTrigger
    promptRef.current?.focus({ preventScroll: true })
  }, [focusTrigger])

  const isSelectedNodeBusy = node?.type === 'image'
    ? (node.data.generating !== undefined && node.data.generating.error === undefined) || node.data.pending?.status === 'running'
    : node?.type === 'video'
      ? node.data.status === 'submitting' || node.data.status === 'processing' || node.data.status === 'downloading'
      : false

  useEffect(() => {
    if (externalPrompt === undefined || appliedExternalPromptIdRef.current === externalPrompt.id) return
    appliedExternalPromptIdRef.current = externalPrompt.id
    if (node?.type === 'image') {
      if (!isSelectedNodeBusy) onUpdateImageNode(node.id, { prompt: externalPrompt.text })
    } else if (node?.type === 'video') {
      if (!isSelectedNodeBusy) onUpdateVideoNode(node.id, { prompt: externalPrompt.text })
    } else if (node?.type === 'prompt') {
      onUpdatePromptNode(node.id, { prompt: externalPrompt.text })
    } else if (mode === 'video') {
      setVideoDraft(prev => ({ ...prev, prompt: externalPrompt.text }))
    } else {
      setImageDraft(prev => ({ ...prev, prompt: externalPrompt.text }))
    }
    onExternalPromptApplied?.(externalPrompt.id)
    if (!isSelectedNodeBusy) {
      requestAnimationFrame(() => promptRef.current?.focus({ preventScroll: true }))
    }
  }, [externalPrompt, isSelectedNodeBusy, mode, node, onExternalPromptApplied, onUpdateImageNode, onUpdatePromptNode, onUpdateVideoNode])

  const zh = lang === 'zh'
  const [editor, setEditor] = useState<'story' | 'frames'>()
  useEffect(() => { setEditor(undefined) }, [node?.id, mode, hidden])
  useEffect(() => {
    if (storyEditorNode && storyEditorNode === node?.id) {
      setEditor('story')
      onEditorOpened()
    }
  }, [node?.id, storyEditorNode, onEditorOpened])
  const currentImages = (node?.type === 'image' ? node.data : imageDraft).inputImages ?? []
  const refCount = currentImages.length + upstream.referenceImages.length + upstream.styleReferenceImages.length
  const hasUpstreamRefs = refCount > 0
  const referenceInput = useReferenceInput(picker, node?.id ?? mode, currentImages, refCount, inputImages => {
    if (node?.type === 'image') onUpdateImageNode(node.id, { inputImages })
    else setImageDraft(prev => ({ ...prev, inputImages }))
  })
  const imageChoices = useMemo(
    () => imageModelChoices(studioConfig?.providers ?? [], hasUpstreamRefs ? 'edit' : 'generate'),
    [studioConfig, hasUpstreamRefs],
  )

  const attachedStyleIds = useMemo(
    () => new Set(upstream.styleNodes.map(s => s.node.id)),
    [upstream.styleNodes],
  )

  if (hidden) return null

  const imageLabel = pickLocaleText(lang, { zh: '图片', en: 'Image', fr: 'Image', ru: 'Изображение' })
  const videoLabel = pickLocaleText(lang, { zh: '视频', en: 'Video', fr: 'Vidéo', ru: 'Видео' })
  const title = node?.type === 'prompt'
    ? pickLocaleText(lang, { zh: '角色 / 风格', en: 'Character / Style', fr: 'Personnage / Style', ru: 'Персонаж / Стиль' })
    : node?.data.title || (node?.type === 'image' ? node.data.name || imageLabel : videoLabel)
  const tasksLabel = pickLocaleText(lang, { zh: '任务中心', en: 'Tasks', fr: 'Tâches', ru: 'Задачи' })
  const inspirationLabel = pickLocaleText(lang, { zh: '找灵感', en: 'Ideas', fr: 'Idées', ru: 'Идеи' })
  const applyPickedPrompt = (text: string): void => {
    if (isSelectedNodeBusy) return
    if (node?.type === 'image') onUpdateImageNode(node.id, { prompt: text })
    else if (node?.type === 'video') onUpdateVideoNode(node.id, { prompt: text })
    else if (node?.type === 'prompt') onUpdatePromptNode(node.id, { prompt: text })
    else if (mode === 'video') setVideoDraft(prev => ({ ...prev, prompt: text }))
    else setImageDraft(prev => ({ ...prev, prompt: text }))
    requestAnimationFrame(() => promptRef.current?.focus({ preventScroll: true }))
  }
  const header = (tools?: ReactNode, currentPromptText?: string, pickDisabled = false) => (
    <div className="dsh-ig-rf-composer-head">
      {node ? (
        <span className="dsh-ig-rf-composer-subject" title={title}>
          {node.type === 'prompt' ? <Sparkles size={14} /> : node.type === 'video' ? <Clapperboard size={14} /> : <ImageIcon size={14} />}
          <strong>{title}</strong>
        </span>
      ) : (
        <div className="dsh-ig-rf-composer-mode" data-mode={mode} role="group" aria-label={pickLocaleText(lang, { zh: '生成类型', en: 'Generation type', fr: 'Type de création', ru: 'Тип генерации' })}>
          <button type="button" aria-pressed={mode === 'image'} onClick={() => setMode('image')}>
            <ImageIcon size={14} />{imageLabel}
          </button>
          <button type="button" aria-pressed={mode === 'video'} onClick={() => setMode('video')}>
            <Clapperboard size={14} />{videoLabel}
          </button>
        </div>
      )}
      <div className="ig-create-tools">
        {onOpenInspiration && (
          <button type="button" title={inspirationLabel} aria-label={inspirationLabel} onClick={onOpenInspiration}>
            <Sparkles size={14} aria-hidden="true" /><span>{inspirationLabel}</span>
          </button>
        )}
        {onSaveFavoritePrompt && (
          <FavoritePromptPopover
            lang={lang}
            currentPrompt={currentPromptText ?? ''}
            pickDisabled={pickDisabled}
            onSave={onSaveFavoritePrompt}
            onPick={applyPickedPrompt}
          />
        )}
        {tools}
        <button type="button" title={tasksLabel} aria-label={tasksLabel} onClick={onOpenTasks}>
          <ListVideo size={16}/><span>{zh ? '任务' : 'Tasks'}</span>{runningCount > 0 && <em>{runningCount}</em>}
        </button>
        {node && <button type="button" className="dsh-ig-rf-composer-new" onClick={onClearSelection}>
          <Plus size={14} />{pickLocaleText(lang, { zh: '新建', en: 'New', fr: 'Créer', ru: 'Создать' })}
        </button>}
      </div>
    </div>
  )

  if (node?.type === 'prompt') {
    const refThumb = promptNodeThumb(node)
    return (
      <div className="dsh-ig-rf-capsule is-prompt nodrag nopan" onPointerDown={e => e.stopPropagation()}>
        {header(undefined, node.data.prompt)}
        <div className="dsh-ig-rf-capsule-prompt-top">
          <div className="dsh-ig-rf-capsule-thumb-slot">
            <button
              type="button"
              className="dsh-ig-rf-capsule-thumb-btn"
              title={pickLocaleText(lang, { zh: refThumb ? '更换参考图（素材库 / 画布 / 本地）' : '选择参考图（素材库 / 画布 / 本地）', en: refThumb ? 'Replace image' : 'Choose image' })}
              onClick={() => onOpenPromptImagePicker(node.id)}
            >
              {refThumb !== undefined ? <img src={refThumb} alt="" /> : <ImagePlus size={15} />}
            </button>
            {refThumb !== undefined && (
              <button
                type="button"
                className="dsh-ig-rf-capsule-thumb-clear"
                title={pickLocaleText(lang, { zh: '移除参考图', en: 'Remove image' })}
                onClick={() => onClearPromptImage(node.id)}
              >
                <X size={9} />
              </button>
            )}
          </div>
          <input
            type="text"
            className="dsh-ig-rf-capsule-title-input"
            value={node.data.title}
            placeholder={pickLocaleText(lang, { zh: '角色 / 风格卡名称', en: 'Character / style title' })}
            onChange={e => onUpdatePromptNode(node.id, { title: e.target.value })}
          />
          <span className="dsh-ig-rf-capsule-hint">
            {pickLocaleText(lang, {
              zh: `已关联 ${downstreamCount} 个节点`,
              en: `${downstreamCount} linked`,
            })}
          </span>
        </div>
        <textarea
          ref={promptRef}
          className="dsh-ig-rf-capsule-textarea"
          rows={2}
          maxLength={4000}
          value={node.data.prompt}
          placeholder={pickLocaleText(lang, {
            zh: '写下可复用的画风、光影或角色外貌设定…',
            en: 'Describe reusable style, lighting, or character traits…',
          })}
          onChange={e => onUpdatePromptNode(node.id, { prompt: e.target.value })}
        />
      </div>
    )
  }

  if (node?.type === 'image' || (!node && mode === 'image')) {
    const selected = node?.type === 'image' ? node : undefined
    const data = selected?.data ?? imageDraft
    const update = (patch: ImageDraft): void => {
      if (selected) onUpdateImageNode(selected.id, patch)
      else setImageDraft(prev => ({ ...prev, ...patch }))
    }
    const choice = activeImageChoice(imageChoices, data, selectedImageTarget)
    // A provider row can publish one capability matrix per selectable model
    // (Qwen vs Wan on Token Plan / DashScope). Narrow the profile to the model
    // the capsule actually selects before deriving ratio, quality and sizing.
    const activeImageProfile = choice === undefined ? undefined : studioProfileForModel(choice.profile, choice.model)
    const generating = selected?.data.generating
    const isBusy = (generating !== undefined && generating.error === undefined) || selected?.data.pending?.status === 'running'
    const hasImage = selected && (selected.data.src.length > 0 || selected.data.attachment !== undefined)
    const isGif = selected?.data.attachment?.mediaType === 'image/gif' || selected?.data.src.startsWith('data:image/gif')
    const ratioOpts = activeImageProfile?.ratioOptions && activeImageProfile.ratioOptions.length > 0
      ? activeImageProfile.ratioOptions
      : IMAGE_RATIOS.map(r => ({ value: r, label: r }))
    const ratio = ratioOpts.some(o => o.value === data.ratio)
      ? data.ratio!
      : (activeImageProfile?.defaultRatio && ratioOpts.some(o => o.value === activeImageProfile.defaultRatio)
        ? activeImageProfile.defaultRatio
        : ratioOpts[0]?.value ?? '16:9')
    const qualityOpts = (activeImageProfile?.provider === 'openai-compat' ? activeImageProfile.resolutionOptions?.[ratio] : undefined)
      ?? activeImageProfile?.qualityOptions ?? []
    const output = imageOutput(activeImageProfile, choice?.model ?? '', ratio, data.imageSettings, refCount, zh)
    const quality = qualityOpts.some(o => o.value === data.quality)
      ? data.quality
      : (activeImageProfile?.defaultQuality && qualityOpts.some(o => o.value === activeImageProfile.defaultQuality)
        ? activeImageProfile.defaultQuality
        : qualityOpts[0]?.value)
    const batchCount: 1 | 2 | 4 = !output.single && (data.batchCount === 2 || data.batchCount === 4) ? data.batchCount : 1
    const promptValue = data.prompt ?? ''
    const effectivePreview = composeEffectivePrompt(upstream.combinedStylePrefix, promptValue)
    const hasPrompt = promptValue.trim().length > 0 || upstream.combinedStylePrefix.length > 0
    const locked = isBusy || referenceInput.busy
    const options: ImageGenerationOptions | undefined = choice && {
      provider: choice.profile.provider,
      channel: choice.profile.channel,
      model: choice.model,
      ratio, quality, count: batchCount,
      imageSettings: data.imageSettings,
      inputImages: data.inputImages,
    }
    const canGenerate = !locked && !!options && hasPrompt && !output.issue
    const triggerGenerate = (): void => {
      if (!canGenerate || !options) return
      if (selected) onGenerateImage(selected.id, options)
      else {
        onCreateImage(promptValue, options)
        setImageDraft(prev => ({ ...prev, prompt: '' }))
      }
    }

    return (
      <div className="dsh-ig-rf-capsule nodrag nopan" onPointerDown={e => e.stopPropagation()}
        data-reference-input="" onDragOver={e => e.preventDefault()}
        onDrop={locked ? e => e.preventDefault() : referenceInput.onDrop}
        onPaste={locked ? undefined : referenceInput.onPaste}>
        {header(<ImageTools key={selected?.id ?? 'draft'} picker={picker} active={choice} choices={imageChoices}
          refs={refCount} base={options} output={output} seed={selected?.data.resultSeed} locked={locked}
          promptReady={hasPrompt} update={update} add={referenceInput.add}
          compare={jobs => onCompare(selected?.id, promptValue, jobs)} />, promptValue, isBusy)}
        {currentImages.length > 0 && <InputImages images={currentImages} zh={zh} locked={locked}
          update={inputImages => { referenceInput.clearError(); update({ inputImages }) }}/>}
        {referenceInput.busy && <small role="status">{zh ? '正在添加参考图…' : 'Adding references…'}</small>}
        {(output.issue || referenceInput.error) && <div role="alert" className="dsh-ig-rf-capsule-warn">
          {output.issue || referenceInput.error}
          {referenceInput.error && <button type="button" onClick={referenceInput.clearError}><X size={12}/></button>}
        </div>}
        {selected && (upstream.referenceImages.length > 0 || upstream.styleNodes.length > 0 || allPromptNodes.length > 0) && (
          <div className="dsh-ig-rf-capsule-chips">
            <StylePickerTrigger
              lang={lang}
              allPromptNodes={allPromptNodes}
              attachedIds={attachedStyleIds}
              onToggle={pid => onToggleStyleLink(pid, selected.id)}
            />
            {upstream.referenceImages.map(ref => {
              const thumb = imageNodeThumb(ref.node)
              return (
                <span key={ref.edgeId} className="dsh-ig-rf-chip">
                  {thumb !== undefined && <img src={thumb} alt="" />}
                  <span>{pickLocaleText(lang, { zh: '参考', en: 'Ref' })}</span>
                  <button type="button" aria-label={pickLocaleText(lang, { zh: '解除连线', en: 'Detach' })} onClick={() => onDetachEdge(ref.edgeId)}>
                    <X size={10} />
                  </button>
                </span>
              )
            })}
            {upstream.styleNodes.map(style => {
              const sThumb = promptNodeThumb(style.node)
              return (
                <span key={style.edgeId} className="dsh-ig-rf-chip is-style">
                  {sThumb !== undefined ? <img src={sThumb} alt="" /> : <Sparkles size={10} />}
                  <span>{style.node.data.title || pickLocaleText(lang, { zh: '角色/风格', en: 'Style' })}</span>
                  <button type="button" aria-label={pickLocaleText(lang, { zh: '解除连线', en: 'Detach' })} onClick={() => onDetachEdge(style.edgeId)}>
                    <X size={10} />
                  </button>
                </span>
              )
            })}
          </div>
        )}
        <textarea
          ref={promptRef}
          className="dsh-ig-rf-capsule-textarea"
          aria-keyshortcuts="Control+Enter Meta+Enter"
          aria-label={pickLocaleText(lang, { zh: '图片提示词', en: 'Image prompt', fr: 'Description de l’image', ru: 'Описание изображения' })}
          rows={2}
          maxLength={4000}
          readOnly={isBusy}
          value={promptValue}
          placeholder={hasUpstreamRefs
            ? pickLocaleText(lang, { zh: '描述如何结合参考图生成新画面…', en: 'Describe scene with references…' })
            : pickLocaleText(lang, { zh: '描述你想生成的画面…', en: 'Describe the image…' })}
          onChange={e => update({ prompt: e.target.value })}
          onKeyDown={e => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.repeat && !e.nativeEvent.isComposing) {
              e.preventDefault()
              triggerGenerate()
            }
          }}
        />
        {(upstream.combinedStylePrefix.length > 0 || upstream.styleReferenceImages.length > 0) && (
          <div className="dsh-ig-rf-capsule-preview" title={effectivePreview}>
            <span>{effectivePreview || pickLocaleText(lang, { zh: '（仅参考图）', en: '(reference only)' })}</span>
            {upstream.styleReferenceImages.length > 0 && (
              <em>{pickLocaleText(lang, { zh: `+${upstream.styleReferenceImages.length} 图`, en: `+${upstream.styleReferenceImages.length} img` })}</em>
            )}
          </div>
        )}
        <div className="dsh-ig-rf-capsule-controls">
          <div className="dsh-ig-rf-capsule-selects">
            {imageChoices.length > 0 ? (
              <select
                disabled={isBusy}
                value={choice ? imageChoices.indexOf(choice) : ''}
                onChange={e => {
                  const next = imageChoices[Number(e.target.value)]
                  if (!next) return
                  update({ generationTarget: next.target, generationModel: next.model, imageSettings: { inheritSaved: false } })
                }}
                aria-label={pickLocaleText(lang, { zh: '选择图片模型', en: 'Image model' })}
              >
                {imageChoices.map((option, index) => (
                  <option key={index} value={index}>
                    {studioProfileLabel(option.profile, lang)} · {option.label}
                  </option>
                ))}
              </select>
            ) : (
              <button
                type="button"
                className="dsh-ig-rf-capsule-link"
                onClick={() => onOpenSettings?.()}
              >
                <Settings2 size={12} />
                <span>{pickLocaleText(lang, { zh: '配置图片渠道', en: 'Configure' })}</span>
              </button>
            )}
            <select
              disabled={isBusy}
              value={ratio}
              onChange={e => update({ ratio: e.target.value })}
              aria-label={pickLocaleText(lang, { zh: '比例', en: 'Ratio' })}
            >
              {ratioOpts.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
            </select>
            {qualityOpts.length > 1 && quality !== undefined && (
              <select
                disabled={isBusy}
                value={quality}
                onChange={e => update({ quality: e.target.value })}
                aria-label={pickLocaleText(lang, { zh: '清晰度', en: 'Quality' })}
              >
                {qualityOpts.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
              </select>
            )}
            <select
              disabled={locked || output.single}
              value={String(batchCount)}
              onChange={e => {
                const n = Number(e.target.value)
                update({ batchCount: n === 2 || n === 4 ? n : 1 })
              }}
              aria-label={pickLocaleText(lang, { zh: '生成张数', en: 'Count' })}
            >
              <option value="1">{output.request.output ? 'GIF' : output.request.seed !== undefined ? 'Seed ×1' : '×1'}</option>
              <option value="2">×2</option>
              <option value="4">×4</option>
            </select>
          </div>
          <div className="dsh-ig-rf-capsule-actions">
            {hasImage && !isGif && (
              <button
                type="button"
                className="dsh-ig-rf-capsule-secondary"
                onClick={() => onQuickCreateVideoFromImage(selected.id)}
              >
                <Clapperboard size={12} />
                <span>{pickLocaleText(lang, { zh: '做视频', en: 'Video' })}</span>
              </button>
            )}
            <button
              type="button"
              className="dsh-ig-rf-capsule-primary"
              disabled={!canGenerate}
              onClick={triggerGenerate}
            >
              {generating?.unknown ? null : isBusy ? <LoaderCircle size={12} className="dsh-ig-spin" /> : <ImagePlus size={12} />}
              <span>
                {generating?.unknown ? (zh ? '待确认' : 'Unverified') : isBusy
                  ? pickLocaleText(lang, { zh: '生成中…', en: 'Generating…' })
                  : batchCount > 1
                    ? (hasImage
                      ? pickLocaleText(lang, { zh: `新版本 ×${batchCount}`, en: `New ×${batchCount}` })
                      : pickLocaleText(lang, { zh: `生成 ${batchCount} 张`, en: `Generate ×${batchCount}` }))
                    : hasImage
                      ? pickLocaleText(lang, { zh: '生成新版本', en: 'New version' })
                      : pickLocaleText(lang, { zh: '生成图片', en: 'Generate image', fr: 'Générer l’image', ru: 'Создать изображение' })}
              </span>
            </button>
          </div>
        </div>
      </div>
    )
  }

  const selected = node?.type === 'video' ? node : undefined
  const data = selected?.data ?? videoDraft
  const update = (patch: Partial<VideoDraft>): void => {
    if (selected) onUpdateVideoNode(selected.id, patch)
    else setVideoDraft(prev => ({ ...prev, ...patch }))
  }
  const status = selected?.data.status
  const isRunning = status === 'submitting' || status === 'processing' || status === 'downloading'
  const isCompleted = status === 'completed' && selected?.data.asset !== undefined
  const activeChannel = activeVideoChannel(videoChannels, defaultVideoSource, data)
  const { ratios, size: currentRatio, durations: durationOpts, custom, seconds: currentSeconds } = videoParameters(activeChannel, data)

  const videoInput = activeChannel && clipInput(data, activeChannel, composeEffectivePrompt(upstream.combinedStylePrefix, data.prompt), currentRatio, currentSeconds)
  const reused = videoInput && activeChannel ? reusableShots(data.reuseDraft, videoInput, activeChannel.model) : []
  const styleRef = upstream.styleReferenceImages[0]?.node.data
  const channelRefCapable = (activeChannel?.capabilities ?? videoCapability(activeChannel?.provider, activeChannel?.model))?.reference
  const willSendStyleRef = !!styleRef && !data.frames?.reference && !data.frames?.firstFrame && !data.frames?.lastFrame
    && !data.story?.shotFrames?.some(Boolean) && !upstream.firstFrame && !upstream.lastFrame && channelRefCapable
  const mediaType = (src = '') => /^data:(image\/[^;,]+)/i.exec(src)?.[1]?.toLowerCase()
  const linked = {
    firstFrame: !!upstream.firstFrame, lastFrame: !!upstream.lastFrame,
    mediaTypes: [upstream.firstFrame, upstream.lastFrame].map(link =>
      link?.node.data.attachment?.mediaType ?? mediaType(link?.node.data.src)),
  }
  if (willSendStyleRef) linked.mediaTypes.push(styleRef.attachment?.mediaType ?? mediaType(styleRef.imageSrc))
  const shots = data.story?.shots.length ?? 0
  const total = data.story?.shotSeconds.reduce((a, b) => a + b, 0) ?? 0
  let validationIssue = videoInput && activeChannel ? videoImageIssue(videoInput, activeChannel, zh, linked) : ''
  if (!validationIssue && upstream.lastFrame && !upstream.firstFrame && !data.frames?.firstFrame) {
    validationIssue = pickLocaleText(lang, { zh: '尾帧需要同时绑定首帧', en: 'Last frame requires a first frame' })
  } else if (!validationIssue && activeChannel && upstream.lastFrame && !channelSupportsFrames(activeChannel, 'last')) {
    validationIssue = pickLocaleText(lang, { zh: '当前渠道不支持首尾帧，请切换渠道或移除尾帧', en: 'Channel does not support last frame' })
  } else if (!validationIssue && activeChannel && upstream.firstFrame && !channelSupportsFrames(activeChannel, 'first')) {
    validationIssue = pickLocaleText(lang, { zh: '当前渠道不支持首帧图生视频，请切换渠道或移除首帧', en: 'Channel does not support first frame' })
  } else if (!validationIssue && videoChannels && !activeChannel?.configured) {
    validationIssue = pickLocaleText(lang, { zh: '请先在插件设置中配置视频生成渠道', en: 'Configure a video channel in settings first' })
  }

  const hasPrompt = data.prompt.trim().length > 0 || upstream.combinedStylePrefix.length > 0
  if (!validationIssue && videoInput && activeChannel) {
    if (upstream.lastFrame && shots) {
      validationIssue = zh ? '多镜头不支持尾帧，请解除尾帧连线' : 'Detach the last frame for storyboards'
    } else validationIssue = videoIssue({ ...videoInput, prompt: videoInput.prompt || '-' }, activeChannel, zh, linked)
  }
  const canGenerate = !isRunning && activeChannel?.configured === true && validationIssue.length === 0 && hasPrompt

  const triggerGenerate = (): void => {
    if (!canGenerate || !activeChannel) return
    if (selected) onGenerateVideo(selected.id)
    else {
      onCreateVideo({
        prompt: data.prompt,
        provider: activeChannel.provider,
        channel: activeChannel.channel,
        model: activeChannel.model,
        size: currentRatio,
        seconds: shots ? String(total) : currentSeconds,
        story: data.story,
        frames: data.frames,
      })
      setVideoDraft(prev => ({ ...prev, prompt: '', story: undefined, frames: undefined, seconds: currentSeconds }))
    }
  }

  const firstThumb = upstream.firstFrame ? imageNodeThumb(upstream.firstFrame.node) : undefined
  const lastThumb = upstream.lastFrame ? imageNodeThumb(upstream.lastFrame.node) : undefined

  return (
    <div className="dsh-ig-rf-capsule nodrag nopan" onPointerDown={e => e.stopPropagation()}>
      {header(<>
        <button type="button" title={zh ? '设置首尾帧或参考图' : 'Frame inputs'} aria-label={zh ? '设置首尾帧或参考图' : 'Frame inputs'}
          disabled={!activeChannel || isRunning} onClick={() => setEditor('frames')}><ImagePlus size={15}/><span>{zh ? '帧与参考图' : 'Frames'}</span></button>
        <button type="button" title={zh ? '分镜编排' : 'Storyboard'} aria-label={zh ? '分镜编排' : 'Storyboard'}
          disabled={!activeChannel || isRunning} onClick={() => setEditor('story')}><PanelsTopLeft size={15}/><span>{zh ? '分镜' : 'Storyboard'}</span></button>
      </>, data.prompt, isRunning)}
      {editor && activeChannel && videoInput && <CanvasStoryboard key={selected?.id ?? 'draft'} picker={picker}
        input={{ ...videoInput, prompt: data.prompt }} channel={activeChannel} initialBoard={editor === 'story'}
        planId={selected?.data.planId} reuse={data.reuseDraft} linked={linked}
        apply={draft => { update(draft); setEditor(undefined) }} close={() => setEditor(undefined)}/>}
      {(data.frames?.firstFrame || data.frames?.lastFrame || data.frames?.reference || shots > 0) &&
        <div className="ig-create-summary">
          {([data.frames?.firstFrame, data.frames?.lastFrame, data.frames?.reference]).map((ref, i) =>
            ref && <img key={i} src={thumbUrlFor(ref, 72)} alt={(zh ? ['首帧','尾帧','参考图'] : ['First','Last','Reference'])[i]}/>)}
          {data.story && <button type="button" disabled={isRunning} onClick={() => setEditor('story')}>
            <span>{shots} {zh ? '镜' : 'shots'} · {total}s</span>
            <i>{data.story.shotSeconds.map((time, i) => <b key={i} style={{ flexGrow: time }} title={time + 's'}/>)}</i>
            {reused.length > 0 && <span>{zh ? '复用 ' : 'Reused '}{reused.length}</span>}
          </button>}
        </div>}
      {selected && (upstream.firstFrame || upstream.lastFrame || upstream.styleNodes.length > 0 || allPromptNodes.length > 0 || selected?.data.stale === true) && (
        <div className="dsh-ig-rf-capsule-chips">
          <StylePickerTrigger
            lang={lang}
            allPromptNodes={allPromptNodes}
            attachedIds={attachedStyleIds}
            onToggle={pid => onToggleStyleLink(pid, selected.id)}
          />
          {upstream.firstFrame && (
            <span className="dsh-ig-rf-chip is-first">
              {firstThumb !== undefined && <img src={firstThumb} alt="" />}
              <span>{pickLocaleText(lang, { zh: '首帧', en: 'First' })}</span>
              <button type="button" aria-label={pickLocaleText(lang, { zh: '解除连线', en: 'Detach' })} onClick={() => onDetachEdge(upstream.firstFrame!.edgeId)}>
                <X size={10} />
              </button>
            </span>
          )}
          {upstream.firstFrame && upstream.lastFrame && (
            <button
              type="button"
              className="dsh-ig-rf-chip-swap"
              title={pickLocaleText(lang, { zh: '对调首尾帧', en: 'Swap first & last frame' })}
              onClick={() => onSwapVideoFrames(selected.id)}
            >
              <ArrowLeftRight size={10} />
            </button>
          )}
          {upstream.lastFrame && (
            <span className="dsh-ig-rf-chip is-last">
              {lastThumb !== undefined && <img src={lastThumb} alt="" />}
              <span>{pickLocaleText(lang, { zh: '尾帧', en: 'Last' })}</span>
              <button type="button" aria-label={pickLocaleText(lang, { zh: '解除连线', en: 'Detach' })} onClick={() => onDetachEdge(upstream.lastFrame!.edgeId)}>
                <X size={10} />
              </button>
            </span>
          )}
          {upstream.styleNodes.map(style => {
            const sThumb = promptNodeThumb(style.node)
            return (
              <span key={style.edgeId} className="dsh-ig-rf-chip is-style">
                {sThumb !== undefined ? <img src={sThumb} alt="" /> : <Sparkles size={10} />}
                <span>{style.node.data.title || pickLocaleText(lang, { zh: '角色/风格', en: 'Style' })}</span>
                <button type="button" aria-label={pickLocaleText(lang, { zh: '解除连线', en: 'Detach' })} onClick={() => onDetachEdge(style.edgeId)}>
                  <X size={10} />
                </button>
              </span>
            )
          })}
          {selected?.data.stale === true && (
            <span className="dsh-ig-rf-chip-stale">
              <i className="dsh-ig-rf-stale-dot" aria-hidden="true" />
              <span>{pickLocaleText(lang, { zh: '上游已更新', en: 'Stale' })}</span>
            </span>
          )}
        </div>
      )}

      <textarea
        ref={promptRef}
        className="dsh-ig-rf-capsule-textarea"
        aria-label={pickLocaleText(lang, { zh: '视频提示词', en: 'Video prompt', fr: 'Description de la vidéo', ru: 'Описание видео' })}
        readOnly={isRunning}
        rows={2}
        maxLength={8000}
        value={data.prompt}
        placeholder={pickLocaleText(lang, {
          zh: '描述主体动作与镜头运动…',
          en: 'Describe motion & camera move…',
        })}
        onChange={e => update({ prompt: e.target.value })}
        onKeyDown={e => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.repeat && !e.nativeEvent.isComposing) {
            e.preventDefault()
            triggerGenerate()
          }
        }}
      />

      {(upstream.combinedStylePrefix.length > 0 || upstream.styleReferenceImages.length > 0) && (() => {
        const effectiveVideoPrompt = composeEffectivePrompt(upstream.combinedStylePrefix, data.prompt)
        return (
          <div className="dsh-ig-rf-capsule-preview" title={effectiveVideoPrompt}>
            <span>{effectiveVideoPrompt}</span>
            {upstream.styleReferenceImages.length > 0 && (
              <em>
                {willSendStyleRef
                  ? pickLocaleText(lang, { zh: '+参考图', en: '+ref' })
                  : pickLocaleText(lang, { zh: '仅文字', en: 'text' })}
              </em>
            )}
          </div>
        )
      })()}

      {validationIssue.length > 0 && (
        <div className="dsh-ig-rf-capsule-warn">
          <AlertTriangle size={11} />
          <span>{validationIssue}</span>
          {!activeChannel?.configured && onOpenSettings !== undefined && (
            <button type="button" className="dsh-ig-rf-capsule-link" onClick={() => onOpenSettings()}>
              {pickLocaleText(lang, { zh: '去配置', en: 'Settings' })}
            </button>
          )}
        </div>
      )}

      <div className="dsh-ig-rf-capsule-controls">
        <div className="dsh-ig-rf-capsule-selects">
          <select
            disabled={!videoChannels?.length || isRunning}
            value={activeChannel?.id ?? ''}
            aria-label={pickLocaleText(lang, { zh: '选择视频渠道', en: 'Video channel' })}
            onChange={e => {
              const next = videoChannels?.find(c => c.id === e.target.value)
              if (next === undefined) return
              const { size: nextSize, seconds: nextSeconds } = videoParameters(next, { size: currentRatio, seconds: currentSeconds })
              update({
                provider: next.provider,
                channel: next.provider === 'openai-compat' ? next.channel : undefined,
                model: next.model,
                size: nextSize,
                seconds: shots ? String(total) : nextSeconds,
              })
            }}
          >
            {!videoChannels?.length && (
              <option value="">{videoChannels ? pickLocaleText(lang, { zh: '未配置渠道', en: 'No channels' }) : pickLocaleText(lang, { zh: '加载中…', en: 'Loading…' })}</option>
            )}
            {videoChannels?.map(c => (
              <option key={c.id} value={c.id}>
                {c.label} · {c.model}
              </option>
            ))}
          </select>

          <select
            disabled={isRunning}
            value={currentRatio}
            aria-label={pickLocaleText(lang, { zh: '画面比例', en: 'Aspect ratio' })}
            onChange={e => update({ size: e.target.value })}
          >
            {ratios.map(r => <option key={r} value={r}>{r}</option>)}
          </select>

          {!shots && <select
            disabled={isRunning}
            value={currentSeconds}
            aria-label={pickLocaleText(lang, { zh: '视频时长', en: 'Duration' })}
            onChange={e => update({ seconds: e.target.value })}
          >
            <option value="">{zh ? '自动' : 'Auto'}</option>
            {durationOpts.map(s => <option key={s} value={s}>{s}s</option>)}
            {custom.length > 0 && <optgroup label={zh ? '自定义秒数（渠道未声明范围）' : 'Custom seconds (limits unknown)'}>
              {custom.map(n => <option key={n} value={n}>{n}s</option>)}
            </optgroup>}
          </select>}
        </div>

        <div className="dsh-ig-rf-capsule-actions">
          {isCompleted && selected && (
            <button
              type="button"
              className="dsh-ig-rf-capsule-secondary"
              onClick={() => onExtractVideoFrame(selected.id, 'tail', true)}
            >
              <Scissors size={12} />
              <span>{pickLocaleText(lang, { zh: '接下一镜', en: 'Next shot' })}</span>
            </button>
          )}
          {selected?.data.resumable === true && !isRunning && (
            <button
              type="button"
              className="dsh-ig-rf-capsule-secondary is-resume"
              onClick={() => onResumeVideo(selected.id)}
            >
              <RotateCw size={12} />
              <span>{pickLocaleText(lang, { zh: '继续完成', en: 'Resume' })}</span>
            </button>
          )}
          <button
            type="button"
            className="dsh-ig-rf-capsule-primary"
            disabled={!canGenerate}
            onClick={triggerGenerate}
          >
            {isRunning ? <LoaderCircle size={12} className="dsh-ig-spin" /> : <Clapperboard size={12} />}
            <span>
              {isRunning
                ? pickLocaleText(lang, { zh: '生成中…', en: 'Generating…' })
                : shots > 0
                  ? (zh ? '生成 ' + (shots - reused.length) + ' 镜' : 'Generate ' + (shots - reused.length) + ' shots')
                : isCompleted
                  ? pickLocaleText(lang, { zh: '重新生成', en: 'Regenerate' })
                  : pickLocaleText(lang, { zh: '生成视频', en: 'Generate video', fr: 'Générer la vidéo', ru: 'Создать видео' })}
            </span>
          </button>
        </div>
      </div>
    </div>
  )
}
