import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { CanvasCapsule, type CanvasCapsuleProps } from '../src/client/canvas/canvas-capsule.js'
import { activeImageChoice, activeVideoChannel, imageModelChoices, videoParameters } from '../src/client/canvas/canvas-composer.js'
import { revealCard } from '../src/client/canvas/canvas-placement.js'
import type { StudioProviderProfile, VideoStudioState } from '../src/shared.js'

const profile: StudioProviderProfile = {
  provider: 'openai', label: 'OpenAI', model: 'full', editModel: 'edit', supportsEditing: true, configured: true,
  modelOptions: ['fast', 'full'].map(value => ({ value, label: value })),
  defaultRatio: '16:9', defaultQuality: 'high', ratioOptions: [], qualityOptions: [],
}
const channels: VideoStudioState['channels'] = [
  { id: 'google', provider: 'google', model: 'gemini-omni-1.1-flash', label: 'Google', configured: true },
  { id: 'dashscope', provider: 'dashscope', model: 'wan2.5-t2v-preview', label: 'Wan', configured: true },
  { id: 'openai-compat:a', provider: 'openai-compat', channel: 'a', model: 'custom', label: 'A', configured: true },
]
const position = { x: 0, y: 0 }

function render(node?: CanvasCapsuleProps['node'], hidden = false) {
  const noop = vi.fn()
  const html = renderToStaticMarkup(createElement(CanvasCapsule, {
    lang: 'zh', node, hidden, videoChannels: channels, upstream: undefined, allPromptNodes: [], downstreamCount: 0,
    studioConfig: { providers: [profile] } as CanvasCapsuleProps['studioConfig'],
    defaultVideoSource: 'google', selectedImageTarget: 'openai', focusTrigger: 0,
    onUpdateImageNode: noop, onUpdateVideoNode: noop, onUpdatePromptNode: noop, onOpenPromptImagePicker: noop,
    onClearPromptImage: noop, onToggleStyleLink: noop, onDetachEdge: noop, onSwapVideoFrames: noop,
    onGenerateImage: noop, onGenerateVideo: noop, onResumeVideo: noop, onQuickCreateVideoFromImage: noop,
    onExtractVideoFrame: noop, onClearSelection: noop, onCreateImage: noop, onCreateVideo: noop,
  }))
  expect(noop).not.toHaveBeenCalled()
  return html
}

describe('canvas composer', () => {
  it('allows choosing either medium without any node, with submit disabled on an empty prompt', () => {
    const html = render()
    expect(html).toContain('生成类型')
    expect(html).toContain('视频')
    expect(html).toContain('图片提示词')
    expect(html).toMatch(/class="dsh-ig-rf-capsule-primary" disabled/)
    expect(render(undefined, true)).toBe('')
  })

  it('offers image version and video actions when a finished image is selected', () => {
    const html = render({
      id: 'i', type: 'image', position,
      data: { kind: 'image', prompt: 'window light', src: 'test.png', naturalWidth: 500, naturalHeight: 400, batchCount: 2 },
    })
    expect(html).toContain('window light')
    expect(html).toContain('新版本 ×2')
    expect(html).toContain('做视频')
    expect(html).toContain('新建')
    expect(html).not.toContain('生成类型')
  })

  it('shows a selected video task with its duration and blocks resubmission while running', () => {
    const html = render({
      id: 'v', type: 'video', position,
      data: { kind: 'video', prompt: 'pan right', title: 'shot 2', status: 'processing', size: '9:16', seconds: '7' },
    })
    expect(html).toContain('shot 2')
    expect(html).toContain('视频时长')
    expect(html).toContain('7s')
    expect(html).toContain('生成中')
    expect(html).toMatch(/class="dsh-ig-rf-capsule-primary" disabled/)
    expect(html).not.toContain('生成张数')
  })

  it('preserves the style card editor without generation actions', () => {
    const html = render({ id: 'p', type: 'prompt', position, data: { kind: 'prompt', title: 'ink', prompt: 'wash' } })
    expect(html).toContain('wash')
    expect(html).toContain('ink')
    expect(html).not.toContain('dsh-ig-rf-capsule-primary')
  })
})

describe('generation settings', () => {
  it('keeps node and free-form model choices separate and honors edit-only models', () => {
    const profiles = [profile, { ...profile, provider: 'openai-compat' as const, channel: 'a' }]
    const choices = imageModelChoices(profiles, 'generate')
    expect(activeImageChoice(choices, {}, 'openai')?.model).toBe('full')
    const draft = { generationTarget: 'openai-compat:a', generationModel: 'fast' }
    expect(activeImageChoice(choices, draft, 'openai')).toMatchObject({ target: 'openai-compat:a', model: 'fast' })
    expect(activeImageChoice(imageModelChoices(profiles, 'edit'), draft, 'openai')?.model).toBe('edit')
    expect(activeImageChoice(imageModelChoices([{ ...profile, configured: false }], 'generate'), {}, '')).toBeUndefined()
  })

  it('uses a configured video channel and respects a node-specific channel', () => {
    expect(activeVideoChannel(channels, 'dashscope', {})).toBe(channels[1])
    expect(activeVideoChannel(channels, 'google', { provider: 'openai-compat', channel: 'a' })).toBe(channels[2])
    expect(activeVideoChannel([], 'google', {})).toBeUndefined()
  })

  it('normalizes the displayed and submitted settings while preserving valid custom durations', () => {
    expect(videoParameters(channels[0], { size: '1:1', seconds: '7' })).toMatchObject({ size: '16:9', seconds: '7' })
    expect(videoParameters(channels[1], { size: '9:16', seconds: '7' })).toMatchObject({ durations: ['5', '10'], seconds: '5' })
  })

  it('fits a portrait card above the composer without zooming an already visible card', () => {
    const bounds = { left: 24, right: 396, top: 110, bottom: 350 }
    const view = { x: 54, y: 130, zoom: 1 }
    expect(revealCard(view, { position, width: 300, height: 200 }, bounds)).toEqual(view)
    const next = revealCard(view, { position, width: 220, height: 360 }, bounds)
    expect(next.y).toBeGreaterThanOrEqual(bounds.top)
    expect(next.y + 360 * next.zoom).toBeCloseTo(bounds.bottom)
  })
})
