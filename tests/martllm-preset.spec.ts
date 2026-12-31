import { describe, expect, it } from 'vitest'
import { OPENAI_COMPAT_PRESETS, matchOpenAICompatPreset } from '../src/shared.js'

describe('MartLLM OpenAI-compatible preset', () => {
  it('prefills a default model that is in its model list', () => {
    const preset = OPENAI_COMPAT_PRESETS.find(item => item.id === 'martllm')
    expect(preset).toBeDefined()
    expect(preset!.models).toContain(preset!.defaultModel)
    expect(preset!.apiKeyConsoleURL.startsWith('https://martllm.com/')).toBe(true)
  })

  it('matches only the MartLLM v1 endpoint over HTTPS', () => {
    expect(matchOpenAICompatPreset('https://api.martllm.com/v1')?.id).toBe('martllm')
    expect(matchOpenAICompatPreset('https://API.MARTLLM.COM/v1/')?.id).toBe('martllm')
    expect(matchOpenAICompatPreset('http://api.martllm.com/v1')).toBeUndefined()
    expect(matchOpenAICompatPreset('https://api.martllm.com/v2')).toBeUndefined()
    expect(matchOpenAICompatPreset('https://api.martllm.com.evil.example/v1')).toBeUndefined()
  })
})
