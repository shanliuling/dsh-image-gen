/**
 * Normalized metadata for the character-reference workbench.
 *
 * The upstream project publishes several JSON indexes with slightly different
 * shapes. This module keeps that detail behind a small interface so the client
 * can render one searchable library and the route can resolve only known image
 * ids. Image bytes stay remote and are fetched on demand.
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  CHARACTER_REFERENCE_SOURCE_ID,
  CHARACTER_REFERENCE_SOURCE_REPOSITORY,
  CHARACTER_REFERENCE_SOURCE_VERSION,
  type CharacterReferenceCatalog,
  type CharacterReferenceImageVariant,
  type CharacterReferenceItem,
  type CharacterReferenceKind,
  type PublicCharacterReferenceCatalog,
} from './character-reference-contract.js'
export {
  CHARACTER_REFERENCE_SOURCE_ID,
  CHARACTER_REFERENCE_SOURCE_REPOSITORY,
  CHARACTER_REFERENCE_SOURCE_VERSION,
  buildCharacterReferencePrompt,
} from './character-reference-contract.js'
export type {
  CharacterRecipeSelection,
  CharacterReferenceCatalog,
  CharacterReferenceImageVariant,
  CharacterReferenceItem,
  CharacterReferenceKind,
  PublicCharacterReferenceCatalog,
  PublicCharacterReferenceItem,
} from './character-reference-contract.js'

const CDN_ROOT = `https://cdn.jsdelivr.net/gh/anhao/ai-pose-gallery-zh@${CHARACTER_REFERENCE_SOURCE_VERSION}/`
const RAW_ROOT = `https://raw.githubusercontent.com/anhao/ai-pose-gallery-zh/${CHARACTER_REFERENCE_SOURCE_VERSION}/`
const SITE_ROOT = 'https://ai-pose-gallery.anhao.app/'
const PAGES_ROOT = 'https://ai-pose-gallery.pages.dev/'
const DATA_FILES = ['pose-zh.json', 'costume-zh.json', 'portrait-zh.json', 'costume-shisei-zh.json', 'costume-anime-zh.json', 'costume-gia-anime-zh.json'] as const

function readRawCatalogData(): unknown[][] {
  const moduleDir = dirname(fileURLToPath(import.meta.url))
  const candidateDirs = [
    join(moduleDir, 'types', 'character-reference', 'data'),
    join(moduleDir, 'character-reference', 'data'),
  ]
  for (const directory of candidateDirs) {
    try {
      return DATA_FILES.map(file => JSON.parse(readFileSync(join(directory, file), 'utf8')) as unknown[])
    } catch { /* try the next layout */ }
  }
  throw new Error('角色参考库数据文件缺失')
}

const [rawPose, rawCostume, rawPortrait, rawShisei, rawAnime, rawGiaAnime] = readRawCatalogData()

type RawRecord = Record<string, unknown>

function record(value: unknown): RawRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as RawRecord : {}
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter(item => typeof item === 'string').map(item => String(item).trim()).filter(Boolean) : []
}

function internalAsset(path: string): string | undefined {
  const raw = path.trim()
  // The costume indexes also contain absolute URLs from external libraries.
  // Treat those as external assets instead of accidentally prefixing them with
  // our jsDelivr root (which produces a URL such as `.../https://host/...`).
  if (!raw || raw.startsWith('//') || /^[a-z][a-z\d+.-]*:/iu.test(raw)) return undefined
  const normalized = raw.replace(/^\/+/, '')
  if (!normalized || normalized.includes('..') || normalized.includes('\\')) return undefined
  return `${CDN_ROOT}${normalized}`
}

function externalAsset(value: unknown): string | undefined {
  const url = text(value)
  if (!/^https:\/\/[^\s]+$/u.test(url)) return undefined
  return url
}

function sourceName(value: RawRecord): string | undefined {
  const source = text(value.source) || text(value.来源)
  return source || undefined
}

function normalizePose(value: unknown): CharacterReferenceItem | undefined {
  const item = record(value)
  const id = text(item.id)
  const title = text(item.姿势名称)
  const category = text(item.分类) || '姿势'
  const system = text(item.体系)
  const angle = text(item.角度)
  const thumbnailPath = internalAsset(text(item.缩略图))
  const imagePath = internalAsset(text(item.原图))
  if (!id || !title || !thumbnailPath || !imagePath) return undefined
  const depthName = text(item.原图).replace(/^img\//u, 'img/depth/').replace(/\.(?:png|jpg|jpeg|webp)$/iu, '.webp')
  const depthThumbName = text(item.缩略图).replace(/^thumbs\//u, 'thumbs/depth/').replace(/\.(?:png|jpg|jpeg|webp)$/iu, '.webp')
  const depthThumbnailUrl = internalAsset(depthThumbName)
  const depthImageUrl = internalAsset(depthName)
  const tags = [system, category, angle].filter(Boolean)
  return {
    id,
    kind: 'pose',
    title,
    subtitle: [system, category, angle].filter(Boolean).join(' · '),
    category,
    tags,
    searchText: text(item.检索) || [id, ...tags, title].join(' '),
    prompt: `动作：${title}。姿势体系：${system || category}。视角：${angle || '正面'}。`,
    thumbnailUrl: thumbnailPath,
    imageUrl: imagePath,
    ...(depthThumbnailUrl === undefined ? {} : { depthThumbnailUrl }),
    ...(depthImageUrl === undefined ? {} : { depthImageUrl }),
    sensitive: /性感|缠绵|成人/iu.test(`${system} ${category} ${title}`),
  }
}

function normalizeCostume(value: unknown, defaultSource?: string): CharacterReferenceItem | undefined {
  const item = record(value)
  const id = text(item.id)
  const title = text(item.服装名称)
  const category = text(item.分类) || '服装'
  const tags = strings(item.标签)
  const keywords = text(item.关键词)
  const thumbnailUrl = internalAsset(text(item.缩略图)) ?? externalAsset(item.缩略图)
  const imageUrl = internalAsset(text(item.原图)) ?? externalAsset(item.原图)
  if (!id || !title || !thumbnailUrl || !imageUrl) return undefined
  const source = sourceName(item) ?? defaultSource
  const sensitive = item.敏感 === true || /性感|内衣|泳装/iu.test(`${category} ${title} ${tags.join(' ')}`)
  return {
    id,
    kind: 'costume',
    title,
    subtitle: [source, category].filter(Boolean).join(' · '),
    category,
    tags: [text(item.一级分类), category, ...tags].filter(Boolean),
    searchText: text(item.检索) || [id, title, category, ...tags, keywords].join(' '),
    prompt: `服装：${title}。英文服装关键词：${keywords || title}.`,
    thumbnailUrl,
    imageUrl,
    sensitive,
    ...(source === undefined ? {} : { source }),
  }
}

function normalizePortrait(value: unknown): CharacterReferenceItem | undefined {
  const item = record(value)
  const id = text(item.id)
  const title = text(item.标题) || text(item.发型名称)
  const category = text(item.分区) || '人像'
  const hairLength = text(item.发长)
  const hairStyle = text(item.发型名称)
  const thumbnailUrl = internalAsset(text(item.缩略图))
  const imageUrl = internalAsset(text(item.原图))
  if (!id || !title || !thumbnailUrl || !imageUrl) return undefined
  const tags = [category, hairLength, hairStyle].filter(Boolean)
  return {
    id,
    kind: 'portrait',
    title,
    subtitle: tags.join(' · '),
    category,
    tags,
    searchText: text(item.检索) || [id, ...tags, title].join(' '),
    prompt: `人物外观：${title}。分区：${category}。发长：${hairLength || '未标注'}。发型：${hairStyle || '未标注'}。`,
    thumbnailUrl,
    imageUrl,
    ...(item.敏感 === true ? { sensitive: true } : {}),
  }
}

function normalizeAll(): CharacterReferenceItem[] {
  const poses = (rawPose as unknown[]).map(normalizePose).filter((item): item is CharacterReferenceItem => item !== undefined)
  const costumes = [
    ...(rawCostume as unknown[]).map(value => normalizeCostume(value, 'ギア · 现实服装')),
    ...(rawShisei as unknown[]).map(value => normalizeCostume(value, 'Shisei · 中国历代服装')),
    ...(rawAnime as unknown[]).map(value => normalizeCostume(value, 'CharaDB · 二次元服装')),
    ...(rawGiaAnime as unknown[]).map(value => normalizeCostume(value, 'ギア · 动漫服装')),
  ].filter((item): item is CharacterReferenceItem => item !== undefined)
  const portraits = (rawPortrait as unknown[]).map(normalizePortrait).filter((item): item is CharacterReferenceItem => item !== undefined)
  return [...portraits, ...costumes, ...poses]
}

const ALL_ITEMS = normalizeAll()
const ITEM_INDEX = new Map(ALL_ITEMS.map(item => [`${item.kind}:${item.id}`, item]))

export const CHARACTER_REFERENCE_CATALOG: CharacterReferenceCatalog = {
  schemaVersion: 1,
  sourceId: CHARACTER_REFERENCE_SOURCE_ID,
  version: CHARACTER_REFERENCE_SOURCE_VERSION,
  repository: CHARACTER_REFERENCE_SOURCE_REPOSITORY,
  items: ALL_ITEMS,
  counts: {
    portrait: ALL_ITEMS.filter(item => item.kind === 'portrait').length,
    costume: ALL_ITEMS.filter(item => item.kind === 'costume').length,
    pose: ALL_ITEMS.filter(item => item.kind === 'pose').length,
  },
}

export function listCharacterReferences(kind: CharacterReferenceKind, query = '', includeSensitive = false): CharacterReferenceItem[] {
  const normalized = query.trim().toLowerCase()
  return CHARACTER_REFERENCE_CATALOG.items.filter(item => {
    if (item.kind !== kind || (!includeSensitive && item.sensitive === true)) return false
    return normalized.length === 0 || item.searchText.toLowerCase().includes(normalized)
  })
}

export function findCharacterReference(kind: CharacterReferenceKind, id: string): CharacterReferenceItem | undefined {
  return ITEM_INDEX.get(`${kind}:${id}`)
}

export function characterReferenceImageUrl(kind: CharacterReferenceKind, id: string, variant: CharacterReferenceImageVariant): string | undefined {
  const item = findCharacterReference(kind, id)
  if (item === undefined) return undefined
  if (variant === 'thumbnail') return item.thumbnailUrl
  if (variant === 'original') return item.imageUrl
  if (variant === 'depth-thumbnail') return item.depthThumbnailUrl
  return item.depthImageUrl
}

export function publicCharacterReferenceCatalog(): PublicCharacterReferenceCatalog {
  return {
    ...CHARACTER_REFERENCE_CATALOG,
    items: CHARACTER_REFERENCE_CATALOG.items.map(({ thumbnailUrl: _thumbnailUrl, imageUrl: _imageUrl, depthThumbnailUrl: _depthThumbnailUrl, depthImageUrl: _depthImageUrl, ...item }) => item),
  }
}

export function characterReferenceImageCandidates(kind: CharacterReferenceKind, id: string, variant: CharacterReferenceImageVariant): string[] {
  const primary = characterReferenceImageUrl(kind, id, variant)
  if (primary === undefined) return []
  if (!primary.startsWith(CDN_ROOT)) return [primary]
  const path = primary.slice(CDN_ROOT.length)
  return [primary, `${SITE_ROOT}${path}`, `${PAGES_ROOT}${path}`, `${RAW_ROOT}${path}`]
}
