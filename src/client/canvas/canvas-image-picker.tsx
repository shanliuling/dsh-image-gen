/**
 * Compact in-app reference image picker for Character / Style cards (`PromptNode`).
 * Lets users pick directly from the plugin Gallery (with Favorites filter),
 * images already on the canvas (generated images, grabbed video frames, baked
 * sketches), or optionally upload a local file.
 */
import { useEffect, useMemo, useRef, useState, type FC } from 'react'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { Heart, ImagePlus, Layers, Library, Upload, X } from 'lucide-react'
import { thumbUrlFor } from '../../shared.js'
import { ImageChoice } from '../image-choice.js'
import { getGalleryItems, type GalleryItem } from '../gallery-store.js'
import { pickLocaleText, type UiLanguage } from '../locale-language.js'
import type { CanvasImageNode } from './canvas-types.js'

export interface CanvasImagePickerProps {
  lang: UiLanguage
  canvasImages: readonly CanvasImageNode[]
  onPickAttachment(attachment: ImageAttachmentRef, previewSrc?: string): void
  onPickCanvasImage(node: CanvasImageNode): void
  onUploadFile(file: File): void
  onClose(): void
}

function canvasNodeThumb(node: CanvasImageNode): string {
  if (node.data.src.length > 0) return node.data.src
  if (node.data.attachment !== undefined) return thumbUrlFor(node.data.attachment, 160)
  return ''
}

export const CanvasImagePicker: FC<CanvasImagePickerProps> = ({
  lang,
  canvasImages,
  onPickAttachment,
  onPickCanvasImage,
  onUploadFile,
  onClose,
}) => {
  const [galleryItems, setGalleryItems] = useState<GalleryItem[]>([])
  const [loaded, setLoaded] = useState(false)
  const [tab, setTab] = useState<'gallery' | 'canvas'>('gallery')
  const [favOnly, setFavOnly] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    let active = true
    void getGalleryItems().then(items => {
      if (!active) return
      const usable = items.filter(item => item.attachment.mediaType !== 'image/gif')
      setGalleryItems(usable)
      setLoaded(true)
      if (usable.length === 0 && canvasImages.length > 0) {
        setTab('canvas')
      }
    }).catch(() => {
      if (!active) return
      setLoaded(true)
      if (canvasImages.length > 0) setTab('canvas')
    })
    return () => { active = false }
  }, [canvasImages.length])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !(event.target instanceof Element && event.target.closest('dialog'))) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const visibleGallery = useMemo(
    () => favOnly ? galleryItems.filter(item => item.isFavorite === true) : galleryItems,
    [favOnly, galleryItems],
  )

  return (
    <div
      className="dsh-ig-rf-picker-backdrop nodrag nopan"
      onPointerDown={e => {
        e.stopPropagation()
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="dsh-ig-rf-picker-modal" role="dialog" aria-modal="true" aria-label={pickLocaleText(lang, { zh: '选择参考图', en: 'Choose reference image' })}>
        <div className="dsh-ig-rf-picker-header">
          <div className="dsh-ig-rf-picker-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'gallery'}
              className={tab === 'gallery' ? 'is-active' : ''}
              onClick={() => setTab('gallery')}
            >
              <Library size={13} />
              <span>{pickLocaleText(lang, { zh: `素材库 (${galleryItems.length})`, en: `Gallery (${galleryItems.length})` })}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'canvas'}
              className={tab === 'canvas' ? 'is-active' : ''}
              onClick={() => setTab('canvas')}
            >
              <Layers size={13} />
              <span>{pickLocaleText(lang, { zh: `当前画布 (${canvasImages.length})`, en: `Canvas (${canvasImages.length})` })}</span>
            </button>
          </div>
          <div className="dsh-ig-rf-picker-header-right">
            {tab === 'gallery' && (
              <button
                type="button"
                className={`dsh-ig-rf-picker-fav-toggle${favOnly ? ' is-active' : ''}`}
                onClick={() => setFavOnly(v => !v)}
              >
                <Heart size={12} fill={favOnly ? 'currentColor' : 'none'} />
                <span>{pickLocaleText(lang, { zh: '仅收藏', en: 'Favorites' })}</span>
              </button>
            )}
            <button
              type="button"
              className="dsh-ig-rf-picker-close"
              aria-label={pickLocaleText(lang, { zh: '关闭', en: 'Close' })}
              onClick={onClose}
            >
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="dsh-ig-rf-picker-body">
          {tab === 'gallery' ? (
            !loaded ? (
              <div className="dsh-ig-rf-picker-empty">{pickLocaleText(lang, { zh: '正在读取素材库…', en: 'Loading gallery…' })}</div>
            ) : visibleGallery.length === 0 ? (
              <div className="dsh-ig-rf-picker-empty">
                <ImagePlus size={24} />
                <span>
                  {favOnly
                    ? pickLocaleText(lang, { zh: '还没有收藏的图片', en: 'No favorite images yet' })
                    : pickLocaleText(lang, { zh: '素材库暂无可用图片（支持 PNG / JPG / WebP）', en: 'No images in gallery yet' })}
                </span>
              </div>
            ) : (
              <div className="dsh-ig-rf-picker-grid">
                {visibleGallery.map(item => (
                  <ImageChoice
                    key={item.id + item.attachment.attachmentId}
                    attachment={item.attachment} width={160} zh={lang === 'zh'}
                    className="dsh-ig-rf-picker-tile"
                    title={item.prompt}
                    choose={() => onPickAttachment(item.attachment)}
                    upload={() => fileInputRef.current?.click()}
                  >
                    {item.isFavorite && (
                      <span className="dsh-ig-rf-picker-tile-fav"><Heart size={10} fill="currentColor" /></span>
                    )}
                  </ImageChoice>
                ))}
              </div>
            )
          ) : canvasImages.length === 0 ? (
            <div className="dsh-ig-rf-picker-empty">
              <ImagePlus size={24} />
              <span>{pickLocaleText(lang, { zh: '当前画布还没有图片节点', en: 'No image nodes on canvas yet' })}</span>
            </div>
          ) : (
            <div className="dsh-ig-rf-picker-grid">
              {canvasImages.map(node => {
                const thumb = canvasNodeThumb(node)
                return (
                  <button
                    key={node.id}
                    type="button"
                    className="dsh-ig-rf-picker-tile"
                    title={node.data.title || node.data.name || node.data.prompt || ''}
                    onClick={() => onPickCanvasImage(node)}
                  >
                    {thumb.length > 0 ? <img src={thumb} alt={node.data.title || node.data.name || ''} /> : null}
                    <span className="dsh-ig-rf-picker-tile-label">
                      {node.data.title || node.data.name || pickLocaleText(lang, { zh: '画布图片', en: 'Image' })}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <div className="dsh-ig-rf-picker-footer">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={e => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file !== undefined) onUploadFile(file)
            }}
          />
          <button
            type="button"
            className="dsh-ig-rf-picker-upload-btn"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={13} />
            <span>{pickLocaleText(lang, { zh: '从电脑上传本地图片…', en: 'Upload local file…' })}</span>
          </button>
          <button type="button" className="dsh-ig-rf-picker-cancel-btn" onClick={onClose}>
            {pickLocaleText(lang, { zh: '取消', en: 'Cancel' })}
          </button>
        </div>
      </div>
    </div>
  )
}
