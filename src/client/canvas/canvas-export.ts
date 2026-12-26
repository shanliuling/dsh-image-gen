/**
 * Pure HTML5 <canvas> 2D selection compositor and original-image uploader.
 * Avoids DOM screenshot libraries (html2canvas) so exports stay fast, crisp,
 * and free of CORS taint bugs.
 */
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { CANVAS_ASSET_ROUTE } from '../../shared.js'
import { fetchAttachmentBlob } from '../image-cache.js'
import { renderStrokeSvgPath } from './canvas-stroke.js'
import type { CanvasImageNode, CanvasNode } from './canvas-types.js'

const VALID_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])

export interface CanvasOriginalCacheEntry {
  key: string
  attachment: ImageAttachmentRef
}

function nodeBox(node: CanvasNode): { x: number; y: number; w: number; h: number } {
  const w = typeof node.measured?.width === 'number' && node.measured.width > 0
    ? node.measured.width
    : typeof node.width === 'number' && node.width > 0
      ? node.width
      : node.type === 'note' || node.type === 'prompt' ? 220 : node.type === 'video' ? 320 : node.type === 'geo' ? 160 : 256
  const h = typeof node.measured?.height === 'number' && node.measured.height > 0
    ? node.measured.height
    : typeof node.height === 'number' && node.height > 0
      ? node.height
      : node.type === 'note' || node.type === 'prompt' ? 140 : node.type === 'video' ? 200 : node.type === 'geo' ? 120 : 256
  return { x: node.position.x, y: node.position.y, w, h }
}

function selectionBounds(nodes: readonly CanvasNode[]): { minX: number; minY: number; w: number; h: number } {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const node of nodes) {
    const b = nodeBox(node)
    if (b.x < minX) minX = b.x
    if (b.y < minY) minY = b.y
    if (b.x + b.w > maxX) maxX = b.x + b.w
    if (b.y + b.h > maxY) maxY = b.y + b.h
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, w: 1, h: 1 }
  return { minX, minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) }
}

async function resolveImageBlob(node: CanvasImageNode, signal: AbortSignal): Promise<Blob> {
  if (node.data.attachment !== undefined) {
    return await fetchAttachmentBlob(node.data.attachment)
  }
  if (node.data.src.length === 0) throw new Error('original-unavailable')
  const response = await fetch(node.data.src, { signal })
  if (!response.ok) throw new Error('original-unavailable')
  return await response.blob()
}

function loadBitmap(blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(blob)
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => { URL.revokeObjectURL(url); resolve(img) }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image-decode-failed')) }
    img.src = url
  })
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
): void {
  const paragraphs = text.split('\n')
  let lineY = y
  let drawn = 0
  for (const para of paragraphs) {
    let line = ''
    for (const ch of para) {
      const candidate = line + ch
      if (line.length > 0 && ctx.measureText(candidate).width > maxWidth) {
        ctx.fillText(line, x, lineY)
        lineY += lineHeight
        drawn += 1
        if (drawn >= maxLines) return
        line = ch
      } else {
        line = candidate
      }
    }
    if (line.length > 0 || para.length === 0) {
      ctx.fillText(line, x, lineY)
      lineY += lineHeight
      drawn += 1
      if (drawn >= maxLines) return
    }
  }
}

async function renderSelectionToDataUrl(
  nodes: readonly CanvasNode[],
  bounds: { minX: number; minY: number; w: number; h: number },
  padding: number,
  scale: number,
  format: 'image/png' | 'image/jpeg',
  quality: number,
  signal: AbortSignal,
): Promise<string> {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round((bounds.w + padding * 2) * scale))
  canvas.height = Math.max(1, Math.round((bounds.h + padding * 2) * scale))
  const ctx = canvas.getContext('2d')
  if (ctx === null) throw new Error('canvas-2d-unavailable')

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.save()
  ctx.scale(scale, scale)
  ctx.translate(padding - bounds.minX, padding - bounds.minY)

  // Render in z-order: explicit node zIndex first, then images & notes beneath annotations & strokes.
  const ordered = [...nodes].sort((a, b) => {
    const zDiff = (a.zIndex ?? 0) - (b.zIndex ?? 0)
    if (zDiff !== 0) return zDiff
    const rank = (n: CanvasNode): number => n.type === 'image' || n.type === 'video' ? 0 : n.type === 'note' || n.type === 'prompt' ? 1 : n.type === 'geo' ? 2 : 3
    return rank(a) - rank(b)
  })

  for (const node of ordered) {
    signal.throwIfAborted()
    const box = nodeBox(node)
    if (node.type === 'image') {
      try {
        const blob = await resolveImageBlob(node, signal)
        signal.throwIfAborted()
        const bitmap = await loadBitmap(blob)
        ctx.drawImage(bitmap, box.x, box.y, box.w, box.h)
        if ('close' in bitmap && typeof bitmap.close === 'function') bitmap.close()
      } catch {
        ctx.fillStyle = '#f3f4f6'
        ctx.fillRect(box.x, box.y, box.w, box.h)
        ctx.strokeStyle = '#d1d5db'
        ctx.strokeRect(box.x, box.y, box.w, box.h)
      }
    } else if (node.type === 'prompt') {
      ctx.fillStyle = '#fffbeb'
      ctx.strokeStyle = '#d97706'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.roundRect(box.x, box.y, box.w, box.h, 10)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = '#92400e'
      ctx.font = 'bold 12px system-ui, -apple-system, sans-serif'
      ctx.textBaseline = 'top'
      ctx.fillText(node.data.title || 'Style', box.x + 12, box.y + 10)
      let textTop = box.y + 30
      if (node.data.imageSrc || node.data.attachment) {
        try {
          const blob = node.data.attachment
            ? await fetchAttachmentBlob(node.data.attachment)
            : await (await fetch(node.data.imageSrc!, { signal })).blob()
          signal.throwIfAborted()
          const bitmap = await loadBitmap(blob)
          const thumbH = Math.min(82, Math.max(40, box.h - 86))
          ctx.drawImage(bitmap, box.x + 12, textTop, Math.max(20, box.w - 24), thumbH)
          if ('close' in bitmap && typeof bitmap.close === 'function') bitmap.close()
          textTop += thumbH + 8
        } catch {
          /* skip broken preview image */
        }
      }
      ctx.fillStyle = '#451a03'
      ctx.font = '13px system-ui, -apple-system, sans-serif'
      const availH = Math.max(19, box.y + box.h - textTop - 10)
      drawWrappedText(ctx, node.data.prompt, box.x + 12, textTop, Math.max(20, box.w - 24), 19, Math.floor(availH / 19))
    } else if (node.type === 'video') {
      ctx.fillStyle = '#0f172a'
      ctx.strokeStyle = node.data.stale ? '#f59e0b' : '#475569'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.roundRect(box.x, box.y, box.w, box.h, 10)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = '#f8fafc'
      ctx.font = 'bold 13px system-ui, -apple-system, sans-serif'
      ctx.textBaseline = 'top'
      const badge = `${node.data.title || 'Video'} · ${node.data.size}${node.data.seconds ? ` · ${node.data.seconds}s` : ''}`
      ctx.fillText(badge, box.x + 12, box.y + 12)
      ctx.fillStyle = '#cbd5e1'
      ctx.font = '12px system-ui, -apple-system, sans-serif'
      const statusText = node.data.status === 'completed' ? 'COMPLETED' : node.data.status.toUpperCase()
      ctx.fillText(statusText, box.x + 12, box.y + 34)
      if (node.data.prompt) {
        drawWrappedText(ctx, node.data.prompt, box.x + 12, box.y + 58, Math.max(20, box.w - 24), 18, Math.max(1, Math.floor((box.h - 70) / 18)))
      }
    } else if (node.type === 'note') {
      ctx.fillStyle = node.data.bgColor ?? '#fef3c7'
      ctx.strokeStyle = '#f59e0b'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.roundRect(box.x, box.y, box.w, box.h, 8)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = '#18181b'
      ctx.font = '14px system-ui, -apple-system, sans-serif'
      ctx.textBaseline = 'top'
      drawWrappedText(ctx, node.data.text, box.x + 12, box.y + 12, Math.max(20, box.w - 24), 20, Math.floor((box.h - 24) / 20))
    } else if (node.type === 'geo') {
      ctx.strokeStyle = node.data.color
      ctx.lineWidth = Math.max(1, node.data.strokeWidth)
      if (node.data.shape === 'ellipse') {
        ctx.beginPath()
        ctx.ellipse(box.x + box.w / 2, box.y + box.h / 2, box.w / 2, box.h / 2, 0, 0, Math.PI * 2)
        ctx.stroke()
      } else {
        ctx.strokeRect(box.x, box.y, box.w, box.h)
      }
      if (node.data.label) {
        ctx.fillStyle = node.data.color
        ctx.font = '13px system-ui, -apple-system, sans-serif'
        ctx.textBaseline = 'top'
        ctx.fillText(node.data.label, box.x + 8, box.y + 8)
      }
    } else if (node.type === 'draw') {
      ctx.save()
      ctx.translate(box.x, box.y)
      for (const stroke of node.data.strokes) {
        const d = renderStrokeSvgPath(stroke)
        if (d.length === 0) continue
        ctx.fillStyle = stroke.color
        ctx.fill(new Path2D(d))
      }
      ctx.restore()
    }
  }

  ctx.restore()
  return format === 'image/png' ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', quality)
}

/** Export selected nodes as a bounded PNG/JPEG data URL via HTML5 Canvas 2D. */
export async function exportSelectionPreview(
  nodes: readonly CanvasNode[],
  maxBytes: number,
  signal: AbortSignal,
): Promise<string> {
  const padding = 16
  const bounds = selectionBounds(nodes)
  const scale = Math.min(1, 2048 / Math.max(1, bounds.w + padding * 2, bounds.h + padding * 2))
  const attempts: ReadonlyArray<{ format: 'image/png' | 'image/jpeg'; scale: number; quality: number }> = [
    { format: 'image/png', scale, quality: 1 },
    { format: 'image/jpeg', scale, quality: 0.85 },
    { format: 'image/jpeg', scale: scale * 0.75, quality: 0.7 },
    { format: 'image/jpeg', scale: scale * 0.5, quality: 0.6 },
    { format: 'image/jpeg', scale: scale * 0.25, quality: 0.5 },
  ]
  const maxChars = Math.floor(Math.min(maxBytes, 4_000_000) / 3) * 4
  for (const attempt of attempts) {
    signal.throwIfAborted()
    const url = await renderSelectionToDataUrl(nodes, bounds, padding, attempt.scale, attempt.format, attempt.quality, signal)
    signal.throwIfAborted()
    if (url.length - url.indexOf(',') - 1 <= maxChars) return url
  }
  throw new Error('preview-too-large')
}

export async function readCanvasImageLimit(signal: AbortSignal): Promise<number> {
  const response = await fetch(CANVAS_ASSET_ROUTE, { credentials: 'same-origin', signal })
  if (!response.ok) throw new Error(`host-unavailable (${response.status})`)
  const value = await response.json() as { maxImageBytes?: unknown }
  if (typeof value.maxImageBytes !== 'number' || !Number.isSafeInteger(value.maxImageBytes) || value.maxImageBytes <= 0) {
    throw new Error('host-unavailable')
  }
  return value.maxImageBytes
}

/** Upload one selected image node's original bytes to the host attachment store, with caching. */
export async function syncCanvasOriginal(
  node: CanvasImageNode,
  maxBytes: number,
  signal: AbortSignal,
  cache: Map<string, CanvasOriginalCacheEntry>,
): Promise<ImageAttachmentRef> {
  const cacheKey = node.data.attachment?.attachmentId ?? node.data.src
  const cached = cache.get(node.id)
  if (cached !== undefined && cached.key === cacheKey) return cached.attachment

  const blob = await resolveImageBlob(node, signal)
  signal.throwIfAborted()
  if (blob.size > maxBytes) throw new Error('original-too-large')
  const mediaType = blob.type || node.data.attachment?.mediaType || ''
  if (!VALID_IMAGE_TYPES.has(mediaType)) throw new Error('original-format-unsupported')

  const uploaded = await fetch(CANVAS_ASSET_ROUTE, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': mediaType },
    body: blob,
    signal,
  })
  if (!uploaded.ok) {
    throw new Error(uploaded.status === 413 ? 'original-too-large' : `original-upload-failed (${uploaded.status})`)
  }
  const result = await uploaded.json() as { attachment?: ImageAttachmentRef }
  const ref = result.attachment
  if (
    ref === undefined
    || typeof ref.attachmentId !== 'string'
    || !VALID_IMAGE_TYPES.has(ref.mediaType)
    || !Number.isSafeInteger(ref.bytes) || ref.bytes <= 0
    || !Number.isInteger(ref.width) || ref.width <= 0
    || !Number.isInteger(ref.height) || ref.height <= 0
  ) {
    throw new Error('original-upload-failed')
  }
  cache.set(node.id, { key: cacheKey, attachment: ref })
  return ref
}
