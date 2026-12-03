import { useSyncExternalStore, type FC } from 'react'
import { Frame } from 'lucide-react'
import { pickLocaleText, type AppLanguage } from '../../app-language.js'
import type { GalleryItem } from '../gallery-store.js'
import { galleryLanding } from './gallery-image-transfer.js'
import { hasTlLandingConsumer, sendTlLandingToOpenCanvas, subscribeTlLandingAvailability } from './tl-canvas-bridge.js'

/** An explicit alternative to native dragging, including a visible unavailable state. */
export const GalleryCanvasButton: FC<{
  item: GalleryItem
  lang: AppLanguage
  disabled?: boolean
  className?: string
  onToast(message: string): void
}> = ({ item, lang, disabled, className, onToast }) => {
  const available = useSyncExternalStore(subscribeTlLandingAvailability, hasTlLandingConsumer, () => false)
  const open = pickLocaleText({ zh: '请先打开无限画布', en: 'Open the infinite canvas first', ru: 'Сначала откройте бесконечный холст' }, lang)
  const title = !available ? open : disabled
    ? pickLocaleText({ zh: '请等待图片加载完成', en: 'Wait for the image to load', ru: 'Подождите, пока картинка загрузится' }, lang)
    : pickLocaleText({ zh: '发送到画布', en: 'Send to canvas', ru: 'Отправить на холст' }, lang)
  return <button type="button" className={className} title={title} aria-label={title} disabled={!available || disabled}
    onClick={event => {
      event.stopPropagation()
      const sent = sendTlLandingToOpenCanvas(galleryLanding(item))
      onToast(sent ? pickLocaleText({ zh: '已发送到画布', en: 'Sent to canvas', ru: 'Отправлено на холст' }, lang) : open)
    }}><Frame size={14} /></button>
}
