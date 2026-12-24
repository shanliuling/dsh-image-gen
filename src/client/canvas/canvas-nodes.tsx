/**
 * React Flow custom node components for the infinite canvas:
 * ImageNode (with attachment rehydration, resize, ports, and erase/redraw actions),
 * DrawNode (freehand vector strokes from perfect-freehand),
 * NoteNode (sticky note with inline double-click editing),
 * GeoNode (simple frame/ellipse annotation).
 */
import { createContext, memo, useContext, useEffect, useState, type FC } from 'react'
import { Handle, NodeResizer, Position, type NodeProps, type NodeTypes } from '@xyflow/react'
import { Eraser, PencilLine, Trash2 } from 'lucide-react'
import { fetchAttachmentBlob } from '../image-cache.js'
import { pickLocaleText, type UiLanguage } from '../locale-language.js'
import { renderStrokeSvgPath } from './canvas-stroke.js'
import type {
  CanvasDrawNode,
  CanvasEraseTarget,
  CanvasGeoNode,
  CanvasImageNode,
  CanvasNoteNode,
} from './canvas-types.js'
import type { MaskEditKind } from './canvas-erase-overlay.js'

export interface CanvasNodeActions {
  lang: UiLanguage
  editTarget?: CanvasEraseTarget | undefined
  singleSelectedId: string | null
  onStartMaskEdit(nodeId: string, kind: MaskEditKind): void
  onDeleteNode(nodeId: string): void
  onUpdateNoteText(nodeId: string, text: string): void
}

export const CanvasNodeActionsContext = createContext<CanvasNodeActions>({
  lang: 'zh',
  singleSelectedId: null,
  onStartMaskEdit: () => {},
  onDeleteNode: () => {},
  onUpdateNoteText: () => {},
})

const ImageNodeComponent: FC<NodeProps<CanvasImageNode>> = memo(({ id, data, selected }) => {
  const { lang, editTarget, singleSelectedId, onStartMaskEdit, onDeleteNode } = useContext(CanvasNodeActionsContext)
  const [resolvedSrc, setResolvedSrc] = useState(data.src)

  useEffect(() => {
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
  }, [data.attachment, data.src])

  const isGif = data.attachment?.mediaType === 'image/gif' || data.src.startsWith('data:image/gif')
  const showActions = selected && singleSelectedId === id && data.locked !== true && !isGif
  const canEdit = editTarget !== undefined && editTarget.profile.supportsEditing

  const eraseLabel = pickLocaleText(lang, { zh: '擦除', en: 'Erase', fr: 'Effacer', ru: 'Стереть' })
  const redrawLabel = pickLocaleText(lang, { zh: '局部重绘', en: 'Redraw', fr: 'Redessiner', ru: 'Перерисовать' })
  const unsupportedTitle = pickLocaleText(lang, {
    zh: '请先在工作台选择支持图生图的渠道',
    en: 'Select a workbench channel that supports image editing first',
  })
  const deleteLabel = pickLocaleText(lang, { zh: '删除', en: 'Delete', fr: 'Supprimer', ru: 'Удалить' })

  return (
    <div className={`dsh-ig-rf-node dsh-ig-rf-image-node${selected ? ' is-selected' : ''}`}>
      <NodeResizer isVisible={selected} keepAspectRatio minWidth={48} minHeight={48} lineClassName="dsh-ig-rf-resizer-line" handleClassName="dsh-ig-rf-resizer-handle" />
      <Handle type="target" position={Position.Left} className="dsh-ig-rf-handle" />
      {resolvedSrc.length > 0 ? (
        <img src={resolvedSrc} alt={data.name ?? ''} draggable={false} />
      ) : (
        <div className="dsh-ig-rf-image-placeholder">{pickLocaleText(lang, { zh: '加载中…', en: 'Loading…' })}</div>
      )}
      <Handle type="source" position={Position.Right} className="dsh-ig-rf-handle" />
      {showActions && (
        <div className="dsh-ig-rf-node-actions nodrag nopan" onPointerDown={e => e.stopPropagation()}>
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
          <button
            type="button"
            title={deleteLabel}
            aria-label={deleteLabel}
            onClick={() => onDeleteNode(id)}
          >
            <Trash2 size={12} />
          </button>
        </div>
      )}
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

export const CANVAS_NODE_TYPES: NodeTypes = {
  image: ImageNodeComponent,
  draw: DrawNodeComponent,
  note: NoteNodeComponent,
  geo: GeoNodeComponent,
}
