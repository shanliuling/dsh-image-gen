import { useSyncExternalStore, type FC } from 'react'
import { Frame } from 'lucide-react'
import { pickLocaleText, type UiLanguage } from '../locale-language.js'
import type { GalleryItem } from '../gallery-store.js'
import { galleryLanding } from './gallery-image-transfer.js'
import { hasTlLandingConsumer, sendTlLandingToOpenCanvas, subscribeTlLandingAvailability } from './tl-canvas-bridge.js'

/** An explicit alternative to native dragging, including a visible unavailable state. */
export const GalleryCanvasButton: FC<{
  item: GalleryItem
  lang: UiLanguage
  disabled?: boolean
  className?: string
  onToast(message: string): void
}> = ({ item, lang, disabled, className, onToast }) => {
  const available = useSyncExternalStore(subscribeTlLandingAvailability, hasTlLandingConsumer, () => false)
  const open = pickLocaleText(lang, {
    zh: '请先打开无限画布',
    en: 'Open the infinite canvas first',
    fr: "Ouvrez d'abord le canevas infini",
    ru: 'Сначала откройте бесконечный холст',
  })
  const title = !available ? open : disabled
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
  return <button type="button" className={className} title={title} aria-label={title} disabled={!available || disabled}
    onClick={event => {
      event.stopPropagation()
      const sent = sendTlLandingToOpenCanvas(galleryLanding(item))
      onToast(sent ? pickLocaleText(lang, {
        zh: '已发送到画布',
        en: 'Sent to canvas',
        fr: 'Envoyé sur le canevas',
        ru: 'Отправлено на холст',
      }) : open)
    }}><Frame size={14} /></button>
}
