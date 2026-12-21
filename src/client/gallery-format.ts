import { isVideo, type GalleryMedia, type GalleryVideo, type GalleryItem } from './gallery-store.js'
import type { DictKey } from './gallery-i18n.js'

interface GalleryRow {
  item: GalleryMedia
  /** A batch without a film is selected as a group. */
  clips?: GalleryVideo[]
  /** A film is selected on its own. Its sources are managed inside the film. */
  originals?: GalleryVideo[]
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

export function videoGroupId(video: GalleryVideo) {
  return video.clipGroup ?? video.filmId
}

function shotOrder(clip: GalleryVideo) {
  return clip.clipIndex ?? (clip.shotIndex ?? 1) - 1
}

/** Only group records in the filtered set. Never infer relationships from timestamps or prompts. */
export function galleryRows(items: GalleryMedia[], expanded: boolean) {
  const groups = new Map<string, GalleryVideo[]>()
  const films = new Map<string, GalleryVideo[]>()
  const rows: GalleryRow[] = []
  if (expanded) return { rows: items.map((item): GalleryRow => ({ item })), groups, films }
  const videos = new Map<string, GalleryVideo>()
  const batches = new Map<string, GalleryVideo[]>()
  for (const item of items) {
    if (!isVideo(item)) continue
    videos.set(item.id, item)
    const key = videoGroupId(item)
    if (!key) continue
    const clips = batches.get(key)
    if (clips) clips.push(item)
    else batches.set(key, [item])
  }
  const children = new Set<string>()
  for (const film of videos.values()) {
    // Legacy chat records link clipGroup to the film. A loose batch instead
    // uses its first clip's ID as the key, which must not turn it into a film.
    if (!film.clipIds?.length && videoGroupId(film)) continue
    const originals = film.clipIds?.length
      ? Array.from(new Set(film.clipIds), id => videos.get(id)).filter((c): c is GalleryVideo => !!c && c !== film)
      : batches.get(film.id)
    if (!originals?.length) continue
    if (!film.clipIds?.length) originals.sort((a, b) => shotOrder(a) - shotOrder(b))
    films.set(film.id, originals)
    for (const c of originals) children.add(c.id)
  }
  for (const item of items) {
    if (!isVideo(item)) { rows.push({ item }); continue }
    const originals = films.get(item.id)
    if (originals) { rows.push({ item, originals }); continue }
    if (children.has(item.id)) continue
    const key = videoGroupId(item)
    if (!key) { rows.push({ item }); continue }
    if (groups.has(key)) continue
    const clips = batches.get(key)!.filter(c => !children.has(c.id) && !films.has(c.id))
    clips.sort((a, b) => shotOrder(a) - shotOrder(b))
    groups.set(key, clips)
    rows.push(clips.length > 1 ? { item, clips } : { item })
  }
  return { rows, groups, films }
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
