// @vitest-environment jsdom
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { StudioConfigResponse, StudioProviderProfile } from '../src/shared.js'
import { studioSession } from '../src/client/studio-session.js'

vi.hoisted(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
})

vi.mock('../src/client/gallery-store.js', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/client/gallery-store.js')>()
  return {
    ...actual,
    getGalleryItems: vi.fn(async () => []),
    subscribeGallery: vi.fn(() => () => {}),
    getFavoritePrompts: vi.fn(async () => []),
    getFavoriteFolders: vi.fn(async () => []),
    subscribeFavorites: vi.fn(() => () => {}),
  }
})

import { StudioView } from '../src/client/studio-view.js'

const noop = () => {}
const png = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'ref.png', { type: 'image/png' })

function profile(provider: 'google' | 'qwen-token-plan'): StudioProviderProfile {
  const common = { supportsEditing: true, configured: true, ratioOptions: [{ value: '1:1', label: '1:1' }], defaultRatio: '1:1' }
  return provider === 'google'
    ? { ...common, provider, label: 'Google Gemini', model: 'gemini-3.1-flash-image', qualityOptions: [{ value: '1K', label: '1K' }], defaultQuality: '1K' }
    : { ...common, provider, label: 'Qwen Token Plan', model: 'qwen-image-3.0-pro', qualityOptions: [{ value: '1K', label: '1K' }], defaultQuality: '1K' }
}

const config: StudioConfigResponse = {
  providers: [profile('google'), profile('qwen-token-plan')],
  activeProvider: 'google',
}

let root: ReturnType<typeof createRoot> | undefined

beforeEach(() => {
  try { localStorage.clear() } catch { /* jsdom without a storage file */ }
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes('?probe=comfyui')) return new Response(JSON.stringify({ configured: false }))
    if (url.includes('studio')) return new Response(JSON.stringify(config), { status: 200, headers: { 'content-type': 'application/json' } })
    return new Response(JSON.stringify({}), { status: 200, headers: { 'content-type': 'application/json' } })
  }))
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
  URL.createObjectURL = () => 'blob:ref'
  URL.revokeObjectURL = () => {}
})

afterEach(() => {
  if (root !== undefined) act(() => root!.unmount())
  root = undefined
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
})

it('trims excess references when switching from Google to Qwen Token Plan', async () => {
  const session = studioSession('qwen-references-spec')
  session.keepForm({
    mode: 'edit', provider: 'google', model: 'gemini-3.1-flash-image', ratio: '1:1', quality: '1K', resolution: '1K',
    generationQuality: 'standard', watermark: 'default', prompt: 'edit', references: Array.from({ length: 4 }, (_, index) => ({ id: `ref-${index}`, file: png } as never)),
    requestedCount: 1, gifTarget: '', frameCount: '', frameDuration: '', comparisonEnabled: false, comparisonProviderKeys: [], providerConfirmed: true,
  })
  const container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
  await act(async () => {
    root!.render(h(StudioView, { sessionKey: 'qwen-references-spec', initialCanvasSurface: 'preview', onOpenSettings: noop, onOpenInspiration: noop }))
  })
  await vi.waitFor(() => expect(container.textContent).toContain('参考图 (4/5)'))
  const providerSelect = [...document.querySelectorAll('label')].find(label => label.textContent?.includes('Provider'))?.querySelector('select')
  expect(providerSelect).toBeTruthy()
  await act(async () => {
    providerSelect!.value = 'qwen-token-plan'
    providerSelect!.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await vi.waitFor(() => expect(container.textContent).toContain('参考图 (3/3)'))
  expect(container.textContent).toContain('最多支持添加 3 张参考图')
  expect(container.textContent).not.toContain('参考图 (4/')
})

it('releases a pending upload that finishes after switching to the 3-reference Qwen limit', async () => {
  const session = studioSession('qwen-pending-upload-spec')
  session.keepForm({
    mode: 'edit', provider: 'google', model: 'gemini-3.1-flash-image', ratio: '1:1', quality: '1K', resolution: '1K',
    generationQuality: 'standard', watermark: 'default', prompt: 'edit', references: Array.from({ length: 3 }, (_, index) => ({ id: `ref-${index}`, file: png } as never)),
    requestedCount: 1, gifTarget: '', frameCount: '', frameDuration: '', comparisonEnabled: false, comparisonProviderKeys: [], providerConfirmed: true,
  })
  let resolveBytes: ((bytes: ArrayBuffer) => void) | undefined
  const slowFile = new File([new Uint8Array([137, 80, 78, 71])], 'pending.png', { type: 'image/png' })
  Object.defineProperty(slowFile, 'arrayBuffer', {
    value: () => new Promise<ArrayBuffer>(resolve => { resolveBytes = resolve }),
  })
  let pendingCreates = 0
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:pending-ref-${++pendingCreates}`)
  const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  const container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
  await act(async () => {
    root!.render(h(StudioView, { sessionKey: 'qwen-pending-upload-spec', initialCanvasSurface: 'preview', onOpenSettings: noop, onOpenInspiration: noop }))
  })
  await vi.waitFor(() => expect(container.textContent).toContain('参考图 (3/5)'))
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!
  await act(async () => {
    Object.defineProperty(input, 'files', { configurable: true, value: [slowFile] })
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await vi.waitFor(() => expect(resolveBytes).toBeTypeOf('function'))
  const providerSelect = [...document.querySelectorAll('label')].find(label => label.textContent?.includes('Provider'))?.querySelector('select')
  await act(async () => {
    providerSelect!.value = 'qwen-token-plan'
    providerSelect!.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await vi.waitFor(() => expect(container.textContent).toContain('参考图 (3/3)'))
  await act(async () => {
    resolveBytes!(new Uint8Array([137, 80, 78, 71]).buffer)
  })
  await vi.waitFor(() => expect(revokeUrl).toHaveBeenCalledWith('blob:pending-ref-4'))
  expect(pendingCreates).toBe(4)
  expect(container.textContent).toContain('参考图 (3/3)')
  expect(container.textContent).not.toContain('参考图 (4/')
})
