import { useEffect, useMemo, useRef, useState, type FC } from 'react'
import { galleryStorageKey, saveFavoriteList } from './gallery-host.js'
import { Check, ImageIcon, LoaderCircle, Search, Sparkles, Star, Trash2, X } from 'lucide-react'
import {
  CHARACTER_REFERENCE_SOURCE_VERSION,
  buildCharacterReferencePrompt,
  type CharacterReferenceImageVariant,
  type CharacterRecipeSelection,
  type PublicCharacterReferenceCatalog,
  type PublicCharacterReferenceItem,
  type CharacterReferenceKind,
} from '../character-reference-contract.js'
import { fetchCharacterReferenceImage } from './character-reference-cache.js'
import { fetchCharacterReferenceCatalog } from './character-reference-catalog.js'
import { uiLanguage, type UiLanguage } from './locale-language.js'
import type { LocaleService } from './gallery-view.js'

type Language = UiLanguage

const COPY = {
  zh: {
    title: '角色制作', subtitle: '挑选人像、服装和姿势，组合成角色配方，再带入工作台或当前会话。', portrait: '人像', costume: '服装', pose: '姿势', search: '搜索名称、分类、标签…', allCategories: '全部分类', results: '找到 {count} 个素材', loading: '读取参考图中…', failed: '参考图暂时无法读取', retry: '重试', select: '加入配方', selected: '已加入', replace: '替换当前素材', recipe: '角色配方', emptySlot: '请选择素材', clear: '清空配方', use: '带入工作台', useSession: '带入会话', using: '准备参考图中…', usingSession: '切换到会话中…', noResults: '没有匹配的素材', noFavorites: '暂无收藏的角色素材', onlyFavorites: '仅看收藏', favorite: '收藏', favorited: '已收藏', standard: '素体白模', depth: 'Depth 深度图', variant: '姿势图类型', openSource: '打开完整角色参考库', referenceCount: '已选择 {count}/3', prompt: '可编辑 Prompt', partialHint: '可以先带入已选素材，缺少的部分稍后在工作台补充。', source: '数据版本 {version}', sensitive: '角色库敏感素材默认隐藏', includeSensitive: '显示角色库敏感素材', close: '取消选择', labels: { portrait: '人物身份与发型', costume: '服装款式与材质', pose: '动作、视角与构图' },
  },
  en: {
    title: 'Character maker', subtitle: 'Pick a portrait, costume, and pose, then bring the recipe into Studio or the current chat.', portrait: 'Portrait', costume: 'Costume', pose: 'Pose', search: 'Search names, categories, tags…', allCategories: 'All categories', results: '{count} assets', loading: 'Loading reference…', failed: 'Reference image unavailable', retry: 'Retry', select: 'Add to recipe', selected: 'Added', replace: 'Replace current asset', recipe: 'Character recipe', emptySlot: 'Choose an asset', clear: 'Clear recipe', use: 'Open in Studio', useSession: 'Bring to chat', using: 'Preparing references…', usingSession: 'Opening chat…', noResults: 'No matching assets', noFavorites: 'No favorited character assets', onlyFavorites: 'Favorites only', favorite: 'Favorite', favorited: 'Favorited', standard: 'White mannequin', depth: 'Depth map', variant: 'Pose image type', openSource: 'Open full reference library', referenceCount: '{count}/3 selected', prompt: 'Editable prompt', partialHint: 'You can bring the selected assets first and finish the recipe in Studio.', source: 'Data {version}', sensitive: 'Sensitive character-library assets are hidden by default', includeSensitive: 'Show character-library sensitive assets', close: 'Clear selection', labels: { portrait: 'Identity and hair', costume: 'Outfit and materials', pose: 'Pose, camera and composition' },
  },
} as const

type CopyKey = Exclude<keyof typeof COPY.zh, 'labels'>

const KIND_ORDER: CharacterReferenceKind[] = ['portrait', 'costume', 'pose']
const CHARACTER_FAVORITES_STORAGE_KEY = 'dsh-ig-character-favorites'

function characterFavoriteKey(item: Pick<PublicCharacterReferenceItem, 'kind' | 'id'>): string {
  return `${item.kind}:${item.id}`
}

function loadCharacterFavorites(): Set<string> {
  if (typeof localStorage === 'undefined') return new Set()
  try {
    const raw = localStorage.getItem(galleryStorageKey(CHARACTER_FAVORITES_STORAGE_KEY))
    const parsed = raw === null ? undefined : JSON.parse(raw)
    return Array.isArray(parsed) ? new Set(parsed.filter(value => typeof value === 'string')) : new Set()
  } catch {
    return new Set()
  }
}

function saveCharacterFavorites(favorites: Set<string>): void {
  if (typeof localStorage === 'undefined') return
  try {
    saveFavoriteList(CHARACTER_FAVORITES_STORAGE_KEY, favorites)
  } catch { /* best effort */ }
}

function imageVariant(kind: CharacterReferenceKind, selection: CharacterRecipeSelection, original: boolean): CharacterReferenceImageVariant {
  if (kind === 'pose' && selection.poseVariant === 'depth') return original ? 'depth-original' : 'depth-thumbnail'
  return original ? 'original' : 'thumbnail'
}

const CharacterReferenceImage: FC<{
  item: PublicCharacterReferenceItem
  selection: CharacterRecipeSelection
  original?: boolean
  alt?: string
  className?: string
}> = ({ item, selection, original = false, alt, className }) => {
  const [src, setSrc] = useState('')
  const [failed, setFailed] = useState(false)
  const variant = imageVariant(item.kind, selection, original)
  useEffect(() => {
    let active = true
    setSrc('')
    setFailed(false)
    void fetchCharacterReferenceImage(item.kind, item.id, variant, CHARACTER_REFERENCE_SOURCE_VERSION).then(blob => {
      if (!active) return
      const url = URL.createObjectURL(blob)
      setSrc(url)
    }).catch(() => {
      if (active) setFailed(true)
    })
    return () => {
      active = false
      setSrc(current => {
        if (current) URL.revokeObjectURL(current)
        return ''
      })
    }
  }, [item.kind, item.id, variant])
  if (failed) return <div className={`dsh-ig-character-image-placeholder is-error ${className ?? ''}`}><ImageIcon size={17} /><span>暂时无法读取</span></div>
  if (!src) return <div className={`dsh-ig-character-image-placeholder ${className ?? ''}`}><LoaderCircle className="dsh-ig-spin" size={17} /></div>
  return <img className={className} src={src} alt={alt ?? item.title} />
}

export interface CharacterReferenceViewProps {
  locale?: LocaleService | undefined
  selection: CharacterRecipeSelection
  onSelectionChange(selection: CharacterRecipeSelection): void
  onUseRecipe(selection: CharacterRecipeSelection, prompt: string): Promise<void>
  onUseSession?: ((selection: CharacterRecipeSelection, prompt: string) => Promise<void>) | undefined
}

export const CharacterReferenceView: FC<CharacterReferenceViewProps> = ({ locale, selection, onSelectionChange, onUseRecipe, onUseSession }) => {
  const [language, setLanguage] = useState<Language>(() => uiLanguage(locale?.getSnapshot?.().active))
  const [kind, setKind] = useState<CharacterReferenceKind>('portrait')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [includeSensitive, setIncludeSensitive] = useState(false)
  const [visibleLimit, setVisibleLimit] = useState(60)
  const [selected, setSelected] = useState<PublicCharacterReferenceItem | null>(null)
  const [workbenchBusy, setWorkbenchBusy] = useState(false)
  const [sessionBusy, setSessionBusy] = useState(false)
  const [error, setError] = useState('')
  const [favorites, setFavorites] = useState<Set<string>>(() => loadCharacterFavorites())
  const [onlyFavorites, setOnlyFavorites] = useState(false)
  const [promptDraft, setPromptDraft] = useState(() => buildCharacterReferencePrompt(selection))
  const [catalog, setCatalog] = useState<PublicCharacterReferenceCatalog>()
  const [catalogError, setCatalogError] = useState('')
  const sentinelRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!locale?.subscribe) return
    return locale.subscribe(() => setLanguage(uiLanguage(locale.getSnapshot?.().active)))
  }, [locale])

  useEffect(() => {
    let mounted = true
    void fetchCharacterReferenceCatalog().then(data => {
      if (!mounted) return
      setCatalog(data)
      setCatalogError('')
    }).catch(reason => {
      if (!mounted) return
      setCatalogError(reason instanceof Error ? reason.message : '角色参考库目录加载失败')
    })
    return () => { mounted = false }
  }, [])

  const t = (key: CopyKey, values?: Record<string, string>): string => {
    const copy = language === 'zh' ? COPY.zh : COPY.en
    let value: string = copy[key] ?? COPY.en[key]
    for (const [name, replacement] of Object.entries(values ?? {})) value = value.replace(`{${name}}`, replacement)
    return value
  }

  const kindItems = useMemo(() => catalog?.items.filter(item => item.kind === kind) ?? [], [catalog, kind])
  const categories = useMemo(() => Array.from(new Set(kindItems.map(item => item.category).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'zh-CN')), [kindItems])
  const matchingItems = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return kindItems.filter(item => {
      if (!includeSensitive && item.sensitive === true) return false
      if (category && item.category !== category) return false
      if (onlyFavorites && !favorites.has(characterFavoriteKey(item))) return false
      return !needle || item.searchText.toLowerCase().includes(needle)
    })
  }, [category, favorites, includeSensitive, kindItems, onlyFavorites, query])
  const visibleItems = matchingItems.slice(0, visibleLimit)
  const selectedCount = KIND_ORDER.filter(item => selection[item] !== undefined).length
  const previewPrompt = buildCharacterReferencePrompt(selection)

  useEffect(() => {
    setPromptDraft(previewPrompt)
  }, [previewPrompt])

  useEffect(() => {
    setVisibleLimit(60)
    setSelected(null)
  }, [kind, query, category, includeSensitive, onlyFavorites])

  useEffect(() => {
    const sentinel = sentinelRef.current
    if (sentinel === null || visibleItems.length >= matchingItems.length) return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setVisibleLimit(limit => Math.min(limit + 60, matchingItems.length))
      }
    }, { rootMargin: '360px' })
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [matchingItems.length, visibleItems.length])

  if (catalog === undefined) return <section className="dsh-ig-character" aria-label={t('title')}>
    <div className="dsh-ig-loading">{catalogError || t('loading')}</div>
  </section>

  const pick = (item: PublicCharacterReferenceItem) => {
    setSelected(item)
    onSelectionChange({ ...selection, [kind]: item })
    setError('')
  }

  const toggleFavorite = (item: PublicCharacterReferenceItem) => {
    setFavorites(previous => {
      const next = new Set(previous)
      const key = characterFavoriteKey(item)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      saveCharacterFavorites(next)
      return next
    })
  }

  const clearSlot = (slot: CharacterReferenceKind) => {
    const next = { ...selection }
    delete next[slot]
    onSelectionChange(next)
    if (selected?.kind === slot) setSelected(null)
  }

  const changeKind = (next: CharacterReferenceKind) => {
    setKind(next)
    setCategory('')
    setQuery('')
    setSelected(selection[next] ?? null)
  }

  const useRecipe = async () => {
    if (selectedCount === 0 || workbenchBusy) return
    setWorkbenchBusy(true)
    setError('')
    try {
      await onUseRecipe(selection, promptDraft.trim())
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '参考图准备失败')
    } finally {
      setWorkbenchBusy(false)
    }
  }

  const useSession = async () => {
    if (selectedCount === 0 || onUseSession === undefined || sessionBusy) return
    setSessionBusy(true)
    setError('')
    try {
      await onUseSession(selection, promptDraft.trim())
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '会话素材准备失败')
    } finally {
      setSessionBusy(false)
    }
  }

  return <section className="dsh-ig-character" aria-label={t('title')}>
    <div className="dsh-ig-character-layout">
      <main className="dsh-ig-character-browser">
        <div className="dsh-ig-character-kinds" role="tablist">
          {KIND_ORDER.map(item => (
            <button key={item} type="button" role="tab" aria-selected={kind === item} className={kind === item ? 'is-active' : ''} onClick={() => changeKind(item)}>
              {t(item)} <span>{catalog.counts[item]}</span>
            </button>
          ))}
        </div>
        <div className="dsh-ig-character-toolbar">
          <label className="dsh-ig-character-search"><Search size={15} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder={t('search')} /></label>
          <select value={category} onChange={event => setCategory(event.target.value)} aria-label={t('allCategories')}>
            <option value="">{t('allCategories')}</option>
            {categories.map(item => <option key={item} value={item}>{item}</option>)}
          </select>
          <button type="button" className={`dsh-ig-character-fav-filter ${onlyFavorites ? 'is-active' : ''}`} onClick={() => setOnlyFavorites(value => !value)} title={t('onlyFavorites')}><Star size={14} className={onlyFavorites ? 'fill-star' : ''} />{t('onlyFavorites')}</button>
          <label className="dsh-ig-character-sensitive"><input type="checkbox" checked={includeSensitive} onChange={event => setIncludeSensitive(event.target.checked)} />{t('includeSensitive')}</label>
        </div>
        {kind === 'pose' && (
          <div className="dsh-ig-character-pose-mode" role="group" aria-label={t('variant')}>
            <span>{t('variant')}</span>
            <button type="button" className={selection.poseVariant !== 'depth' ? 'is-active' : ''} onClick={() => onSelectionChange({ ...selection, poseVariant: 'standard' })}>{t('standard')}</button>
            <button type="button" className={selection.poseVariant === 'depth' ? 'is-active' : ''} onClick={() => onSelectionChange({ ...selection, poseVariant: 'depth' })}>{t('depth')}</button>
          </div>
        )}
        <div className="dsh-ig-character-summary"><strong>{t('results', { count: String(matchingItems.length) })}</strong><span>{t('sensitive')}</span></div>
        {visibleItems.length === 0 ? <div className="dsh-ig-inspiration-empty">{onlyFavorites ? t('noFavorites') : t('noResults')}</div> : <>
          <div className="dsh-ig-character-grid">
            {visibleItems.map(item => {
              const isSelected = selection[kind]?.id === item.id
              const isFavorited = favorites.has(characterFavoriteKey(item))
              return <button key={item.id} type="button" className={`dsh-ig-character-card ${isSelected ? 'is-selected' : ''}`} onClick={() => pick(item)}>
                <div className="dsh-ig-character-card-image"><CharacterReferenceImage item={item} selection={selection} /></div>
                <div className="dsh-ig-character-card-copy"><strong>{item.title}</strong><span>{item.subtitle}</span></div>
                <span
                  role="button"
                  tabIndex={0}
                  className={`dsh-ig-character-card-star ${isFavorited ? 'is-favorited' : ''}`}
                  aria-label={isFavorited ? t('favorited') : t('favorite')}
                  title={isFavorited ? t('favorited') : t('favorite')}
                  onClick={event => {
                    event.stopPropagation()
                    toggleFavorite(item)
                  }}
                  onKeyDown={event => {
                    if (event.key !== 'Enter' && event.key !== ' ') return
                    event.preventDefault()
                    event.stopPropagation()
                    toggleFavorite(item)
                  }}
                ><Star size={14} className="fill-star" /></span>
                {isSelected && <span className="dsh-ig-character-selected"><Check size={12} />{t('selected')}</span>}
              </button>
            })}
          </div>
          {visibleItems.length < matchingItems.length && <div ref={sentinelRef} className="dsh-ig-character-scroll-sentinel" aria-hidden="true" />}
        </>}
      </main>
      <aside className="dsh-ig-character-recipe">
        <div className="dsh-ig-character-recipe-head"><div><span className="dsh-ig-character-recipe-kicker">Recipe</span><h3>{t('recipe')}</h3></div><span>{t('referenceCount', { count: String(selectedCount) })}</span></div>
        <div className="dsh-ig-character-slots">
          {KIND_ORDER.map(slot => {
            const item = selection[slot]
            return <div key={slot} className={`dsh-ig-character-slot ${item ? 'has-item' : ''}`}>
              <div className="dsh-ig-character-slot-label"><strong>{t(slot)}</strong><span>{(language === 'zh' ? COPY.zh : COPY.en).labels[slot]}</span></div>
              {item ? <>
                <div className="dsh-ig-character-slot-media"><CharacterReferenceImage item={item} selection={selection} /></div>
                <div className="dsh-ig-character-slot-foot"><span title={item.title}>{item.title}</span><button type="button" aria-label={t('close')} onClick={() => clearSlot(slot)}><X size={13} /></button></div>
              </> : <div className="dsh-ig-character-slot-empty"><ImageIcon size={17} /><span>{t('emptySlot')}</span></div>}
            </div>
          })}
        </div>
        <div className="dsh-ig-character-prompt"><div><span>{t('prompt')}</span><span>{promptDraft.length}</span></div><textarea className="dsh-ig-character-prompt-input" value={promptDraft} onChange={event => setPromptDraft(event.target.value)} aria-label={t('prompt')} /></div>
        {error && <p className="dsh-ig-character-error">{error}</p>}
        <div className="dsh-ig-character-recipe-actions"><button type="button" onClick={() => onSelectionChange({})} disabled={selectedCount === 0 || workbenchBusy || sessionBusy}><Trash2 size={14} />{t('clear')}</button><button type="button" className="is-primary" onClick={() => void useRecipe()} disabled={selectedCount === 0 || workbenchBusy}><Sparkles size={14} />{workbenchBusy ? t('using') : t('use')}</button><button type="button" onClick={() => void useSession()} disabled={selectedCount === 0 || onUseSession === undefined || sessionBusy} title={onUseSession === undefined ? '当前会话不可用' : undefined}><Sparkles size={14} />{sessionBusy ? t('usingSession') : t('useSession')}</button></div>
        <p className="dsh-ig-character-partial-hint">{t('partialHint')}</p>
        <p className="dsh-ig-character-source">{t('source', { version: CHARACTER_REFERENCE_SOURCE_VERSION.slice(0, 8) })}</p>
      </aside>
    </div>
  </section>
}
