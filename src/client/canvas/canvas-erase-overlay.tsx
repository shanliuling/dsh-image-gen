/**
 * Lightweight mask-painting overlay for one selected canvas ImageNode.
 * Actual network generation and pixel compositing run inside
 * `canvas-mask-jobs.ts`, so submitting closes this modal immediately and
 * lets the user keep working while a placeholder node completes in place.
 */
import { useCallback, useEffect, useRef, useState, type FC, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { fetchAttachmentBlob } from '../image-cache.js'
import { pickLocaleText, type UiLanguage } from '../locale-language.js'
import { REDRAW_MAX_CHARS } from '../mask-edit.js'
import type { MaskEditKind } from './canvas-mask-jobs.js'
import { renderStrokeSvgPath } from './canvas-stroke.js'
import type { CanvasEraseTarget, CanvasImageNode, CanvasStroke } from './canvas-types.js'

export {
  canvasNodeCommitBlocker,
  loadEditedImageFromBlob,
  parseCanvasUploadPayload,
  parseStudioGeneratePayload,
  waitWithAbort,
  type MaskEditKind,
} from './canvas-mask-jobs.js'

type BrushLevel = 's' | 'm' | 'l' | 'xl'
const BRUSH_LEVELS: readonly BrushLevel[] = ['s', 'm', 'l', 'xl']
const BRUSH_FRACTIONS: Record<BrushLevel, number> = { s: 0.015, m: 0.03, l: 0.06, xl: 0.1 }

interface EraseCopy {
  thickness: string
  brushLevels: Record<BrushLevel, string>
  undo: string
  clear: string
  run: string
  redrawRun: string
  cancel: string
  close: string
  redrawPlaceholder: string
  redrawCaption: string
  emptyMask: string
  editUnsupported: string
}

const COPY: Record<'zh' | 'en', EraseCopy> = {
  zh: {
    thickness: '粗细',
    brushLevels: { s: '细', m: '中', l: '粗', xl: '特粗' },
    undo: '撤销',
    clear: '清除',
    run: '执行擦除',
    redrawRun: '执行重绘',
    cancel: '取消',
    close: '关闭',
    redrawPlaceholder: '改成什么？例如：一朵粉色的小花',
    redrawCaption: '提交后立即后台执行，可继续操作画布或切换页面',
    emptyMask: '请先涂抹要擦除的区域',
    editUnsupported: '请先选择支持图生图的渠道',
  },
  en: {
    thickness: 'Stroke',
    brushLevels: { s: 'S', m: 'M', l: 'L', xl: 'XL' },
    undo: 'Undo',
    clear: 'Clear',
    run: 'Erase selection',
    redrawRun: 'Redraw selection',
    cancel: 'Cancel',
    close: 'Close',
    redrawPlaceholder: 'Change it to… e.g. a small pink flower',
    redrawCaption: 'Runs in the background — keep working on the canvas or switch tabs.',
    emptyMask: 'Paint over the area to erase first',
    editUnsupported: 'Choose a channel that supports image editing first',
  },
}

export interface CanvasEraseOverlayProps {
  node: CanvasImageNode
  kind: MaskEditKind
  lang: UiLanguage
  editTarget?: CanvasEraseTarget | undefined
  onSubmitJob(payload: {
    kind: MaskEditKind
    strokes: CanvasStroke[]
    instruction: string
    label: string
  }): void
  onClose(): void
}

export const CanvasEraseOverlay: FC<CanvasEraseOverlayProps> = ({
  node,
  kind,
  lang,
  editTarget,
  onSubmitJob,
  onClose,
}) => {
  const copy = lang === 'zh' ? COPY.zh : COPY.en
  const [brushLevel, setBrushLevel] = useState<BrushLevel>('m')
  const [strokes, setStrokes] = useState<CanvasStroke[]>([])
  const [activeStroke, setActiveStroke] = useState<CanvasStroke | null>(null)
  const [instruction, setInstruction] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({
    w: Math.max(1, node.data.naturalWidth),
    h: Math.max(1, node.data.naturalHeight),
  })
  const [previewSrc, setPreviewSrc] = useState<string>(node.data.src)

  const svgRef = useRef<SVGSVGElement | null>(null)
  const drawingRef = useRef(false)
  const submittedRef = useRef(false)

  useEffect(() => {
    if (previewSrc.length > 0) return
    if (node.data.attachment === undefined) return
    let active = true
    let objectUrl: string | undefined
    void fetchAttachmentBlob(node.data.attachment).then(blob => {
      if (!active) return
      objectUrl = URL.createObjectURL(blob)
      setPreviewSrc(objectUrl)
    }).catch(() => {})
    return () => {
      active = false
      if (objectUrl !== undefined) URL.revokeObjectURL(objectUrl)
    }
  }, [node.data.attachment, previewSrc])

  const pointerToImagePoint = useCallback((event: ReactPointerEvent<SVGSVGElement>): [number, number, number] => {
    const svg = svgRef.current
    if (svg === null) return [0, 0, 0.5]
    const rect = svg.getBoundingClientRect()
    const scaleX = naturalSize.w / Math.max(1, rect.width)
    const scaleY = naturalSize.h / Math.max(1, rect.height)
    const x = Math.max(0, Math.min(naturalSize.w, (event.clientX - rect.left) * scaleX))
    const y = Math.max(0, Math.min(naturalSize.h, (event.clientY - rect.top) * scaleY))
    const pressure = event.pressure > 0 ? event.pressure : 0.5
    return [x, y, pressure]
  }, [naturalSize.h, naturalSize.w])

  const brushSize = Math.max(6, Math.min(naturalSize.w, naturalSize.h) * BRUSH_FRACTIONS[brushLevel])

  const handlePointerDown = (event: ReactPointerEvent<SVGSVGElement>): void => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    drawingRef.current = true
    setErrorMessage('')
    const pt = pointerToImagePoint(event)
    setActiveStroke({
      id: `mask-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      points: [pt],
      color: 'rgba(239, 68, 68, 0.58)',
      size: brushSize,
    })
  }

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>): void => {
    if (!drawingRef.current || activeStroke === null) return
    event.preventDefault()
    const pt = pointerToImagePoint(event)
    setActiveStroke(current => current === null ? null : { ...current, points: [...current.points, pt] })
  }

  const handlePointerUp = (event: ReactPointerEvent<SVGSVGElement>): void => {
    if (!drawingRef.current) return
    drawingRef.current = false
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    if (activeStroke !== null) {
      setStrokes(current => [...current, activeStroke])
      setActiveStroke(null)
    }
  }

  const submitEdit = useCallback((): void => {
    if (submittedRef.current) return
    if (strokes.length === 0) {
      setErrorMessage(copy.emptyMask)
      return
    }
    if (editTarget === undefined || !editTarget.profile.supportsEditing) {
      setErrorMessage(copy.editUnsupported)
      return
    }
    const trimmed = instruction.trim()
    if (kind === 'redraw' && trimmed.length === 0) return

    submittedRef.current = true
    const label = kind === 'redraw'
      ? pickLocaleText(lang, { zh: `重绘：${trimmed}`, en: `Redraw: ${trimmed}` })
      : pickLocaleText(lang, { zh: '擦除', en: 'Erase' })
    onSubmitJob({
      kind,
      strokes: [...strokes],
      instruction: trimmed,
      label,
    })
    onClose()
  }, [copy.editUnsupported, copy.emptyMask, editTarget, instruction, kind, lang, onClose, onSubmitJob, strokes])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose()
      } else if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        event.stopPropagation()
        setStrokes(current => current.slice(0, -1))
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [onClose])

  const onInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    event.stopPropagation()
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      if (strokes.length > 0 && instruction.trim().length > 0) submitEdit()
    }
  }

  const canRun = strokes.length > 0 && (kind === 'erase' || instruction.trim().length > 0)

  return (
    <div className="dsh-ig-rf-erase-backdrop" role="dialog" aria-modal="true" onPointerDown={e => e.stopPropagation()}>
      <div className="dsh-ig-rf-erase-stage">
        <div className="dsh-ig-rf-erase-canvas-wrap">
          {previewSrc.length > 0 && (
            <img
              src={previewSrc}
              alt={node.data.name ?? ''}
              draggable={false}
              onLoad={e => {
                const img = e.currentTarget
                if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                  setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight })
                }
              }}
            />
          )}
          <svg
            ref={svgRef}
            className="dsh-ig-rf-erase-svg"
            viewBox={`0 0 ${naturalSize.w} ${naturalSize.h}`}
            preserveAspectRatio="none"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            {strokes.map(stroke => (
              <path key={stroke.id} d={renderStrokeSvgPath(stroke)} fill={stroke.color} />
            ))}
            {activeStroke !== null && (
              <path d={renderStrokeSvgPath(activeStroke)} fill={activeStroke.color} />
            )}
          </svg>
        </div>

        <div className={`dsh-ig-canvas-erase-panel dsh-ig-rf-erase-panel${kind === 'redraw' ? ' is-redraw' : ''}`}>
          <div className="dsh-ig-canvas-erase-row">
            {kind === 'redraw' && (
              <input
                className="dsh-ig-canvas-erase-input"
                value={instruction}
                maxLength={REDRAW_MAX_CHARS}
                placeholder={copy.redrawPlaceholder}
                autoFocus
                onChange={e => setInstruction(e.target.value)}
                onKeyDown={onInputKeyDown}
                onKeyUp={e => e.stopPropagation()}
              />
            )}
            <span className="dsh-ig-canvas-erase-label">{copy.thickness}</span>
            {BRUSH_LEVELS.map(level => (
              <button
                key={level}
                type="button"
                className={brushLevel === level ? 'is-active' : ''}
                onClick={() => setBrushLevel(level)}
              >
                {copy.brushLevels[level]}
              </button>
            ))}
            <span className="dsh-ig-canvas-erase-divider" />
            <button type="button" disabled={strokes.length === 0} onClick={() => setStrokes(c => c.slice(0, -1))}>{copy.undo}</button>
            <button type="button" disabled={strokes.length === 0} onClick={() => setStrokes([])}>{copy.clear}</button>
            <button type="button" className="is-primary" disabled={!canRun} onClick={submitEdit}>
              {kind === 'redraw' ? copy.redrawRun : copy.run}
            </button>
            <button type="button" onClick={onClose}>{copy.cancel}</button>
          </div>
          {errorMessage.length > 0 ? (
            <div className="dsh-ig-canvas-erase-error" role="alert">{errorMessage}</div>
          ) : (
            <div className="dsh-ig-canvas-erase-caption">{copy.redrawCaption}</div>
          )}
        </div>
      </div>
    </div>
  )
}
