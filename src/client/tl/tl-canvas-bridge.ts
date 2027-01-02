/**
 * One-shot delivery into the persistent canvas document. The first mounted
 * editor handles a batch; tldraw synchronizes the document to other editors.
 * Delivered items are removed, so deleting a shape never triggers a replay.
 */
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type { VideoAsset } from '../../shared.js'

export interface TlVideoLandingItem {
  video: VideoAsset
  /** Explicit history actions must not resume after the last canvas closes. */
  onlyWhileCanvasOpen?: boolean
  /** Select and zoom to the landed video even when its node already exists. */
  focus?: boolean
}

export interface TlInspirationLandingItem {
  id: string
  title: string
  prompt: string
  imageDataUrl?: string | undefined
  asStyleCard?: boolean | undefined
  focus?: boolean | undefined
}

export interface TlLandingItem {
  /** Gallery item id; also used to dedupe shapes via shape.meta.galleryId. */
  galleryId: string
  attachment: ImageAttachmentRef
  /** Live conversation delivery; discard unfinished delivery when all canvases close. */
  fromConversation?: boolean
  /** A host waiting for a canvas state update must also hear about deduplicated deliveries. */
  requiresStateAck?: boolean
  /** Explicit history actions must not resume after the last canvas closes. */
  onlyWhileCanvasOpen?: boolean
  /** Select and zoom to the landed image even when its shape already exists. */
  focus?: boolean
  /**
   * Generation provenance copied onto the landed shape's meta: the canvas
   * digest then tells the model how each image was made, so "regenerate this"
   * or "vary this" reuses the original prompt and model instead of guessing.
   * All optional; shapes landed from older paths simply carry none.
   */
  prompt?: string
  provider?: string
  model?: string
  /** Optional source attachment ids used to rebuild derivation lineage edges on canvas. */
  sourceAttachmentIds?: readonly string[]
}

type TlLandingConsumer = (items: readonly TlLandingItem[]) => Promise<boolean>
type TlVideoLandingConsumer = (items: readonly TlVideoLandingItem[]) => Promise<boolean>
type TlInspirationLandingConsumer = (items: readonly TlInspirationLandingItem[]) => Promise<boolean>
const pending = new Map<string, TlLandingItem>()
const pendingVideos = new Map<string, TlVideoLandingItem>()
const pendingInspirations = new Map<string, TlInspirationLandingItem>()
const consumers = new Set<TlLandingConsumer>()
const videoConsumers = new Set<TlVideoLandingConsumer>()
const inspirationConsumers = new Set<TlInspirationLandingConsumer>()
const availabilityListeners = new Set<() => void>()
let delivering = false
let deliveringVideos = false
let deliveringInspirations = false
let generation = 0

/** History actions must not silently queue into a canvas that is not open. */
export function hasTlLandingConsumer(): boolean { return consumers.size > 0 }
export function subscribeTlLandingAvailability(listener: () => void): () => void {
  availabilityListeners.add(listener)
  return () => { availabilityListeners.delete(listener) }
}
export function sendTlLandingToOpenCanvas(item: TlLandingItem): boolean {
  if (!hasTlLandingConsumer()) return false
  pushTlLandings([{ ...item, onlyWhileCanvasOpen: true }])
  return true
}

/** Deliver immediately when a canvas is mounted, or queue until the Canvas tab opens. */
export function sendTlLanding(item: TlLandingItem): 'live' | 'queued' {
  if (hasTlLandingConsumer()) {
    sendTlLandingToOpenCanvas(item)
    return 'live'
  }
  pushTlLandings([item])
  return 'queued'
}

/** Invalidates async landings that started before the user cleared the canvas. */
export function getTlLandingGeneration(): number { return generation }

export function clearTlLandings(): void {
  generation += 1
  pending.clear()
  pendingVideos.clear()
  pendingInspirations.clear()
}

/** Deliver an inspiration case or composed prompt to the infinite canvas. */
export function sendTlInspirationLanding(item: TlInspirationLandingItem): 'live' | 'queued' {
  const hasConsumer = inspirationConsumers.size > 0
  if (!pendingInspirations.has(item.id)) pendingInspirations.set(item.id, item)
  void deliverInspirations()
  return hasConsumer ? 'live' : 'queued'
}

/** Register a canvas consumer for inspiration landings. False means it unmounted before committing. */
export function registerTlInspirationLandingConsumer(consumer: TlInspirationLandingConsumer): () => void {
  inspirationConsumers.add(consumer)
  void deliverInspirations()
  let registered = true
  return () => {
    if (!registered) return
    registered = false
    inspirationConsumers.delete(consumer)
  }
}

async function deliverInspirations(): Promise<void> {
  if (deliveringInspirations) return
  deliveringInspirations = true
  try {
    while (pendingInspirations.size > 0) {
      const consumer = inspirationConsumers.values().next().value
      if (consumer === undefined) break
      const batch = [...pendingInspirations.values()]
      let completed = true
      try {
        completed = await consumer(batch)
      } catch (error) {
        console.warn('[dsh-image-gen] canvas inspiration landing failed:', error)
      }
      if (completed) {
        for (const item of batch) {
          if (pendingInspirations.get(item.id) === item) pendingInspirations.delete(item.id)
        }
      }
    }
  } finally {
    deliveringInspirations = false
  }
}

/** Deliver one video immediately when a canvas is mounted, or queue until the Canvas tab opens. */
export function sendTlVideoLanding(item: TlVideoLandingItem): 'live' | 'queued' {
  const hasConsumer = videoConsumers.size > 0
  const queuedItem = hasConsumer ? { ...item, onlyWhileCanvasOpen: true } : item
  if (!pendingVideos.has(item.video.id)) pendingVideos.set(item.video.id, queuedItem)
  void deliverVideos()
  return hasConsumer ? 'live' : 'queued'
}

/** Register a canvas consumer for gallery videos. False means it unmounted before committing. */
export function registerTlVideoLandingConsumer(consumer: TlVideoLandingConsumer): () => void {
  videoConsumers.add(consumer)
  void deliverVideos()
  let registered = true
  return () => {
    if (!registered) return
    registered = false
    videoConsumers.delete(consumer)
    if (videoConsumers.size === 0) {
      for (const [id, item] of pendingVideos) {
        if (item.onlyWhileCanvasOpen) pendingVideos.delete(id)
      }
    }
  }
}

async function deliverVideos(): Promise<void> {
  if (deliveringVideos) return
  deliveringVideos = true
  try {
    while (pendingVideos.size > 0) {
      const consumer = videoConsumers.values().next().value
      if (consumer === undefined) break
      const batch = [...pendingVideos.values()]
      let completed = true
      try {
        completed = await consumer(batch)
      } catch (error) {
        console.warn('[dsh-image-gen] canvas video landing failed:', error)
      }
      if (completed) {
        for (const item of batch) {
          if (pendingVideos.get(item.video.id) === item) pendingVideos.delete(item.video.id)
        }
      }
    }
  } finally {
    deliveringVideos = false
  }
}

/** Queue freshly generated images for the tldraw canvases. Safe to call anywhere. */
export function pushTlLandings(newItems: readonly TlLandingItem[]): void {
  for (const item of newItems) {
    if (!pending.has(item.galleryId)) pending.set(item.galleryId, item)
  }
  void deliver()
}

/** Conversation results are admitted only while a canvas is mounted. */
export function pushTlLandingsLive(items: readonly TlLandingItem[]): void {
  if (consumers.size > 0) pushTlLandings(items)
}

/** Register a ready editor. False means it unmounted before committing. */
export function registerTlLandingConsumer(consumer: TlLandingConsumer): () => void {
  const wasAvailable = hasTlLandingConsumer()
  consumers.add(consumer)
  if (!wasAvailable) for (const listener of availabilityListeners) listener()
  void deliver()
  let registered = true
  return () => {
    if (!registered) return
    registered = false
    consumers.delete(consumer)
    if (consumers.size === 0) {
      for (const [id, item] of pending) {
        if (item.fromConversation || item.onlyWhileCanvasOpen) pending.delete(id)
      }
      for (const listener of availabilityListeners) listener()
    }
  }
}

async function deliver(): Promise<void> {
  if (delivering) return
  delivering = true
  try {
    while (pending.size > 0) {
      const consumer = consumers.values().next().value
      if (consumer === undefined) break
      const batch = [...pending.values()]
      let completed = true
      try {
        completed = await consumer(batch)
      } catch (error) {
        // A failed batch must not become an infinite retry/replay loop.
        console.warn('[dsh-image-gen] canvas landing failed:', error)
      }
      if (completed) {
        for (const item of batch) {
          if (pending.get(item.galleryId) === item) pending.delete(item.galleryId)
        }
      }
    }
  } finally {
    delivering = false
  }
}
