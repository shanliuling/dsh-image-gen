import { AssetRecordType, createShapeId, type Editor, type TLImageShape, type TLVideoShape } from 'tldraw'
import type { TlImageLandingItem } from './tl-canvas-bridge.js'
import { blobToDataUrl } from '../browser-image-utils.js'
import { fetchAttachmentBlob } from '../image-cache.js'

/** Bindings are the source of truth. One image can feed several shots or films. */
export function shotReferences(editor: Editor, video: TLVideoShape) {
  return editor.getBindingsToShape(video.id, 'arrow').flatMap(end => {
    if (end.props.terminal !== 'end') return []
    const arrow = editor.getShape(end.fromId)
    if (arrow?.type !== 'arrow' || arrow.meta.role !== 'video-reference'
      || arrow.meta.targetVideoId !== video.meta.videoId || typeof arrow.meta.targetShotIndex !== 'number') return []
    const start = editor.getBindingsFromShape(arrow.id, 'arrow').find(binding => binding.props.terminal === 'start')
    const image = start && editor.getShape(start.toId)
    return image?.type === 'image' ? [{ arrow, image, index: arrow.meta.targetShotIndex - 1 }] : []
  })
}

export function fitVideoSources(editor: Editor, video: TLVideoShape, images: TLImageShape[]) {
  const box = editor.getShapePageBounds(video.id)
  if (!box) return
  let x = box.x, y = box.y, right = box.maxX, bottom = box.maxY
  for (const image of images) {
    const b = editor.getShapePageBounds(image.id)
    if (!b) continue
    x = Math.min(x, b.x)
    y = Math.min(y, b.y)
    right = Math.max(right, b.maxX)
    bottom = Math.max(bottom, b.maxY)
  }
  editor.zoomToBounds({ x: x - 40, y: y - 24, w: right - x + 80, h: bottom - y + 104 },
    { targetZoom: 1.3, inset: 112, animation: { duration: 180 } })
}

/** Called inside an editor transaction. A replacement never deletes the source picture. */
export function bindShotReference(editor: Editor, video: TLVideoShape, image: TLImageShape, index: number) {
  const target = editor.getShapePageBounds(video.id)
  const source = editor.getShapePageBounds(image.id)
  if (!target || !source || !Number.isSafeInteger(index) || index < 0 || !video.meta.videoId) return false
  const old = shotReferences(editor, video).filter(link => link.index === index)
  if (old.length === 1 && old[0]!.image.id === image.id) return true
  if (old.length) editor.deleteShapes(old.map(link => link.arrow.id))
  const arrowId = createShapeId()
  const fromLeft = source.x + source.w / 2 <= target.x + target.w / 2
  const x = fromLeft ? source.maxX : source.x, y = source.y + source.h / 2
  const dx = (fromLeft ? target.x : target.maxX) - x
  const dy = target.y + target.h / 2 - y
  editor.createShapes([{
    id: arrowId, type: 'arrow', x, y,
    meta: { role: 'video-reference', targetVideoId: video.meta.videoId, targetShotIndex: index + 1 },
    props: { start: { x: 0, y: 0 }, end: { x: dx, y: dy }, color: 'green', size: 's', dash: 'solid',
      bend: Math.min(34, Math.abs(dy) / 4) },
  }])
  editor.createBindings([
    { type: 'arrow', fromId: arrowId, toId: image.id, props: { terminal: 'start', normalizedAnchor: { x: fromLeft ? 1 : 0, y: .5 }, isPrecise: true } },
    { type: 'arrow', fromId: arrowId, toId: video.id, props: { terminal: 'end', normalizedAnchor: { x: fromLeft ? 0 : 1, y: .5 }, isPrecise: true } },
  ])
  return true
}

export function sourcePosition(editor: Editor, video: TLVideoShape, w: number, h: number) {
  const box = editor.getShapePageBounds(video.id)!
  const x = box.x - w - 112
  let y = box.y + (box.h - h) / 2
  const obstacles = editor.getCurrentPageShapes().flatMap(other => {
    if (other.type === 'arrow') return []
    const b = editor.getShapePageBounds(other.id)
    return b && b.maxX > x && b.x < x + w ? [b] : []
  }).sort((a, b) => a.y - b.y)
  for (const b of obstacles) {
    if (b.y >= y + h + 52) break
    if (b.maxY + 52 > y) y = b.maxY + 52
  }
  return { x, y }
}

export async function linkGalleryImageToVideo(
  editor: Editor, video: TLVideoShape, item: TlImageLandingItem, index: number,
  isActive: () => boolean = () => true,
): Promise<boolean> {
  if (!video.meta.videoId || !isActive()) return false
  const findImage = () => editor.getCurrentPageShapes().find((shape): shape is TLImageShape =>
    shape.type === 'image' && shape.meta.galleryId === item.galleryId)
  const src = findImage() ? undefined : await blobToDataUrl(await fetchAttachmentBlob(item.attachment))
  if (!isActive() || !editor.getShapePageBounds(video.id)) return false
  let image = findImage()
  if (!image && !src) return false
  editor.markHistoryStoppingPoint('link shot reference')
  editor.run(() => {
    if (!image && src) {
      const a = item.attachment
      const sourceW = a.width || 512, sourceH = a.height || 512
      const scale = 240 / Math.max(sourceW, sourceH)
      const w = Math.max(1, Math.round(sourceW * scale)), h = Math.max(1, Math.round(sourceH * scale))
      const assetId = AssetRecordType.createId(), id = createShapeId()
      editor.createAssets([{ id: assetId, typeName: 'asset', type: 'image', meta: {}, props: {
        name: a.name ?? item.galleryId, src, w: sourceW, h: sourceH, mimeType: a.mediaType,
        isAnimated: a.mediaType === 'image/gif', fileSize: a.bytes,
      } }])
      editor.createShapes([{
        id, type: 'image', ...sourcePosition(editor, video, w, h), props: { assetId, w, h },
        meta: { galleryId: item.galleryId, attachmentId: String(a.attachmentId), name: a.name ?? item.galleryId,
          prompt: item.prompt ?? '', model: item.model ?? '', provider: item.provider ?? '' },
      }])
      image = editor.getShape<TLImageShape>(id)
    }
    if (image) bindShotReference(editor, video, image, index)
  })
  if (!image) return false
  fitVideoSources(editor, video, [image])
  return true
}
