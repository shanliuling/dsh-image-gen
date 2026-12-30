import { animate } from 'motion/mini'
import { useReducedMotion } from 'motion/react'
import { Fragment, useLayoutEffect, useRef, useState, type FC } from 'react'
import {
  autoUpdate, flip, FloatingFocusManager, offset, shift, size, useDismiss,
  useFloating, useInteractions, useListNavigation, useRole,
} from '@floating-ui/react'
import { Clapperboard, Frame, ImagePlus, Scissors, Sparkles, StickyNote, Type } from 'lucide-react'
import { pickLocaleText, type UiLanguage } from '../locale-language.js'
import type { CanvasNode } from './canvas-types.js'

export type BlankNodeKind = 'image' | 'video' | 'note' | 'text' | 'prompt'

export type QuickAddAction =
  | BlankNodeKind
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
  icon: BlankNodeKind | 'tail-video' | 'tail-image'
}

export interface CanvasQuickAddMenuProps {
  lang: UiLanguage
  sourceNode: CanvasNode | undefined
  screenPos: { x: number; y: number }
  container: HTMLElement
  onPick(action: QuickAddAction): void
  onClose(): void
}

export const CanvasQuickAddMenu: FC<CanvasQuickAddMenuProps> = ({
  lang,
  sourceNode,
  screenPos,
  container,
  onPick,
  onClose,
}) => {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const listRef = useRef<(HTMLButtonElement | null)[]>([])
  const boundary = { boundary: container, padding: { top: 58, right: 8, bottom: 8, left: 8 } }
  const { refs, floatingStyles, context, isPositioned } = useFloating({
    open: true,
    onOpenChange: (open, _event, reason) => {
      if (open) return
      if (reason === 'escape-key') container.querySelector<HTMLButtonElement>('.dsh-ig-rf-add')?.focus({ preventScroll: true })
      onClose()
    },
    placement: 'bottom-start',
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(5), flip(boundary), shift({ ...boundary, crossAxis: true }),
      size({ ...boundary, apply({ availableWidth, availableHeight, elements }) {
        Object.assign(elements.floating.style, {
          maxWidth: Math.max(0, availableWidth) + 'px',
          maxHeight: Math.max(0, availableHeight) + 'px',
        })
      } }),
    ],
  })
  useLayoutEffect(() => {
    refs.setPositionReference({
      contextElement: container,
      getBoundingClientRect() {
        const rect = container.getBoundingClientRect()
        return new DOMRect(rect.left + screenPos.x, rect.top + screenPos.y, 0, 0)
      },
    })
  }, [refs, container, screenPos])
  const dismiss = useDismiss(context, {
    outsidePress: event => !(event.target instanceof Element && container.contains(event.target)
      && event.target.closest('.dsh-ig-rf-add')),
  })
  const role = useRole(context, { role: 'menu' })
  const navigation = useListNavigation(context, {
    listRef, activeIndex, onNavigate: setActiveIndex, loop: true, focusItemOnOpen: true,
  })
  const { getFloatingProps, getItemProps } = useInteractions([dismiss, role, navigation])

  let items: QuickAddItem[] = []
  if (!sourceNode) {
    items = [
      { action: 'image', icon: 'image',
        label: pickLocaleText(lang, { zh: '图片', en: 'Image', fr: 'Image', ru: 'Изображение' }),
        hint: pickLocaleText(lang, { zh: '新建图片草稿', en: 'Start an image draft', fr: 'Créer un brouillon', ru: 'Создать черновик' }) },
      { action: 'video', icon: 'video',
        label: pickLocaleText(lang, { zh: '视频镜头', en: 'Video shot', fr: 'Plan vidéo', ru: 'Видеокадр' }),
        hint: pickLocaleText(lang, { zh: '新建镜头草稿', en: 'Start a shot draft', fr: 'Créer un plan', ru: 'Создать черновик кадра' }) },
      { action: 'prompt', icon: 'prompt',
        label: pickLocaleText(lang, { zh: '角色或风格卡', en: 'Character or style', fr: 'Personnage ou style', ru: 'Персонаж или стиль' }),
        hint: pickLocaleText(lang, { zh: '保存可复用的提示词和参考图', en: 'Reuse prompts and references', fr: 'Réutiliser les références', ru: 'Сохранить референсы' }) },
      { action: 'note', icon: 'note', label: pickLocaleText(lang, { zh: '便签', en: 'Note', fr: 'Note', ru: 'Заметка' }), hint: 'N' },
      { action: 'text', icon: 'text', label: pickLocaleText(lang, { zh: '文字标注', en: 'Text label', fr: 'Texte', ru: 'Текст' }), hint: 'T' },
    ]
  } else if (sourceNode.type === 'image') {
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

  const reduce=useReducedMotion()
  useLayoutEffect(()=>{
    const el=refs.floating.current
    if(!isPositioned||!el||reduce)return
    // Floating UI owns transform. Animate individual scale around the pointer.
    const box=el.getBoundingClientRect(),bounds=container.getBoundingClientRect()
    const x=Math.max(0, Math.min(box.width, bounds.x+screenPos.x-box.x))
    const y=Math.max(0, Math.min(box.height,bounds.y+screenPos.y-box.y))
    el.style.transformOrigin=x+'px '+y+'px'
    const control=animate(el,{scale:[.95,1],opacity:[0,1]},{duration:.16,ease:[.2,.78,.18,1]})
    return ()=>control.stop()
  },[isPositioned,refs,container,screenPos,reduce])
  if (items.length === 0) return null

  const title = sourceNode
    ? pickLocaleText(lang, { zh: '连接到新节点', en: 'Connect to new node', fr: 'Relier à un nouveau nœud', ru: 'Соединить с новым узлом' })
    : pickLocaleText(lang, { zh: '添加节点', en: 'Add node', fr: 'Ajouter un nœud', ru: 'Добавить узел' })
  return (
    <FloatingFocusManager context={context} modal={false} initialFocus={-1} returnFocus={false}>
      <div
        ref={refs.setFloating}
        className="dsh-ig-rf-quick-add"
        style={{ ...floatingStyles, visibility: isPositioned ? 'visible' : 'hidden' }}
        {...getFloatingProps({
          'aria-label': title,
          onContextMenu(event) {
            event.preventDefault()
          },
          onKeyDown(event) {
            if (sourceNode || event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
            const key = event.key.toLowerCase()
            if (key !== 'n' && key !== 't') return
            event.preventDefault()
            onPick(key === 'n' ? 'note' : 'text')
          },
        })}
      >
        <div className="dsh-ig-rf-quick-add-title">
          {title}
        </div>
        {items.map((item, index) => (
          <Fragment key={item.action}>
          {item.action==="note"&&<div role="separator" className="ig-menu-rule"/>}
          <button
            key={item.action}
            data-action={item.action}
            aria-keyshortcuts={item.action==="note"?"N":item.action==="text"?"T":undefined}
            type="button"
            {...getItemProps({ role: 'menuitem' })}
            ref={el => { listRef.current[index] = el }}
            tabIndex={activeIndex === index ? 0 : -1}
            disabled={item.disabled === true}
            onClick={() => onPick(item.action)}
          >
            <span className="dsh-ig-rf-quick-add-icon">
              {item.icon === 'video' ? <Clapperboard size={14} />
                : item.icon === 'tail-video' ? <Scissors size={14} />
                : item.icon === 'tail-image' ? <Frame size={14} />
                : item.icon === 'prompt' ? <Sparkles size={15} />
                : item.icon === 'note' ? <StickyNote size={15} />
                : item.icon === 'text' ? <Type size={15} />
                : <ImagePlus size={15} />}
            </span>
            <span className="dsh-ig-rf-quick-add-copy">
              <strong>{item.label}</strong>
              {item.action !== 'note' && item.action !== 'text' && <small>{item.hint}</small>}
            </span>
            {(item.action === 'note' || item.action === 'text') && <kbd>{item.hint}</kbd>}
          </button></Fragment>
        ))}
      </div>
    </FloatingFocusManager>
  )
}
