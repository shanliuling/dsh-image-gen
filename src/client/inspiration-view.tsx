import { motion, AnimatePresence, MotionHome, Pill, Overlay, useStudioEntrance, useStyleFlight } from './studio-motion.js'
import { ArrowUpRight, SlidersHorizontal, ScanLine, Camera, Film, WandSparkles, Package, PanelsTopLeft } from 'lucide-react'
import { Creation, type HomeBridge } from './creation-home.js'
import { StudioViewer } from './studio-viewer.js'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FC } from 'react'
import { readBrowse, saveBrowse } from './inspiration-browse.js'
import { AlertTriangle, Check, Clipboard, ExternalLink, Frame, ImagePlus, LoaderCircle, Maximize2, Search, Shuffle, Sparkles, Star, Trash2, X } from 'lucide-react'
import { INSPIRATION_ROUTE } from '../shared.js'
import { type InspirationCase, type InspirationCatalog } from '../inspiration.js'
import { clearInspirationImageCache, evictInspirationImage, fetchInspirationImage } from './inspiration-image-cache.js'
import { loadCachedInspirationCatalog, saveCachedInspirationCatalog } from './inspiration-catalog-cache.js'
import { uiLanguage } from './locale-language.js'
import {
  BAOYU_COMPOSER_SOURCE_ID,
  BAOYU_DEFAULT_SELECTION,
  BAOYU_LABELS_ZH,
  BAOYU_MOODS,
  BAOYU_PALETTES,
  BAOYU_RENDERINGS,
  BAOYU_TEXT_LEVELS,
  BAOYU_TYPES,
  composeBaoyuPrompt,
  randomBaoyuSelection,
  type BaoyuSelection,
} from '../baoyu-compose.js'
import type { LocaleService } from './gallery-view.js'
import { CharacterReferenceView } from './character-reference-view.js'
import type { CharacterRecipeSelection } from '../character-reference-contract.js'

import { pickLocaleText, type UiLanguage } from './locale-language.js'

type Language = UiLanguage

const FAVORITES_STORAGE_KEY = 'dsh-ig-inspiration-favorites'

function loadInspirationFavorites(): Set<string> {
  if (typeof localStorage === 'undefined') return new Set()
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return new Set(parsed)
    }
  } catch { /* best effort */ }
  return new Set()
}

function saveInspirationFavorites(favorites: Set<string>): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(Array.from(favorites)))
  } catch { /* best effort */ }
}

const TAG_MAP_ZH: Record<string, string> = {
  // ── 全部分类 (Categories) ──────────────────────────
  'Architecture & Spaces': '建筑空间',
  'Brand & Logos': '品牌 Logo',
  'Characters & People': '角色人物',
  'Charts & Infographics': '图表信息图',
  'Documents & Publishing': '文档出版',
  'History & Classical Themes': '历史古典',
  'Illustration & Art': '插画艺术',
  'Other Use Cases': '其他案例',
  'Photography & Realism': '摄影写真',
  'Posters & Typography': '海报排版',
  'Products & E-commerce': '产品电商',
  'Scenes & Storytelling': '场景故事',
  'UI & Interfaces': 'UI 界面',

  // ── 全部风格 (Styles) ──────────────────────────────
  '3D': '3D 渲染',
  'Architecture': '建筑空间',
  'Brand': '品牌视觉',
  'Character': '角色人物',
  'Characters': '人物群像',
  'Charts': '图表图解',
  'Classical': '古典艺术',
  'Documents': '文档出版',
  'History': '历史人文',
  'Illustration': '插画手绘',
  'Infographic': '信息图表',
  'Photography': '摄影写真',
  'Poster': '海报封面',
  'Product': '产品设计',
  'Products': '商业产品',
  'Realistic': '写实逼真',
  'Scenes': '场景概念',
  'UI': 'UI 界面',

  // ── 全部场景 (Scenes) ──────────────────────────────
  'Commerce': '商业电商',
  'Creative': '创意设计',
  'Education': '教育科普',
  'Fashion': '时尚潮流',
  'Food': '美食餐饮',
  'Social': '社媒传播',
  'Story': '故事剧情',
  'Tech': '科技未来',
  'Travel': '旅游出行',

  // ── 兼顾其他常见标签与测试用例 ────────────────────────
  'Art': '艺术创作',
  'Minimalist': '极简主义',
  'Vintage': '复古胶片',
  'Cyberpunk': '赛博朋克',
  'Anime': '二次元日系',
  'Watercolor': '水彩手绘',
  'Oil Painting': '油画质感',
}

function translateTag(name: string, lang: Language): string {
  if (lang !== 'zh') return name
  return TAG_MAP_ZH[name] ?? name
}

const COPY = {
  zh: {
    kicker: 'Prompt inspiration', title: '灵感素材', subtitle: '从公开案例中找构图、质感和文字处理，再带回工作台继续调整。',
    refresh: '检查更新', refreshing: '正在更新…', clearCache: '清理缓存', clearingCache: '正在清理…', cacheCleared: '已清空本地图片缓存', cacheClearFailed: '清理缓存失败', clearCacheRestart: '后端未就绪，请重启 DSH 后生效',
    clearModalTitle: '清理本地图片缓存？', clearModalDesc: '将删除本地保存的灵感素材图片以释放磁盘空间。案例列表、Prompt 和您的收藏夹不会受到任何影响，后续浏览时会自动重新拉取。', cancel: '取消', confirmClear: '确认清理',
    allCategories: '全部分类', allStyles: '全部风格', allScenes: '全部场景', categoryNav: '分类导航',
    search: '搜索案例、Prompt、风格…', results: '找到 {count} 个案例', noResults: '没有匹配的素材，换个关键词或筛选条件试试。',
    selectHint: '选择一张素材，查看完整 Prompt 并带回工作台。', prompt: '完整 Prompt', copy: '复制 Prompt', copied: '已复制', use: '使用这个 Prompt', source: '查看原来源',
    useReference: '提示词 + 参考图', referenceLoading: '获取参考图中…', referenceFailed: '参考图获取失败，请重试',
    sendToCanvas: '发到画布（风格卡 + 生图）', sendToCanvasLoading: '准备画布素材中…',
    loading: '正在读取素材库…', loadFailed: '素材库读取失败，请稍后重试。', copyFailed: '复制失败', retry: '重新加载', imageFailed: '图片暂时无法读取', featured: '精选', updated: '素材已更新（{count} 条）', updateFailed: '更新失败，仍在使用当前内置素材。',
    allLoaded: '已展示全部 {count} 个案例', onlyFavorites: '仅看收藏', noFavorites: '暂无收藏的灵感案例，浏览时点击星标即可收藏。',
    favorite: '收藏', favorited: '已收藏', zoomHint: '点击放大查看', close: '关闭',
    composeTab: '宝玉维度组合',
    composeHint: '五个维度自由拼接封面 Prompt，数据源自宝玉封图 skill（JimLiu/baoyu-skills，MIT）。',
    composeType: '类型', composePalette: '色板', composeRendering: '渲染', composeText: '文字', composeMood: '情绪',
    composeTitleLabel: '标题文字', composeTitlePlaceholder: '输入封面标题（文字层级含标题时必填）', composeTitleRequired: '该文字层级需要先填写标题。',
    composeRandomize: '随机组合', composeUse: '用此 Prompt 去生成', composeSendToCanvas: '发到画布', composeCombos: '共 {count} 种组合', composePreview: '拼接结果预览',
  },
  en: {
    kicker: 'Prompt inspiration', title: 'Inspiration', subtitle: 'Explore public examples, then bring a prompt back to Studio to make it your own.',
    refresh: 'Check updates', refreshing: 'Updating…', clearCache: 'Clear cache', clearingCache: 'Clearing…', cacheCleared: 'Local image cache cleared', cacheClearFailed: 'Failed to clear cache', clearCacheRestart: 'Backend not ready, please restart DSH',
    clearModalTitle: 'Clear local image cache?', clearModalDesc: 'This will delete locally cached inspiration images to free up disk space. The catalog, prompts, and your bookmarks will remain intact. Images will be re-fetched on demand.', cancel: 'Cancel', confirmClear: 'Clear Cache',
    allCategories: 'All categories', allStyles: 'All styles', allScenes: 'All scenes', categoryNav: 'Categories',
    search: 'Search examples, prompts, styles…', results: '{count} examples', noResults: 'No matching examples. Try another keyword or filter.',
    selectHint: 'Choose an example to read its full prompt and use it in Studio.', prompt: 'Full prompt', copy: 'Copy prompt', copied: 'Copied', use: 'Use this prompt', source: 'View source',
    useReference: 'Prompt + reference', referenceLoading: 'Fetching image…', referenceFailed: 'Failed to load the reference image',
    sendToCanvas: 'Send to canvas (Style + Draft)', sendToCanvasLoading: 'Preparing for canvas…',
    loading: 'Loading inspiration…', loadFailed: 'Could not load the inspiration library.', copyFailed: 'Failed to copy', retry: 'Retry', imageFailed: 'Image is temporarily unavailable', featured: 'Featured', updated: 'Updated ({count} examples)', updateFailed: 'Update failed. The current bundled library is still available.',
    allLoaded: 'All {count} examples displayed', onlyFavorites: 'Favorites only', noFavorites: 'No favorited examples yet. Click the star icon on any card to save.',
    favorite: 'Favorite', favorited: 'Favorited', zoomHint: 'Click to zoom in', close: 'Close',
    composeTab: 'Baoyu Composer',
    composeHint: 'Stitch a cover prompt from five dimensions, based on the baoyu cover-image skill (JimLiu/baoyu-skills, MIT).',
    composeType: 'Type', composePalette: 'Palette', composeRendering: 'Rendering', composeText: 'Text', composeMood: 'Mood',
    composeTitleLabel: 'Title text', composeTitlePlaceholder: 'Cover title (required when the text level includes a title)', composeTitleRequired: 'This text level needs a title first.',
    composeRandomize: 'Randomize', composeUse: 'Generate with this prompt', composeSendToCanvas: 'Send to canvas', composeCombos: '{count} combinations', composePreview: 'Composed prompt preview',
  },
} as const

type CopyKey = keyof typeof COPY.zh

export const InspirationView: FC<{
  workspace?: string
  sidebar?: boolean
  home:HomeBridge
  locale?: LocaleService | undefined
  onUsePrompt(prompt: string): void
  onUseReference?: ((file: File, prompt: string) => void) | undefined
  onSendToCanvas?: ((item: { id: string; title: string; prompt: string; file?: File | undefined; asStyleCard?: boolean | undefined }) => void) | undefined
  characterRecipe?: CharacterRecipeSelection | undefined
  onCharacterRecipeChange?(selection: CharacterRecipeSelection): void
  onUseCharacterRecipe?(selection: CharacterRecipeSelection, prompt: string): Promise<void>
  onUseCharacterRecipeToSession?(selection: CharacterRecipeSelection, prompt: string): Promise<void>
}> = ({ workspace = '', sidebar = false, home, locale, onUsePrompt, onUseReference, onSendToCanvas, characterRecipe = {}, onCharacterRecipeChange, onUseCharacterRecipe, onUseCharacterRecipeToSession }) => {
  const [initial] = useState(() => readBrowse(workspace, sidebar))
  const [language, setLanguage] = useState<Language>(() => uiLanguage(locale?.getSnapshot?.().active))
  const [catalog, setCatalog] = useState<InspirationCatalog | null>(null)
  const [activeSourceId, setActiveSourceId] = useState(initial.activeSourceId)
  const [baoyuSelection, setBaoyuSelection] = useState<BaoyuSelection>(BAOYU_DEFAULT_SELECTION)
  const [catalogError, setCatalogError] = useState(false)
  const [filters, setFilters] = useState(initial.filters)
  const scope=useRef<HTMLElement>(null)
  const [search, setSearch] = useState(initial.search)
  const [category, setCategory] = useState(initial.category)
  const [style, setStyle] = useState(initial.style)
  const [scene, setScene] = useState(initial.scene)
  const [visibleLimit, setVisibleLimit] = useState(initial.visibleLimit)
  const [selected, setSelected] = useState<InspirationCase | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [clearingCache, setClearingCache] = useState(false)
  const [confirmClearOpen, setConfirmClearOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [favorites, setFavorites] = useState<Set<string>>(() => loadInspirationFavorites())
  const [onlyFavorites, setOnlyFavorites] = useState(initial.onlyFavorites)
  const [lightboxCase, setLightboxCase] = useState<{ sourceId: string; caseId: string; revision: string; title: string; alt: string } | null>(null)
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null)
  const [referenceBusy, setReferenceBusy] = useState(false)
  const [pendingJump, setPendingJump] = useState('')
  const [activeCategory, setActiveCategory] = useState('')
  const toastTimerRef = useRef<number | null>(null)
  const sentinelRef = useRef<HTMLDivElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!locale?.subscribe) return
    return locale.subscribe(() => setLanguage(uiLanguage(locale.getSnapshot?.().active)))
  }, [locale])

  const t = (key: CopyKey, values?: Record<string, string>) => {
    const copy = language === 'zh' ? COPY.zh : COPY.en
    let value: string = copy[key] ?? COPY.en[key]
    for (const [name, replacement] of Object.entries(values ?? {})) value = value.replace(`{${name}}`, replacement)
    return value
  }

  const showToast = (text: string, isError = false) => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
    setToast({ text, isError })
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null)
      toastTimerRef.current = null
    }, 2400)
  }

  const toggleFavorite = (id: string) => {
    setFavorites(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      saveInspirationFavorites(next)
      return next
    })
  }

  const loadCatalog = async (method: 'GET' | 'POST' = 'GET') => {
    const response = await fetch(`${INSPIRATION_ROUTE}/${method === 'GET' ? 'catalog' : 'refresh'}`, {
      method,
      credentials: 'same-origin',
    })
    const payload = (await response.json().catch(() => null)) as InspirationCatalog | { error?: string } | null
    if (!response.ok || payload === null || !('schemaVersion' in payload) || payload.schemaVersion !== 1) {
      throw new Error(payload && 'error' in payload && payload.error ? payload.error : t('loadFailed'))
    }
    return payload
  }

  const retryCatalog = async () => {
    setCatalogError(false)
    try {
      const data = await loadCatalog('GET')
      setCatalog(data)
      setSelected(null)
    } catch {
      setCatalogError(true)
      showToast(t('loadFailed'), true)
    }
  }

  useEffect(() => {
    let mounted = true
    setCatalogError(false)
    void Promise.allSettled([loadCatalog(), loadCachedInspirationCatalog()]).then(([server, cache]) => {
      if (!mounted) return
      const cached = cache.status === 'fulfilled' ? cache.value : undefined
      const bundled = server.status === 'fulfilled' ? server.value : undefined
      const next = resolveActiveCatalog(bundled, cached)
      if (next === undefined) {
        setCatalogError(true)
        showToast(t('loadFailed'), true)
        return
      }
      setCatalogError(false)
      setCatalog(next)
      setSelected(null)
    })
    return () => { mounted = false }
  }, [])

  const source = catalog?.sources.find(candidate => candidate.id === activeSourceId) ?? catalog?.sources[0] ?? null
  const composerActive = activeSourceId === BAOYU_COMPOSER_SOURCE_ID
  const characterActive = activeSourceId === 'character-reference'

  /** Switch the active library; each source owns its own category/style/scene vocabularies. */
  const switchSource = (id: string) => {
    if (id === activeSourceId) return
    setActiveSourceId(id)
    setCategory('')
    setStyle('')
    setScene('')
    setOnlyFavorites(false)
    setSelected(null)
    setPendingJump('')
    setActiveCategory('')
  }


  const paths = [
    {
      key: 'product',
      icon: Package,
      label: '商品摄影',
      mode: 'image',
      test: /Products|Brand/,
      first: ['519', '455', '441', '459'],
      hint: '上传商品图，描述场景、光线和要保留的细节…',
      brief: '为商品拍一张保留外观细节的场景图。',
    },
    {
      key: 'poster',
      icon: PanelsTopLeft,
      label: '海报设计',
      mode: 'image',
      test: /Posters|Publishing/,
      first: ['474', '542', '460', '278'],
      hint: '海报想讲什么？写下标题、主题或活动日期…',
      brief: '设计一张主题海报，注意标题和留白。',
    },
    {
      key: 'edit',
      icon: WandSparkles,
      label: '图片编辑',
      mode: 'image',
      test: /Photography|Characters/,
      first: ['483', '536', '518', '420'],
      hint: '添加原图，告诉我哪些地方要保留，哪些要改变…',
      brief: '根据原图修改画面，保留未提及的细节。',
    },
    {
      key: 'motion',
      icon: Film,
      label: '短视频',
      mode: 'video',
      test: /Scenes|Photography/,
      first: ['324', '472', '529', '536'],
      hint: '选一张首帧，写下主体动作和镜头运动…',
      brief: '制作一段短视频，保持主体和镜头运动连贯。',
    },
    {
      key: 'campaign',
      icon: ScanLine,
      label: '商品上新',
      mode: 'product',
      test: /Products|Brand|Posters/,
      first: ['455', '441', '478', '519'],
      hint: '上传商品图，告诉我这次上新最想突出什么…',
      brief: '为新品发布制定创意方向。',
    },
  ] as const
  const intent = paths.find((x) => x.key === home.draft.scene)
  const choose = (x?: (typeof paths)[number]) => {
    const reset = !x || x === intent
    home.setDraft((d) => ({ ...d, scene: reset ? '' : x.key, mode: reset ? 'ai' : x.mode }))
    if (catalog?.sources[0]) switchSource(catalog.sources[0].id)
    setSearch('')
    setCategory('')
    setScene('')
    setStyle('')
    setOnlyFavorites(false)
    setFilters(false)
  }
  useStudioEntrance(scope, !!catalog)
  const rememberArt = useStyleFlight(scope, home.draft.style?.file)
  const main = catalog?.sources[0]
  function art(key: string) {
    const item = main?.cases.find((c) => c.id === key)
    if (!item || !main) return null
    return (
      <button
        type="button"
        key={key}
        className="ig-idea-print"
        title={item.title}
        onClick={() => {
          switchSource(main.id)
          setSelected(item)
        }}
      >
        <InspirationImage
          sourceId={main.id}
          caseId={key}
          revision={main.imageRevision ?? main.version}
          alt={item.title}
        />
      </button>
    )
  }

  const remix = async (selected: InspirationCase | null = null, src = source) => {
    const source = src
    if (!source || !selected || referenceBusy) return
    if (home.draft.style && !window.confirm('更换风格参考？已经输入的需求和商品图会保留。')) return
    rememberArt()
    setReferenceBusy(true)
    try {
      const blob = await fetchInspirationImage(source.id, selected.id, source.imageRevision ?? source.version)
      const file = new File([blob], 'style-' + selected.id + '.' + (blob.type.split('/')[1] || 'jpg'), {
        type: blob.type,
      })
      home.setDraft((d) => ({ ...d, style: { file, title: selected.title } }))
      setSelected(null)
      const el = scope.current?.querySelector('.ig-home-editor') as HTMLElement
      el?.closest('.dsh-ig-gallery-page-body')?.scrollTo({ top: 0 })
      el?.querySelector('textarea')?.focus({ preventScroll: true })
      showToast('已添加风格参考，原有内容已保留')
    } catch {
      showToast('未能读取案例图片，请重试。', true)
    } finally {
      setReferenceBusy(false)
    }
  }
  useEffect(() => {
    if (!selected || lightboxCase) return
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelected(null)
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [lightboxCase, selected])
  const useSelectedReference = async () => {
    if (selected === null || source === null || onUseReference === undefined) return
    setReferenceBusy(true)
    try {
      const blob = await fetchInspirationImage(source.id, selected.id, source.imageRevision ?? source.version)
      const ext = blob.type === 'image/jpeg' ? 'jpg' : blob.type.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'png'
      onUseReference(new File([blob], `inspiration-${selected.id}.${ext}`, { type: blob.type.startsWith('image/') ? blob.type : 'image/webp' }), selected.prompt)
    } catch {
      showToast(t('referenceFailed'), true)
    } finally {
      setReferenceBusy(false)
    }
  }

  const sendSelectedToCanvas = async () => {
    if (selected === null || source === null || onSendToCanvas === undefined) return
    setReferenceBusy(true)
    let file: File | undefined
    try {
      const blob = await fetchInspirationImage(source.id, selected.id, source.imageRevision ?? source.version)
      const ext = blob.type === 'image/jpeg' ? 'jpg' : blob.type.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'png'
      file = new File([blob], `inspiration-${selected.id}.${ext}`, { type: blob.type.startsWith('image/') ? blob.type : 'image/webp' })
    } catch {
      // Best-effort: still land the inspiration prompt as a style card if image fetch fails.
    } finally {
      setReferenceBusy(false)
    }
    onSendToCanvas({
      id: `${source.id}:${selected.id}`,
      title: selected.title || selected.id,
      prompt: selected.prompt,
      ...(file !== undefined ? { file } : {}),
      asStyleCard: true,
    })
  }

  const matchingCases = useMemo(() => {
    if (source === null) return []
    const query = search.trim().toLowerCase()
    return source.cases.filter(item => {
      if (onlyFavorites && !favorites.has(item.id)) return false
      if (intent && source.id===catalog?.sources[0]?.id && !intent.test.test(item.category)) return false
      if (category && item.category !== category) return false
      if (style && !item.styles.includes(style)) return false
      if (scene && !item.scenes.includes(scene)) return false
      if (!query) return true
      const translatedCat = translateTag(item.category, language)
      const translatedStyles = item.styles.map(s => translateTag(s, language))
      const translatedScenes = item.scenes.map(s => translateTag(s, language))
      return [item.title, item.prompt, item.category, translatedCat, ...item.styles, ...translatedStyles, ...item.scenes, ...translatedScenes].some(value => value.toLowerCase().includes(query))
    })
  }, [source, search, category, style, scene, onlyFavorites, favorites, language,home.draft.scene,catalog])

  const queryKey = JSON.stringify([activeSourceId, search, category, style, scene, onlyFavorites, home.draft.scene])
  const previousQuery = useRef(queryKey)
  const browsing = useRef(initial)
  useLayoutEffect(() => {
    if (previousQuery.current !== queryKey) {
      previousQuery.current = queryKey
      setVisibleLimit(60)
    }
    browsing.current = { activeSourceId, search, category, style, scene, filters, onlyFavorites, visibleLimit, scrollTop: browsing.current.scrollTop }
  }, [queryKey, activeSourceId, search, category, style, scene, filters, onlyFavorites, visibleLimit])

  // Wait for the catalogue so the old offset is not clamped to the loading screen.
  const ready = !!catalog
  useLayoutEffect(() => {
    const body = scope.current?.closest<HTMLElement>('.dsh-ig-gallery-page-body')
    if (!ready || !body) return
    body.scrollTop = browsing.current.scrollTop
    const remember = () => { browsing.current.scrollTop = body.scrollTop }
    const save = () => saveBrowse(workspace, sidebar, browsing.current)
    body.addEventListener('scroll', remember, { passive: true })
    window.addEventListener('pagehide', save)
    return () => {
      save()
      body.removeEventListener('scroll', remember)
      window.removeEventListener('pagehide', save)
    }
  }, [ready, workspace, sidebar])
  const visibleCases = useMemo(() => {
    if (filters || source?.id !== 'awesome-gpt-image-2') return matchingCases.slice(0, visibleLimit)
    const rank = [
      ...(intent?.first ?? []),
      '518',
      '474',
      '455',
      '514',
      '278',
      '442',
      '483',
      '507',
      '343',
      '495',
      '519',
      '529',
      '356',
      '435',
      '478',
      '441',
      '420',
      '458',
      '461',
      '542',
      '510',
      '432',
      '536',
      '411',
      '304',
      '460',
      '459',
      '515',
      '472',
      '540',
    ]
    const priority = (id: string) => (rank.indexOf(id) < 0 ? 500 : rank.indexOf(id))
    return [...matchingCases].sort((a, b) => priority(String(a.id)) - priority(String(b.id))).slice(0, visibleLimit)
  }, [matchingCases, visibleLimit, filters, source])
  // 每个分类在当前筛选下的命中数：驱动导航芯片的计数与可用性
  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const item of matchingCases) counts.set(item.category, (counts.get(item.category) ?? 0) + 1)
    return counts
  }, [matchingCases])

  // 可见案例按分类分组（沿用素材库的分类顺序），渲染成带粘性标题的“样例区”
  const visibleGroups = useMemo(() => {
    if (source === null) return []
    if (!filters) return [{name:category,items:visibleCases}]
    const byCategory = new Map<string, InspirationCase[]>()
    for (const item of visibleCases) {
      const bucket = byCategory.get(item.category)
      if (bucket !== undefined) bucket.push(item)
      else byCategory.set(item.category, [item])
    }
    return source.categories.flatMap(name => {
      const items = byCategory.get(name)
      return items !== undefined ? [{ name, items }] : []
    })
  }, [source, visibleCases, filters, category])
  const visibleGroupSignature = visibleGroups.map(group => group.name).join('\u0000')

  // 点击导航：清掉单分类筛选，等列表补齐后直接跳转，避免沿途触发缩略图加载
  const jumpToCategory = (name: string) => {
    if (category !== '') setCategory('')
    setPendingJump(name)
  }

  useEffect(() => {
    if (pendingJump === '') return
    const index = matchingCases.findIndex(item => item.category === pendingJump)
    if (index < 0) return
    if (index >= visibleLimit) {
      setVisibleLimit(index + 60)
      return
    }
    const raf = requestAnimationFrame(() => {
      document.getElementById(`dsh-ig-cat-${encodeURIComponent(pendingJump)}`)?.scrollIntoView({ behavior: 'instant', block: 'start' })
      setPendingJump('')
    })
    return () => cancelAnimationFrame(raf)
  }, [pendingJump, matchingCases, visibleLimit])

  // 滚动监听：当前停留在视口上部的样例区即为导航高亮项
  useEffect(() => {
    const root = listRef.current
    if (root === null) return
    const headers = Array.from(root.querySelectorAll<HTMLElement>('.dsh-ig-inspiration-group-head'))
    if (headers.length === 0) return
    const categoryByTarget = new Map<Element, string>()
    for (const header of headers) categoryByTarget.set(header, header.dataset.category ?? '')
    const observer = new IntersectionObserver(entries => {
      const visible = entries.find(entry => entry.isIntersecting)
      if (visible !== undefined) setActiveCategory(categoryByTarget.get(visible.target) ?? '')
    }, { rootMargin: '0px 0px -75% 0px' })
    for (const header of headers) observer.observe(header)
    return () => observer.disconnect()
  }, [visibleGroupSignature])

  // 现代感应式无限滚动：滑近底部时自动追加批次
  useEffect(() => {
    const el = sentinelRef.current
    if (!el) return
    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) {
          setVisibleLimit(limit => Math.min(limit + 48, matchingCases.length))
        }
      },
      { rootMargin: '360px' }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [matchingCases.length, visibleCases.length])

  // ESC 关闭大图预览
  useEffect(() => {
    if (lightboxCase === null) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxCase(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [lightboxCase])

  const refresh = async () => {
    if (refreshing) return
    setRefreshing(true)
    try {
      const next = await loadCatalog('POST')
      setCatalog(next)
      void saveCachedInspirationCatalog(next)
      setSelected(null)
      showToast(t('updated', { count: String(next.sources[0]?.cases.length ?? 0) }))
    } catch {
      showToast(t('updateFailed'), true)
    } finally {
      setRefreshing(false)
    }
  }

  const clearCache = async () => {
    if (clearingCache) return
    setClearingCache(true)
    setConfirmClearOpen(false)
    try {
      await clearInspirationImageCache()
      const res = await fetch(`${INSPIRATION_ROUTE}/cache/clear`, { method: 'POST', credentials: 'same-origin' })
      if (!res.ok) {
        if (res.status === 404) throw new Error(t('clearCacheRestart'))
        throw new Error(`HTTP ${res.status}`)
      }
      showToast(t('cacheCleared'))
    } catch (err: unknown) {
      const msg = err instanceof Error && err.message ? err.message : t('cacheClearFailed')
      showToast(msg, true)
    } finally {
      setClearingCache(false)
    }
  }

  const copyPrompt = async () => {
    if (selected === null) return
    try {
      await copyText(selected.prompt)
      setCopied(true)
      showToast(t('copied'))
      window.setTimeout(() => setCopied(false), 1_800)
    } catch {
      showToast(t('copyFailed'), true)
    }
  }

  return <MotionHome><section ref={scope} className={'dsh-ig-inspiration ig-home-page'+(filters?' ig-idea-filtering':'')} aria-label={t('title')}>
    <div className="ig-idea-layout">
    <div className="ig-idea-hero">
      <div className="ig-idea-wing ig-idea-left">{['441', '529', '540'].map(art)}</div>
      <div className="ig-idea-wing ig-idea-right">{['435', '542', '519'].map(art)}</div>
      <div className="ig-idea-main">
        <div className="ig-idea-title">
          <svg viewBox="0 0 52 52" width="46" height="46" fill="none" aria-hidden="true">
            <path d="M26 1C26 15 34 25 51 26C34 26 26 35 26 51C26 35 18 26 1 26C18 26 26 15 26 1Z" fill="currentColor" />
            <path d="M43 1Q43 9 52 10Q43 11 43 19Q42 11 34 10Q42 9 43 1Z" fill="currentColor" />
          </svg>
          <h2>今天想创作什么？</h2>
        </div>
        <div className="ig-idea-paths">
          {paths.map((x) => (
            <button key={x.key} aria-pressed={x === intent} onClick={() => choose(x)}>
              {x === intent && <Pill id="path" />}
              <x.icon size={16} />
              {x.label}
              {x === intent && <X size={12} />}
            </button>
          ))}
        </div>
        <Creation
          home={home}
          paris={() => remix(main?.cases.find((c) => c.id === '540') ?? null, main)}
          pending={referenceBusy}
          intent={intent}
        />
      </div>
    </div>
    <div className="ig-idea-feed">
    <header className="dsh-ig-inspiration-head">

      <motion.h1 key={intent?.key||"all"} initial={{opacity:0,y:5}} animate={{opacity:1,y:0}}>{intent?.label || "灵感库"}<small>{!composerActive&&!characterActive?matchingCases.length:""}</small></motion.h1>
      {!composerActive&&!characterActive&&<button type="button" className="ig-idea-filter" aria-expanded={filters} onClick={()=>setFilters(!filters)}><SlidersHorizontal size={15}/>{filters?"收起筛选":(search||style||scene||category||onlyFavorites)?"已筛选":"搜索与筛选"}</button>}
      <div className="dsh-ig-inspiration-head-actions">
        <button
          type="button"
          className="dsh-ig-inspiration-clear-cache"
          onClick={() => setConfirmClearOpen(true)}
          disabled={clearingCache}
          title={t('clearCache')}
        >
          {clearingCache ? <LoaderCircle className="dsh-ig-spin" size={13} /> : <Trash2 size={13} />}
          {clearingCache ? t('clearingCache') : t('clearCache')}
        </button>
        <button
          type="button"
          className="dsh-ig-inspiration-refresh"
          onClick={() => void refresh()}
          disabled={refreshing}
          title={t('refresh')}
        >
          {refreshing ? <LoaderCircle className="dsh-ig-spin" size={13} /> : <Sparkles size={13} />}
          {refreshing ? t('refreshing') : t('refresh')}
        </button>
      </div>
    </header>
    {catalogError ? (
      <div className="dsh-ig-inspiration-empty is-catalog-error">
        <AlertTriangle size={28} />
        <p>{t('loadFailed')}</p>
        <button type="button" className="dsh-ig-inspiration-retry-btn" onClick={() => void retryCatalog()}>
          {t('retry')}
        </button>
      </div>
    ) : source === null ? (
      <div className="dsh-ig-inspiration-empty"><LoaderCircle className="dsh-ig-spin" size={23} /><span>{t('loading')}</span></div>
    ) : <>
      {catalog !== null ? (
        <div className="dsh-ig-inspiration-sources" role="tablist">
          {catalog.sources.map(item => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={!composerActive && !characterActive && item.id === source?.id}
              className={`dsh-ig-inspiration-source-chip ${!composerActive && !characterActive && item.id === source?.id ? 'is-active' : ''}`}
              onClick={() => {if(item.id!==catalog.sources[0]?.id)home.setDraft(d=>({...d,scene:""}));switchSource(item.id)}}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            role="tab"
            aria-selected={composerActive}
            className={`dsh-ig-inspiration-source-chip ${composerActive ? 'is-active' : ''}`}
            onClick={() => switchSource(BAOYU_COMPOSER_SOURCE_ID)}
          >
            <Sparkles size={11} />
            {t('composeTab')}
          </button>
          {onCharacterRecipeChange !== undefined && onUseCharacterRecipe !== undefined ? (
            <button
              type="button"
              role="tab"
              aria-selected={characterActive}
              className={`dsh-ig-inspiration-source-chip ${characterActive ? 'is-active' : ''}`}
              onClick={() => switchSource('character-reference')}
            >
              <Sparkles size={11} />
              {pickLocaleText(language, { zh: '角色制作', en: 'Character maker', fr: 'Créateur de personnage', ru: 'Конструктор персонажа' })}
            </button>
          ) : null}
        </div>
      ) : null}
      {composerActive ? (
        <BaoyuComposerPanel
          language={language}
          selection={baoyuSelection}
          onChange={setBaoyuSelection}
          onUsePrompt={onUsePrompt}
          onSendToCanvas={onSendToCanvas}
        />
      ) : characterActive && onCharacterRecipeChange !== undefined && onUseCharacterRecipe !== undefined ? (
        <CharacterReferenceView
          locale={locale}
          selection={characterRecipe}
          onSelectionChange={onCharacterRecipeChange}
          onUseRecipe={onUseCharacterRecipe}
            onUseSession={onUseCharacterRecipeToSession}
        />
      ) : <>
      <AnimatePresence initial={false}>{filters&&<motion.div className="ig-home-filters" initial={{height:0,opacity:0}} animate={{height:"auto",opacity:1}} exit={{height:0,opacity:0}}><div className="dsh-ig-inspiration-toolbar">
        <div className="dsh-ig-inspiration-search"><Search size={15} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder={t('search')} aria-label={t('search')} />
          {search && <button type="button" aria-label={language === 'zh' ? '清除搜索' : 'Clear search'} onClick={() => setSearch('')}><X size={15}/></button>}
        </div>
        <button
          type="button"
          className={`dsh-ig-inspiration-fav-filter ${onlyFavorites ? 'is-active' : ''}`}
          onClick={() => setOnlyFavorites(prev => !prev)}
          title={t('onlyFavorites')}
        >
          <Star size={14} className={onlyFavorites ? 'fill-star' : ''} />
          <span>{t('onlyFavorites')}{favorites.size > 0 ? ` (${favorites.size})` : ''}</span>
        </button>
        <select value={category} onChange={event => setCategory(event.target.value)} aria-label={t('allCategories')}>
          <option value="">{t('allCategories')}</option>
          {source.categories.map(item => <option key={item} value={item}>{translateTag(item, language)}</option>)}
        </select>
        <select value={style} onChange={event => setStyle(event.target.value)} aria-label={t('allStyles')}>
          <option value="">{t('allStyles')}</option>
          {source.styles.map(item => <option key={item} value={item}>{translateTag(item, language)}</option>)}
        </select>
        <select value={scene} onChange={event => setScene(event.target.value)} aria-label={t('allScenes')}>
          <option value="">{t('allScenes')}</option>
          {source.scenes.map(item => <option key={item} value={item}>{translateTag(item, language)}</option>)}
        </select>
      </div>
      <nav className="dsh-ig-inspiration-catnav" aria-label={t('categoryNav')}>
        <button
          type="button"
          className={`dsh-ig-inspiration-catnav-chip ${category === '' && activeCategory === '' ? 'is-active' : ''}`}
          onClick={() => {
            setCategory('')
            setActiveCategory('')
            listRef.current?.scrollIntoView({ behavior: 'instant', block: 'start' })
          }}
        >
          <span>{t('allCategories')}</span>
          <em>{matchingCases.length}</em>
        </button>
        {source.categories.map(name => {
          const count = categoryCounts.get(name) ?? 0
          const isActive = category === name || (category === '' && activeCategory === name)
          return (
            <button
              key={name}
              type="button"
              disabled={count === 0}
              aria-current={isActive || undefined}
              className={`dsh-ig-inspiration-catnav-chip ${isActive ? 'is-active' : ''}`}
              onClick={() => jumpToCategory(name)}
            >
              <span>{translateTag(name, language)}</span>
              <em>{count}</em>
            </button>
          )
        })}
      </nav></motion.div>}</AnimatePresence>
      <div className="dsh-ig-inspiration-layout">
        <div>
          <div className="dsh-ig-inspiration-summary">
            <strong>{t('results', { count: String(matchingCases.length) })}</strong>
            <span>{source.version.slice(0, 8)}</span>
          </div>
          {matchingCases.length === 0 ? (
            <div className="dsh-ig-inspiration-empty">{onlyFavorites ? t('noFavorites') : t('noResults')}</div>
          ) : (
            <>
              <div ref={listRef} className="dsh-ig-inspiration-list">
                {visibleGroups.map(group => (
                  <section key={group.name} className="dsh-ig-inspiration-group">
                    <h3
                      id={`dsh-ig-cat-${encodeURIComponent(group.name)}`}
                      data-category={group.name}
                      className="dsh-ig-inspiration-group-head"
                    >
                      <span>{translateTag(group.name, language)}</span>
                      <em>{categoryCounts.get(group.name) ?? group.items.length}</em>
                    </h3>
                    <div className="dsh-ig-inspiration-grid">
                      {group.items.map((item,order) => (
                        <InspirationCard
                          key={source.id+":"+item.id} order={order} rearrange={[intent?.key,category,style,scene,search,onlyFavorites,filters,home.draft.mode,home.draft.files.length,!!home.draft.style].join("|")}
                          item={item}
                          sourceId={source.id}
                          sourceRevision={source.imageRevision ?? source.version}
                          selected={selected?.id === item.id}
                          isFavorited={favorites.has(item.id)}
                          language={language}
                          featuredLabel={t('featured')}
                          retryLabel={t('retry')}
                          onRemix={()=>void remix(item)}
                          onSelect={() => { setSelected(item); setCopied(false) }}
                          onToggleFavorite={() => toggleFavorite(item.id)}
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
              {visibleCases.length < matchingCases.length ? (
                <div ref={sentinelRef} style={{ height: 32, margin: '16px 0' }} />
              ) : (
                <div className="dsh-ig-inspiration-end-hint">{t('allLoaded', { count: String(matchingCases.length) })}</div>
              )}
            </>
          )}
        </div>
        <AnimatePresence>{selected&&<Overlay key="detail" close={()=>setSelected(null)}>
        <aside className="dsh-ig-inspiration-inspector" role="dialog" aria-label="灵感详情" onClick={e=>e.stopPropagation()}>
        <button className="ig-home-x" aria-label="关闭详情" onClick={()=>setSelected(null)}><X size={17}/></button>
              <div
                className="dsh-ig-inspiration-inspector-image"
                role="button" tabIndex={0} aria-label={t('zoomHint')}
                onKeyDown={event => {
                  if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
                    event.preventDefault()
                    event.currentTarget.click()
                  }
                }}
                onClick={() => setLightboxCase({ sourceId: source.id, caseId: selected.id, revision: source.imageRevision ?? source.version, title: selected.title, alt: selected.imageAlt })}
                title={t('zoomHint')}
              >
                <InspirationImage sourceId={source.id} caseId={selected.id} revision={source.imageRevision ?? source.version} alt={selected.imageAlt} retryLabel={t('retry')} />
                <span className="dsh-ig-inspiration-inspector-zoom-hint">
                  <Maximize2 size={11} />
                  {t('zoomHint')}
                </span>
              </div>
              <div className="dsh-ig-inspiration-inspector-body">
                <div className="dsh-ig-inspiration-inspector-head">
                  <h2>{selected.title}</h2>
                  <button
                    type="button"
                    className={`dsh-ig-inspiration-inspector-fav ${favorites.has(selected.id) ? 'is-favorited' : ''}`}
                    onClick={() => toggleFavorite(selected.id)}
                    title={favorites.has(selected.id) ? t('favorited') : t('favorite')}
                  >
                    <Star size={15} className={favorites.has(selected.id) ? 'fill-star' : ''} />
                  </button>
                </div>
                {selected.sourceLabel && <p className="dsh-ig-inspiration-origin">{selected.sourceLabel}</p>}
                <div className="dsh-ig-inspiration-tags">
                  <span>{translateTag(selected.category, language)}</span>
                  {selected.styles.slice(0, 3).map(item => <span key={item}>{translateTag(item, language)}</span>)}
                </div>
                <button className="ig-home-remix" disabled={referenceBusy} onClick={()=>void remix(selected)}><Sparkles size={15}/>{referenceBusy?'准备中…':'做同款'}</button>
                <div className="dsh-ig-inspiration-prompt-label"><span>{t('prompt')}</span><span>{selected.prompt.length}</span></div>
                <p className="dsh-ig-inspiration-prompt">{selected.prompt}</p>
                <div className="dsh-ig-inspiration-actions">
                  <button type="button" onClick={() => void copyPrompt()}>{copied ? <Check size={14} /> : <Clipboard size={14} />}{copied ? t('copied') : t('copy')}</button>
                  {selected.sourceUrl ?? selected.githubUrl ? <a className="dsh-ig-inspiration-source-link" href={selected.sourceUrl ?? selected.githubUrl} target="_blank" rel="noreferrer"><ExternalLink size={14} />{t('source')}</a> : <span /> }
                  <button type="button" className="dsh-ig-inspiration-use is-secondary" onClick={() => onUsePrompt(selected.prompt)}><Sparkles size={14} />使用提示词 · 图片工作台</button>
                  {onUseReference !== undefined ? (
                    <button type="button" className="dsh-ig-inspiration-use is-secondary" disabled={referenceBusy} onClick={() => { void useSelectedReference() }}>
                      <ImagePlus size={14} />{referenceBusy ? t('referenceLoading') : t('useReference')}
                    </button>
                  ) : null}
                  {onSendToCanvas !== undefined ? (
                    <button type="button" className="dsh-ig-inspiration-use is-secondary" disabled={referenceBusy} onClick={() => { void sendSelectedToCanvas() }}>
                      <Frame size={14} />{referenceBusy ? t('sendToCanvasLoading') : t('sendToCanvas')}
                    </button>
                  ) : null}
                </div>
              </div>
        </aside></Overlay>}</AnimatePresence>
      </div>
      </>}
    </>}

    {/* 大图弹窗全屏查看 (Lightbox Modal) */}
    {lightboxCase !== null && (
      <StudioViewer lang={language} title={lightboxCase.title} prompt={selected?.prompt ?? ''}
        close={() => setLightboxCase(null)} actions={selected && (
          <button type="button" className="dsh-ig-lightbox-btn" disabled={referenceBusy}
            onClick={() => { setLightboxCase(null); void remix(selected) }}>
            <Sparkles size={15}/>{language === 'zh' ? '做同款' : 'Use this style'}
          </button>
        )}>
          <div className="dsh-ig-lightbox-img-wrap ig-viewer-art" onClick={e=>e.stopPropagation()}>
            <InspirationImage sourceId={lightboxCase.sourceId} caseId={lightboxCase.caseId} revision={lightboxCase.revision} alt={lightboxCase.alt} retryLabel={t('retry')} />
          </div>
      </StudioViewer>
    )}

    {/* 清理缓存二次确认弹窗 */}
    {confirmClearOpen && (
      <div className="dsh-ig-inspiration-modal-backdrop" onClick={() => setConfirmClearOpen(false)}>
        <div className="dsh-ig-inspiration-modal" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true">
          <h3>{t('clearModalTitle')}</h3>
          <p>{t('clearModalDesc')}</p>
          <div className="dsh-ig-inspiration-modal-actions">
            <button
              type="button"
              className="dsh-ig-inspiration-modal-btn"
              onClick={() => setConfirmClearOpen(false)}
              disabled={clearingCache}
            >
              {t('cancel')}
            </button>
            <button
              type="button"
              className="dsh-ig-inspiration-modal-btn is-danger"
              onClick={() => void clearCache()}
              disabled={clearingCache}
            >
              {clearingCache ? <LoaderCircle className="dsh-ig-spin" size={13} /> : null}
              {t('confirmClear')}
            </button>
          </div>
        </div>
      </div>
    )}

    </div></div>
    {/* 全局浮动轻量 Toast 提示（2.4 秒自动消失） */}
    {toast !== null && (
      <div className={`dsh-ig-inspiration-toast ${toast.isError ? 'is-error' : 'is-success'}`} role="status">
        {toast.isError ? <X size={14} /> : <Check size={14} />}
        <span>{toast.text}</span>
      </div>
    )}
  </section></MotionHome>
}

const BaoyuComposerPanel: FC<{
  language: Language
  selection: BaoyuSelection
  onChange(next: BaoyuSelection): void
  onUsePrompt(prompt: string): void
  onSendToCanvas?: ((item: { id: string; title: string; prompt: string; asStyleCard?: boolean | undefined }) => void) | undefined
}> = ({ language, selection, onChange, onUsePrompt, onSendToCanvas }) => {
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)
  const tr = (key: CopyKey, params?: Record<string, string>): string => {
    const copy = language === 'zh' ? COPY.zh : COPY.en
    let text: string = copy[key] ?? COPY.en[key]
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        text = text.replace(`{${k}}`, v)
      }
    }
    return text
  }
  const label = (id: string): string => (language === 'zh' ? BAOYU_LABELS_ZH[id] ?? id : id)
  const needsTitle = selection.text !== 'none'
  const titleReady = !needsTitle || selection.title.trim() !== ''
  let prompt = ''
  if (titleReady) {
    try {
      prompt = composeBaoyuPrompt(selection)
    } catch {
      prompt = ''
    }
  }
  const combos = BAOYU_TYPES.length * BAOYU_PALETTES.length * BAOYU_RENDERINGS.length * BAOYU_TEXT_LEVELS.length * BAOYU_MOODS.length

  const dimension = (name: string, key: 'type' | 'palette' | 'rendering' | 'text' | 'mood', options: { id: string }[]) => (
    <div className="dsh-ig-baoyu-dim" key={name}>
      <div className="dsh-ig-baoyu-dim-head">{name}</div>
      <div className="dsh-ig-baoyu-chips">
        {options.map(option => {
          const palette = key === 'palette' ? BAOYU_PALETTES.find(item => item.id === option.id) : undefined
          return (
            <button
              key={option.id}
              type="button"
              className={`dsh-ig-baoyu-chip ${selection[key] === option.id ? 'is-active' : ''}`}
              onClick={() => {
                onChange({ ...selection, [key]: option.id })
                setCopied(false)
              }}
              title={language === 'zh' ? (palette?.tagline ?? option.id) : option.id}
            >
              <span>{label(option.id)}</span>
              {palette !== undefined ? (
                <span className="dsh-ig-baoyu-swatch">
                  {[palette.colors[0], palette.colors.find(color => color.role === 'Background'), palette.colors.find(color => color.role === 'Accent 1')].map((color, index) =>
                    color === undefined ? null : <i key={index} style={{ background: color.hex }} />,
                  )}
                </span>
              ) : null}
            </button>
          )
        })}
      </div>
    </div>
  )

  const copyPrompt = async (): Promise<void> => {
    if (prompt === '') return
    try {
      await navigator.clipboard.writeText(prompt)
      setCopied(true)
      setCopyFailed(false)
    } catch {
      setCopyFailed(true)
    }
  }

  return (
    <div className="dsh-ig-baoyu-panel">
      <div className="dsh-ig-baoyu-intro">
        <strong className="dsh-ig-baoyu-combos">{tr('composeCombos', { count: String(combos) })}</strong>
        <span className="dsh-ig-baoyu-hint">{tr('composeHint')}</span>
      </div>
      {dimension(tr('composeType'), 'type', BAOYU_TYPES)}
      {dimension(tr('composePalette'), 'palette', BAOYU_PALETTES)}
      {dimension(tr('composeRendering'), 'rendering', BAOYU_RENDERINGS)}
      {dimension(tr('composeText'), 'text', BAOYU_TEXT_LEVELS)}
      {dimension(tr('composeMood'), 'mood', BAOYU_MOODS)}
      <div className="dsh-ig-baoyu-dim">
        <div className="dsh-ig-baoyu-dim-head">{tr('composeTitleLabel')}</div>
        <input
          className="dsh-ig-baoyu-title-input"
          value={selection.title}
          placeholder={tr('composeTitlePlaceholder')}
          disabled={selection.text === 'none'}
          onChange={event => {
            onChange({ ...selection, title: event.target.value })
            setCopied(false)
          }}
        />
        {needsTitle && !titleReady ? <div className="dsh-ig-baoyu-required">{tr('composeTitleRequired')}</div> : null}
      </div>
      <div className="dsh-ig-baoyu-actions">
        <button type="button" className="dsh-ig-baoyu-btn" onClick={() => onChange(randomBaoyuSelection(selection))}>
          <Shuffle size={13} />
          <span>{tr('composeRandomize')}</span>
        </button>
        <button type="button" className="dsh-ig-baoyu-btn" disabled={prompt === ''} onClick={() => { void copyPrompt() }}>
          {copied ? <Check size={13} /> : <Clipboard size={13} />}
          <span>{copied ? tr('copied') : tr('copy')}</span>
        </button>
        <button type="button" className="dsh-ig-baoyu-btn is-primary" disabled={prompt === ''} onClick={() => onUsePrompt(prompt)}>
          <Sparkles size={13} />
          <span>{tr('composeUse')}</span>
        </button>
        {onSendToCanvas !== undefined ? (
          <button
            type="button"
            className="dsh-ig-baoyu-btn"
            disabled={prompt === ''}
            onClick={() => onSendToCanvas({
              id: `baoyu-${Date.now()}`,
              title: language === 'zh' ? '宝玉维度组合' : 'Baoyu prompt',
              prompt,
              asStyleCard: false,
            })}
          >
            <Frame size={13} />
            <span>{tr('composeSendToCanvas')}</span>
          </button>
        ) : null}
        {copyFailed ? <span className="dsh-ig-baoyu-required">{tr('copyFailed')}</span> : null}
      </div>
      {prompt !== '' ? (
        <div className="dsh-ig-baoyu-preview-block">
          <div className="dsh-ig-baoyu-preview-head">{tr('composePreview')}</div>
          <pre className="dsh-ig-baoyu-preview">{prompt}</pre>
        </div>
      ) : null}
    </div>
  )
}

const InspirationCard: FC<{
  order:number
  rearrange:string
  item: InspirationCase
  sourceId: string
  sourceRevision: string
  selected: boolean
  isFavorited: boolean
  language: Language
  featuredLabel: string
  retryLabel?: string | undefined
  onRemix(): void
  onSelect(): void
  onToggleFavorite(): void
}> = ({ item, sourceId, sourceRevision, selected, isFavorited, language, featuredLabel, retryLabel, order, rearrange, onRemix, onSelect, onToggleFavorite }) => (
    <motion.div layout={order<24?"position":false} layoutDependency={rearrange} initial={order<20?{opacity:0,y:13}:false} animate={{opacity:1,y:0}} transition={{opacity:{duration:.26,delay:Math.min(order,10)*.018},y:{duration:.38,delay:Math.min(order,10)*.018,ease:[.22,.8,.21,1]},layout:{duration:.38,ease:[.24,.79,.23,1]}}} whileTap={{scale:.985}} role="button" tabIndex={0} onKeyDown={e=>{if(e.target===e.currentTarget&&(e.key==="Enter"||e.key===" ")){e.preventDefault();onSelect()}}} className={`dsh-ig-inspiration-card ${selected ? 'is-selected' : ''}`} onClick={onSelect}>
    <div className="dsh-ig-inspiration-visual">
      <button type="button" className="ig-idea-quick" onClick={e=>{e.stopPropagation();onRemix()}}>做同款 <ArrowUpRight size={14}/></button>
      {item.featured && <span className="dsh-ig-inspiration-featured"><Sparkles size={10} />{featuredLabel}</span>}
      <button
        type="button"
        className={`dsh-ig-inspiration-card-star ${isFavorited ? 'is-favorited' : ''}`}
        onClick={e => {
          e.stopPropagation()
          onToggleFavorite()
        }}
        aria-label="收藏"
      >
        <Star size={13} className={isFavorited ? 'fill-star' : ''} />
      </button>
      <InspirationImage sourceId={sourceId} caseId={item.id} revision={sourceRevision} alt={item.imageAlt} retryLabel={retryLabel} />
    </div>
    <div className="dsh-ig-inspiration-card-copy">
      <strong>{item.title}</strong>
      <span>{translateTag(item.category, language)}</span>
    </div>
  </motion.div>
)

const InspirationImage: FC<{ sourceId: string; caseId: string; revision: string; alt: string; retryLabel?: string | undefined }> = ({ sourceId, caseId, revision, alt, retryLabel = 'Retry' }) => {
  const [node, setNode] = useState<HTMLDivElement | null>(null)
  const [visible, setVisible] = useState(false)
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const urlRef = useRef<string | null>(null)

  useEffect(() => {
    if (node === null) return
    const observer = new IntersectionObserver(entries => setVisible(entries.some(entry => entry.isIntersecting)), { rootMargin: '320px' })
    observer.observe(node)
    return () => observer.disconnect()
  }, [node])

  useEffect(() => {
    if (!visible) return
    let active = true
    setFailed(false)
    if (urlRef.current !== null) {
      URL.revokeObjectURL(urlRef.current)
      urlRef.current = null
    }
    setUrl(null)
    void fetchInspirationImage(sourceId, caseId, revision).then(blob => {
      if (!active) return
      const next = URL.createObjectURL(blob)
      if (urlRef.current !== null) {
        URL.revokeObjectURL(urlRef.current)
      }
      urlRef.current = next
      setUrl(next)
    }).catch(() => { if (active) setFailed(true) })
    return () => {
      active = false
    }
  }, [visible, sourceId, caseId, revision])

  useEffect(() => {
    return () => {
      if (urlRef.current !== null) {
        URL.revokeObjectURL(urlRef.current)
        urlRef.current = null
      }
    }
  }, [])

  return (
    <div ref={setNode} style={{ width: '100%', height: '100%' }}>
      {url !== null && !failed ? (
        <img
          src={url}
          alt={alt}
          loading="lazy"
          onError={() => {
            setFailed(true)
            void evictInspirationImage(sourceId, caseId)
          }}
        />
      ) : (
        <div className={`dsh-ig-inspiration-image-placeholder ${failed ? 'is-error' : ''}`}>
          {failed ? (
            <button
              type="button"
              className="dsh-ig-inspiration-retry-btn"
              onClick={e => {
                e.stopPropagation()
                setFailed(false)
                if (urlRef.current !== null) {
                  URL.revokeObjectURL(urlRef.current)
                  urlRef.current = null
                }
                setUrl(null)
                void evictInspirationImage(sourceId, caseId, revision)
                  .then(() => fetchInspirationImage(sourceId, caseId, revision))
                  .then(blob => {
                    const next = URL.createObjectURL(blob)
                    if (urlRef.current !== null) {
                      URL.revokeObjectURL(urlRef.current)
                    }
                    urlRef.current = next
                    setUrl(next)
                  })
                  .catch(() => setFailed(true))
              }}
            >
              {retryLabel}
            </button>
          ) : (
            <LoaderCircle className="dsh-ig-spin" size={18} />
          )}
        </div>
      )}
    </div>
  )
}

async function copyText(value: string): Promise<void> {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(value)
  const textarea = document.createElement('textarea')
  textarea.value = value
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  const copied = document.execCommand('copy')
  textarea.remove()
  if (!copied) throw new Error('copy-failed')
}

export function resolveActiveCatalog(bundled?: InspirationCatalog, cached?: InspirationCatalog): InspirationCatalog | undefined {
  if (!bundled) return cached
  if (!cached) return bundled

  const bundledSource = bundled.sources[0]
  const cachedSource = cached.sources[0]
  if (!bundledSource) return cached
  if (!cachedSource) return bundled

  // 1. 版本一致时优先 bundled（包内静态对象）
  if (bundledSource.version === cachedSource.version) {
    return bundled
  }

  // 2. 有更新时间戳时，取较新的那个（例如发新版插件时 bundled 较新；用户手动刷新成功时 cached 较新）
  const bundledTime = bundledSource.updatedAt ? Date.parse(bundledSource.updatedAt) : NaN
  const cachedTime = cachedSource.updatedAt ? Date.parse(cachedSource.updatedAt) : NaN
  if (Number.isFinite(bundledTime) && Number.isFinite(cachedTime)) {
    return cachedTime > bundledTime ? cached : bundled
  }

  // 3. 缺少有效时间戳时：若缓存的案例数更多，说明是用户手动拉取的新快照，保留缓存；否则优先随插件发版的 bundled
  return cachedSource.cases.length > bundledSource.cases.length ? cached : bundled
}
