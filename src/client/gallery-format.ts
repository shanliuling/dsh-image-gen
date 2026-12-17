import { isVideo, type GalleryMedia, type GalleryVideo, type GalleryItem } from './gallery-store.js'
import type { DictKey } from './gallery-i18n.js'

interface GalleryRow {
  item: GalleryMedia
  clips?: GalleryVideo[]
}

/** Shift selection follows visible cards, including every matching clip in each group. */
export function toggleGalleryRow(
  selected: ReadonlySet<string>, rows: GalleryRow[], index: number, anchor: number | null,
) {
  const next = new Set(selected)
  const range = anchor === null ? [rows[index]!] : rows.slice(Math.min(anchor, index), Math.max(anchor, index) + 1)
  for (const row of range) {
    const members = row.clips ?? [row.item]
    const clear = anchor === null && members.every(item => selected.has(item.id))
    for (const item of members) {
      if (clear) next.delete(item.id)
      else next.add(item.id)
    }
  }
  return next
}

/** Group only the clips surviving the current filters, at the first matching position. */
export function galleryRows(items: GalleryMedia[], expanded: boolean) {
  const groups = new Map<string, GalleryVideo[]>()
  if (!expanded) {
    for (const item of items) {
      if (!isVideo(item) || !item.clipGroup) continue
      const clips = groups.get(item.clipGroup)
      if (clips) clips.push(item)
      else groups.set(item.clipGroup, [item])
    }
  }
  const rows: GalleryRow[] = []
  items.forEach(item => {
    const clips = isVideo(item) && item.clipGroup ? groups.get(item.clipGroup) : undefined
    if (!clips || clips.length < 2) rows.push({ item })
    else if (clips[0] === item) rows.push({ item, clips })
  })
  for (const clips of groups.values()) {
    clips.sort((a, b) => (a.clipIndex ?? 0) - (b.clipIndex ?? 0))
  }
  return { rows, groups }
}

export function formatRelativeTime(
  timestamp: number,
  t: (key: DictKey, params?: Record<string, string>) => string
): string {
  const diff = Date.now() - timestamp
  if (diff < 60_000) {
    return t('justNow')
  }
  if (diff < 3600_000) {
    const mins = Math.max(1, Math.floor(diff / 60_000))
    return t('minutesAgo', { n: String(mins) })
  }
  if (diff < 86400_000) {
    const hours = Math.floor(diff / 3600_000)
    return t('hoursAgo', { n: String(hours) })
  }
  if (diff < 30 * 86400_000) {
    const days = Math.floor(diff / 86400_000)
    return t('daysAgo', { n: String(days) })
  }
  const d = new Date(timestamp)
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`
}

function hasImageDimensions(item: GalleryItem): boolean {
  const { width, height } = item.attachment
  return Number.isSafeInteger(width) && width > 0 && Number.isSafeInteger(height) && height > 0
}

function pixelRatio(width: number, height: number): string {
  for (const [label, value] of [
    ['1:1', 1], ['16:9', 16 / 9], ['9:16', 9 / 16],
    ['4:3', 4 / 3], ['3:4', 3 / 4], ['3:2', 3 / 2], ['2:3', 2 / 3],
  ] as const) {
    if (Math.abs(width / height / value - 1) < 0.08) return label
  }
  return 'custom'
}

/** Extract standard aspect ratio for precise filtering */
export function getItemRatio(item: GalleryMedia): string {
  if (isVideo(item)) return pixelRatio(item.width, item.height)
  // Imports have no requested ratio; subscription output can ignore one.
  // Filter these cards by saved pixels, including records imported earlier.
  if ((item.provider === 'import' || item.provider === 'chatgpt-sub') && hasImageDimensions(item)) {
    return pixelRatio(item.attachment.width, item.attachment.height)
  }
  if (item.aspectRatio && item.aspectRatio !== 'custom') {
    return item.aspectRatio
  }
  if (item.output) {
    const ratioMatch = item.output.match(/\b(1:1|16:9|9:16|4:3|3:4|3:2|2:3)\b/)
    if (ratioMatch?.[1]) return ratioMatch[1]

    const dimMatch = item.output.match(/(\d{3,4})\s*[×x*]\s*(\d{3,4})/)
    if (dimMatch?.[1] && dimMatch[2]) {
      const w = parseInt(dimMatch[1], 10)
      const h = parseInt(dimMatch[2], 10)
      if (w === h) return '1:1'
      const approx = w / h
      if (Math.abs(approx - 16 / 9) < 0.05) return '16:9'
      if (Math.abs(approx - 9 / 16) < 0.05) return '9:16'
      if (Math.abs(approx - 4 / 3) < 0.05) return '4:3'
      if (Math.abs(approx - 3 / 4) < 0.05) return '3:4'
      if (Math.abs(approx - 3 / 2) < 0.05) return '3:2'
      if (Math.abs(approx - 2 / 3) < 0.05) return '2:3'
    }
  }
  return '1:1'
}

/** Format aspect ratio or dimensions for card metadata (e.g., 1024×1024 or 16:9) */
export function formatCardMeta(item: GalleryItem): string {
  if (item.provider === 'import' && hasImageDimensions(item)) {
    return `${item.attachment.width}×${item.attachment.height}`
  }
  if (item.output) {
    const dimMatch = item.output.match(/(\d{3,4})\s*[×x*]\s*(\d{3,4})/)
    if (dimMatch?.[1] && dimMatch[2]) {
      return `${dimMatch[1]}×${dimMatch[2]}`
    }
  }
  if (item.aspectRatio && item.aspectRatio !== 'custom') {
    return item.aspectRatio
  }
  if (item.output) {
    const ratioMatch = item.output.match(/\b(1:1|16:9|9:16|4:3|3:4|3:2|2:3)\b/)
    if (ratioMatch?.[1]) return ratioMatch[1]
  }
  if (item.imageSize) {
    return item.imageSize
  }
  return '1:1'
}
