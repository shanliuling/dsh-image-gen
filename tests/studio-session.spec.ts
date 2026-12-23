import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { describe, expect, it, vi } from 'vitest'
import type { GalleryItem } from '../src/client/gallery-store.js'
import {
  autoSaveStudioResult,
  canvasToolbarCenteredGridFitWidth,
  canvasToolbarNaturalWidth,
  confirmedProviderSelection,
  createStudioSession,
  keepSelection,
  keepStudioComparison,
  parseStudioProviderParamsJson,
  readStudioProviderParams,
  rememberStudioProviderParams,
  resolveStudioProviderPicker,
  restoreStudioProviderParams,
  studioDeleteNeedsTombstone,
  studioDeleteStillOwns,
  studioUnmountView,
  recreateStudioReferencePreview,
  revokeStudioReferencePreviews,
  saveStudioGalleryEntry,
  studioFormActionAfterConfigLoad,
  studioProviderOutputParamsEqual,
  studioSession,
  writeStudioProviderParams,
  type StudioFormState,
  type StudioProviderOutputParams,
  type StudioViewState,
} from '../src/client/studio-session.js'
import type { StudioProvider, StudioProviderProfile } from '../src/shared.js'

const item = (id: string) => ({ id, attachment: { attachmentId: id }, prompt: 'p', provider: 'google', model: 'm', createdAt: 1 }) as unknown as GalleryItem
const viewOf = (id: string): StudioViewState => ({ selected: item(id), currentBatch: null, selectedBatchIds: [], batchKind: null })

describe('workbench session (#99)', () => {
  it('keeps a generation running and delivers its result to the workbench mounted when it lands', () => {
    const session = createStudioSession()
    const listener = vi.fn()
    session.subscribe(listener)
    const controller = new AbortController()
    expect(session.start(controller)).toBe(true)
    expect(session.getSnapshot().generating).toBe(true)
    // The workbench is left: its view is kept, the request is not aborted.
    session.keepView(viewOf('before'))
    expect(controller.signal.aborted).toBe(false)
    session.settle(controller, { view: viewOf('result'), notice: 'done' })
    expect(session.getSnapshot()).toMatchObject({ generating: false, outcome: { seq: 1, notice: 'done' } })
    // A workbench mounting now restores the result, not the view left behind.
    expect(session.view()?.selected?.id).toBe('result')
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('shows an outcome once: a remount after it was shown does not repeat it', () => {
    const session = createStudioSession()
    const controller = new AbortController()
    session.start(controller)
    session.settle(controller, { error: 'upstream failed' })
    const seq = session.getSnapshot().outcome!.seq
    expect(session.delivered(seq)).toBe(false)
    session.markDelivered(seq)
    expect(session.delivered(seq)).toBe(true)
  })

  it('runs one generation at a time and ignores a cancelled or stale request', () => {
    const session = createStudioSession()
    const first = new AbortController()
    expect(session.start(first)).toBe(true)
    expect(session.start(new AbortController())).toBe(false)
    session.cancel()
    expect(first.signal.aborted).toBe(true)
    expect(session.getSnapshot().generating).toBe(false)
    // The cancelled request settling late changes nothing.
    session.settle(first, { view: viewOf('late') })
    expect(session.getSnapshot().outcome).toBeUndefined()
    expect(session.view()).toBeUndefined()
    // An ending without a result keeps the last view and outcome.
    const second = new AbortController()
    session.start(second)
    session.keepView(viewOf('kept'))
    session.settle(second)
    expect(session.getSnapshot()).toMatchObject({ generating: false, outcome: undefined })
    expect(session.view()?.selected?.id).toBe('kept')
  })

  it('gives the main workbench and the sidebar workbench separate sessions', () => {
    expect(studioSession('preview')).toBe(studioSession('preview'))
    expect(studioSession('preview')).not.toBe(studioSession('infinite'))
  })
})

function formWith(overrides: Partial<StudioFormState> = {}): StudioFormState {
  return {
    mode: 'edit',
    provider: 'openai',
    model: 'gpt-image-alt',
    ratio: '16:9',
    quality: 'high',
    resolution: '2K',
    generationQuality: 'high',
    watermark: 'off',
    prompt: 'a red boat',
    references: [],
    requestedCount: 1,
    gifTarget: '',
    frameCount: '',
    frameDuration: '',
    comparisonEnabled: false,
    comparisonProviderKeys: [],
    providerConfirmed: true,
    ...overrides,
  }
}

function profile(provider: StudioProvider, model: string, channel?: string): StudioProviderProfile {
  return {
    provider,
    ...(channel === undefined ? {} : { channel }),
    label: model,
    model,
    configured: true,
    supportsEditing: true,
    ratioOptions: [{ value: '1:1', label: '1:1' }, { value: '16:9', label: '16:9' }],
    qualityOptions: [{ value: '1K', label: '1K' }],
    defaultRatio: '1:1',
    defaultQuality: '1K',
    modelOptions: [{ value: model, label: model }, { value: `${model}-alt`, label: `${model}-alt` }],
  }
}

describe('workbench form across unmount (#190)', () => {
  it('restores prompt, parameters, and reference bytes after a simulated unmount', () => {
    const session = createStudioSession()
    const file = new File([Uint8Array.from([1, 2, 3])], 'boat.png', { type: 'image/png' })
    const attachment = { attachmentId: 'att-1', mediaType: 'image/png' } as ImageAttachmentRef
    // The mounted workbench leaves. Blob URLs stay behind with the component.
    session.keepView(viewOf('result'))
    session.keepForm(formWith({
      references: [{ id: 'file-ref', file }, { id: 'att-ref', attachment }],
    }))
    const revoked: string[] = []
    expect(revokeStudioReferencePreviews(
      ['blob:file-old', 'blob:att-old'],
      new Set(),
      url => { revoked.push(url) },
    )).toEqual(['blob:file-old', 'blob:att-old'])

    // The next mount reads the same session and mints new preview URLs.
    const restored = session.form()
    expect(restored?.prompt).toBe('a red boat')
    expect(restored?.provider).toBe('openai')
    expect(restored?.model).toBe('gpt-image-alt')
    expect(restored?.ratio).toBe('16:9')
    expect(restored?.mode).toBe('edit')
    expect(restored?.references[0]?.file).toBe(file)
    expect(restored?.references[0]).not.toHaveProperty('previewUrl')
    expect(session.view()?.selected?.id).toBe('result')
    const fileUrl = recreateStudioReferencePreview(restored!.references[0]!, () => 'blob:file-new')
    const attachmentBlob = new Blob(['png'], { type: 'image/png' })
    const attachmentUrl = recreateStudioReferencePreview(restored!.references[1]!, blob => {
      expect(blob).toBe(attachmentBlob)
      return 'blob:att-new'
    }, attachmentBlob)
    expect(fileUrl).toBe('blob:file-new')
    expect(attachmentUrl).toBe('blob:att-new')
    expect(revokeStudioReferencePreviews(
      ['blob:file-old', fileUrl],
      new Set([fileUrl]),
      url => { revoked.push(url) },
    )).toEqual(['blob:file-old'])
    expect(revoked).toEqual(['blob:file-old', 'blob:att-old', 'blob:file-old'])
  })

  it('keeps the gallery tab and the sidebar workbench forms apart', () => {
    const preview = studioSession('preview')
    const sidebar = studioSession('infinite')
    preview.keepForm(formWith({ prompt: 'gallery tab' }))
    sidebar.keepForm(formWith({ prompt: 'right sidebar', provider: 'google', model: 'gemini', ratio: '1:1' }))
    expect(preview.form()?.prompt).toBe('gallery tab')
    expect(preview.form()?.ratio).toBe('16:9')
    expect(sidebar.form()?.prompt).toBe('right sidebar')
    expect(sidebar.form()?.provider).toBe('google')
    preview.keepForm(formWith({ prompt: 'gallery tab again' }))
    expect(sidebar.form()?.prompt).toBe('right sidebar')
  })

  it('leaves a still-valid provider in place when config reloads', () => {
    const google = profile('google', 'gemini')
    const openai = profile('openai', 'gpt-image')
    const payload = { providers: [google, openai], activeProvider: 'google' as const }
    const restored = { provider: 'openai', model: 'gpt-image-alt' }
    // Active provider is google, whose default ratio is 1:1. Keeping openai
    // leaves the user's 16:9 and model selection untouched.
    expect(studioFormActionAfterConfigLoad({
      silent: false,
      restored,
      current: restored,
      payload,
    })).toEqual({ kind: 'keep' })
    expect(studioFormActionAfterConfigLoad({
      silent: true,
      restored: undefined,
      current: restored,
      payload,
    })).toEqual({ kind: 'keep' })
    // The provider is still offered; only a model the host removed is corrected.
    expect(studioFormActionAfterConfigLoad({
      silent: false,
      restored: { provider: 'openai', model: 'retired' },
      current: { provider: 'openai', model: 'retired' },
      payload,
    })).toEqual({ kind: 'retarget-model', model: 'gpt-image' })
    // A first visit still follows the active provider.
    expect(studioFormActionAfterConfigLoad({
      silent: false,
      restored: undefined,
      current: { provider: 'google', model: '' },
      payload,
    })).toEqual({ kind: 'apply', profile: google })
    // A provider that disappeared falls back to the active one.
    expect(studioFormActionAfterConfigLoad({
      silent: false,
      restored: { provider: 'dashscope', model: 'wan' },
      current: { provider: 'dashscope', model: 'wan' },
      payload,
    })).toEqual({ kind: 'apply', profile: google })
  })

  it('keeps a draft typed before configuration succeeds and still lets the active provider apply', () => {
    const session = createStudioSession()
    const file = new File([Uint8Array.from([9])], 'draft.png', { type: 'image/png' })
    session.keepForm(formWith({
      providerConfirmed: false,
      provider: 'google',
      model: '',
      ratio: '1:1',
      prompt: 'draft before config',
      references: [{ id: 'draft-ref', file }],
    }))
    const draft = session.form()
    expect(draft?.prompt).toBe('draft before config')
    expect(draft?.references[0]?.file).toBe(file)
    expect(confirmedProviderSelection(draft)).toBeUndefined()
    const google = profile('google', 'gemini')
    const openai = profile('openai', 'gpt-image')
    expect(studioFormActionAfterConfigLoad({
      silent: false,
      restored: confirmedProviderSelection(draft),
      current: { provider: 'google', model: '' },
      payload: { providers: [google, openai], activeProvider: 'openai' },
    })).toEqual({ kind: 'apply', profile: openai })
    expect(confirmedProviderSelection(formWith())).toEqual({ provider: 'openai', model: 'gpt-image-alt' })
  })

  it('drops a restored comparison once fewer than two providers can run it', () => {
    expect(keepStudioComparison(true, 0, false)).toBe(true)
    expect(keepStudioComparison(true, 2, true)).toBe(true)
    expect(keepStudioComparison(true, 1, true)).toBe(false)
    expect(keepStudioComparison(false, 3, true)).toBe(false)
  })
})

describe('workbench result before auto-save (#190)', () => {
  it('keeps a settled result when cancel runs during the gallery write, and a failed write leaves it unsaved', () => {
    const session = createStudioSession()
    const controller = new AbortController()
    const result = viewOf('result')
    expect(session.start(controller)).toBe(true)
    expect(session.settle(controller, { view: result })).toBe(true)
    session.cancel()
    expect(controller.signal.aborted).toBe(false)
    expect(session.view()?.selected?.id).toBe('result')
    expect(session.revise('result', { error: 'gallery failed' })).toBe(true)
    expect(session.view()?.selected?.id).toBe('result')
    expect(session.getSnapshot().outcome?.error).toBe('gallery failed')
    const saved = viewOf('result')
    expect(session.revise('result', { view: saved, notice: 'saved' })).toBe(true)
    expect(session.view()).toBe(saved)
  })

  it('suppresses only the writes that were already running when the result was deleted', () => {
    const session = createStudioSession()
    const first = session.beginSave('same')
    const second = session.beginSave('same')
    session.dropResult('same')
    expect(session.resultDropped(first)).toBe(true)
    expect(session.resultDropped(second)).toBe(true)
    const later = session.beginSave('same')
    expect(session.resultDropped(later)).toBe(false)
    session.restoreResult('same')
    expect(session.resultDropped(first)).toBe(false)
    expect(session.savePending('same')).toBe(true)
    session.endSave('same', first, false)
    session.endSave('same', second, false)
    expect(session.savePending('same')).toBe(true)
    expect(studioDeleteNeedsTombstone(false, session.saveStored('same'))).toBe(false)
    session.endSave('same', later, true)
    expect(studioDeleteNeedsTombstone(false, session.saveStored('same'))).toBe(true)
    expect(studioDeleteNeedsTombstone(true, false)).toBe(true)
  })

  it('keeps a prepared delete when the workbench unmounts, and keeps a newer selection otherwise', () => {
    const prepared = viewOf('deleted')
    const stale = viewOf('result')
    const newer = viewOf('other')
    expect(studioDeleteStillOwns(prepared, prepared)).toBe(true)
    expect(studioDeleteStillOwns(newer, prepared)).toBe(false)
    expect(studioUnmountView(prepared, stale, prepared)).toBe(prepared)
    expect(studioUnmountView(stale, newer, undefined)).toBe(newer)
  })

  it('does not put a saved result back after the user selected another image', () => {
    const session = createStudioSession()
    const controller = new AbortController()
    session.start(controller)
    session.settle(controller, { view: viewOf('result') })
    session.keepView(viewOf('other'))
    expect(session.revise('result', { view: viewOf('result'), notice: 'saved' })).toBe(false)
    expect(session.view()?.selected?.id).toBe('other')
    session.keepView(viewOf('result'))
    expect(session.revise('result', { view: viewOf('result'), notice: 'saved' })).toBe(true)
    expect(session.view()?.selected?.id).toBe('result')
  })

  it('ignores a save update once another generation is running or the result changed', () => {
    const session = createStudioSession()
    const first = new AbortController()
    session.start(first)
    session.settle(first, { view: viewOf('result') })
    const next = new AbortController()
    session.start(next)
    expect(session.revise('result', { error: 'late' })).toBe(false)
    expect(session.getSnapshot().outcome?.error).toBeUndefined()
    session.settle(next)
    session.keepView(viewOf('other'))
    expect(session.revise('result', { error: 'late' })).toBe(false)
    expect(session.view()?.selected?.id).toBe('other')
  })
})

describe('workbench auto-save (#190)', () => {
  it('saves a successful single result and leaves a comparison or a multi-image batch unsaved', async () => {
    const save = vi.fn(async (entry: GalleryItem) => ({ ...entry, savedTo: '/ws/one.png' }))
    const one = item('one')
    const two = item('two')
    const single = await autoSaveStudioResult({
      comparison: false,
      requestedCount: 1,
      entries: [one],
      galleryIds: new Set(),
      save,
    })
    expect(single.saved).toBe(true)
    expect(single.entries).toEqual([{ ...one, savedTo: '/ws/one.png' }])

    const comparison = await autoSaveStudioResult({
      comparison: true,
      requestedCount: 2,
      entries: [one, two],
      galleryIds: new Set(),
      save,
    })
    expect(comparison.saved).toBe(false)
    expect(comparison.entries.map(entry => entry.id)).toEqual(['one', 'two'])

    const oneOfComparison = await autoSaveStudioResult({
      comparison: true,
      requestedCount: 2,
      entries: [one],
      galleryIds: new Set(),
      save,
    })
    expect(oneOfComparison.saved).toBe(false)

    const batch = await autoSaveStudioResult({
      comparison: false,
      requestedCount: 2,
      entries: [one, two],
      galleryIds: new Set(),
      save,
    })
    expect(batch.saved).toBe(false)

    const partialBatch = await autoSaveStudioResult({
      comparison: false,
      requestedCount: 2,
      entries: [one],
      galleryIds: new Set(),
      save,
    })
    expect(partialBatch.saved).toBe(false)

    const failed = await autoSaveStudioResult({
      comparison: false,
      requestedCount: 1,
      entries: [],
      galleryIds: new Set(),
      save,
    })
    expect(failed.saved).toBe(false)

    const already = await autoSaveStudioResult({
      comparison: false,
      requestedCount: 1,
      entries: [one],
      galleryIds: new Set(['one']),
      save,
    })
    expect(already.saved).toBe(false)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('still writes the gallery record when the workspace save warns, and leaves the item unsaved when the gallery write fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const persisted: GalleryItem[] = []
      const warned = await autoSaveStudioResult({
        comparison: false,
        requestedCount: 1,
        entries: [item('solo')],
        galleryIds: new Set(),
        save: entry => saveStudioGalleryEntry(entry, {
          workspaceRoot: '/ws',
          writeWorkspace: async () => { throw new Error('disk full') },
          persist: async record => { persisted.push(record); return true },
          failureMessage: 'gallery failed',
        }),
      })
      expect(warned.saved).toBe(true)
      expect(warned.error).toBeUndefined()
      expect(persisted.map(entry => entry.id)).toEqual(['solo'])
      expect(persisted[0]?.workspacePath).toBe('/ws')
      expect(persisted[0]?.savedTo).toBeUndefined()
      expect(warn).toHaveBeenCalled()

      const original = item('blocked')
      const refused = await autoSaveStudioResult({
        comparison: false,
        requestedCount: 1,
        entries: [original],
        galleryIds: new Set(),
        save: entry => saveStudioGalleryEntry(entry, {
          writeWorkspace: async () => '/ws/blocked.png',
          persist: async () => false,
          failureMessage: 'gallery failed',
        }),
      })
      expect(refused.saved).toBe(false)
      expect(refused.error).toBe('gallery failed')
      expect(refused.entries[0]).toBe(original)
      expect(refused.entries[0]?.savedTo).toBeUndefined()
    } finally {
      warn.mockRestore()
    }
  })
})

describe('workbench selection across gallery reloads (#99)', () => {
  it('keeps an unsaved result, refreshes a saved one and drops a deleted one', () => {
    const saved = item('saved')
    const unsaved = item('unsaved')
    // First load after a remount: nothing known yet, the unsaved result stays.
    expect(keepSelection(unsaved, [saved], undefined)).toBe(unsaved)
    // A later refresh: still not in the gallery and never was, so it stays.
    expect(keepSelection(unsaved, [saved], new Set(['saved']))).toBe(unsaved)
    const refreshed = { ...saved, isFavorite: true }
    expect(keepSelection(saved, [refreshed], new Set(['saved']))).toBe(refreshed)
    expect(keepSelection(saved, [], new Set(['saved']))).toBeNull()
  })
})

function outputParams(overrides: Partial<StudioProviderOutputParams> = {}): StudioProviderOutputParams {
  return {
    ratio: '16:9',
    quality: '2K',
    resolution: '1536',
    generationQuality: 'high',
    watermark: 'on',
    ...overrides,
  }
}

function outputProfile(overrides: Partial<StudioProviderProfile> = {}): StudioProviderProfile {
  return {
    ...profile('openai', 'gpt-image'),
    ratioOptions: [{ value: '1:1', label: '1:1' }, { value: '16:9', label: '16:9' }],
    qualityOptions: [{ value: '1K', label: '1K' }, { value: '2K', label: '2K' }],
    resolutionOptions: {
      '1:1': [{ value: '1024', label: '1024' }],
      '16:9': [{ value: '1536', label: '1536' }],
    },
    defaultRatio: '1:1',
    defaultQuality: '1K',
    defaultResolution: '1024',
    generationQualityOptions: [{ value: 'medium', label: 'medium' }, { value: 'high', label: 'high' }],
    defaultGenerationQuality: 'medium',
    watermarkCapabilities: {
      generate: { status: 'supported' },
      edit: { status: 'supported' },
    },
    ...overrides,
  }
}

describe('canvas toolbar natural width', () => {
  it('matches the measured Chinese preview toolbar shape', () => {
    expect(canvasToolbarNaturalWidth({
      paddingX: 28,
      gridGap: 8,
      groups: [
        { gap: 0, childWidths: [123] },
        { gap: 0, childWidths: [314] },
        { gap: 0, childWidths: [126] },
      ],
    })).toBe(607)
  })

  it('adds internal gaps only between children in the same group', () => {
    expect(canvasToolbarNaturalWidth({
      paddingX: 10,
      gridGap: 4,
      groups: [
        { gap: 2, childWidths: [10, 20, 30] },
        { gap: 3, childWidths: [5, 5] },
      ],
    })).toBe(91)
  })

  it('keeps the centered grid clear of wider outer groups', () => {
    const measurement = {
      paddingX: 28,
      gridGap: 8,
      groups: [
        { gap: 0, childWidths: [123] },
        { gap: 0, childWidths: [310] },
        { gap: 0, childWidths: [36] },
      ],
    }
    expect(canvasToolbarNaturalWidth(measurement)).toBe(513)
    expect(canvasToolbarCenteredGridFitWidth(measurement)).toBe(600)
  })

  it('uses the wider outer group on either side of the centered grid', () => {
    const measurement = {
      paddingX: 28,
      gridGap: 8,
      groups: [
        { gap: 0, childWidths: [120] },
        { gap: 0, childWidths: [306] },
        { gap: 0, childWidths: [164] },
      ],
    }
    expect(canvasToolbarCenteredGridFitWidth(measurement)).toBe(678)
  })
})

describe('provider output parameter memory (#197)', () => {
  it('parses garbage and malformed entries safely', () => {
    expect(parseStudioProviderParamsJson('not json')).toEqual({})
    expect(parseStudioProviderParamsJson('[]')).toEqual({})
    const parsed = parseStudioProviderParamsJson(JSON.stringify({
      good: outputParams(),
      partial: { ratio: '16:9' },
      wrongType: '16:9',
      badWatermark: outputParams({ watermark: 'sometimes' as StudioProviderOutputParams['watermark'] }),
    }))
    expect(Object.keys(parsed)).toEqual(['good'])
    expect(parsed.good).toEqual(outputParams())
  })

  it('compares entries before rewriting storage', () => {
    expect(studioProviderOutputParamsEqual(undefined, outputParams())).toBe(false)
    expect(studioProviderOutputParamsEqual(outputParams(), outputParams())).toBe(true)
    expect(studioProviderOutputParamsEqual(outputParams({ ratio: '1:1' }), outputParams())).toBe(false)
  })

  it('round trips the persisted map through storage', () => {
    const data = new Map<string, string>()
    const storage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => { data.set(key, value) },
    }
    const remembered = rememberStudioProviderParams({}, 'openai', outputParams())
    writeStudioProviderParams(remembered, storage)
    expect(readStudioProviderParams(storage)).toEqual(remembered)
  })

  it('restores valid values and falls back for ratio or quality outside the current profile', () => {
    const target = outputProfile()
    expect(restoreStudioProviderParams(target, outputParams())).toEqual(outputParams())
    expect(restoreStudioProviderParams(target, outputParams({ ratio: '9:16', quality: '4K' }))).toEqual(outputParams({
      ratio: '1:1',
      quality: '1K',
      resolution: '1024',
    }))
    expect(restoreStudioProviderParams(target, undefined)).toEqual({
      ratio: '1:1',
      quality: '1K',
      resolution: '1024',
      generationQuality: 'medium',
      watermark: 'default',
    })
  })

  it('restores a watermark when either generate or edit supports it', () => {
    expect(restoreStudioProviderParams(outputProfile(), outputParams({ watermark: 'off' })).watermark).toBe('off')
    const generateOnly = outputProfile({
      watermarkCapabilities: {
        generate: { status: 'supported' },
        edit: { status: 'unavailable', reason: 'no-api-control' },
      },
    })
    expect(restoreStudioProviderParams(generateOnly, outputParams({ watermark: 'off' })).watermark).toBe('off')
    const unsupported = outputProfile({
      watermarkCapabilities: {
        generate: { status: 'unavailable', reason: 'no-api-control' },
        edit: { status: 'unavailable', reason: 'no-api-control' },
      },
    })
    expect(restoreStudioProviderParams(unsupported, outputParams({ watermark: 'off' })).watermark).toBe('default')
  })
})

describe('single-model provider picker filtering (#197)', () => {
  const google = profile('google', 'gemini')
  const seedream = { ...profile('seedream', 'seedream-5'), configured: false }
  const dashscope = profile('dashscope', 'qwen-image')
  const openai = { ...profile('openai', 'gpt-image'), configured: false }
  const profiles = [google, seedream, dashscope, openai]

  it('lists configured profiles by default and keeps an unconfigured selection in position', () => {
    const picker = resolveStudioProviderPicker(profiles, 'seedream', false)
    expect(picker.showFilter).toBe(true)
    expect(picker.options.map(item => item.provider)).toEqual(['google', 'seedream', 'dashscope'])
  })

  it('lists every profile when show-all is checked', () => {
    expect(resolveStudioProviderPicker(profiles, 'google', true).options).toEqual(profiles)
  })

  it('lists every profile and hides the checkbox when none is configured', () => {
    const zero = profiles.map(item => ({ ...item, configured: false }))
    const picker = resolveStudioProviderPicker(zero, 'google', false)
    expect(picker.showFilter).toBe(false)
    expect(picker.options).toEqual(zero)
  })

  it('hides non-editable profiles in edit mode even when selected or show-all is checked', () => {
    const genOnly = { ...profile('openai-compat', 'flux-gen-only', 'custom-no-edit'), supportsEditing: false }
    const mixed = [...profiles, genOnly]
    expect(resolveStudioProviderPicker(mixed, 'openai-compat:custom-no-edit', false, 'generate').options.map(item => item.channel)).toContain('custom-no-edit')
    expect(resolveStudioProviderPicker(mixed, 'openai-compat:custom-no-edit', false, 'edit').options.map(item => item.channel)).not.toContain('custom-no-edit')
    expect(resolveStudioProviderPicker(mixed, 'openai-compat:custom-no-edit', true, 'edit').options.map(item => item.channel)).not.toContain('custom-no-edit')
  })
})
