/**
 * Workbench session that outlives the StudioView component (#99, #190).
 * Switching to another DSH view unmounts the workbench. The session keeps
 * the request running, the results on screen, and the form (prompt,
 * reference files, and generation parameters) so returning to the same seat
 * restores them. The main gallery tab and the right sidebar each have their
 * own session, so the two seats do not overwrite each other.
 *
 * Held in memory only: a page reload still starts empty, the same way an
 * unsaved result always did. Reference previews are blob URLs owned by the
 * mounted view; the session keeps the File or attachment and the next mount
 * creates a new preview URL.
 *
 * A successful single result is written to the gallery when it lands.
 * Comparisons and multi-image batches stay unsaved until the user saves the
 * ones they want. Writing the gallery record does not place a preview-mode
 * result on the infinite canvas.
 */
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type { GalleryItem } from './gallery-store.js'
import { studioModelOptionsForMode, type StudioConfigResponse, type StudioProvider, type StudioProviderProfile, type StudioWatermark } from '../shared.js'

export type StudioBatchKind = 'multi-model' | 'multi-image'

/** What the workbench shows: the result in view and the batch around it. */
export interface StudioViewState {
  selected: GalleryItem | null
  currentBatch: GalleryItem[] | null
  selectedBatchIds: string[]
  batchKind: StudioBatchKind | null
}

/** A reference image kept across unmount. Blob URLs are not part of this. */
export interface StudioFormReference {
  id: string
  attachment?: ImageAttachmentRef
  file?: File
}

/** Generation form for one workbench seat. */
export interface StudioFormState {
  mode: 'generate' | 'edit'
  provider: StudioProvider
  channel?: string
  model: string
  ratio: string
  quality: string
  resolution: string
  generationQuality: string
  watermark: StudioWatermark
  prompt: string
  references: StudioFormReference[]
  requestedCount: number
  gifTarget: string
  frameCount: string
  frameDuration: string
  comparisonEnabled: boolean
  comparisonProviderKeys: string[]
  /**
   * True after a config load applied the provider, or the user picked one.
   * A draft kept before that still restores the prompt and references; the
   * next load may apply the active provider.
   */
  providerConfirmed: boolean
}

/** Provider fields a config reload is allowed to reconcile. */
export interface StudioProviderSelection {
  provider: string
  channel?: string | undefined
  model: string
}

/** How a config response may touch the form. `keep` leaves parameters as they are. */
export type StudioConfigFormAction =
  | { kind: 'keep' }
  | { kind: 'apply'; profile: StudioProviderProfile }
  | { kind: 'retarget-model'; model: string }

/** How a generation ended, delivered to whichever workbench is mounted. */
export interface StudioOutcome {
  seq: number
  view?: StudioViewState | undefined
  error?: string | undefined
  notice?: string | undefined
}

export interface StudioSessionSnapshot {
  generating: boolean
  outcome: StudioOutcome | undefined
}

export interface StudioSession {
  subscribe(listener: () => void): () => void
  getSnapshot(): StudioSessionSnapshot
  /** The view the workbench last showed, restored when it mounts again. */
  view(): StudioViewState | undefined
  /** Remember the view a workbench leaves behind when it unmounts. */
  keepView(view: StudioViewState): void
  /** The form the workbench last showed, restored when it mounts again. */
  form(): StudioFormState | undefined
  /** Remember the form a workbench leaves behind when it unmounts. */
  keepForm(form: StudioFormState): void
  /** Begin a generation owned by this controller; false while another is running. */
  start(controller: AbortController): boolean
  /** End the generation of this controller; a stale or cancelled one changes nothing. */
  settle(controller: AbortController, outcome?: Omit<StudioOutcome, 'seq'>): boolean
  /**
   * Update the result already on screen after the generation settled.
   * Ignored once another generation is running, or once a different result is selected.
   * Selection changes call `keepView` immediately, so this sees the live choice.
   */
  revise(resultId: string, update: Omit<StudioOutcome, 'seq'>): boolean
  /** A gallery write for this result has started. Overlapping writes are counted. */
  beginSave(id: string): void
  /** One gallery write finished. A failure leaves the id pending while another write is outstanding. */
  endSave(id: string, saved: boolean): void
  /** Whether a gallery write for this result is still running. */
  savePending(id: string): boolean
  /** Whether a gallery write for this result has already stored it. */
  saveStored(id: string): boolean
  /** The user removed this result. A write that finishes later must not select it again. */
  dropResult(id: string): void
  resultDropped(id: string): boolean
  /** Abort the running generation at the user's request. */
  cancel(): void
  /** Whether a mounted workbench already showed this outcome, so a remount does not repeat its error or notice. */
  delivered(seq: number): boolean
  /** Mark an outcome as shown. */
  markDelivered(seq: number): void
}

const sessions = new Map<string, StudioSession>()

/** The session of one workbench surface, created on first use. */
export function studioSession(key: string): StudioSession {
  const existing = sessions.get(key)
  if (existing !== undefined) return existing
  const created = createStudioSession()
  sessions.set(key, created)
  return created
}

/** A fresh session, exported for tests. */
export function createStudioSession(): StudioSession {
  const listeners = new Set<() => void>()
  let snapshot: StudioSessionSnapshot = { generating: false, outcome: undefined }
  let controller: AbortController | undefined
  let view: StudioViewState | undefined
  let form: StudioFormState | undefined
  const saveCounts = new Map<string, number>()
  const storedSaves = new Set<string>()
  const droppedResults = new Set<string>()
  let seq = 0
  let deliveredSeq = 0
  const publish = (next: StudioSessionSnapshot): void => {
    snapshot = next
    for (const listener of [...listeners]) listener()
  }
  return {
    subscribe: listener => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    getSnapshot: () => snapshot,
    view: () => view,
    keepView: next => { view = next },
    form: () => form,
    keepForm: next => { form = next },
    start: next => {
      if (controller !== undefined) return false
      controller = next
      publish({ ...snapshot, generating: true })
      return true
    },
    settle: (owner, outcome) => {
      if (controller !== owner) return false
      controller = undefined
      if (outcome?.view !== undefined) view = outcome.view
      publish({
        generating: false,
        outcome: outcome === undefined ? snapshot.outcome : { ...outcome, seq: ++seq },
      })
      return true
    },
    beginSave: id => { saveCounts.set(id, (saveCounts.get(id) ?? 0) + 1) },
    endSave: (id, saved) => {
      const left = (saveCounts.get(id) ?? 1) - 1
      if (left <= 0) saveCounts.delete(id)
      else saveCounts.set(id, left)
      if (saved) storedSaves.add(id)
    },
    savePending: id => (saveCounts.get(id) ?? 0) > 0,
    saveStored: id => storedSaves.has(id),
    dropResult: id => { droppedResults.add(id) },
    resultDropped: id => droppedResults.has(id),
    revise: (resultId, update) => {
      if (controller !== undefined) return false
      if (view?.selected?.id !== resultId) return false
      if (update.view !== undefined) {
        if (update.view.selected?.id !== resultId) return false
        view = update.view
      }
      publish({ generating: false, outcome: { ...update, seq: ++seq } })
      return true
    },
    cancel: () => {
      const running = controller
      if (running === undefined) return
      controller = undefined
      running.abort()
      publish({ ...snapshot, generating: false })
    },
    delivered: outcomeSeq => outcomeSeq <= deliveredSeq,
    markDelivered: outcomeSeq => { deliveredSeq = Math.max(deliveredSeq, outcomeSeq) },
  }
}

/** Drop the preview URL. The session keeps the file bytes or the attachment. */
export function studioFormReference(item: { id: string; attachment?: ImageAttachmentRef | undefined; file?: File | undefined }): StudioFormReference {
  return {
    id: item.id,
    ...(item.attachment === undefined ? {} : { attachment: item.attachment }),
    ...(item.file === undefined ? {} : { file: item.file }),
  }
}

/**
 * A new preview URL for a kept reference. File bytes are local. An attachment
 * preview needs the blob the caller just read; without it the URL stays empty
 * until that read finishes. The previous mount's blob URL is never reused.
 */
export function recreateStudioReferencePreview(
  reference: StudioFormReference,
  createObjectURL: (blob: Blob) => string,
  attachmentBlob?: Blob,
): string {
  if (reference.file !== undefined) return createObjectURL(reference.file)
  if (attachmentBlob !== undefined) return createObjectURL(attachmentBlob)
  return ''
}

/**
 * Revoke blob URLs this mount created. URLs in `stillNeeded` stay valid:
 * they belong to a preview that is still on screen.
 */
export function revokeStudioReferencePreviews(
  urls: readonly string[],
  stillNeeded: ReadonlySet<string>,
  revoke: (url: string) => void = url => { URL.revokeObjectURL(url) },
): string[] {
  const revoked: string[] = []
  for (const url of urls) {
    if (!url.startsWith('blob:') || stillNeeded.has(url)) continue
    revoke(url)
    revoked.push(url)
  }
  return revoked
}

function sameProviderSelection(left: StudioProviderSelection, right: StudioProviderSelection): boolean {
  return left.provider === right.provider && left.channel === right.channel && left.model === right.model
}

function profileForSelection(providers: readonly StudioProviderProfile[], selection: StudioProviderSelection): StudioProviderProfile | undefined {
  return providers.find(item => item.provider === selection.provider && item.channel === selection.channel)
}

function initialStudioProfile(payload: Pick<StudioConfigResponse, 'providers' | 'activeProvider' | 'activeChannel'>): StudioProviderProfile | undefined {
  return payload.providers.find(item => item.provider === payload.activeProvider && item.channel === payload.activeChannel)
    ?? payload.providers.find(item => item.provider === payload.activeProvider)
    ?? payload.providers[0]
}

function modelAction(profile: StudioProviderProfile, model: string, mode: 'generate' | 'edit'): StudioConfigFormAction {
  if (studioModelOptionsForMode(profile, mode).some(option => option.value === model)) return { kind: 'keep' }
  return { kind: 'retarget-model', model: profile.model }
}

/**
 * What a config load may change (#190). The first visit applies the active
 * provider. A silent refresh, and a remount whose provider is still offered,
 * leave that provider's parameters in place. A model the host removed is
 * retargeted without applying the provider defaults. A provider that
 * disappeared falls back to the active one.
 */
export function studioFormActionAfterConfigLoad(options: {
  silent: boolean
  restored: StudioProviderSelection | undefined
  current: StudioProviderSelection
  payload: Pick<StudioConfigResponse, 'providers' | 'activeProvider' | 'activeChannel'>
  mode?: 'generate' | 'edit' | undefined
}): StudioConfigFormAction {
  const mode = options.mode ?? 'generate'
  if (!options.silent && options.restored === undefined) {
    const initial = initialStudioProfile(options.payload)
    return initial === undefined ? { kind: 'keep' } : { kind: 'apply', profile: initial }
  }
  const subject = options.restored !== undefined && !sameProviderSelection(options.restored, options.current)
    ? options.current
    : (options.restored ?? options.current)
  const profile = profileForSelection(options.payload.providers, subject)
  if (profile === undefined) {
    const fallback = initialStudioProfile(options.payload)
    return fallback === undefined ? { kind: 'keep' } : { kind: 'apply', profile: fallback }
  }
  return modelAction(profile, subject.model, mode)
}

/**
 * Provider fields a config load should restore. An unconfirmed draft keeps
 * its prompt and references on the form, and this returns undefined so the
 * load can still apply the active provider.
 */
export function confirmedProviderSelection(form: Pick<StudioFormState, 'provider' | 'channel' | 'model' | 'providerConfirmed'> | undefined): StudioProviderSelection | undefined {
  if (form === undefined || form.providerConfirmed !== true) return undefined
  return {
    provider: form.provider,
    ...(form.channel === undefined ? {} : { channel: form.channel }),
    model: form.model,
  }
}

/**
 * Delete must write a tombstone when the gallery has the item, or when a
 * write for it is still running or has already stored it. A finished failure
 * with nothing outstanding can be removed locally.
 */
export function studioDeleteNeedsTombstone(inGallery: boolean, pending: boolean, stored: boolean): boolean {
  if (inGallery) return true
  return pending || stored
}

/** A delete may still change the view when nothing newer has replaced the one it prepared. */
export function studioDeleteStillOwns(current: StudioViewState | undefined, expected: StudioViewState): boolean {
  return current === expected
}

/**
 * The view to keep when the workbench unmounts. A delete may already have
 * moved the session off the image React still has selected; that prepared
 * view wins over the stale snapshot.
 */
export function studioUnmountView(sessionView: StudioViewState | undefined, reactView: StudioViewState): StudioViewState {
  if (sessionView !== undefined && sessionView.selected?.id !== reactView.selected?.id) return sessionView
  return reactView
}

/** A comparison stays selected until config shows fewer than two usable providers. */
export function keepStudioComparison(enabled: boolean, usableProviders: number, configReady: boolean): boolean {
  if (!enabled) return false
  if (!configReady) return true
  return usableProviders >= 2
}

/** Single successful result. Comparisons and multi-image requests stay on the manual save path. */
export function shouldAutoSaveStudioResult(options: {
  comparison: boolean
  requestedCount: number
  succeeded: number
}): boolean {
  return options.comparison === false && options.requestedCount <= 1 && options.succeeded === 1
}

/**
 * Gallery write for one workbench result. A workspace failure is a warning:
 * the gallery record is still attempted. A failed gallery write throws so
 * the caller can surface it and leave the result unsaved.
 */
export async function saveStudioGalleryEntry(
  item: GalleryItem,
  options: {
    workspaceRoot?: string | undefined
    workspaceId?: string | undefined
    writeWorkspace?: ((item: GalleryItem, workspaceRoot: string | undefined) => Promise<string | undefined>) | undefined
    persist: (item: GalleryItem) => Promise<boolean>
    failureMessage: string
  },
): Promise<GalleryItem> {
  let savedTo = item.savedTo
  if ((savedTo === undefined || savedTo === '') && options.writeWorkspace !== undefined) {
    try {
      const written = await options.writeWorkspace(item, options.workspaceRoot)
      if (written !== undefined && written !== '') savedTo = written
    } catch (saveError) {
      console.warn('Failed to save to workspace:', saveError)
    }
  }
  const updated: GalleryItem = {
    ...item,
    ...(savedTo !== undefined && savedTo !== '' ? { savedTo } : {}),
    ...(options.workspaceRoot !== undefined && options.workspaceRoot !== '' ? { workspacePath: options.workspaceRoot } : {}),
    ...(options.workspaceId !== undefined && options.workspaceId !== '' ? { workspaceId: options.workspaceId } : {}),
  }
  if (!(await options.persist(updated))) throw new Error(options.failureMessage)
  return updated
}

/**
 * Auto-ingest a generation that produced one successful image and is not a
 * comparison or a multi-image batch. Items already in the gallery are
 * skipped. The returned entries stay unsaved when the gallery write fails.
 * This does not land the image on the infinite canvas.
 */
export async function autoSaveStudioResult<T extends { id: string }>(options: {
  comparison: boolean
  requestedCount: number
  entries: readonly T[]
  galleryIds: ReadonlySet<string>
  save: (entry: T) => Promise<T>
}): Promise<{ entries: T[]; error?: string; saved: boolean }> {
  const entries = [...options.entries]
  const candidate = entries.length === 1 ? entries[0] : undefined
  if (
    candidate === undefined
    || !shouldAutoSaveStudioResult({
      comparison: options.comparison,
      requestedCount: options.requestedCount,
      succeeded: entries.length,
    })
    || options.galleryIds.has(candidate.id)
  ) {
    return { entries, saved: false }
  }
  try {
    const savedEntry = await options.save(candidate)
    return { entries: [savedEntry], saved: true }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { entries, error: message, saved: false }
  }
}
