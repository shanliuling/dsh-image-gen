import { describe, expect, it, vi } from 'vitest'
import type { ReactElement, ReactNode } from 'react'
import { OPENAI_COMPAT_PRESETS, matchOpenAICompatPreset } from '../src/shared.js'
import { ImageGenerationSettingsCard } from '../src/client/index.js'

const hooks = vi.hoisted(() => ({
  values: [] as unknown[],
  cursor: 0,
  refs: [] as Array<{ current: unknown }>,
  refCursor: 0,
}))

vi.mock('react', async importOriginal => {
  const react = await importOriginal<typeof import('react')>()
  return {
    ...react,
    useId: () => 'test-preset-panel',
    useEffect() {},
    useState(initial: unknown) {
      const index = hooks.cursor++
      if (!(index in hooks.values)) hooks.values[index] = typeof initial === 'function' ? initial() : initial
      return [hooks.values[index], (next: unknown) => {
        hooks.values[index] = typeof next === 'function' ? next(hooks.values[index]) : next
      }]
    },
    useRef(initial: unknown) {
      const index = hooks.refCursor++
      if (!(index in hooks.refs)) hooks.refs[index] = { current: typeof initial === 'function' ? initial() : initial }
      return hooks.refs[index]
    },
  }
})

type Element = ReactElement<Record<string, any>>
function elements(node: ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements)
  if (node === null || typeof node !== 'object' || !('props' in node)) return []
  const element = node as Element
  return [element, ...elements(element.props.children)]
}

describe('OpenDesign Router OpenAI-compatible preset', () => {
  it('matches OpenDesign Router base URLs regardless of trailing slash or casing', () => {
    const preset = OPENAI_COMPAT_PRESETS.find(item => item.id === 'opendesign-router')
    expect(preset).toBeDefined()
    expect(matchOpenAICompatPreset('https://amr-link.open-design.ai/v1')?.id).toBe('opendesign-router')
    expect(matchOpenAICompatPreset('https://AMR-LINK.OPEN-DESIGN.AI/v1/')?.id).toBe('opendesign-router')
    expect(matchOpenAICompatPreset('https://amr-link.open-design.ai/v1?source=test')?.id).toBe('opendesign-router')
    expect(matchOpenAICompatPreset('http://amr-link.open-design.ai/v1')).toBeUndefined()
    expect(matchOpenAICompatPreset('https://amr-link.open-design.ai/v2')).toBeUndefined()
    expect(matchOpenAICompatPreset('https://amr-link.open-design.ai/other')).toBeUndefined()
    expect(matchOpenAICompatPreset('https://relay.example.com/v1')).toBeUndefined()
    expect(matchOpenAICompatPreset('')).toBeUndefined()
    expect(matchOpenAICompatPreset('not-a-url')).toBeUndefined()
  })

  it('fills OpenDesign Router fields and exposes the API key console link when clicked', () => {
    hooks.values = []
    hooks.refs = []
    const preset = OPENAI_COMPAT_PRESETS.find(item => item.id === 'opendesign-router')!
    const props = {
      scope: {
        getSnapshot: () => ({ writable: true, value: {} }),
        subscribe: vi.fn(),
        set: vi.fn(async () => true),
      },
      credentials: {
        describe: vi.fn(async () => ({ ok: true, value: {} })),
        set: vi.fn(async () => ({ ok: true })),
        unset: vi.fn(async () => ({ ok: true })),
      },
      credentialsAvailable: () => true,
      locale: { getSnapshot: () => ({ active: 'zh' }) },
    } as unknown as Parameters<typeof ImageGenerationSettingsCard>[0]

    const render = () => {
      hooks.cursor = 0
      hooks.refCursor = 0
      return ImageGenerationSettingsCard(props)
    }

    const compatRow = () => elements(render()).find(el => el.key === 'openai-compat'
      && el.props.className?.startsWith('dsh-ig-provider-row'))!
    elements(compatRow()).find(el => el.props.className === 'dsh-ig-provider-head')!.props.onClick()

    const presetButton = elements(compatRow()).find(el => el.props['data-compat-preset'] === 'opendesign-router')
    expect(presetButton).toBeDefined()
    presetButton!.props.onClick()

    const updatedNodes = elements(compatRow())
    const inputs = updatedNodes.filter(el => el.type === 'input')
    expect(inputs.some(input => input.props.value === preset.label)).toBe(true)
    expect(inputs.some(input => input.props.value === preset.baseURL)).toBe(true)
    expect(inputs.some(input => input.props.value === preset.defaultModel)).toBe(true)

    const keyLink = updatedNodes.find(el => el.type === 'a' && el.props.href === preset.apiKeyConsoleURL)
    expect(keyLink).toBeDefined()
  })
})
