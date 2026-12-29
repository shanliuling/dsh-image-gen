import { describe, expect, it } from 'vitest'
import type { StudioProviderProfile } from '../src/shared.js'
import { buildMaskEditRequest, ERASE_PROMPT, isSafetyRejection, markImage, maskFromAlpha, pickEditRatio, redrawPrompt } from '../src/client/mask-edit.js'
import type { RgbaImage } from '../src/client/mask-composite.js'

function profile(overrides: Partial<StudioProviderProfile>): StudioProviderProfile {
  return {
    provider: 'chatgpt-sub',
    label: 'ChatGPT',
    model: 'gpt-image-2.6-flare',
    configured: true,
    supportsEditing: true,
    ratioOptions: [{ value: 'auto', label: 'auto' }, { value: '1:1', label: '1:1' }],
    qualityOptions: [{ value: 'auto', label: 'auto' }],
    defaultRatio: 'auto',
    defaultQuality: 'auto',
    ...overrides,
  }
}

const form = {
  provider: 'chatgpt-sub' as const,
  model: 'gpt-image-2.6-flare',
  quality: 'auto',
  resolution: '1K',
  generationQuality: '__default__',
}

describe('pickEditRatio', () => {
  it('prefers a matching fixed ratio over auto', () => {
    expect(pickEditRatio(['1:1', 'auto', '3:2'], 1536, 1024)).toBe('3:2')
  })

  it('uses auto when no fixed ratio matches', () => {
    expect(pickEditRatio(['1:1', 'auto', '3:2'], 1080, 1920)).toBe('auto')
  })

  it('picks the nearest ratio inside the aspect tolerance', () => {
    expect(pickEditRatio(['1:1', '3:2', '2:3'], 1536, 1024)).toBe('3:2')
  })
})

describe('redrawPrompt', () => {
  it('inserts the trimmed instruction into the fixed redraw prompt', () => {
    expect(redrawPrompt('换成一朵粉色的小花')).toBe('图中有一块半透明红色标记。只修改红色标记覆盖的区域：换成一朵粉色的小花。新内容的整个轮廓必须完全落在红色标记的范围以内，宁可画小一些也不要超出边界。同时去掉红色标记本身，让修改后的内容和周围自然衔接。除此之外，画面里其他所有内容、构图和尺寸都保持完全不变。')
  })

  it('strips one trailing Chinese or ASCII sentence punctuation mark', () => {
    for (const input of ['换成松树。', '换成松树.', '换成松树！', '换成松树!']) {
      expect(redrawPrompt(input)).toContain('区域：换成松树。新内容')
      expect(redrawPrompt(input)).not.toContain('松树。。')
      expect(redrawPrompt(input)).not.toContain('松树.。')
    }
  })

  it('trims surrounding whitespace', () => {
    expect(redrawPrompt('  换成松树  ')).toContain('区域：换成松树。新内容')
  })
})

describe('isSafetyRejection', () => {
  it('matches safety and content-policy rejection messages', () => {
    expect(isSafetyRejection('codex HTTP 400: Your request was rejected by the safety system. If you believe this was a mistake, try rephrasing.')).toBe(true)
    expect(isSafetyRejection('moderation_blocked')).toBe(true)
    expect(isSafetyRejection('content_policy_violation')).toBe(true)
    expect(isSafetyRejection('content policy violation')).toBe(true)
    expect(isSafetyRejection('safety_violation')).toBe(true)
  })

  it('does not match ordinary upstream failures', () => {
    expect(isSafetyRejection('fetch failed')).toBe(false)
    expect(isSafetyRejection('HTTP 400: invalid size')).toBe(false)
  })
})

describe('buildMaskEditRequest', () => {
  it('uses the matching fixed ratio for a subscription-like profile', () => {
    const built = buildMaskEditRequest(profile({}), form, { width: 1254, height: 1254 }, 'png-data', ERASE_PROMPT)
    expect(built).toEqual({
      ok: true,
      request: {
        mode: 'edit',
        provider: 'chatgpt-sub',
        model: 'gpt-image-2.6-flare',
        prompt: ERASE_PROMPT,
        ratio: '1:1',
        quality: 'auto',
        references: [{ mediaType: 'image/png', data: 'png-data', name: 'mask-edit-marked.png' }],
      },
    })
  })

  it('fills channel, resolution, and generation quality for an openai-compatible profile', () => {
    const compat = profile({
      provider: 'openai-compat',
      channel: 'default',
      ratioOptions: ['1:1', '3:2', '2:3'].map(value => ({ value, label: value })),
      qualityOptions: [{ value: 'standard', label: 'standard' }],
      defaultRatio: '1:1',
      defaultQuality: 'standard',
      resolutionOptions: {
        '1:1': [{ value: 'standard', label: 'standard' }],
        '3:2': [{ value: 'standard', label: 'standard' }],
        '2:3': [{ value: 'standard', label: 'standard' }],
      },
      defaultResolution: 'standard',
      generationQualityOptions: ['__default__', 'auto', 'low'].map(value => ({ value, label: value })),
      defaultGenerationQuality: '__default__',
    })
    const compatForm = { ...form, provider: 'openai-compat' as const, quality: 'standard', resolution: 'standard', generationQuality: 'low' }
    const built = buildMaskEditRequest(compat, compatForm, { width: 1254, height: 1254 }, 'png-data', ERASE_PROMPT)
    expect(built.ok).toBe(true)
    if (built.ok) {
      expect(built.request.ratio).toBe('1:1')
      expect(built.request.channel).toBe('default')
      expect(built.request.resolution).toBe('standard')
      expect(built.request.generationQuality).toBe('low')
    }
  })

  it('picks 3:2 for a 1536 by 1024 image on fixed-ratio compatible channels', () => {
    const compat = profile({
      provider: 'openai-compat',
      channel: 'default',
      ratioOptions: ['1:1', '3:2', '2:3'].map(value => ({ value, label: value })),
    })
    const built = buildMaskEditRequest(compat, { ...form, provider: 'openai-compat' }, { width: 1536, height: 1024 }, 'png-data', ERASE_PROMPT)
    expect(built.ok).toBe(true)
    if (built.ok) expect(built.request.ratio).toBe('3:2')
  })

  it('rejects an image ratio outside the fixed-ratio tolerance', () => {
    const compat = profile({
      provider: 'openai-compat',
      ratioOptions: ['1:1', '3:2', '2:3'].map(value => ({ value, label: value })),
    })
    expect(buildMaskEditRequest(compat, { ...form, provider: 'openai-compat' }, { width: 1080, height: 1920 }, 'png-data', ERASE_PROMPT)).toEqual({ ok: false, reason: 'ratio-unsupported' })
  })

  it('rejects providers that do not support editing', () => {
    expect(buildMaskEditRequest(profile({ supportsEditing: false }), form, { width: 1254, height: 1254 }, 'png-data', ERASE_PROMPT)).toEqual({ ok: false, reason: 'editing-unsupported' })
  })

  it('uses the supplied prompt', () => {
    const built = buildMaskEditRequest(profile({}), form, { width: 1254, height: 1254 }, 'png-data', 'custom redraw prompt')
    expect(built.ok).toBe(true)
    if (built.ok) expect(built.request.prompt).toBe('custom redraw prompt')
  })
})

describe('mask image helpers', () => {
  it('composites the red mark over the source alpha and leaves unpainted bytes unchanged', () => {
    const original: RgbaImage = {
      width: 2,
      height: 1,
      data: new Uint8ClampedArray([100, 200, 50, 77, 1, 2, 3, 4]),
    }
    const marked = markImage(original, { width: 2, height: 1, data: new Uint8Array([255, 0]) })
    expect(Array.from(marked)).toEqual([224, 40, 10, 175, 1, 2, 3, 4])
    expect(Array.from(original.data)).toEqual([100, 200, 50, 77, 1, 2, 3, 4])
  })

  it('makes the red mark visible over fully transparent pixels', () => {
    const original: RgbaImage = {
      width: 1,
      height: 1,
      data: new Uint8ClampedArray([0, 0, 0, 0]),
    }
    const marked = markImage(original, { width: 1, height: 1, data: new Uint8Array([255]) })
    expect(Array.from(marked)).toEqual([255, 0, 0, 140])
  })

  it('preserves exported alpha coverage in mask bytes', () => {
    const image: RgbaImage = {
      width: 3,
      height: 1,
      data: new Uint8ClampedArray([0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 255]),
    }
    expect(Array.from(maskFromAlpha(image).data)).toEqual([0, 1, 255])
  })
})

describe('buildMaskEditRequest with ComfyUI workflows', () => {
  const comfy = profile({
    provider: 'comfyui',
    label: 'ComfyUI',
    model: 'txt2img',
    ratioOptions: [{ value: '1:1', label: '1:1' }],
    qualityOptions: [{ value: 'workflow', label: 'workflow' }],
    defaultRatio: '1:1',
    defaultQuality: 'workflow',
    workflows: [
      { name: 'txt2img', images: 0, size: true },
      { name: 'pair', images: 2, size: false },
      { name: 'inpaint', images: 1, size: false },
      { name: 'alternate', images: 1, size: false },
    ],
  })

  it('sends the first workflow that takes a reference image instead of the text-to-image pick', () => {
    const result = buildMaskEditRequest(comfy, { ...form, provider: 'comfyui', model: 'txt2img', quality: 'workflow' }, { width: 64, height: 64 }, 'AAAA', 'erase')
    expect(result.ok && result.request.model).toBe('inpaint')
  })

  it('keeps a picked workflow that already takes a reference image', () => {
    const result = buildMaskEditRequest(comfy, { ...form, provider: 'comfyui', model: 'alternate', quality: 'workflow' }, { width: 64, height: 64 }, 'AAAA', 'erase')
    expect(result.ok && result.request.model).toBe('alternate')
  })

  it('rejects workflows requiring multiple inputs when no single-image option exists', () => {
    const multi = { ...comfy, workflows: [{ name: 'pair', images: 2, size: false }] }
    expect(buildMaskEditRequest(multi, { ...form, provider: 'comfyui', model: 'pair' }, { width: 64, height: 64 }, 'AAAA', 'erase'))
      .toEqual({ ok: false, reason: 'editing-unsupported' })
  })
})
