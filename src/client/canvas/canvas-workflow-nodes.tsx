import { imageUrlFor as frameUrl } from '../../shared.js'
import { taskMessage } from './task-message.js'
/**
 * Media-first React Flow node components for the canvas video workflow:
 * - VideoNode: unified generation, progress, inline playback, version switching,
 *   stale indicator, and tail/current frame extraction.
 * - PromptNode: reusable amber style/character prompt card connectable downstream.
 */
import { memo, useContext, useEffect, useRef, useState, type FC } from 'react'
import { CanvasNodeToolbar } from './node-toolbar.js'
import { Handle, NodeResizer, Position, type NodeProps } from '@xyflow/react'
import {
  AlertTriangle,
  Clapperboard,
  Download,
  ExternalLink,
  Frame,
  ImagePlus,
  LoaderCircle,
  Play,
  RotateCw,
  Scissors,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { videoUrl } from '../../shared.js'
import { fetchAttachmentBlob } from '../image-cache.js'
import { pickLocaleText, type UiLanguage } from '../locale-language.js'
import { GALLERY_IMAGE_MIME } from '../tl/gallery-image-transfer.js'
import { CanvasNodeActionsContext } from './canvas-nodes.js'
import type { CanvasPromptNode, CanvasVideoNode } from './canvas-types.js'

const VideoElapsedTimer: FC<{ startedAt: number }> = ({ startedAt }) => {
  const [elapsed, setElapsed] = useState(() => Math.max(0, Math.floor((Date.now() - startedAt) / 1000)))
  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsed(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [startedAt])
  const mins = Math.floor(elapsed / 60)
  const secs = String(elapsed % 60).padStart(2, '0')
  return <span>{mins}:{secs}</span>
}

function videoStatusText(status: CanvasVideoNode['data']['status'], lang: UiLanguage): string {
  switch (status) {
    case 'submitting': return pickLocaleText(lang, { zh: '正在提交…', en: 'Submitting…' })
    case 'processing': return pickLocaleText(lang, { zh: '视频生成中', en: 'Generating video' })
    case 'downloading': return pickLocaleText(lang, { zh: '正在保存…', en: 'Saving video…' })
    case 'failed': return pickLocaleText(lang, { zh: '生成失败', en: 'Failed' })
    case 'timeout': return pickLocaleText(lang, { zh: '生成超时', en: 'Timed out' })
    case 'completed': return pickLocaleText(lang, { zh: '已完成', en: 'Completed' })
    default: return pickLocaleText(lang, { zh: '待生成', en: 'Draft' })
  }
}

export const VideoNodeComponent: FC<NodeProps<CanvasVideoNode>> = memo(({ id, data, selected }) => {
  const {
    lang,
    singleSelectedId,
    onSwitchVideoVersion,
    onExtractVideoFrame,
    onResumeVideo,
    onOpenVideoInStudio,
    onDeleteNode,
    resolveVideoPreviewFrames,
  } = useContext(CanvasNodeActionsContext)

  const isRunning = data.status === 'submitting' || data.status === 'processing' || data.status === 'downloading'
  const isCompleted = data.status === 'completed' && data.asset !== undefined
  const isFailed = data.status === 'failed' || data.status === 'timeout'
  const showActions = selected && singleSelectedId === id
  const versions = data.versions ?? []
  const activeVersionIndex = data.activeVersion ?? Math.max(0, versions.length - 1)
  const existingFrames = resolveVideoPreviewFrames(id)
  const frames = !existingFrames.firstSrc && data.frames?.firstFrame
    ? {...existingFrames,firstSrc:frameUrl(data.frames.firstFrame)} : existingFrames
  const specLabel = [data.size, data.seconds ? `${data.seconds}s` : ''].filter(Boolean).join(' · ')
  const [playing, setPlaying] = useState(false)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const durationBadge = isCompleted && data.asset !== undefined
    ? `${Number(data.asset.seconds.toFixed(1))}s`
    : data.seconds ? `${data.seconds}s` : ''

  return (
    <div
      className={`dsh-ig-rf-node dsh-ig-rf-video-node${selected ? ' is-selected' : ''}${data.stale ? ' is-stale' : ''}${data.agentRevision !== undefined ? ' is-agent-revised' : ''}`}
    >
      <NodeResizer
        isVisible={selected}
        minWidth={200}
        minHeight={140}
        keepAspectRatio={false}
        lineClassName="dsh-ig-rf-resizer-line"
        handleClassName="dsh-ig-rf-resizer-handle"
      />
      <Handle type="target" position={Position.Left} className="dsh-ig-rf-handle" />

      {/* Quick actions bar floated above the meta chip so it never collides with bottom capsule */}
      {showActions && (
        <CanvasNodeToolbar id={id}>
          {isCompleted && data.asset !== undefined && (
            <>
              <button
                type="button"
                title={pickLocaleText(lang, { zh: '抽尾帧接下一镜', en: 'Extract tail frame & chain next shot' })}
                onClick={() => onExtractVideoFrame(id, 'tail', true)}
              >
                <Scissors size={12} />
                <span>{pickLocaleText(lang, { zh: '抽尾帧接下一镜', en: 'Chain tail frame' })}</span>
              </button>
              <button
                type="button"
                title={pickLocaleText(lang, { zh: '抽当前帧为图片', en: 'Extract current frame' })}
                onClick={() => onExtractVideoFrame(id, 'current', false)}
              >
                <Frame size={12} />
                <span>{pickLocaleText(lang, { zh: '抽当前帧', en: 'Grab frame' })}</span>
              </button>
              {onOpenVideoInStudio !== undefined && (
                <button
                  type="button"
                  title={pickLocaleText(lang, { zh: '发去视频工坊', en: 'Open in Video Studio' })}
                  aria-label={pickLocaleText(lang, { zh: '发去视频工坊', en: 'Open in Video Studio' })}
                  onClick={() => onOpenVideoInStudio(data.asset!)}
                >
                  <ExternalLink size={12} />
                </button>
              )}
              <a
                className="dsh-ig-rf-action-link"
                href={`${videoUrl(data.asset.id)}&download=1`}
                download={`video-${data.asset.id}.mp4`}
                title={pickLocaleText(lang, { zh: '下载 MP4', en: 'Download MP4' })}
                aria-label={pickLocaleText(lang, { zh: '下载 MP4', en: 'Download MP4' })}
              >
                <Download size={12} />
              </a>
              <span className="dsh-ig-rf-actions-sep" />
            </>
          )}
          <button
            type="button"
            title={pickLocaleText(lang, { zh: '删除', en: 'Delete' })}
            aria-label={pickLocaleText(lang, { zh: '删除', en: 'Delete' })}
            onClick={() => onDeleteNode(id)}
          >
            <Trash2 size={12} />
          </button>
        </CanvasNodeToolbar>
      )}

      {/* Minimal top floating meta strip */}
      <div className="dsh-ig-rf-node-meta">
        <div className="dsh-ig-rf-node-meta-left">
          <Clapperboard size={11} />
          <span className="dsh-ig-rf-node-title" title={data.title}>{data.title || pickLocaleText(lang, { zh: '视频镜头', en: 'Video shot' })}</span>
          {specLabel.length > 0 && <span className="dsh-ig-rf-node-spec">{specLabel}</span>}
        </div>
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
          {data.stale === true && data.agentRevision === undefined && (
            <span className="dsh-ig-rf-stale-badge" title={pickLocaleText(lang, { zh: '上游素材已更新，不会自动扣费；如需应用请在底部点击重新生成', en: 'Upstream changed; click Regenerate to apply' })}>
              <i className="dsh-ig-rf-stale-dot" aria-hidden="true" />
              <span>{pickLocaleText(lang, { zh: '上游已更新', en: 'Stale' })}</span>
            </span>
          )}
          {versions.length > 1 && (
            <div className="dsh-ig-rf-version-pills">
              {versions.map((ver, idx) => (
                <button
                  key={`${ver.asset.id}-${idx}`}
                  type="button"
                  className={idx === activeVersionIndex ? 'is-active' : ''}
                  onClick={() => onSwitchVideoVersion(id, idx)}
                >
                  v{idx + 1}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Media-first card body */}
      <div className="dsh-ig-rf-video-stage">
        {isRunning ? (
          <div className="dsh-ig-rf-video-progress">
            {frames.firstSrc !== undefined && (
              <img className="dsh-ig-rf-video-backdrop" src={frames.firstSrc} alt="" draggable={false} />
            )}
            <div className="dsh-ig-rf-video-progress-inner">
              <LoaderCircle className="dsh-ig-spin" size={24} />
              <strong>
                {videoStatusText(data.status, lang)}
                {data.progress !== undefined ? ` · ${data.progress}%` : ''}
              </strong>
              {data.startedAt !== undefined && (
                <span className="dsh-ig-rf-video-timer"><VideoElapsedTimer startedAt={data.startedAt} /></span>
              )}
              {data.progress !== undefined && (
                <div className="dsh-ig-rf-progress-track">
                  <div className="dsh-ig-rf-progress-fill" style={{ width: `${Math.min(100, Math.max(4, data.progress))}%` }} />
                </div>
              )}
            </div>
          </div>
        ) : isCompleted && data.asset !== undefined ? (
          <>
            <video
              ref={videoRef}
              key={data.asset.id}
              data-video-node-id={id}
              className={`dsh-ig-rf-video-el${playing ? ' nodrag nowheel' : ''}`}
              src={videoUrl(data.asset.id)}
              controls={playing}
              playsInline
              preload="metadata"
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => setPlaying(false)}
            />
            {!playing && (
              <button
                type="button"
                className="dsh-ig-rf-video-play-pill nodrag nopan"
                onPointerDown={e => e.stopPropagation()}
                onClick={e => {
                  e.stopPropagation()
                  void videoRef.current?.play().catch(() => {})
                }}
              >
                <Play size={10} fill="currentColor" />
                <span>{durationBadge}</span>
              </button>
            )}
          </>
        ) : isFailed ? (
          <div className="dsh-ig-rf-video-error">
            <AlertTriangle size={20} />
            <span className="dsh-ig-rf-video-error-text" title={data.error ? taskMessage(data.error, lang === 'zh') : undefined}>
              {data.error ? taskMessage(data.error, lang === 'zh') : videoStatusText(data.status, lang)}
            </span>
            {data.resumable === true && (
              <button
                type="button"
                className="nodrag nopan"
                onPointerDown={e => e.stopPropagation()}
                onClick={() => onResumeVideo(id)}
              >
                <RotateCw size={12} />
                <span>{pickLocaleText(lang, { zh: '继续完成（不重新生成）', en: 'Resume (free)' })}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="dsh-ig-rf-video-idle">
            {(frames.firstSrc !== undefined || frames.lastSrc !== undefined) ? (
              <div className={`dsh-ig-rf-video-frames-preview${frames.firstSrc && frames.lastSrc ? ' is-pair' : ''}`}>
                {frames.firstSrc !== undefined && (
                  <div className="dsh-ig-rf-video-frame-slot">
                    <img src={frames.firstSrc} alt="" draggable={false} />
                    <span>{pickLocaleText(lang, { zh: '首帧', en: 'First' })}</span>
                  </div>
                )}
                {frames.lastSrc !== undefined && (
                  <div className="dsh-ig-rf-video-frame-slot">
                    <img src={frames.lastSrc} alt="" draggable={false} />
                    <span>{pickLocaleText(lang, { zh: '尾帧', en: 'Last' })}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="dsh-ig-rf-video-empty-icon">
                <Clapperboard size={24} />
              </div>
            )}
            <div className="dsh-ig-rf-video-idle-caption">
              {data.prompt.trim().length > 0
                ? data.prompt
                : selected
                  ? pickLocaleText(lang, { zh: '在底部输入框填写运镜并生成', en: 'Describe motion in bottom bar' })
                  : pickLocaleText(lang, { zh: '选中后在底部输入框填写运镜并生成', en: 'Select and describe motion below' })}
            </div>
          </div>
        )}
      </div>

      <Handle type="source" position={Position.Right} className="dsh-ig-rf-handle is-plus" />
    </div>
  )
})

export const PromptNodeComponent: FC<NodeProps<CanvasPromptNode>> = memo(({ id, data, selected }) => {
  const { lang, onUpdatePromptNode, onOpenPromptImagePicker, onClearPromptImage } = useContext(CanvasNodeActionsContext)
  const [editing, setEditing] = useState(false)
  const [resolvedImageSrc, setResolvedImageSrc] = useState(data.imageSrc ?? '')
  const [dragOver, setDragOver] = useState(false)

  useEffect(() => {
    if (data.imageSrc && data.imageSrc.length > 0) {
      setResolvedImageSrc(data.imageSrc)
      return
    }
    if (data.attachment === undefined) {
      setResolvedImageSrc('')
      return
    }
    let active = true
    let objectUrl: string | undefined
    void fetchAttachmentBlob(data.attachment).then(blob => {
      if (!active) return
      objectUrl = URL.createObjectURL(blob)
      setResolvedImageSrc(objectUrl)
    }).catch(() => {
      if (active) setResolvedImageSrc('')
    })
    return () => {
      active = false
      if (objectUrl !== undefined) URL.revokeObjectURL(objectUrl)
    }
  }, [data.attachment, data.imageSrc])

  const placeholder = pickLocaleText(lang, {
    zh: '双击或选中后在底部输入角色/风格设定词…',
    en: 'Double-click or use bottom bar to edit character/style prompt…',
  })

  const openPicker = (): void => {
    onOpenPromptImagePicker(id)
  }

  return (
    <div
      className={`dsh-ig-rf-node dsh-ig-rf-prompt-node${selected ? ' is-selected' : ''}${dragOver ? ' is-drag-over' : ''}`}
      onDoubleClick={e => { e.stopPropagation(); setEditing(true) }}
      onDragOver={e => {
        if (!e.dataTransfer.types.includes(GALLERY_IMAGE_MIME) && !e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={() => { setDragOver(false) }}
    >
      <NodeResizer
        isVisible={selected}
        minWidth={200}
        minHeight={160}
        lineClassName="dsh-ig-rf-resizer-line"
        handleClassName="dsh-ig-rf-resizer-handle"
      />
      <div className="dsh-ig-rf-node-meta">
        <div className="dsh-ig-rf-node-meta-left">
          <Sparkles size={11} />
          <span className="dsh-ig-rf-node-title" title={data.title}>
            {data.title || pickLocaleText(lang, { zh: '角色 / 风格卡', en: 'Character / Style' })}
          </span>
        </div>
        {resolvedImageSrc.length > 0 && (
          <div className="dsh-ig-rf-node-meta-right">
            <span className="dsh-ig-rf-prompt-badge">{pickLocaleText(lang, { zh: '图+词', en: 'Ref+Text' })}</span>
          </div>
        )}
      </div>

      {resolvedImageSrc.length > 0 ? (
        <div className="dsh-ig-rf-prompt-media">
          <img src={resolvedImageSrc} alt={data.title || 'reference'} draggable={false} />
          <div className="dsh-ig-rf-prompt-media-actions nodrag nopan" onPointerDown={e => e.stopPropagation()}>
            <button
              type="button"
              title={pickLocaleText(lang, { zh: '更换参考图（素材库 / 画布 / 本地）', en: 'Replace image' })}
              onClick={openPicker}
            >
              <ImagePlus size={11} />
            </button>
            <button
              type="button"
              title={pickLocaleText(lang, { zh: '移除参考图', en: 'Remove image' })}
              onClick={() => onClearPromptImage(id)}
            >
              <X size={11} />
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="dsh-ig-rf-prompt-upload nodrag nopan"
          onPointerDown={e => e.stopPropagation()}
          onClick={openPicker}
        >
          <ImagePlus size={14} />
          <span>{pickLocaleText(lang, { zh: '选择参考图', en: 'Choose image' })}</span>
        </button>
      )}

      {editing ? (
        <textarea
          className="dsh-ig-rf-prompt-textarea nodrag nowheel"
          value={data.prompt}
          placeholder={placeholder}
          autoFocus
          onChange={e => onUpdatePromptNode(id, { prompt: e.target.value })}
          onBlur={() => setEditing(false)}
          onKeyDown={e => {
            e.stopPropagation()
            if (e.key === 'Escape') setEditing(false)
          }}
        />
      ) : (
        <div className={`dsh-ig-rf-prompt-body${data.prompt.trim().length === 0 ? ' is-empty' : ''}`}>
          {data.prompt.trim().length > 0 ? data.prompt : placeholder}
        </div>
      )}
      <Handle type="source" position={Position.Right} className="dsh-ig-rf-handle is-plus" />
    </div>
  )
})
