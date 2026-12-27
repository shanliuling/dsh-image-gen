/**
 * Lightweight film assembly modal for combining 2+ completed video clips from
 * a canvas section (or manual multi-selection) via lossless server-side MP4 remux.
 *
 * Supports drag-and-drop & button reordering, excluding/restoring unwanted
 * clips, custom film title, and optional mute (removes noisy AI audio or lets
 * mixed silent/audio clips merge cleanly).
 */
import { useEffect, useMemo, useState, type FC } from 'react'
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Film,
  GripVertical,
  LoaderCircle,
  RotateCcw,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { videoUrl } from '../../shared.js'
import { pickLocaleText, type UiLanguage } from '../locale-language.js'
import type { CanvasVideoNode } from './canvas-types.js'

export interface FilmComposeSelection {
  clipNodeIds: string[]
  title: string
  mute: boolean
}

export interface CanvasFilmComposerModalProps {
  lang: UiLanguage
  clips: readonly CanvasVideoNode[]
  defaultTitle: string
  sectionTitle?: string | undefined
  resolveThumb: (nodeId: string) => string | undefined
  merging: boolean
  error?: string | undefined
  onConfirm(selection: FilmComposeSelection): void
  onCancel(): void
}

function formatSeconds(node: CanvasVideoNode): number {
  const assetSecs = node.data.asset?.seconds
  if (typeof assetSecs === 'number' && Number.isFinite(assetSecs) && assetSecs > 0) {
    return assetSecs
  }
  const parsed = Number(node.data.seconds)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 5
}

export const CanvasFilmComposerModal: FC<CanvasFilmComposerModalProps> = ({
  lang,
  clips,
  defaultTitle,
  sectionTitle,
  resolveThumb,
  merging,
  error,
  onConfirm,
  onCancel,
}) => {
  const [orderedIds, setOrderedIds] = useState<string[]>(() => clips.map(c => c.id))
  const [removedIds, setRemovedIds] = useState<string[]>([])
  const [title, setTitle] = useState<string>(defaultTitle)
  const [mute, setMute] = useState<boolean>(false)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dragOverId, setDragOverId] = useState<string | null>(null)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !merging) onCancel()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [merging, onCancel])

  const clipById = useMemo(() => {
    const map = new Map<string, CanvasVideoNode>()
    for (const clip of clips) map.set(clip.id, clip)
    return map
  }, [clips])

  const activeClips = useMemo(
    () => orderedIds.map(id => clipById.get(id)).filter((c): c is CanvasVideoNode => c !== undefined),
    [clipById, orderedIds],
  )

  const removedClips = useMemo(
    () => removedIds.map(id => clipById.get(id)).filter((c): c is CanvasVideoNode => c !== undefined),
    [clipById, removedIds],
  )

  const totalDuration = useMemo(
    () => activeClips.reduce((sum, clip) => sum + formatSeconds(clip), 0),
    [activeClips],
  )

  const moveClip = (fromIndex: number, toIndex: number): void => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || toIndex >= orderedIds.length) return
    setOrderedIds(prev => {
      const next = [...prev]
      const [moved] = next.splice(fromIndex, 1)
      if (moved === undefined) return prev
      next.splice(toIndex, 0, moved)
      return next
    })
  }

  const removeClip = (clipId: string): void => {
    setOrderedIds(prev => prev.filter(id => id !== clipId))
    setRemovedIds(prev => (prev.includes(clipId) ? prev : [...prev, clipId]))
  }

  const restoreClip = (clipId: string): void => {
    setRemovedIds(prev => prev.filter(id => id !== clipId))
    setOrderedIds(prev => (prev.includes(clipId) ? prev : [...prev, clipId]))
  }

  const handleDropOn = (targetId: string): void => {
    if (draggingId === null || draggingId === targetId) {
      setDraggingId(null)
      setDragOverId(null)
      return
    }
    const fromIndex = orderedIds.indexOf(draggingId)
    const toIndex = orderedIds.indexOf(targetId)
    moveClip(fromIndex, toIndex)
    setDraggingId(null)
    setDragOverId(null)
  }

  const canConfirm = activeClips.length >= 2 && !merging

  const heading = sectionTitle
    ? pickLocaleText(lang, {
        zh: `合成「${sectionTitle}」成片`,
        en: `Assemble "${sectionTitle}" Film`,
      })
    : pickLocaleText(lang, {
        zh: '编排并合成成片 MP4',
        en: 'Assemble Film MP4',
      })

  return (
    <div
      className="dsh-ig-rf-picker-backdrop nodrag nopan"
      onPointerDown={e => e.stopPropagation()}
      onClick={() => { if (!merging) onCancel() }}
    >
      <div
        className="dsh-ig-rf-picker-modal dsh-ig-rf-batch-modal dsh-ig-rf-film-modal"
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        onClick={e => e.stopPropagation()}
      >
        <div className="dsh-ig-rf-picker-header">
          <div className="dsh-ig-rf-batch-title">
            <Film size={16} />
            <strong>{heading}</strong>
          </div>
          <button
            type="button"
            className="dsh-ig-rf-batch-close"
            disabled={merging}
            aria-label={pickLocaleText(lang, { zh: '关闭', en: 'Close' })}
            onClick={onCancel}
          >
            <X size={15} />
          </button>
        </div>

        <div className="dsh-ig-rf-batch-body">
          {/* Title + Audio controls */}
          <div className="dsh-ig-rf-film-controls">
            <label className="dsh-ig-rf-film-field">
              <span>{pickLocaleText(lang, { zh: '成片标题', en: 'Film title' })}</span>
              <input
                type="text"
                value={title}
                maxLength={120}
                disabled={merging}
                placeholder={defaultTitle}
                onChange={e => setTitle(e.target.value)}
              />
            </label>

            <div className="dsh-ig-rf-film-field">
              <span>{pickLocaleText(lang, { zh: '音轨处理', en: 'Audio' })}</span>
              <div className="dsh-ig-rf-film-audio-toggle" role="group" aria-label={pickLocaleText(lang, { zh: '音轨处理', en: 'Audio' })}>
                <button
                  type="button"
                  disabled={merging}
                  className={!mute ? 'is-active' : ''}
                  onClick={() => setMute(false)}
                >
                  <Volume2 size={13} />
                  <span>{pickLocaleText(lang, { zh: '保留原声', en: 'Keep audio' })}</span>
                </button>
                <button
                  type="button"
                  disabled={merging}
                  className={mute ? 'is-active' : ''}
                  onClick={() => setMute(true)}
                >
                  <VolumeX size={13} />
                  <span>{pickLocaleText(lang, { zh: '静音输出', en: 'Mute' })}</span>
                </button>
              </div>
              <small className="dsh-ig-rf-film-audio-hint">
                {mute
                  ? pickLocaleText(lang, { zh: '将移除所有原声轨道（可去除杂音，或兼容有声/无声镜头混拼）', en: 'Strips audio tracks (removes noise and allows mixing silent & audio clips)' })
                  : pickLocaleText(lang, { zh: '1 秒无损直拼并保留各镜原声；若混拼有声与无声镜头报错可切换为静音', en: 'Fast lossless remux keeping original audio; switch to Mute if audio tracks differ' })}
              </small>
            </div>
          </div>

          {error && (
            <div className="dsh-ig-rf-batch-warn is-error" role="alert">
              <AlertTriangle size={14} />
              <span>{error}</span>
            </div>
          )}

          {/* Ordered clip list */}
          <div className="dsh-ig-rf-film-list-head">
            <span>
              {pickLocaleText(lang, {
                zh: `镜头顺序（${activeClips.length} 段 · 共约 ${totalDuration.toFixed(1).replace(/\.0$/, '')}s）`,
                en: `Shot order (${activeClips.length} clips · ~${totalDuration.toFixed(1).replace(/\.0$/, '')}s)`,
              })}
            </span>
            <small>{pickLocaleText(lang, { zh: '拖拽或点箭头调整顺序', en: 'Drag or use arrows to reorder' })}</small>
          </div>

          <div className="dsh-ig-rf-batch-list dsh-ig-rf-film-list">
            {activeClips.map((clip, index) => {
              const thumb = resolveThumb(clip.id)
              const secs = formatSeconds(clip)
              const isDragging = draggingId === clip.id
              const isDragOver = dragOverId === clip.id && draggingId !== clip.id
              return (
                <div
                  key={clip.id}
                  draggable={!merging}
                  className={`dsh-ig-rf-film-item${isDragging ? ' is-dragging' : ''}${isDragOver ? ' is-drag-over' : ''}`}
                  onDragStart={e => {
                    setDraggingId(clip.id)
                    e.dataTransfer.effectAllowed = 'move'
                    try { e.dataTransfer.setData('text/plain', clip.id) } catch { /* ignore */ }
                  }}
                  onDragOver={e => {
                    e.preventDefault()
                    e.dataTransfer.dropEffect = 'move'
                    if (dragOverId !== clip.id) setDragOverId(clip.id)
                  }}
                  onDragLeave={() => {
                    if (dragOverId === clip.id) setDragOverId(null)
                  }}
                  onDrop={e => {
                    e.preventDefault()
                    handleDropOn(clip.id)
                  }}
                  onDragEnd={() => {
                    setDraggingId(null)
                    setDragOverId(null)
                  }}
                >
                  <span className="dsh-ig-rf-film-drag-handle" aria-hidden="true">
                    <GripVertical size={13} />
                  </span>
                  <span className="dsh-ig-rf-batch-item-idx">{index + 1}</span>
                  <div className="dsh-ig-rf-film-thumb">
                    {thumb ? (
                      <img src={thumb} alt="" draggable={false} />
                    ) : clip.data.asset ? (
                      <video src={videoUrl(clip.data.asset.id)} muted playsInline preload="metadata" />
                    ) : null}
                  </div>
                  <div className="dsh-ig-rf-batch-item-text">
                    <div className="dsh-ig-rf-batch-item-head">
                      <strong>{clip.data.title || clip.id}</strong>
                      <span className="dsh-ig-rf-batch-wave-tag">
                        {clip.data.size || '16:9'} · {Number(secs.toFixed(1))}s
                      </span>
                    </div>
                    {clip.data.prompt && (
                      <span className="dsh-ig-rf-batch-item-sub">{clip.data.prompt.slice(0, 72)}</span>
                    )}
                  </div>
                  <div className="dsh-ig-rf-film-item-actions">
                    <button
                      type="button"
                      disabled={merging || index === 0}
                      title={pickLocaleText(lang, { zh: '上移', en: 'Move up' })}
                      aria-label={pickLocaleText(lang, { zh: '上移', en: 'Move up' })}
                      onClick={() => moveClip(index, index - 1)}
                    >
                      <ArrowUp size={12} />
                    </button>
                    <button
                      type="button"
                      disabled={merging || index === activeClips.length - 1}
                      title={pickLocaleText(lang, { zh: '下移', en: 'Move down' })}
                      aria-label={pickLocaleText(lang, { zh: '下移', en: 'Move down' })}
                      onClick={() => moveClip(index, index + 1)}
                    >
                      <ArrowDown size={12} />
                    </button>
                    <button
                      type="button"
                      className="is-danger"
                      disabled={merging}
                      title={pickLocaleText(lang, { zh: '剔除此镜头', en: 'Exclude clip' })}
                      aria-label={pickLocaleText(lang, { zh: '剔除此镜头', en: 'Exclude clip' })}
                      onClick={() => removeClip(clip.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>

          {activeClips.length < 2 && (
            <div className="dsh-ig-rf-batch-warn">
              <AlertTriangle size={14} />
              <span>
                {pickLocaleText(lang, {
                  zh: '至少需要保留 2 段视频才能合成成片。',
                  en: 'Keep at least 2 clips to assemble a film.',
                })}
              </span>
            </div>
          )}

          {removedClips.length > 0 && (
            <div className="dsh-ig-rf-film-removed">
              <span className="dsh-ig-rf-film-removed-label">
                {pickLocaleText(lang, {
                  zh: `已剔除 (${removedClips.length})：`,
                  en: `Excluded (${removedClips.length}):`,
                })}
              </span>
              <div className="dsh-ig-rf-film-removed-chips">
                {removedClips.map(clip => (
                  <button
                    key={clip.id}
                    type="button"
                    disabled={merging}
                    onClick={() => restoreClip(clip.id)}
                  >
                    <RotateCcw size={11} />
                    <span>{clip.data.title || clip.id}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="dsh-ig-rf-picker-footer">
          <button
            type="button"
            className="dsh-ig-rf-picker-cancel-btn"
            disabled={merging}
            onClick={onCancel}
          >
            {pickLocaleText(lang, { zh: '取消', en: 'Cancel' })}
          </button>
          <button
            type="button"
            className="dsh-ig-rf-batch-confirm-btn"
            disabled={!canConfirm}
            onClick={() => {
              const trimmed = title.trim()
              onConfirm({
                clipNodeIds: activeClips.map(c => c.id),
                title: trimmed.length > 0 ? trimmed.slice(0, 120) : defaultTitle,
                mute,
              })
            }}
          >
            {merging ? <LoaderCircle size={13} className="dsh-ig-spin" /> : <Film size={13} />}
            <span>
              {merging
                ? pickLocaleText(lang, { zh: '正在无损合成…', en: 'Merging…' })
                : pickLocaleText(lang, {
                    zh: `合成成片 (${activeClips.length}段)`,
                    en: `Assemble film (${activeClips.length})`,
                  })}
            </span>
          </button>
        </div>
      </div>
    </div>
  )
}
