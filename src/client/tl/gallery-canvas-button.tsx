import { useSyncExternalStore, type FC } from 'react'
import { Frame } from 'lucide-react'
import { isVideo, type GalleryMedia } from '../gallery-store.js'
import { galleryLanding, galleryVideoLanding } from './gallery-image-transfer.js'
import { hasTlLandingConsumer, sendTlLandingToOpenCanvas, subscribeTlLandingAvailability } from './tl-canvas-bridge.js'

/** An explicit alternative to native dragging, including a visible unavailable state. */
export const GalleryCanvasButton: FC<{
  item: GalleryMedia
  lang: 'zh' | 'en'
  disabled?: boolean
  className?: string
  onOpen?: ((item: GalleryMedia) => void) | undefined
  onToast(message: string): void
}> = ({ item, lang, disabled, className, onOpen, onToast }) => {
  const available = useSyncExternalStore(subscribeTlLandingAvailability, hasTlLandingConsumer, () => false)
  const open = lang === 'en' ? 'Open the infinite canvas first' : '请先打开无限画布'
  const title = !available && !onOpen ? open : disabled
    ? lang === 'en' ? 'Wait for the image to load' : '请等待图片加载完成'
    : isVideo(item)
      ? lang === 'en' ? 'Send video to canvas' : '发送视频到画布'
      : lang === 'en' ? 'Send to canvas' : '发送到画布'
  return <button type="button" className={className} title={title} aria-label={title} disabled={(!available && !onOpen) || disabled}
    onClick={event => {
      event.stopPropagation()
      if (!available && onOpen) return onOpen(item)
      const sent = sendTlLandingToOpenCanvas(isVideo(item) ? { ...galleryVideoLanding(item), focus: true } : galleryLanding(item))
      onToast(sent ? lang === 'en' ? 'Sent to canvas' : '已发送到画布' : open)
    }}><Frame size={14} /></button>
}
