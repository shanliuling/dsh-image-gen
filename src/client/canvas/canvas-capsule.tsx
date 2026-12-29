/**
 * Ultra-thin Floating Island Capsule Control Bar for the selected canvas node.
 * Keeps canvas cards clean and media-first while offering one-click `+ 角色/风格`
 * multi-card binding, inline prompt editing, transparent prompt preview, and
 * sleek pill selectors.
 */
import { useEffect, useMemo, useRef, useState, type FC } from 'react'
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  Clapperboard,
  ImagePlus,
  LoaderCircle,
  Plus,
  RotateCw,
  Scissors,
  Settings2,
  Sparkles,
  X,
} from 'lucide-react'
import {
  studioProfileConfigured,
  studioTargetKey,
  thumbUrlFor,
  VIDEO_RATIOS,
  type StudioConfigResponse,
  type StudioProvider,
  type VideoProvider,
  type VideoStudioState,
} from '../../shared.js'
import { videoCapability } from '../../video-capabilities.js'
import { durationRange } from '../../video-plan.js'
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
  type ResolvedUpstreamInputs,
} from './canvas-video-workflow.js'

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

function durationOptionsForChannel(provider: VideoProvider | undefined, model: string | undefined): string[] {
  const range = durationRange(provider, model)
  const presets = [4, 5, 6, 8, 10, 12, 15].filter(
    s => s >= range.min && s <= range.max && (s - range.min) % range.step === 0,
  )
  if (presets.length > 0) return presets.map(String)
  return [String(range.min)]
}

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
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent): void => {
      if (wrapRef.current?.contains(event.target as Node)) return
      setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  if (allPromptNodes.length === 0) return null

  return (
    <div ref={wrapRef} className="dsh-ig-rf-style-picker-wrap">
      <button
        type="button"
        className={`dsh-ig-rf-chip-add${open ? ' is-open' : ''}`}
        onClick={() => setOpen(v => !v)}
      >
        <Plus size={10} />
        <span>{pickLocaleText(lang, { zh: '角色/风格', en: 'Style' })}</span>
      </button>
      {open && (
        <div className="dsh-ig-rf-style-popover" role="menu">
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
                role="menuitemcheckbox"
                aria-checked={active}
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
      )}
    </div>
  )
}

export interface CanvasCapsuleProps {
  lang: UiLanguage
  node: CanvasImageNode | CanvasVideoNode | CanvasPromptNode
  upstream: ResolvedUpstreamInputs
  allPromptNodes: readonly CanvasPromptNode[]
  downstreamCount: number
  studioConfig: StudioConfigResponse | null
  videoChannels: VideoStudioState['channels'] | undefined
  defaultVideoSource: string | undefined
  selectedImageTarget: string
  onSelectImageTarget(targetKey: string): void
  focusTrigger: number
  onUpdateImageNode(nodeId: string, patch: Partial<CanvasImageNodeData>): void
  onUpdateVideoNode(nodeId: string, patch: Partial<CanvasVideoNodeData>): void
  onUpdatePromptNode(nodeId: string, patch: { title?: string | undefined; prompt?: string | undefined }): void
  onOpenPromptImagePicker(nodeId: string): void
  onClearPromptImage(nodeId: string): void
  onToggleStyleLink(promptNodeId: string, targetNodeId: string): void
  onDetachEdge(edgeId: string): void
  onSwapVideoFrames(nodeId: string): void
  onGenerateImage(nodeId: string, options: { provider: StudioProvider; channel?: string | undefined; model: string; ratio: string; quality?: string | undefined; count: 1 | 2 | 4 }): void
  onGenerateVideo(nodeId: string): void
  onResumeVideo(nodeId: string): void
  onQuickCreateVideoFromImage(nodeId: string): void
  onExtractVideoFrame(nodeId: string, mode: 'tail' | 'current', chainNextVideo: boolean): void
  onOpenSettings?: (() => void) | undefined
}

export const CanvasCapsule: FC<CanvasCapsuleProps> = ({
  lang,
  node,
  upstream,
  allPromptNodes,
  downstreamCount,
  studioConfig,
  videoChannels,
  defaultVideoSource,
  selectedImageTarget,
  onSelectImageTarget,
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
}) => {
  const promptRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    if (focusTrigger <= 0) return
    promptRef.current?.focus()
  }, [focusTrigger, node.id])

  const imageProviders = useMemo(() => {
    const all = studioConfig?.providers ?? []
    const configured = all.filter(p => studioProfileConfigured(p, 'generate'))
    if (upstream.referenceImages.length > 0 || upstream.styleReferenceImages.length > 0) {
      const editable = all.filter(p => studioProfileConfigured(p, 'edit'))
      if (editable.length > 0) return editable
    }
    return configured
  }, [studioConfig, upstream.referenceImages.length, upstream.styleReferenceImages.length])

  const activeImageProfile = useMemo(() => {
    const match = imageProviders.find(p => studioTargetKey(p.provider, p.channel) === selectedImageTarget)
    return match ?? imageProviders[0]
  }, [imageProviders, selectedImageTarget])

  const attachedStyleIds = useMemo(
    () => new Set(upstream.styleNodes.map(s => s.node.id)),
    [upstream.styleNodes],
  )

  if (node.type === 'prompt') {
    const refThumb = promptNodeThumb(node)
    return (
      <div className="dsh-ig-rf-capsule is-prompt nodrag nopan" onPointerDown={e => e.stopPropagation()}>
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

  if (node.type === 'image') {
    const isBusy = (node.data.generating !== undefined && node.data.generating.error === undefined) || node.data.pending?.status === 'running'
    const hasImage = node.data.src.length > 0 || node.data.attachment !== undefined
    const isGif = node.data.attachment?.mediaType === 'image/gif' || node.data.src.startsWith('data:image/gif')
    const ratioOpts = activeImageProfile?.ratioOptions && activeImageProfile.ratioOptions.length > 0
      ? activeImageProfile.ratioOptions
      : IMAGE_RATIOS.map(r => ({ value: r, label: r }))
    const ratio = ratioOpts.some(o => o.value === node.data.ratio)
      ? node.data.ratio!
      : (activeImageProfile?.defaultRatio && ratioOpts.some(o => o.value === activeImageProfile.defaultRatio)
        ? activeImageProfile.defaultRatio
        : ratioOpts[0]?.value ?? '16:9')
    const qualityOpts = activeImageProfile?.qualityOptions ?? []
    const quality = qualityOpts.some(o => o.value === node.data.quality)
      ? node.data.quality
      : (activeImageProfile?.defaultQuality && qualityOpts.some(o => o.value === activeImageProfile.defaultQuality)
        ? activeImageProfile.defaultQuality
        : qualityOpts[0]?.value)
    const batchCount: 1 | 2 | 4 = node.data.batchCount === 2 || node.data.batchCount === 4 ? node.data.batchCount : 1
    const promptValue = node.data.prompt ?? ''
    const hasUpstreamRefs = upstream.referenceImages.length > 0 || upstream.styleReferenceImages.length > 0
    const effectivePreview = composeEffectivePrompt(upstream.combinedStylePrefix, promptValue)
    const hasPrompt = promptValue.trim().length > 0 || upstream.combinedStylePrefix.length > 0
    const canGenerate = !isBusy && activeImageProfile !== undefined && hasPrompt

    const triggerGenerate = (): void => {
      if (!canGenerate || activeImageProfile === undefined) return
      const isEdit = hasUpstreamRefs
      const model = isEdit && activeImageProfile.editModel ? activeImageProfile.editModel : activeImageProfile.model
      onGenerateImage(node.id, {
        provider: activeImageProfile.provider,
        ...(activeImageProfile.channel === undefined ? {} : { channel: activeImageProfile.channel }),
        model,
        ratio,
        ...(quality === undefined ? {} : { quality }),
        count: batchCount,
      })
    }

    return (
      <div className="dsh-ig-rf-capsule nodrag nopan" onPointerDown={e => e.stopPropagation()}>
        {(upstream.referenceImages.length > 0 || upstream.styleNodes.length > 0 || allPromptNodes.length > 0) && (
          <div className="dsh-ig-rf-capsule-chips">
            <StylePickerTrigger
              lang={lang}
              allPromptNodes={allPromptNodes}
              attachedIds={attachedStyleIds}
              onToggle={pid => onToggleStyleLink(pid, node.id)}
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
          rows={2}
          maxLength={4000}
          value={promptValue}
          placeholder={hasUpstreamRefs
            ? pickLocaleText(lang, { zh: '描述如何结合参考图生成新画面…', en: 'Describe scene with references…' })
            : pickLocaleText(lang, { zh: '描述你想生成的画面…（Ctrl+Enter）', en: 'Describe the image… (Ctrl+Enter)' })}
          onChange={e => onUpdateImageNode(node.id, { prompt: e.target.value })}
          onKeyDown={e => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) {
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
            {imageProviders.length > 0 ? (
              <select
                value={activeImageProfile ? studioTargetKey(activeImageProfile.provider, activeImageProfile.channel) : ''}
                onChange={e => onSelectImageTarget(e.target.value)}
                aria-label={pickLocaleText(lang, { zh: '选择图片模型', en: 'Image model' })}
              >
                {imageProviders.map(p => (
                  <option key={studioTargetKey(p.provider, p.channel)} value={studioTargetKey(p.provider, p.channel)}>
                    {studioProfileLabel(p, lang)}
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
              value={ratio}
              onChange={e => onUpdateImageNode(node.id, { ratio: e.target.value })}
              aria-label={pickLocaleText(lang, { zh: '比例', en: 'Ratio' })}
            >
              {ratioOpts.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
            </select>
            {qualityOpts.length > 1 && quality !== undefined && (
              <select
                value={quality}
                onChange={e => onUpdateImageNode(node.id, { quality: e.target.value })}
                aria-label={pickLocaleText(lang, { zh: '清晰度', en: 'Quality' })}
              >
                {qualityOpts.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
              </select>
            )}
            <select
              value={String(batchCount)}
              onChange={e => {
                const n = Number(e.target.value)
                onUpdateImageNode(node.id, { batchCount: n === 2 || n === 4 ? n : 1 })
              }}
              aria-label={pickLocaleText(lang, { zh: '生成张数', en: 'Count' })}
            >
              <option value="1">×1</option>
              <option value="2">×2</option>
              <option value="4">×4</option>
            </select>
          </div>
          <div className="dsh-ig-rf-capsule-actions">
            {hasImage && !isGif && (
              <button
                type="button"
                className="dsh-ig-rf-capsule-secondary"
                onClick={() => onQuickCreateVideoFromImage(node.id)}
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
              {isBusy ? <LoaderCircle size={12} className="dsh-ig-spin" /> : <ImagePlus size={12} />}
              <span>
                {isBusy
                  ? pickLocaleText(lang, { zh: '生成中…', en: 'Generating…' })
                  : batchCount > 1
                    ? (hasImage
                      ? pickLocaleText(lang, { zh: `新版本 ×${batchCount}`, en: `New ×${batchCount}` })
                      : pickLocaleText(lang, { zh: `生成 ${batchCount} 张`, en: `Generate ×${batchCount}` }))
                    : hasImage
                      ? pickLocaleText(lang, { zh: '生成新版本', en: 'New version' })
                      : pickLocaleText(lang, { zh: '生成', en: 'Generate' })}
              </span>
            </button>
          </div>
        </div>
      </div>
    )
  }

  // Unified VideoNode controls
  const data = node.data
  const isRunning = data.status === 'submitting' || data.status === 'processing' || data.status === 'downloading'
  const isCompleted = data.status === 'completed' && data.asset !== undefined
  const preferredId = data.provider
    ? data.provider === 'openai-compat'
      ? `openai-compat:${data.channel ?? ''}`
      : data.provider
    : defaultVideoSource
  const activeChannel = (preferredId ? videoChannels?.find(c => c.id === preferredId) : undefined)
    ?? videoChannels?.find(c => c.configured)
    ?? videoChannels?.[0]

  const ratios = activeChannel?.provider === 'google' ? ['16:9', '9:16'] : [...VIDEO_RATIOS]
  const currentRatio = ratios.includes(data.size) ? data.size : ratios[0] ?? '16:9'
  const durationOpts = durationOptionsForChannel(activeChannel?.provider, activeChannel?.model)
  const currentSeconds = data.seconds && durationOpts.includes(data.seconds) ? data.seconds : durationOpts[0] ?? '5'

  const firstGif = upstream.firstFrame?.node.data.attachment?.mediaType === 'image/gif'
    || upstream.firstFrame?.node.data.src.startsWith('data:image/gif') === true
  const lastGif = upstream.lastFrame?.node.data.attachment?.mediaType === 'image/gif'
    || upstream.lastFrame?.node.data.src.startsWith('data:image/gif') === true

  let validationIssue = ''
  if (firstGif || lastGif) {
    validationIssue = pickLocaleText(lang, { zh: '首尾帧不支持 GIF，请改用 PNG/JPEG/WebP', en: 'GIF cannot be used as video frame' })
  } else if (upstream.lastFrame && !upstream.firstFrame) {
    validationIssue = pickLocaleText(lang, { zh: '尾帧需要同时绑定首帧', en: 'Last frame requires a first frame' })
  } else if (activeChannel && upstream.lastFrame && !channelSupportsFrames(activeChannel, 'last')) {
    validationIssue = pickLocaleText(lang, { zh: '当前渠道不支持首尾帧，请切换渠道或移除尾帧', en: 'Channel does not support last frame' })
  } else if (activeChannel && upstream.firstFrame && !channelSupportsFrames(activeChannel, 'first')) {
    validationIssue = pickLocaleText(lang, { zh: '当前渠道不支持首帧图生视频，请切换渠道或移除首帧', en: 'Channel does not support first frame' })
  } else if (videoChannels && !activeChannel?.configured) {
    validationIssue = pickLocaleText(lang, { zh: '请先在插件设置中配置视频生成渠道', en: 'Configure a video channel in settings first' })
  }

  const hasPrompt = data.prompt.trim().length > 0 || upstream.combinedStylePrefix.length > 0
  const canGenerate = !isRunning && activeChannel?.configured === true && validationIssue.length === 0 && hasPrompt

  const firstThumb = upstream.firstFrame ? imageNodeThumb(upstream.firstFrame.node) : undefined
  const lastThumb = upstream.lastFrame ? imageNodeThumb(upstream.lastFrame.node) : undefined

  return (
    <div className="dsh-ig-rf-capsule nodrag nopan" onPointerDown={e => e.stopPropagation()}>
      {(upstream.firstFrame || upstream.lastFrame || upstream.styleNodes.length > 0 || allPromptNodes.length > 0 || data.stale === true) && (
        <div className="dsh-ig-rf-capsule-chips">
          <StylePickerTrigger
            lang={lang}
            allPromptNodes={allPromptNodes}
            attachedIds={attachedStyleIds}
            onToggle={pid => onToggleStyleLink(pid, node.id)}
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
              onClick={() => onSwapVideoFrames(node.id)}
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
          {data.stale === true && (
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
        rows={2}
        maxLength={8000}
        value={data.prompt}
        placeholder={pickLocaleText(lang, {
          zh: '描述主体动作与镜头运动…（Ctrl+Enter）',
          en: 'Describe motion & camera move… (Ctrl+Enter)',
        })}
        onChange={e => onUpdateVideoNode(node.id, { prompt: e.target.value })}
        onKeyDown={e => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault()
            if (canGenerate) onGenerateVideo(node.id)
          }
        }}
      />

      {(upstream.combinedStylePrefix.length > 0 || upstream.styleReferenceImages.length > 0) && (() => {
        const effectiveVideoPrompt = composeEffectivePrompt(upstream.combinedStylePrefix, data.prompt)
        const channelRefCapable = activeChannel?.capabilities
          ? activeChannel.capabilities.reference
          : videoCapability(activeChannel?.provider, activeChannel?.model)?.reference === true
        const willSendStyleRef = upstream.styleReferenceImages.length > 0 && !upstream.firstFrame && !upstream.lastFrame && channelRefCapable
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
              const nextRatios = next.provider === 'google' ? ['16:9', '9:16'] : [...VIDEO_RATIOS]
              const nextSize = nextRatios.includes(currentRatio) ? currentRatio : nextRatios[0] ?? '16:9'
              const nextDurationOpts = durationOptionsForChannel(next.provider, next.model)
              const nextSeconds = nextDurationOpts.includes(currentSeconds) ? currentSeconds : nextDurationOpts[0] ?? '5'
              onUpdateVideoNode(node.id, {
                provider: next.provider,
                channel: next.provider === 'openai-compat' ? next.channel : undefined,
                model: next.model,
                size: nextSize,
                seconds: nextSeconds,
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
            onChange={e => onUpdateVideoNode(node.id, { size: e.target.value })}
          >
            {ratios.map(r => <option key={r} value={r}>{r}</option>)}
          </select>

          <select
            disabled={isRunning}
            value={currentSeconds}
            aria-label={pickLocaleText(lang, { zh: '视频时长', en: 'Duration' })}
            onChange={e => onUpdateVideoNode(node.id, { seconds: e.target.value })}
          >
            {durationOpts.map(s => <option key={s} value={s}>{s}s</option>)}
          </select>
        </div>

        <div className="dsh-ig-rf-capsule-actions">
          {isCompleted && (
            <button
              type="button"
              className="dsh-ig-rf-capsule-secondary"
              onClick={() => onExtractVideoFrame(node.id, 'tail', true)}
            >
              <Scissors size={12} />
              <span>{pickLocaleText(lang, { zh: '接下一镜', en: 'Next shot' })}</span>
            </button>
          )}
          {data.resumable === true && !isRunning && (
            <button
              type="button"
              className="dsh-ig-rf-capsule-secondary is-resume"
              onClick={() => onResumeVideo(node.id)}
            >
              <RotateCw size={12} />
              <span>{pickLocaleText(lang, { zh: '继续完成', en: 'Resume' })}</span>
            </button>
          )}
          <button
            type="button"
            className="dsh-ig-rf-capsule-primary"
            disabled={!canGenerate}
            onClick={() => onGenerateVideo(node.id)}
          >
            {isRunning ? <LoaderCircle size={12} className="dsh-ig-spin" /> : <Clapperboard size={12} />}
            <span>
              {isRunning
                ? pickLocaleText(lang, { zh: '生成中…', en: 'Generating…' })
                : isCompleted
                  ? pickLocaleText(lang, { zh: '重新生成', en: 'Regenerate' })
                  : pickLocaleText(lang, { zh: '生成', en: 'Generate' })}
            </span>
          </button>
        </div>
      </div>
    </div>
  )
}
