import { type FC } from 'react'
import { Frame } from 'lucide-react'
import { pickLocaleText, type UiLanguage } from '../locale-language.js'
import type { GalleryItem } from '../gallery-store.js'
import { galleryLanding } from './gallery-image-transfer.js'
import { sendTlLanding } from './tl-canvas-bridge.js'

/** Send one gallery image to the infinite canvas (live when open, queued otherwise). */
export const GalleryCanvasButton: FC<{
  item: GalleryItem
  lang: UiLanguage
  disabled?: boolean
  className?: string
  onToast(message: string): void
}> = ({ item, lang, disabled, className, onToast }) => {
  const title = disabled
    ? pickLocaleText(lang, {
        zh: '请等待图片加载完成',
        en: 'Wait for the image to load',
        fr: "Attendez le chargement de l'image",
        ru: 'Дождитесь загрузки изображения',
      })
    : pickLocaleText(lang, {
        zh: '发送到画布',
        en: 'Send to canvas',
        fr: 'Envoyer sur le canevas',
        ru: 'Отправить на холст',
      })
  return <button type="button" className={className} title={title} aria-label={title} disabled={disabled}
    onClick={event => {
      event.stopPropagation()
      const mode = sendTlLanding(galleryLanding(item))
      onToast(mode === 'live' ? pickLocaleText(lang, {
        zh: '已发送到画布',
        en: 'Sent to canvas',
        fr: 'Envoyé sur le canevas',
        ru: 'Отправлено на холст',
      }) : pickLocaleText(lang, {
        zh: '已加入画布，打开「无限画布」标签即可看到',
        en: 'Queued for canvas — open the Canvas tab to view',
        fr: 'Ajouté au canevas — ouvrez l’onglet Canevas',
        ru: 'Добавлено на холст — откройте вкладку «Холст»',
      }))
    }}><Frame size={14} /></button>
}
