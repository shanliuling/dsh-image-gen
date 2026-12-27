/**
 * Floating Quick-Add popover shown when dragging from a node's right `+` source
 * handle and dropping onto empty canvas space.
 */
import { useEffect, useRef, type FC } from 'react'
import { Clapperboard, Frame, ImagePlus, Scissors } from 'lucide-react'
import { pickLocaleText, type UiLanguage } from '../locale-language.js'
import type { CanvasNode } from './canvas-types.js'

export type QuickAddAction =
  | 'video-from-image'
  | 'image-from-image'
  | 'tail-to-video'
  | 'tail-to-image'
  | 'image-from-style'
  | 'video-from-style'

interface QuickAddItem {
  action: QuickAddAction
  label: string
  hint: string
  disabled?: boolean
  icon: 'video' | 'image' | 'tail-video' | 'tail-image'
}

export interface CanvasQuickAddMenuProps {
  lang: UiLanguage
  sourceNode: CanvasNode
  screenPos: { x: number; y: number }
  containerSize: { w: number; h: number }
  onPick(action: QuickAddAction): void
  onClose(): void
}

export const CanvasQuickAddMenu: FC<CanvasQuickAddMenuProps> = ({
  lang,
  sourceNode,
  screenPos,
  containerSize,
  onPick,
  onClose,
}) => {
  const ref = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const onPointerDown = (event: PointerEvent): void => {
      if (ref.current?.contains(event.target as Node)) return
      onClose()
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [onClose])

  let items: QuickAddItem[] = []
  if (sourceNode.type === 'image') {
    const isGif = sourceNode.data.attachment?.mediaType === 'image/gif' || sourceNode.data.src.startsWith('data:image/gif')
    const hasMedia = sourceNode.data.src.length > 0 || sourceNode.data.attachment !== undefined
    items = [
      {
        action: 'video-from-image',
        label: pickLocaleText(lang, { zh: '以此图为首帧生成视频', en: 'Create video from first frame' }),
        hint: pickLocaleText(lang, { zh: '自动继承比例并连线', en: 'Inherits ratio & links automatically' }),
        disabled: isGif || !hasMedia,
        icon: 'video',
      },
      {
        action: 'image-from-image',
        label: pickLocaleText(lang, { zh: '由此图衍生 / 改图', en: 'Derive / edit image' }),
        hint: pickLocaleText(lang, { zh: '新建下游图片节点', en: 'Spawns linked downstream image' }),
        disabled: !hasMedia,
        icon: 'image',
      },
    ]
  } else if (sourceNode.type === 'video') {
    const ready = sourceNode.data.status === 'completed' && sourceNode.data.asset !== undefined
    items = [
      {
        action: 'tail-to-video',
        label: pickLocaleText(lang, { zh: '抽尾帧续接下一段视频', en: 'Chain tail frame to next video' }),
        hint: ready
          ? pickLocaleText(lang, { zh: '提取尾帧并自动连入下一镜', en: 'Grabs last frame & links new shot' })
          : pickLocaleText(lang, { zh: '需等待视频生成完成', en: 'Wait until video finishes' }),
        disabled: !ready,
        icon: 'tail-video',
      },
      {
        action: 'tail-to-image',
        label: pickLocaleText(lang, { zh: '提取尾帧为图片节点', en: 'Extract tail frame as image' }),
        hint: ready
          ? pickLocaleText(lang, { zh: '保存尾帧用于改图或复用', en: 'Save tail frame for reuse' })
          : pickLocaleText(lang, { zh: '需等待视频生成完成', en: 'Wait until video finishes' }),
        disabled: !ready,
        icon: 'tail-image',
      },
    ]
  } else if (sourceNode.type === 'prompt') {
    items = [
      {
        action: 'image-from-style',
        label: pickLocaleText(lang, { zh: '套用风格生成图片', en: 'New image with this style' }),
        hint: pickLocaleText(lang, { zh: '自动附加风格/角色词', en: 'Applies style prefix' }),
        icon: 'image',
      },
      {
        action: 'video-from-style',
        label: pickLocaleText(lang, { zh: '套用风格生成视频', en: 'New video with this style' }),
        hint: pickLocaleText(lang, { zh: '自动附加风格/角色词', en: 'Applies style prefix' }),
        icon: 'video',
      },
    ]
  }

  if (items.length === 0) return null

  const menuW = 248
  const menuH = items.length * 54 + 34
  const left = Math.max(12, Math.min(screenPos.x, Math.max(12, containerSize.w - menuW - 12)))
  const top = Math.max(12, Math.min(screenPos.y, Math.max(12, containerSize.h - menuH - 12)))

  return (
    <div
      ref={ref}
      className="dsh-ig-rf-quick-add"
      style={{ left, top, width: menuW }}
      role="menu"
      aria-label={pickLocaleText(lang, { zh: '快捷新建节点', en: 'Quick add node' })}
    >
      <div className="dsh-ig-rf-quick-add-title">
        {pickLocaleText(lang, { zh: '连接到新节点', en: 'Connect to new node' })}
      </div>
      {items.map(item => (
        <button
          key={item.action}
          type="button"
          role="menuitem"
          disabled={item.disabled === true}
          onClick={() => onPick(item.action)}
        >
          <span className="dsh-ig-rf-quick-add-icon">
            {item.icon === 'video' ? <Clapperboard size={14} />
              : item.icon === 'tail-video' ? <Scissors size={14} />
              : item.icon === 'tail-image' ? <Frame size={14} />
              : <ImagePlus size={14} />}
          </span>
          <span className="dsh-ig-rf-quick-add-copy">
            <strong>{item.label}</strong>
            <small>{item.hint}</small>
          </span>
        </button>
      ))}
    </div>
  )
}
