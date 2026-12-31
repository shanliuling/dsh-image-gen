import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { CanvasCapsule, type CanvasCapsuleProps } from '../src/client/canvas/canvas-capsule.js'
import { activeImageChoice, activeVideoChannel, imageModelChoices, videoParameters } from '../src/client/canvas/canvas-composer.js'
import { imageOutput, compareOutput, clipInput, draftFromInput, reusableShots, videoIssue } from '../src/client/canvas/canvas-output.js'
import { canvasTasks } from '../src/client/canvas/canvas-tasks.js'
import { revealCard } from '../src/client/canvas/canvas-placement.js'
import { studioProfileForModel, type StudioProviderProfile, type VideoStudioState } from '../src/shared.js'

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
    picker: { lang: 'zh', canvasImages: [], resolveImage: noop }, onOpenTasks: noop, onEditorOpened: noop, runningCount: 0, onCompare: noop,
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
    for (const label of ['添加参考图', '高级参数', '多模型对比', '任务中心']) expect(html).toContain(label)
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

  it('offers both ends of the Wan 3 range before opening the storyboard', () => {
    const wan = { ...channels[1]!, model: 'wan3.0-video' }
    expect(videoParameters(wan, { size: '16:9', seconds: '5' }).durations)
      .toEqual(Array.from({ length: 29 }, (_, i) => String(i + 2)))
    expect(videoParameters(channels[2], { size: '16:9', seconds: '17' }).seconds).toBe('17')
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

describe('canvas image settings', () => {
  it('passes only capabilities of the chosen model and validates GIF settings', () => {
    const config = { ...profile, supportsGif: true, resolutionOptions: { '16:9': [{ value: '2k', label: '2K' }] } }
    const settings = { gif: { frames: '12', duration: '100' }, watermark: 'off' as const, seed: '7' }
    const still = imageOutput(config, 'full', '16:9', settings, 2, true)
    expect(still.single).toBe(false)
    expect(still.request).toEqual({ resolution: '2k' })
    const gif = imageOutput(config, 'full', '16:9', settings, 0, true)
    expect(gif.single).toBe(true)
    expect(gif.request.output).toEqual({ format: 'gif', frameCount: 12, frameDurationMs: 100 })
    expect(imageOutput(config, 'full', '16:9', { gif: { frames: '99', duration: '7' } }, 0, true).issue).toBeTruthy()
  })

  it('requires exact references for workflows and accepts seed zero', () => {
    const config = { ...profile, provider: 'comfyui' as const, workflows: [{ name: 'edit', seed: true, images: 2, size: true }] }
    expect(imageOutput(config, 'edit', '16:9', { seed: '0' }, 2, false).request.seed).toBe(0)
    expect(imageOutput(config, 'edit', '16:9', {}, 1, false).issue).toBeTruthy()
    expect(imageOutput(config, 'edit', '16:9', { seed: '-1' }, 2, false).issue).toBeTruthy()
    expect(imageOutput({ ...profile, provider: 'dashscope' }, 'edit', '16:9', {}, 4, false).issue).toBeTruthy()
    const qwenTokenPlan: StudioProviderProfile = {
      ...profile, provider: 'qwen-token-plan', model: 'wan2.7-image-pro',
      ratioOptions: [{ value: '1:1', label: '1:1' }, { value: '16:9', label: '16:9' }],
      qualityOptions: [{ value: '1K', label: '1K' }, { value: '2K', label: '2K' }],
      defaultRatio: '1:1', defaultQuality: '1K',
      modelOptions: [{ value: 'qwen-image-3.0-pro', label: 'qwen-image-3.0-pro' }, { value: 'wan2.7-image-pro', label: 'wan2.7-image-pro' }],
      modelCapabilities: {
        'qwen-image-3.0-pro': { ratioOptions: [{ value: '1:1', label: '1:1' }], qualityOptions: [{ value: '512', label: '512' }, { value: '1K', label: '1K' }, { value: '2K', label: '2K' }], defaultRatio: '1:1', defaultQuality: '1K' },
        'wan2.7-image-pro': { ratioOptions: [{ value: '1:1', label: '1:1' }, { value: '16:9', label: '16:9' }], qualityOptions: [{ value: '1K', label: '1K' }, { value: '2K', label: '2K' }], defaultRatio: '1:1', defaultQuality: '1K' },
      },
    }
    const qwenChoice = activeImageChoice(imageModelChoices([qwenTokenPlan], 'generate'), { generationTarget: 'qwen-token-plan', generationModel: 'qwen-image-3.0-pro' }, 'qwen-token-plan')
    expect(qwenChoice?.profile.modelOptions?.map(option => option.value)).toEqual(['qwen-image-3.0-pro', 'wan2.7-image-pro'])
    expect(qwenChoice && studioProfileForModel(qwenChoice.profile, qwenChoice.model).ratioOptions.map(option => option.value)).toEqual(['1:1'])
    const wanChoice = activeImageChoice(imageModelChoices([qwenTokenPlan], 'generate'), { generationTarget: 'qwen-token-plan', generationModel: 'wan2.7-image-pro' }, 'qwen-token-plan')
    expect(wanChoice && studioProfileForModel(wanChoice.profile, wanChoice.model).ratioOptions.map(option => option.value)).toEqual(['1:1', '16:9'])
  })

  it('keeps two models on one channel distinct and requests one output per model', () => {
    const targets = imageModelChoices([profile], 'generate').map(c => compareOutput(c,
      { provider: 'openai', model: 'full', ratio: '16:9', count: 4 }, 0, true))
    expect(targets.map(t => t?.options.model)).toEqual(['fast', 'full'])
    expect(targets.map(t => t?.options.count)).toEqual([1, 1])
  })
})

it('joins only the exact workspace asset, preserving explicit next-generation settings', () => {
  const item = { id: 'asset', provider: 'openai-compat', channel: 'east', model: 'm', aspectRatio: '1:1',
    imageSize: '2K', seed: 0, resolution: '1024x1024', prompt: 'cat', createdAt: 1, workspaceId: 'ws', attachment: { attachmentId: 'cat' } }
  const node = { id: 'n', type: 'image', position, data: { kind: 'image', src: '', galleryId: 'asset', provider: item.provider, model: 'm' } }
  const before = canvasTasks([], [], [item as never], 'ws')
  const after = canvasTasks([node as never], [], [item as never], 'ws')
  expect(after).toHaveLength(1)
  expect(after[0]?.image).toMatchObject(before[0]!.image!)
  expect(after[0]?.image).toMatchObject({ ratio: '1:1', quality: '2K', generationTarget: 'openai-compat:east', imageSettings: { seed: '0' } })
  expect(canvasTasks([node as never], [], [item as never], 'other')[0]?.image?.quality).toBeUndefined()
  for (const imageSettings of [undefined, { inheritSaved: false }, { inheritSaved: false, seed: '9' }]) {
    const reset = structuredClone({ ...node, data: { ...node.data, imageSettings } })
    expect(canvasTasks([reset as never], [], [item as never], 'ws')[0]?.image?.imageSettings).toEqual(imageSettings)
  }
  const edited = { ...node, data: { ...node.data, ratio: '3:4', quality: '1K', generationTarget: 'openai-compat:west', imageSettings: { seed: '8' } } }
  expect(canvasTasks([edited as never], [], [item as never], 'ws')[0]?.image).toMatchObject({
    ratio: '3:4', quality: '1K', generationTarget: 'openai-compat:west', imageSettings: { seed: '8', resolution: item.resolution },
  })
})

describe('canvas storyboard', () => {
  const input = { prompt: 'dawn', provider: 'dashscope' as const, size: '16:9', shots: ['bridge', 'street'], shotSeconds: [5, 10] }
  const channel = channels[1]!
  it('checks declared formats on all manual and linked frame slots, updating with the channel', () => {
    const kling = { ...channel, provider: 'kling' as const, model: 'kling-4.0' }
    const wan = { ...channel, provider: 'dashscope' as const, model: 'wan3.0-video' }
    const webp = { mediaType: 'image/webp' } as never
    const png = { mediaType: 'image/png' } as never
    const clip = { prompt: 'hat', size: '16:9', seconds: '5' }
    for (const request of [{ ...clip, firstFrame: webp }, { ...clip, firstFrame: png, lastFrame: webp },
      { ...input, shotFrames: [null, webp] }, { ...clip, reference: webp }]) {
      expect(videoIssue(request, kling, true)).toMatch(/WebP.*JPEG.*PNG/)
    }
    expect(videoIssue(clip, kling, true, { firstFrame: true, mediaTypes: ['image/webp'] })).toContain('JPEG')
    expect(videoIssue({ ...clip, firstFrame: png }, kling, true)).toBe('')
    expect(videoIssue({ ...clip, firstFrame: webp }, wan, true)).toBe('')
    expect(videoIssue({ ...clip, firstFrame: webp }, { ...wan, model: 'custom', capabilities: { frames: 'first', reference: false } }, true)).toBe('')
  })

  it('combines a connected frame with a manual frame only in the other slot', () => {
    const wan = { ...channel, model: 'wan3.0-video' }
    const image = { attachmentId: 'frame', mediaType: 'image/png' as const, width: 256, height: 256, name: 'frame.png', size: 1024 }
    const clip = { prompt: 'blink', size: '16:9', seconds: '2' }
    expect(videoIssue({ ...clip, lastFrame: image }, wan, true, { firstFrame: true })).toBe('')
    expect(videoIssue({ ...clip, firstFrame: image }, wan, true, { lastFrame: true })).toBe('')
    expect(videoIssue({ ...clip, firstFrame: image }, wan, true, { firstFrame: true })).toBeTruthy()
    expect(videoIssue(clip, wan, true, { lastFrame: true })).toBeTruthy()
    expect(videoIssue({ ...clip, reference: image }, wan, true, { firstFrame: true })).toBeTruthy()
    expect(videoIssue(input, wan, true, { firstFrame: true, lastFrame: true })).toBeTruthy()
  })
  it('round-trips timing without sending the single-clip seconds field', () => {
    const draft = draftFromInput(input)
    expect(draft.seconds).toBe('15')
    const payload = clipInput(draft, channel, input.prompt, input.size, '5')
    expect(payload).toEqual(input)
    expect(videoIssue(payload, channel, false)).toBe('')
    expect(videoIssue({ ...payload, shotSeconds: [6, 9] }, channel, false)).toBeTruthy()
    expect(videoIssue({ ...payload, shotFrames: [null] }, channel, false)).toBeTruthy()
  })

  it('keeps automatic clip length separate from a fixed or default duration', () => {
    const automatic = { prompt: 'dawn', provider: channel.provider, size: '16:9' }
    const draft = draftFromInput(automatic)
    const params = videoParameters(channel, draft)
    expect(params.seconds).toBe('')
    expect(clipInput(draft, channel, draft.prompt, params.size, params.seconds)).toEqual(automatic)
  })

  it('reuses unchanged shots only for the original model', () => {
    const reuse = { id: 'p', revision: 1, model: 'wan', indices: [0, 1], input }
    expect(reusableShots(reuse, { ...input, shots: ['bridge', 'new'] }, 'wan')).toEqual([0])
    expect(reusableShots(reuse, { ...input, prompt: 'sunset' }, 'wan')).toEqual([])
    expect(reusableShots(reuse, input, 'other')).toEqual([])
  })

  it('renders shot count on the submit action, without generating on selection', () => {
    const html = render({ id: 'vid', type: 'video', position, data: {
      kind: 'video', title: 'plan', status: 'idle', ...draftFromInput(input),
    } })
    expect(html).toContain('生成 2 镜')
    expect(html).toContain('15s')
    expect(html).not.toContain('视频时长')
  })

  it('reuses submitted video settings even after a node is edited', () => {
    const rows = canvasTasks([
      { id: 'vid', type: 'video', position, data: { kind: 'video', title: 'clip', status: 'processing',
        planId: 'saved', prompt: 'unsent revision', size: '9:16', seconds: '5' } },
    ], [{ ...input, planId: 'saved', task_id: 'job', status: 'failed', warnings: [], elapsed_seconds: 10,
      model: 'wan', createdAt: 1, resumable: true, error: 'interrupted' }])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ state: 'failed', resume: true, video: { prompt: 'dawn', size: '16:9',
      seconds: '15', story: { shotSeconds: [5, 10] } } })
  })

  it('distinguishes failed and active tasks from unsubmitted nodes', () => {
    const rows = canvasTasks([
      { id: 'draft', type: 'video', position, data: { kind: 'video', title: 'off', status: 'idle', ...draftFromInput(input) } },
      { id: 'active', type: 'video', position, data: { kind: 'video', title: 'busy', status: 'processing', ...draftFromInput(input) } },
      { id: 'failed', type: 'image', position, data: { kind: 'image', src: '', naturalWidth: 100, naturalHeight: 100,
        prompt: 'storm', generating: { startedAt: 42, error: 'no image' } } },
    ], [])
    expect(rows.map(r => [r.nodeId, r.state])).toEqual([['active', 'running'], ['failed', 'failed']])
  })
})
