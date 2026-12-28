/**
 * Pure HTML5 <canvas> 2D selection compositor and original-image uploader.
 * Avoids DOM screenshot libraries (html2canvas) so exports stay fast, crisp,
 * and free of CORS taint bugs.
 */
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { CANVAS_ASSET_ROUTE, videoUrl } from '../../shared.js'
import { grabVideoFrame } from '../frame-grab.js'
import { fetchAttachmentBlob } from '../image-cache.js'
import { arrowHeadGeometry } from './canvas-arrow.js'
import { renderStrokeSvgPath } from './canvas-stroke.js'
import type { CanvasImageNode, CanvasNode, CanvasVideoNode } from './canvas-types.js'

const VALID_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
const MAX_VIDEO_FRAME_CACHE = 32

interface CachedVideoFrames {
  start?: Blob | undefined
  end?: Blob | undefined
}

const videoFrameCache = new Map<string, CachedVideoFrames>()

/**
 * 抓取已完成视频节点的代表帧（片头 + 片尾）用于选区审片截图。
 * 使用按 asset.id 的内存缓存避免重复解码；解码失败时返回空对象以便降级到文字卡。
 */
async function resolveVideoReviewFrames(
  node: CanvasVideoNode,
  signal: AbortSignal,
): Promise<CachedVideoFrames> {
  const asset = node.data.asset
  if (node.data.status !== 'completed' || asset === undefined) return {}
  if (typeof document === 'undefined' || typeof location === 'undefined') return {}
  const cached = videoFrameCache.get(asset.id)
  if (cached !== undefined) return cached

  const url = videoUrl(asset.id)
  let start: Blob | undefined
  let end: Blob | undefined
  try {
    const startAt = asset.seconds > 0.4 ? 0.15 : 0
    const first = await grabVideoFrame(url, startAt)
    signal.throwIfAborted()
    start = first.blob
    if (asset.seconds >= 1.5) {
      try {
        const tail = await grabVideoFrame(url)
        signal.throwIfAborted()
        end = tail.blob
      } catch {
        /* single frame fallback is fine */
      }
    }
  } catch {
    return {}
  }

  const entry: CachedVideoFrames = { start, end }
  if (videoFrameCache.size >= MAX_VIDEO_FRAME_CACHE) {
    const oldest = videoFrameCache.keys().next().value
    if (oldest !== undefined) videoFrameCache.delete(oldest)
  }
  videoFrameCache.set(asset.id, entry)
  return entry
}

function drawCardIdPill(
  ctx: CanvasRenderingContext2D,
  label: string,
  x: number,
  y: number,
  maxWidth: number,
): void {
  ctx.save()
  ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace'
  const clipped = label.length > 44 ? `${label.slice(0, 43)}…` : label
  const textWidth = Math.min(Math.max(24, maxWidth - 16), ctx.measureText(clipped).width)
  const pillW = Math.min(maxWidth - 8, textWidth + 12)
  ctx.fillStyle = 'rgba(15, 23, 42, 0.84)'
  ctx.beginPath()
  ctx.roundRect(x + 4, y + 4, pillW, 20, 5)
  ctx.fill()
  ctx.fillStyle = '#f8fafc'
  ctx.textBaseline = 'middle'
  ctx.fillText(clipped, x + 10, y + 14, pillW - 10)
  ctx.restore()
}

export interface CanvasOriginalCacheEntry {
  key: string
  attachment: ImageAttachmentRef
}

function nodeBox(node: CanvasNode): { x: number; y: number; w: number; h: number } {
  const w = typeof node.measured?.width === 'number' && node.measured.width > 0
    ? node.measured.width
    : typeof node.width === 'number' && node.width > 0
      ? node.width
      : node.type === 'section' ? 560 : node.type === 'note' || node.type === 'prompt' || node.type === 'text' ? 220 : node.type === 'video' ? 320 : node.type === 'geo' || node.type === 'arrow' ? 160 : 256
  const h = typeof node.measured?.height === 'number' && node.measured.height > 0
    ? node.measured.height
    : typeof node.height === 'number' && node.height > 0
      ? node.height
      : node.type === 'section' ? 360 : node.type === 'note' || node.type === 'prompt' ? 140 : node.type === 'text' ? 52 : node.type === 'video' ? 200 : node.type === 'geo' ? 120 : node.type === 'arrow' ? 80 : 256
  return { x: node.position.x, y: node.position.y, w, h }
}

/** Whether an ImageNode carries either a durable attachment reference or non-empty image URL. */
export function imageNodeHasMedia(node: CanvasImageNode): boolean {
  return node.data.attachment !== undefined || node.data.src.trim().length > 0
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

async function fetchSrcBlob(src: string, signal: AbortSignal): Promise<Blob> {
  const trimmed = src.trim()
  if (trimmed.length === 0) throw new Error('original-unavailable')
  const response = await fetch(trimmed, { signal })
  if (!response.ok) throw new Error('original-unavailable')
  return await response.blob()
}

/**
 * 解析图片节点的二进制数据，支持 `data.src` 与 `data.attachment` 双向兜底。
 * 原因：IndexedDB 持久化的旧节点可能带有过期会话的 `attachment` 引用但仍保留完整的 `data:image/...`；
 * 反之新落盘节点可能只有 `attachment` 尚未解码 `src`。双向回退可彻底避免单点失效导致的选区报错。
 */
async function resolveImageBlob(node: CanvasImageNode, signal: AbortSignal): Promise<Blob> {
  const hasInlineSrc = node.data.src.startsWith('data:') || node.data.src.startsWith('blob:')
  if (hasInlineSrc) {
    try {
      return await fetchSrcBlob(node.data.src, signal)
    } catch {
      if (node.data.attachment !== undefined) {
        return await fetchAttachmentBlob(node.data.attachment)
      }
      throw new Error('original-unavailable')
    }
  }
  if (node.data.attachment !== undefined) {
    try {
      return await fetchAttachmentBlob(node.data.attachment)
    } catch {
      if (node.data.src.trim().length > 0) {
        return await fetchSrcBlob(node.data.src, signal)
      }
      throw new Error('original-unavailable')
    }
  }
  return await fetchSrcBlob(node.data.src, signal)
}

async function detectImageMediaType(blob: Blob, srcHint: string, fallback?: string): Promise<string> {
  const normalized = blob.type.toLowerCase().trim()
  if (normalized === 'image/jpg') return 'image/jpeg'
  if (VALID_IMAGE_TYPES.has(normalized)) return normalized
  const dataMatch = /^data:(image\/(?:png|jpeg|jpg|webp|gif))[;,]/i.exec(srcHint.trim())
  if (dataMatch?.[1] !== undefined) {
    const matched = dataMatch[1].toLowerCase()
    return matched === 'image/jpg' ? 'image/jpeg' : matched
  }
  try {
    const bytes = new Uint8Array(await blob.slice(0, 12).arrayBuffer())
    if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png'
    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
    if (bytes.length >= 4 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return 'image/gif'
    if (
      bytes.length >= 12
      && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
      && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
    ) {
      return 'image/webp'
    }
  } catch {
    /* ignore magic-byte read errors */
  }
  if (fallback !== undefined && VALID_IMAGE_TYPES.has(fallback)) return fallback
  return normalized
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

  // Render in z-order: sections at the very back, then images & videos beneath cards & strokes.
  const ordered = [...nodes].sort((a, b) => {
    const zDiff = (a.zIndex ?? 0) - (b.zIndex ?? 0)
    if (zDiff !== 0) return zDiff
    const rank = (n: CanvasNode): number =>
      n.type === 'section' ? -1 : n.type === 'image' || n.type === 'video' ? 0 : n.type === 'note' || n.type === 'prompt' || n.type === 'text' ? 1 : n.type === 'geo' || n.type === 'arrow' ? 2 : 3
    return rank(a) - rank(b)
  })

  // Annotate image/video cards with compact `[id] title` pills during multi-shot
  // or section review so vision models map findings to exact node_ids reliably.
  // Skip when draw/geo annotations exist so `edit_image(source=canvas_selection)`
  // never sees artificial ID overlays over annotated sketches.
  const visualCardCount = ordered.filter(n => n.type === 'image' || n.type === 'video').length
  const hasSketchOverlay = ordered.some(n => n.type === 'draw' || n.type === 'geo' || n.type === 'arrow')
  const showReviewLabels = !hasSketchOverlay && visualCardCount >= 2

  for (const node of ordered) {
    signal.throwIfAborted()
    const box = nodeBox(node)
    if (node.type === 'section') {
      ctx.save()
      ctx.fillStyle = 'rgba(79, 110, 247, 0.05)'
      ctx.strokeStyle = 'rgba(79, 110, 247, 0.35)'
      ctx.lineWidth = 1.5
      ctx.setLineDash([6, 4])
      ctx.beginPath()
      ctx.roundRect(box.x, box.y, box.w, box.h, 16)
      ctx.fill()
      ctx.stroke()
      ctx.setLineDash([])
      ctx.fillStyle = '#334155'
      ctx.font = 'bold 13px system-ui, -apple-system, sans-serif'
      ctx.textBaseline = 'top'
      ctx.fillText(node.data.title || 'Section', box.x + 16, box.y + 14)
      ctx.restore()
    } else if (node.type === 'image') {
      if (!imageNodeHasMedia(node)) {
        ctx.save()
        ctx.fillStyle = '#f8fafc'
        ctx.strokeStyle = '#94a3b8'
        ctx.lineWidth = 1.5
        ctx.setLineDash([6, 4])
        ctx.beginPath()
        ctx.roundRect(box.x, box.y, box.w, box.h, 10)
        ctx.fill()
        ctx.stroke()
        ctx.setLineDash([])
        ctx.fillStyle = '#334155'
        ctx.font = 'bold 12px system-ui, -apple-system, sans-serif'
        ctx.textBaseline = 'top'
        const label = `${node.data.title || node.data.name || 'Draft Image'}${node.data.ratio ? ` · ${node.data.ratio}` : ''}`
        ctx.fillText(label, box.x + 12, box.y + 12)
        if (node.data.prompt && node.data.prompt.trim().length > 0) {
          ctx.fillStyle = '#64748b'
          ctx.font = '12px system-ui, -apple-system, sans-serif'
          drawWrappedText(ctx, node.data.prompt.trim(), box.x + 12, box.y + 34, Math.max(20, box.w - 24), 18, Math.max(1, Math.floor((box.h - 46) / 18)))
        }
        ctx.restore()
      } else {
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
        if (showReviewLabels) {
          const title = node.data.title || node.data.name || ''
          drawCardIdPill(ctx, title ? `[${node.id}] ${title}` : `[${node.id}]`, box.x, box.y, box.w)
        }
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

      const frames = await resolveVideoReviewFrames(node, signal)
      signal.throwIfAborted()
      const headerH = 28
      let drewFrames = false
      if (frames.start !== undefined) {
        try {
          const startBmp = await loadBitmap(frames.start)
          const endBmp = frames.end !== undefined ? await loadBitmap(frames.end) : undefined
          const mediaY = box.y + headerH
          const mediaH = Math.max(24, box.h - headerH - 4)
          ctx.save()
          ctx.beginPath()
          ctx.roundRect(box.x + 2, mediaY, Math.max(20, box.w - 4), mediaH, 6)
          ctx.clip()
          if (endBmp !== undefined && box.w >= 200) {
            const halfW = Math.floor((box.w - 6) / 2)
            ctx.drawImage(startBmp, box.x + 2, mediaY, halfW, mediaH)
            ctx.drawImage(endBmp, box.x + 4 + halfW, mediaY, box.w - 6 - halfW, mediaH)
            ctx.fillStyle = 'rgba(15, 23, 42, 0.7)'
            ctx.fillRect(box.x + 2 + halfW, mediaY, 2, mediaH)
          } else {
            ctx.drawImage(startBmp, box.x + 2, mediaY, Math.max(20, box.w - 4), mediaH)
          }
          ctx.restore()
          if ('close' in startBmp && typeof startBmp.close === 'function') startBmp.close()
          if (endBmp !== undefined && 'close' in endBmp && typeof endBmp.close === 'function') endBmp.close()
          drewFrames = true
        } catch {
          drewFrames = false
        }
      }

      ctx.fillStyle = '#f8fafc'
      ctx.font = 'bold 11px system-ui, -apple-system, sans-serif'
      ctx.textBaseline = 'top'
      const badge = showReviewLabels
        ? `[${node.id}] ${node.data.title || 'Video'} · ${node.data.size}${node.data.seconds ? ` · ${node.data.seconds}s` : ''}`
        : `${node.data.title || 'Video'} · ${node.data.size}${node.data.seconds ? ` · ${node.data.seconds}s` : ''}`
      ctx.fillText(badge, box.x + 10, box.y + 8, Math.max(20, box.w - 20))
      if (!drewFrames) {
        ctx.fillStyle = '#cbd5e1'
        ctx.font = '12px system-ui, -apple-system, sans-serif'
        const statusText = node.data.status === 'completed' ? 'COMPLETED' : node.data.status.toUpperCase()
        ctx.fillText(statusText, box.x + 12, box.y + 34)
        if (node.data.prompt) {
          drawWrappedText(ctx, node.data.prompt, box.x + 12, box.y + 58, Math.max(20, box.w - 24), 18, Math.max(1, Math.floor((box.h - 70) / 18)))
        }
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
    } else if (node.type === 'text') {
      const fontSize = node.data.fontSize ?? 18
      const lineHeight = Math.round(fontSize * 1.35)
      ctx.fillStyle = node.data.color ?? '#0f172a'
      ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`
      ctx.textBaseline = 'top'
      if (node.data.text.length > 0) {
        drawWrappedText(ctx, node.data.text, box.x + 6, box.y + 6, Math.max(20, box.w - 12), lineHeight, Math.max(1, Math.floor((box.h - 12) / lineHeight)))
      }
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
    } else if (node.type === 'arrow') {
      const strokeWidth = Math.max(1, node.data.strokeWidth)
      const head = arrowHeadGeometry(node.data.startX, node.data.startY, node.data.endX, node.data.endY, strokeWidth)
      ctx.save()
      ctx.strokeStyle = node.data.color
      ctx.lineWidth = strokeWidth
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(box.x + node.data.startX, box.y + node.data.startY)
      ctx.lineTo(box.x + (head?.shaftEndX ?? node.data.endX), box.y + (head?.shaftEndY ?? node.data.endY))
      ctx.stroke()
      if (head !== null) {
        ctx.fillStyle = node.data.color
        ctx.beginPath()
        ctx.moveTo(box.x + head.tipX, box.y + head.tipY)
        ctx.lineTo(box.x + head.leftX, box.y + head.leftY)
        ctx.lineTo(box.x + head.rightX, box.y + head.rightY)
        ctx.closePath()
        ctx.fill()
      }
      ctx.restore()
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
  const existingRef = node.data.attachment
  const cacheKey = existingRef?.attachmentId ?? node.data.src
  const cached = cache.get(node.id)
  if (cached !== undefined && cached.key === cacheKey) return cached.attachment

  // Fast path: when the node already holds a content-addressed host attachment,
  // verify it is still reachable on the active host instead of re-POSTing raw bytes.
  // If an older session's attachment expired while `data.src` still holds inline bytes,
  // fall through cleanly and re-upload `data.src` to heal the attachment ref.
  if (
    existingRef !== undefined
    && VALID_IMAGE_TYPES.has(existingRef.mediaType)
    && Number.isSafeInteger(existingRef.bytes) && existingRef.bytes > 0 && existingRef.bytes <= maxBytes
    && Number.isInteger(existingRef.width) && existingRef.width > 0
    && Number.isInteger(existingRef.height) && existingRef.height > 0
  ) {
    try {
      await fetchAttachmentBlob(existingRef)
      signal.throwIfAborted()
      cache.set(node.id, { key: cacheKey, attachment: existingRef })
      return existingRef
    } catch {
      if (node.data.src.trim().length === 0) throw new Error('original-unavailable')
    }
  }

  const blob = node.data.src.trim().length > 0
    ? await fetchSrcBlob(node.data.src, signal)
    : await resolveImageBlob(node, signal)
  signal.throwIfAborted()
  if (blob.size > maxBytes) throw new Error('original-too-large')
  const mediaType = await detectImageMediaType(blob, node.data.src, existingRef?.mediaType)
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
