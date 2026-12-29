import { FALLBACK_IMAGE_TOOL } from '../shared.js'
import { imageResultsFromMeta } from './image-result-node.js'
import type { LocaleService } from './gallery-view.js'
import { uiLanguage, type UiLanguage } from './locale-language.js'

export type SessionPanelActivityStatus = 'running' | 'attention' | 'waiting' | 'done' | 'failed' | 'canceled' | 'inactive'
export interface SessionPanelActivityItem {
  id: string
  status: SessionPanelActivityStatus
  text: string
  time?: number | string | null
  details?: { title?: string | null; statusText?: string; description?: readonly string[] }
}
export interface ObservableSnapshot<T> {
  getSnapshot(): T
  subscribe(listener: () => void): () => void
}
export interface SessionPanelActivity {
  id: string
  title(): string
  order?: number
  observe(sessionId: string): ObservableSnapshot<readonly SessionPanelActivityItem[]>
}
export interface SessionPanelActivities {
  register(activity: SessionPanelActivity): () => void
}

interface EventEnvelope {
  readonly type: string
  readonly seq: number
  readonly time?: number | string | null
  readonly data: Record<string, unknown>
}
interface EventEntry {
  readonly type: string
  readonly event: EventEnvelope
}
interface EventSource {
  getSnapshot(): { readonly entries: readonly EventEntry[] }
  subscribe(listener: () => void): () => void
}
/** Small runtime face of the client sessions service; 0.2 hosts lack the panel consumer, not this reader. */
export interface ActivitySessions {
  list: { subscribe(listener: () => void): () => void }
  binding(id: string): { eventSource: EventSource } | undefined
}

export type ImageActivityTextKey = 'generate_image' | 'generate_images' | 'edit_image' | 'decompose_image_layers' | 'title'
export type ImageActivityText = (key: ImageActivityTextKey) => string

const TEXT: Record<UiLanguage, Record<ImageActivityTextKey, string>> = {
  zh: { generate_image: '生成图片', generate_images: '批量生成', edit_image: '编辑图片', decompose_image_layers: '拆分图层', title: '图像生成' },
  en: { generate_image: 'Generate image', generate_images: 'Generate images', edit_image: 'Edit image', decompose_image_layers: 'Split layers', title: 'Image generation' },
  fr: { generate_image: 'Générer une image', generate_images: 'Générer des images', edit_image: 'Modifier l’image', decompose_image_layers: 'Séparer les calques', title: 'Génération d’images' },
  ru: { generate_image: 'Создать изображение', generate_images: 'Создать несколько изображений', edit_image: 'Редактировать изображение', decompose_image_layers: 'Разделить на слои', title: 'Генерация изображений' },
}

export function imageActivityText(lang: UiLanguage): ImageActivityText {
  return key => TEXT[lang][key]
}

function localeLang(locale: LocaleService | undefined): UiLanguage {
  return uiLanguage(locale?.getSnapshot?.().active)
}

const IMAGE_TOOLS: ReadonlySet<string> = new Set(['generate_image', 'generate_images', 'edit_image', 'decompose_image_layers'])
const EMPTY_ENTRIES: readonly EventEntry[] = []
const MAX_ITEMS = 20

function compact(text: string): string {
  const collapsed = text.replace(/\s+/g, ' ').trim()
  return collapsed.length <= 80 ? collapsed : `${collapsed.slice(0, 79)}…`
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

function timed(item: SessionPanelActivityItem, event: EventEnvelope): SessionPanelActivityItem {
  return event.time === undefined ? item : { ...item, time: event.time }
}

function promptText(name: string, rawArguments: unknown, t: ImageActivityText): string {
  if (name === 'decompose_image_layers') return t('decompose_image_layers')
  try {
    if (typeof rawArguments !== 'string') return t(name as ImageActivityTextKey)
    const args: unknown = JSON.parse(rawArguments)
    const value = record(args)
    if (name === 'generate_images') {
      const prompts = Array.isArray(value?.prompts) ? value.prompts.filter((prompt): prompt is string => typeof prompt === 'string' && prompt.trim().length > 0) : []
      if (prompts.length > 0) return compact(`${prompts[0]!}${prompts.length > 1 ? ` (+${String(prompts.length - 1)})` : ''}`)
    } else {
      const prompt = value?.prompt
      if (typeof prompt === 'string' && prompt.trim().length > 0) return compact(prompt)
    }
  } catch { /* malformed model JSON uses the tool fallback below */ }
  return t(name as ImageActivityTextKey)
}

/** Project image tool calls from session-log entries into session-panel activity rows. */
export function imageGenerationItems(entries: readonly EventEntry[], t: ImageActivityText): SessionPanelActivityItem[] {
  const calls: Array<{ callId: string; name: string; turn: number; event: EventEnvelope }> = []
  const results = new Map<string, EventEnvelope>()
  const turnEnds = new Map<number, EventEnvelope>()
  for (const entry of entries) {
    if (entry.type !== 'event') continue
    const event = entry.event
    if (event.type === 'tool/call') {
      const { callId, turn } = event.data
      const name = event.data.name === FALLBACK_IMAGE_TOOL ? 'generate_image' : event.data.name
      if (typeof callId === 'string' && typeof name === 'string' && IMAGE_TOOLS.has(name) && typeof turn === 'number') {
        calls.push({ callId, name, turn, event })
      }
      continue
    }
    if (event.type === 'tool/result') {
      const message = record(event.data.message)
      const source = record(message?.source)
      const callId = source?.callId
      if (typeof callId === 'string') results.set(callId, event)
      continue
    }
    if (event.type === 'turn/end' && typeof event.data.turn === 'number') turnEnds.set(event.data.turn, event)
  }

  return calls.slice(-MAX_ITEMS).map(call => {
    const result = results.get(call.callId)
    const text = promptText(call.name, call.event.data.arguments, t)
    if (result !== undefined) {
      const message = record(result.data.message)
      const item: SessionPanelActivityItem = { id: call.callId, status: message?.isError === true ? 'failed' : 'done', text }
      if (message?.isError !== true) {
        const image = imageResultsFromMeta(result.data.meta).find(candidate => candidate.provider.length > 0 || candidate.model.length > 0)
        if (image !== undefined) item.details = { description: [`${image.provider} · ${image.model}`] }
      }
      return timed(item, result)
    }
    const end = turnEnds.get(call.turn)
    if (end !== undefined && end.seq > call.event.seq) return timed({ id: call.callId, status: 'canceled', text }, end)
    return timed({ id: call.callId, status: 'running', text }, call.event)
  })
}

/** Create the optional DSH 0.3 session-panel activity for chat image generation. */
export function createImageGenerationActivity(options: { sessions: ActivitySessions; locale?: LocaleService | undefined }): SessionPanelActivity {
  const { sessions, locale } = options
  return {
    id: 'dsh-image-gen',
    order: 350,
    title: () => imageActivityText(localeLang(locale))('title'),
    observe(sessionId) {
      let cachedEntries: readonly EventEntry[] | undefined
      let cachedLang: UiLanguage | undefined
      let cachedItems: readonly SessionPanelActivityItem[] = []
      const currentEntries = (): readonly EventEntry[] => sessions.binding(sessionId)?.eventSource.getSnapshot().entries ?? EMPTY_ENTRIES
      return {
        getSnapshot() {
          const entries = currentEntries()
          const lang = localeLang(locale)
          if (cachedEntries !== entries || cachedLang !== lang) {
            cachedEntries = entries
            cachedLang = lang
            cachedItems = imageGenerationItems(entries, imageActivityText(lang))
          }
          return cachedItems
        },
        subscribe(listener) {
          let source: EventSource | undefined
          let stopEvents: (() => void) | undefined
          const followBinding = (): void => {
            const next = sessions.binding(sessionId)?.eventSource
            if (next === source) return
            stopEvents?.()
            source = next
            stopEvents = next?.subscribe(listener)
            listener()
          }
          const stopList = sessions.list.subscribe(followBinding)
          followBinding()
          const stopLocale = typeof locale?.subscribe === 'function' ? locale.subscribe(listener) : undefined
          return () => {
            stopList()
            stopEvents?.()
            stopLocale?.()
          }
        },
      }
    },
  }
}

/** Register the activity with a probed optional host service; absent or incompatible services no-op. */
export function registerImageGenerationActivity(service: SessionPanelActivities | undefined, activity: SessionPanelActivity): () => void {
  if (typeof service?.register !== 'function') return () => {}
  return service.register(activity)
}
