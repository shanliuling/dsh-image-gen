/**
 * React Flow custom node components for the infinite canvas:
 * ImageNode (with attachment rehydration, version stack, draft/generating state,
 * resize, ports, and erase/redraw/video actions),
 * VideoNode & PromptNode (re-exported from canvas-workflow-nodes.tsx),
 * DrawNode (freehand vector strokes from perfect-freehand),
 * NoteNode (sticky note with inline double-click editing),
 * GeoNode (simple frame/ellipse annotation).
 */
import { createContext, memo, useContext, useEffect, useRef, useState, type FC, type PointerEvent as ReactPointerEvent } from 'react'
import { CanvasNodeToolbar } from './node-toolbar.js'
import { imageJobNotice } from './canvas-image-job.js'
import { taskMessage } from './task-message.js'
import { Handle, NodeResizer, Position, useReactFlow, type NodeProps, type NodeTypes } from '@xyflow/react'
import {
  Clapperboard,
  Copy,
  Download,
  Eraser,
  ExternalLink,
  ImagePlus,
  LoaderCircle,
  PencilLine,
  Sparkles,
  Trash2,
} from 'lucide-react'
import type { VideoAsset } from '../../shared.js'
import { fetchAttachmentBlob } from '../image-cache.js'
import { pickLocaleText, type UiLanguage } from '../locale-language.js'
import { arrowHeadGeometry, type ArrowEndpoints } from './canvas-arrow.js'
import { renderStrokeSvgPath } from './canvas-stroke.js'
import type {
  CanvasArrowNode,
  CanvasDrawNode,
  CanvasEraseTarget,
  CanvasGeoNode,
  CanvasImageNode,
  CanvasNoteNode,
  CanvasSectionColor,
  CanvasTextNode,
} from './canvas-types.js'
import type { MaskEditKind } from './canvas-erase-overlay.js'
import { SectionNodeComponent } from './canvas-section-node.js'
import { PromptNodeComponent, VideoNodeComponent } from './canvas-workflow-nodes.js'

export interface CanvasSectionStats {
  memberCount: number
  draftImageCount: number
  readyVideoCount: number
  completedVideoCount: number
}

export interface CanvasNodeActions {
  lang: UiLanguage
  editTarget?: CanvasEraseTarget | undefined
  singleSelectedId: string | null
  onStartMaskEdit(nodeId: string, kind: MaskEditKind): void
  onCancelMaskJob(nodeId: string, jobId: string): void
  onSendToVideo?: ((nodeId: string) => void) | undefined
  onSendToStudioEdit?: ((nodeId: string) => void) | undefined
  onCopyImage(nodeId: string): void
  onDownloadImage(nodeId: string): void
  onDeleteNode(nodeId: string): void
  onUpdateNoteText(nodeId: string, text: string): void
  onUpdateTextNode(nodeId: string, text: string): void
  onBeginArrowEndpointDrag(): void
  onUpdateArrowEndpoints(nodeId: string, endpoints: ArrowEndpoints): void
  onEndArrowEndpointDrag(nodeId: string): void
  onSwitchImageVersion(nodeId: string, index: number): void
  onSwitchVideoVersion(nodeId: string, index: number): void
  onExtractVideoFrame(nodeId: string, mode: 'tail' | 'current', chainNextVideo: boolean): void
  onResumeVideo(nodeId: string): void
  onOpenVideoInStudio?: ((asset: VideoAsset) => void) | undefined
  onQuickCreateVideoFromImage(nodeId: string): void
  onUpdatePromptNode(nodeId: string, patch: { title?: string | undefined; prompt?: string | undefined }): void
  onSetPromptImage(nodeId: string, file: File): void
  onClearPromptImage(nodeId: string): void
  onOpenPromptImagePicker(nodeId: string): void
  onCreatePromptFromImage(nodeId: string): void
  resolveVideoPreviewFrames(nodeId: string): { firstSrc?: string | undefined; lastSrc?: string | undefined }
  getSectionStats(sectionId: string): CanvasSectionStats
  onUpdateSectionNode(sectionId: string, patch: { title?: string | undefined; color?: CanvasSectionColor | undefined }): void
  onAutoLayoutSection(sectionId: string): void
  onOpenSectionBatchModal(sectionId: string, mode: 'images' | 'videos'): void
  onOpenSectionFilmModal(sectionId: string): void
  onDissolveSection(sectionId: string): void
}

export const CanvasNodeActionsContext = createContext<CanvasNodeActions>({
  lang: 'zh',
  singleSelectedId: null,
  onStartMaskEdit: () => {},
  onCancelMaskJob: () => {},
  onCopyImage: () => {},
  onDownloadImage: () => {},
  onDeleteNode: () => {},
  onUpdateNoteText: () => {},
  onUpdateTextNode: () => {},
  onBeginArrowEndpointDrag: () => {},
  onUpdateArrowEndpoints: () => {},
  onEndArrowEndpointDrag: () => {},
  onSwitchImageVersion: () => {},
  onSwitchVideoVersion: () => {},
  onExtractVideoFrame: () => {},
  onResumeVideo: () => {},
  onQuickCreateVideoFromImage: () => {},
  onUpdatePromptNode: () => {},
  onSetPromptImage: () => {},
  onClearPromptImage: () => {},
  onOpenPromptImagePicker: () => {},
  onCreatePromptFromImage: () => {},
  resolveVideoPreviewFrames: () => ({}),
  getSectionStats: () => ({ memberCount: 0, draftImageCount: 0, readyVideoCount: 0, completedVideoCount: 0 }),
  onUpdateSectionNode: () => {},
  onAutoLayoutSection: () => {},
  onOpenSectionBatchModal: () => {},
  onOpenSectionFilmModal: () => {},
  onDissolveSection: () => {},
})

const PendingElapsedLabel: FC<{ startedAt: number; kind: 'erase' | 'redraw'; lang: UiLanguage }> = ({ startedAt, kind, lang }) => {
  const [elapsed, setElapsed] = useState(() => Math.max(0, Math.floor((Date.now() - startedAt) / 1000)))
  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsed(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [startedAt])
  const label = kind === 'redraw'
    ? pickLocaleText(lang, { zh: `正在重绘 · ${elapsed} 秒`, en: `Redrawing · ${elapsed}s` })
    : pickLocaleText(lang, { zh: `正在擦除 · ${elapsed} 秒`, en: `Erasing · ${elapsed}s` })
  return <span>{label}</span>
}

const ImageNodeComponent: FC<NodeProps<CanvasImageNode>> = memo(({ id, data, selected }) => {
  const {
    lang,
    editTarget,
    singleSelectedId,
    onStartMaskEdit,
    onCancelMaskJob,
    onSendToVideo,
    onSendToStudioEdit,
    onCopyImage,
    onDownloadImage,
    onDeleteNode,
    onSwitchImageVersion,
    onQuickCreateVideoFromImage,
    onCreatePromptFromImage,
  } = useContext(CanvasNodeActionsContext)
  const [resolvedSrc, setResolvedSrc] = useState(data.src)

  useEffect(() => {
    if (data.pending !== undefined) return
    if (data.src.length > 0) {
      setResolvedSrc(data.src)
      return
    }
    if (data.attachment === undefined) {
      setResolvedSrc('')
      return
    }
    let active = true
    let objectUrl: string | undefined
    void fetchAttachmentBlob(data.attachment).then(blob => {
      if (!active) return
      objectUrl = URL.createObjectURL(blob)
      setResolvedSrc(objectUrl)
    }).catch(() => {
      if (active) setResolvedSrc('')
    })
    return () => {
      active = false
      if (objectUrl !== undefined) URL.revokeObjectURL(objectUrl)
    }
  }, [data.attachment, data.pending, data.src])

  const pending = data.pending
  if (pending !== undefined) {
    return (
      <div className={`dsh-ig-rf-node dsh-ig-rf-image-node${selected ? ' is-selected' : ''}`}>
        <Handle type="target" position={Position.Left} className="dsh-ig-rf-handle" />
        <div
          className={`dsh-ig-rf-image-pending nodrag${pending.status === 'error' ? ' is-error' : ''}`}
          onPointerDown={e => e.stopPropagation()}
        >
          {pending.status === 'running' ? (
            <>
              <div className="dsh-ig-canvas-erase-spinner" />
              <PendingElapsedLabel startedAt={pending.startedAt} kind={pending.kind} lang={lang} />
              <button
                type="button"
                onClick={() => onCancelMaskJob(id, pending.jobId)}
              >
                {pickLocaleText(lang, { zh: '取消', en: 'Cancel' })}
              </button>
            </>
          ) : (
            <>
              <span className="dsh-ig-rf-image-pending-err" title={pending.error ? taskMessage(pending.error, lang === 'zh') : undefined}>
                {pending.error ? taskMessage(pending.error, lang === 'zh') : pickLocaleText(lang, { zh: '生成失败', en: 'Generation failed' })}
              </span>
              <button type="button" onClick={() => onDeleteNode(id)}>
                {pickLocaleText(lang, { zh: '移除', en: 'Remove' })}
              </button>
            </>
          )}
        </div>
        <Handle type="source" position={Position.Right} className="dsh-ig-rf-handle is-plus" />
      </div>
    )
  }

  const isDraft = resolvedSrc.length === 0 && data.attachment === undefined && data.src.length === 0
  const isGenerating = data.generating !== undefined && data.generating.error === undefined
  const isGif = data.attachment?.mediaType === 'image/gif' || data.src.startsWith('data:image/gif')
  const showActions = selected && singleSelectedId === id && data.locked !== true
  const canEdit = !isGif && editTarget !== undefined && editTarget.profile.supportsEditing
  const canSendToVideo = !isGif && data.attachment !== undefined && onSendToVideo !== undefined
  const versions = data.versions ?? []
  const activeVersionIndex = data.activeVersion ?? Math.max(0, versions.length - 1)
  const displayTitle = data.title ?? data.name

  const eraseLabel = pickLocaleText(lang, { zh: '擦除', en: 'Erase', fr: 'Effacer', ru: 'Стереть' })
  const redrawLabel = pickLocaleText(lang, { zh: '局部重绘', en: 'Redraw', fr: 'Redessiner', ru: 'Перерисовать' })
  const videoLabel = pickLocaleText(lang, { zh: '做视频', en: 'To Video', fr: 'En vidéo', ru: 'В видео' })
  const studioVideoLabel = pickLocaleText(lang, { zh: '去视频工坊', en: 'Video Studio' })
  const editStudioLabel = pickLocaleText(lang, { zh: '发去图生图', en: 'Send to Image Edit' })
  const copyLabel = pickLocaleText(lang, { zh: '复制原图', en: 'Copy image' })
  const downloadLabel = pickLocaleText(lang, { zh: '下载原图', en: 'Download image' })
  const unsupportedTitle = isGif
    ? pickLocaleText(lang, { zh: '暂不支持编辑 GIF', en: 'GIF editing is not supported' })
    : pickLocaleText(lang, {
        zh: '请先选择支持图生图的渠道',
        en: 'Select a channel that supports image editing first',
      })
  const deleteLabel = pickLocaleText(lang, { zh: '删除', en: 'Delete', fr: 'Supprimer', ru: 'Удалить' })

  return (
    <div className={`dsh-ig-rf-node dsh-ig-rf-image-node${selected ? ' is-selected' : ''}${isDraft ? ' is-draft' : ''}${data.agentRevision !== undefined ? ' is-agent-revised' : ''}`}>
      <NodeResizer isVisible={selected} keepAspectRatio minWidth={48} minHeight={48} lineClassName="dsh-ig-rf-resizer-line" handleClassName="dsh-ig-rf-resizer-handle" />
      <Handle type="target" position={Position.Left} className="dsh-ig-rf-handle" />

      {/* Minimal top floating meta chip + AI revised badge + version pills */}
      {(displayTitle || versions.length > 1 || data.agentRevision !== undefined) && (
        <div className="dsh-ig-rf-node-meta">
          <div className="dsh-ig-rf-node-meta-left">
            <span className="dsh-ig-rf-node-title" title={displayTitle ?? ''}>{displayTitle ?? ''}</span>
          </div>
          {(versions.length > 1 || data.agentRevision !== undefined) && (
            <div className="dsh-ig-rf-node-meta-right nodrag nopan" onPointerDown={e => e.stopPropagation()}>
              {data.agentRevision !== undefined && (
                <span
                  className="dsh-ig-rf-revised-badge"
                  title={data.agentRevision.note
                    ? pickLocaleText(lang, {
                        zh: `AI 审片已改写：${data.agentRevision.note}`,
                        en: `Revised by AI review: ${data.agentRevision.note}`,
                      })
                    : pickLocaleText(lang, {
                        zh: 'AI 审片已改写提示词，可点顶部确认条仅重跑已修改节点',
                        en: 'Prompt revised by AI review; click the rework bar to rerun',
                      })}
                >
                  <Sparkles size={10} />
                  <span>{pickLocaleText(lang, { zh: 'AI 已改写', en: 'AI revised' })}</span>
                </span>
              )}
              {versions.length > 1 && (
                <div className="dsh-ig-rf-version-pills">
                  {versions.map((ver, idx) => (
                    <button
                      key={`${ver.createdAt}-${idx}`}
                      type="button"
                      className={idx === activeVersionIndex ? 'is-active' : ''}
                      onClick={() => onSwitchImageVersion(id, idx)}
                    >
                      v{idx + 1}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Quick actions bar positioned above the card so it never collides with bottom capsule */}
      {showActions && (
        <CanvasNodeToolbar id={id}>
          {!isDraft && (<>
            <button
              type="button"
              disabled={!canEdit}
              title={canEdit ? eraseLabel : unsupportedTitle}
              onClick={() => onStartMaskEdit(id, 'erase')}
            >
              <Eraser size={12} /><span>{eraseLabel}</span>
            </button>
            <button
              type="button"
              disabled={!canEdit}
              title={canEdit ? redrawLabel : unsupportedTitle}
              onClick={() => onStartMaskEdit(id, 'redraw')}
            >
              <PencilLine size={12} /><span>{redrawLabel}</span>
            </button>
            {!isGif && (
              <button
                type="button"
                title={pickLocaleText(lang, { zh: '设为可复用的角色 / 风格卡', en: 'Use as character / style card' })}
                onClick={() => onCreatePromptFromImage(id)}
              >
                <Sparkles size={12} /><span>{pickLocaleText(lang, { zh: '设为角色卡', en: 'As Card' })}</span>
              </button>
            )}
            {!isGif && (
              <button
                type="button"
                title={pickLocaleText(lang, { zh: '在画布中以此图为首帧创建视频节点', en: 'Create video node with this first frame' })}
                onClick={() => onQuickCreateVideoFromImage(id)}
              >
                <Clapperboard size={12} /><span>{videoLabel}</span>
              </button>
            )}
            <span className="dsh-ig-rf-actions-sep" />
            {canSendToVideo && (
              <button
                type="button"
                title={studioVideoLabel}
                aria-label={studioVideoLabel}
                onClick={() => onSendToVideo(id)}
              >
                <ExternalLink size={12} />
              </button>
            )}
            {onSendToStudioEdit !== undefined && !isGif && (
              <button
                type="button"
                title={editStudioLabel}
                aria-label={editStudioLabel}
                onClick={() => onSendToStudioEdit(id)}
              >
                <ImagePlus size={12} />
              </button>
            )}
            <button
              type="button"
              title={copyLabel}
              aria-label={copyLabel}
              onClick={() => onCopyImage(id)}
            >
              <Copy size={12} />
            </button>
            <button
              type="button"
              title={downloadLabel}
              aria-label={downloadLabel}
              onClick={() => onDownloadImage(id)}
            >
              <Download size={12} />
            </button>
          </>)}
          <button
            type="button"
            title={deleteLabel}
            aria-label={deleteLabel}
            onClick={() => onDeleteNode(id)}
          >
            <Trash2 size={12} />
          </button>
        </CanvasNodeToolbar>
      )}

      {isDraft ? (
        <div className="dsh-ig-rf-image-draft">
          <ImagePlus size={22} />
          <span>
            {data.prompt && data.prompt.trim().length > 0
              ? data.prompt
              : pickLocaleText(lang, { zh: '选中后在底部输入提示词生成图片', en: 'Select and enter prompt below' })}
          </span>
        </div>
      ) : resolvedSrc.length > 0 ? (
        <img src={resolvedSrc} alt={data.name ?? ''} draggable={false} />
      ) : (
        <div className="dsh-ig-rf-image-placeholder">{pickLocaleText(lang, { zh: '加载中…', en: 'Loading…' })}</div>
      )}

      {data.generating?.unknown ? (
        <div className="dsh-ig-rf-image-gen-error">{imageJobNotice(data.generating.unknown, lang === 'zh')}</div>
      ) : isGenerating && (
        <div className="dsh-ig-rf-image-gen-overlay">
          <LoaderCircle className="dsh-ig-spin" size={20} />
          <span>{pickLocaleText(lang, { zh: '正在生成…', en: 'Generating…' })}</span>
        </div>
      )}
      {!isGenerating && data.generating?.error !== undefined && (
        <div className="dsh-ig-rf-image-gen-error" title={taskMessage(data.generating.error, lang === 'zh')}>
          {taskMessage(data.generating.error, lang === 'zh')}
        </div>
      )}

      <Handle type="source" position={Position.Right} className="dsh-ig-rf-handle is-plus" />
    </div>
  )
})

const DrawNodeComponent: FC<NodeProps<CanvasDrawNode>> = memo(({ data, width, height, selected }) => {
  const vbW = Math.max(12, width ?? 100)
  const vbH = Math.max(12, height ?? 100)
  return (
    <div className={`dsh-ig-rf-node dsh-ig-rf-draw-node${selected ? ' is-selected' : ''}`}>
      <NodeResizer isVisible={selected} minWidth={16} minHeight={16} lineClassName="dsh-ig-rf-resizer-line" handleClassName="dsh-ig-rf-resizer-handle" />
      <svg className="dsh-ig-rf-draw-svg" viewBox={`0 0 ${vbW} ${vbH}`} preserveAspectRatio="none">
        {data.strokes.map(stroke => (
          <path key={stroke.id} d={renderStrokeSvgPath(stroke)} fill={stroke.color} />
        ))}
      </svg>
    </div>
  )
})

const NoteNodeComponent: FC<NodeProps<CanvasNoteNode>> = memo(({ id, data, selected }) => {
  const { lang, onUpdateNoteText } = useContext(CanvasNodeActionsContext)
  const [editing, setEditing] = useState(false)
  const placeholder = pickLocaleText(lang, { zh: '双击输入便签…', en: 'Double-click to edit…' })

  return (
    <div
      className={`dsh-ig-rf-node dsh-ig-rf-note-node${selected ? ' is-selected' : ''}`}
      style={{ background: data.bgColor ?? '#fef3c7' }}
      onDoubleClick={e => { e.stopPropagation(); setEditing(true) }}
    >
      <NodeResizer isVisible={selected} minWidth={120} minHeight={72} lineClassName="dsh-ig-rf-resizer-line" handleClassName="dsh-ig-rf-resizer-handle" />
      {editing ? (
        <textarea
          className="dsh-ig-rf-note-textarea nodrag nowheel"
          value={data.text}
          placeholder={placeholder}
          autoFocus
          onChange={e => onUpdateNoteText(id, e.target.value)}
          onBlur={() => setEditing(false)}
          onKeyDown={e => {
            e.stopPropagation()
            if (e.key === 'Escape') setEditing(false)
          }}
        />
      ) : (
        <div className={`dsh-ig-rf-note-text${data.text.length === 0 ? ' is-empty' : ''}`}>
          {data.text.length > 0 ? data.text : placeholder}
        </div>
      )}
    </div>
  )
})

const TextNodeComponent: FC<NodeProps<CanvasTextNode>> = memo(({ id, data, selected }) => {
  const { lang, onUpdateTextNode } = useContext(CanvasNodeActionsContext)
  const [editing, setEditing] = useState(false)
  const placeholder = pickLocaleText(lang, { zh: '双击输入文字…', en: 'Double-click to type…' })
  const fontSize = data.fontSize ?? 18

  return (
    <div
      className={`dsh-ig-rf-node dsh-ig-rf-text-node${selected ? ' is-selected' : ''}`}
      onDoubleClick={e => { e.stopPropagation(); setEditing(true) }}
    >
      <NodeResizer isVisible={selected} minWidth={80} minHeight={36} lineClassName="dsh-ig-rf-resizer-line" handleClassName="dsh-ig-rf-resizer-handle" />
      {editing ? (
        <textarea
          className="dsh-ig-rf-text-textarea nodrag nowheel"
          style={{ fontSize, ...(data.color ? { color: data.color } : {}) }}
          value={data.text}
          placeholder={placeholder}
          autoFocus
          onPointerDown={e => e.stopPropagation()}
          onChange={e => onUpdateTextNode(id, e.target.value)}
          onBlur={() => setEditing(false)}
          onKeyDown={e => {
            e.stopPropagation()
            if (e.key === 'Escape') setEditing(false)
          }}
        />
      ) : (
        <div
          className={`dsh-ig-rf-text-content${data.text.length === 0 ? ' is-empty' : ''}`}
          style={{ fontSize, ...(data.color ? { color: data.color } : {}) }}
        >
          {data.text.length > 0 ? data.text : placeholder}
        </div>
      )}
    </div>
  )
})

const GeoNodeComponent: FC<NodeProps<CanvasGeoNode>> = memo(({ data, selected }) => {
  return (
    <div className={`dsh-ig-rf-node dsh-ig-rf-geo-node${selected ? ' is-selected' : ''}`}>
      <NodeResizer isVisible={selected} minWidth={24} minHeight={24} lineClassName="dsh-ig-rf-resizer-line" handleClassName="dsh-ig-rf-resizer-handle" />
      <div
        className={`dsh-ig-rf-geo-box${data.shape === 'ellipse' ? ' is-ellipse' : ''}`}
        style={{ borderColor: data.color, borderWidth: Math.max(1, data.strokeWidth) }}
      >
        {data.label ? <span style={{ color: data.color }}>{data.label}</span> : null}
      </div>
    </div>
  )
})

const ArrowNodeComponent: FC<NodeProps<CanvasArrowNode>> = memo(({ id, data, width, height, selected, positionAbsoluteX, positionAbsoluteY }) => {
  const {
    lang,
    onBeginArrowEndpointDrag,
    onUpdateArrowEndpoints,
    onEndArrowEndpointDrag,
  } = useContext(CanvasNodeActionsContext)
  const reactFlow = useReactFlow()
  const dragRef = useRef<{ which: 'start' | 'end'; fixedX: number; fixedY: number } | null>(null)
  const w = Math.max(32, width ?? 160)
  const h = Math.max(32, height ?? 80)
  const strokeWidth = Math.max(1.5, data.strokeWidth)
  const head = arrowHeadGeometry(data.startX, data.startY, data.endX, data.endY, strokeWidth)

  const beginDrag = (which: 'start' | 'end') => (event: ReactPointerEvent<HTMLButtonElement>): void => {
    event.stopPropagation()
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    const nodePos = reactFlow.getNode(id)?.position ?? { x: positionAbsoluteX, y: positionAbsoluteY }
    const fixedX = nodePos.x + (which === 'start' ? data.endX : data.startX)
    const fixedY = nodePos.y + (which === 'start' ? data.endY : data.startY)
    dragRef.current = { which, fixedX, fixedY }
    onBeginArrowEndpointDrag()
  }

  const moveDrag = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    const active = dragRef.current
    if (active === null) return
    event.stopPropagation()
    const world = reactFlow.screenToFlowPosition({ x: event.clientX, y: event.clientY })
    const endpoints: ArrowEndpoints = active.which === 'start'
      ? { x1: world.x, y1: world.y, x2: active.fixedX, y2: active.fixedY }
      : { x1: active.fixedX, y1: active.fixedY, x2: world.x, y2: world.y }
    if (Math.hypot(endpoints.x2 - endpoints.x1, endpoints.y2 - endpoints.y1) >= 6) {
      onUpdateArrowEndpoints(id, endpoints)
    }
  }

  const endDrag = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (dragRef.current === null) return
    event.stopPropagation()
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    dragRef.current = null
    onEndArrowEndpointDrag(id)
  }

  return (
    <div className={`dsh-ig-rf-node dsh-ig-rf-arrow-node${selected ? ' is-selected' : ''}`} style={{ width: w, height: h }}>
      <svg className="dsh-ig-rf-arrow-svg" viewBox={`0 0 ${w} ${h}`} width={w} height={h}>
        <line
          className="dsh-ig-rf-arrow-hit"
          x1={data.startX}
          y1={data.startY}
          x2={data.endX}
          y2={data.endY}
          stroke="transparent"
          strokeWidth={Math.max(18, strokeWidth + 14)}
          strokeLinecap="round"
        />
        <line
          className="dsh-ig-rf-arrow-shaft"
          x1={data.startX}
          y1={data.startY}
          x2={head?.shaftEndX ?? data.endX}
          y2={head?.shaftEndY ?? data.endY}
          stroke={data.color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />
        {head !== null && (
          <polygon
            className="dsh-ig-rf-arrow-head"
            points={`${head.tipX},${head.tipY} ${head.leftX},${head.leftY} ${head.rightX},${head.rightY}`}
            fill={data.color}
          />
        )}
      </svg>
      {selected && (
        <>
          <button
            type="button"
            className="dsh-ig-rf-arrow-handle nodrag nopan"
            style={{ left: data.startX, top: data.startY }}
            aria-label={pickLocaleText(lang, { zh: '拖动箭头起点', en: 'Drag arrow start' })}
            onPointerDown={beginDrag('start')}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          />
          <button
            type="button"
            className="dsh-ig-rf-arrow-handle nodrag nopan"
            style={{ left: data.endX, top: data.endY }}
            aria-label={pickLocaleText(lang, { zh: '拖动箭头终点', en: 'Drag arrow end' })}
            onPointerDown={beginDrag('end')}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          />
        </>
      )}
    </div>
  )
})

export const CANVAS_NODE_TYPES: NodeTypes = {
  image: ImageNodeComponent,
  video: VideoNodeComponent,
  prompt: PromptNodeComponent,
  section: SectionNodeComponent,
  draw: DrawNodeComponent,
  note: NoteNodeComponent,
  text: TextNodeComponent,
  geo: GeoNodeComponent,
  arrow: ArrowNodeComponent,
}
