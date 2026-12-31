import type { Context } from '@deepseek-ai/cordis'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { editDashScopeImage, generateDashScopeImage } from '../src/dashscope.js'
import { Config, resolveProvider } from '../src/config.js'
import { requireApiKey, resolveApiKey } from '../src/credentials.js'
import {
  CLOUD_CREDENTIAL_REFS,
  DEFAULT_QWEN_TOKEN_PLAN_ENDPOINT,
  DEFAULT_QWEN_TOKEN_PLAN_MODEL,
  QWEN_TOKEN_PLAN_API_KEY_ENV,
} from '../src/shared.js'

const signal = new AbortController().signal
const png = Buffer.from('iVBORw0KGgo=', 'base64')

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

function response(url: string, image = 'https://result.example/generated.png') {
  return vi.fn(async (input: string | URL | Request, _init?: RequestInit) => {
    if (String(input) === url) return Response.json({ output: { choices: [{ message: { content: [{ image }] } }] } })
    if (String(input) === image) return new Response(png, { headers: { 'content-type': 'image/png' } })
    throw new Error(`Unexpected URL ${String(input)}`)
  })
}

describe('Qwen Token Plan defaults', () => {
  it('uses its own credential, model and native endpoint without changing DashScope', () => {
    expect(resolveProvider({ provider: 'qwen-token-plan' })).toEqual({
      provider: 'qwen-token-plan',
      apiKeyEnv: QWEN_TOKEN_PLAN_API_KEY_ENV,
      model: DEFAULT_QWEN_TOKEN_PLAN_MODEL,
      baseURL: DEFAULT_QWEN_TOKEN_PLAN_ENDPOINT,
      imageSize: '1024*1024',
    })
    expect(DEFAULT_QWEN_TOKEN_PLAN_ENDPOINT).toBe('https://token-plan.maas.qianwenaiapi.com/api/v1')
    expect(resolveProvider({ provider: 'dashscope' })).toMatchObject({ apiKeyEnv: 'DASHSCOPE_API_KEY', endpoint: 'https://dashscope.aliyuncs.com/api/v1', model: 'qwen-image-3.0' })
    expect(CLOUD_CREDENTIAL_REFS['qwen-token-plan']).toBe('QWEN_TOKEN_PLAN_API_KEY')
    // The plan configuration validates through the runtime schema, and both
    // settings fields are volatile so the host settings service accepts UI writes.
    const schema = Config({ provider: 'qwen-token-plan' })
    const modelField = (schema as unknown as { qwenTokenPlanModel: { get(): unknown } }).qwenTokenPlanModel
    const endpointField = (schema as unknown as { qwenTokenPlanEndpoint: { get(): unknown } }).qwenTokenPlanEndpoint
    expect(modelField.get()).toBe(DEFAULT_QWEN_TOKEN_PLAN_MODEL)
    expect(endpointField.get()).toBe(DEFAULT_QWEN_TOKEN_PLAN_ENDPOINT)
    const json = (Config as unknown as { toJSON(): { refs: Record<string, { meta?: { volatile?: boolean }; dict?: Record<string, number> }> } }).toJSON()
    const rootRef = (Config as unknown as { uid: number }).uid
    const rootDict = json.refs[String(rootRef)]?.dict
    for (const field of ['qwenTokenPlanModel', 'qwenTokenPlanEndpoint'] as const) {
      expect(rootDict?.[field], field).toBeTypeOf('number')
      expect(json.refs[String(rootDict?.[field])]?.meta?.volatile, field).toBe(true)
    }
  })

  it('reads the host vault first, then the plan environment variable', async () => {
    const env = { QWEN_TOKEN_PLAN_API_KEY: '  plan-env  ', DASHSCOPE_API_KEY: 'separate-payg' }
    const resolve = vi.fn(async () => ({ value: 'plan-vault' }))
    const ctx = { credentials: { resolve } } as unknown as Context
    expect(await resolveApiKey(ctx, 'qwen-token-plan', undefined, env)).toBe('plan-vault')
    resolve.mockResolvedValue({ value: '  ' })
    expect(await resolveApiKey(ctx, 'qwen-token-plan', undefined, env)).toBe('plan-env')
    resolve.mockResolvedValue(undefined)
    expect(await resolveApiKey(ctx, 'qwen-token-plan', undefined, { QWEN_TOKEN_PLAN_API_KEY: '   ' })).toBeUndefined()
    expect(await resolveApiKey(ctx, 'dashscope', undefined, env)).toBeUndefined()
    vi.stubEnv(QWEN_TOKEN_PLAN_API_KEY_ENV, '')
    try {
      await expect(requireApiKey(ctx, 'qwen-token-plan', 'generate_image')).rejects.toThrow('QWEN_TOKEN_PLAN_API_KEY')
    } finally {
      vi.unstubAllEnvs()
    }
    resolve.mockImplementation(async (name: string) => ({ value: name === credentialRef(QWEN_TOKEN_PLAN_API_KEY_ENV) ? 'plan-ambient-host' : '' }))
    expect(await resolveApiKey(ctx, 'qwen-token-plan', undefined, env)).toBe('plan-ambient-host')
  })
})

describe('Qwen Token Plan native images', () => {
  it.each([
    ['generate', generateDashScopeImage],
    ['edit', editDashScopeImage],
  ] as const)('uses the plan host and native payload for %s', async (operation, call) => {
    const url = `${DEFAULT_QWEN_TOKEN_PLAN_ENDPOINT}/services/aigc/multimodal-generation/generation`
    const fetchMock = response(url)
    vi.stubGlobal('fetch', fetchMock)
    const result = await call({
      apiKey: 'plan-key', endpoint: DEFAULT_QWEN_TOKEN_PLAN_ENDPOINT, model: 'qwen-image-3.0-pro', prompt: 'Russian folk illustration',
      size: '1536x1024', maxBytes: 1024 * 1024, signal, tokenPlanCatalog: true,
      ...(operation === 'edit' ? { sourceImages: [{ data: Uint8Array.from([137, 80, 78, 71]), mediaType: 'image/png' as const }] } : {}),
    })
    expect(result).toEqual({ data: new Uint8Array(png), mediaType: 'image/png' })
    const [submit, init] = fetchMock.mock.calls[0]!
    expect(submit).toBe(url)
    expect(init?.headers).toEqual({ 'content-type': 'application/json', authorization: 'Bearer plan-key' })
    const body = JSON.parse(String(init?.body))
    expect(body.model).toBe('qwen-image-3.0-pro')
    expect(body.input.messages).toHaveLength(1)
    expect(body.parameters.size).toBe('1536*1024')
    if (operation === 'edit') {
      expect(body.input.messages[0].content).toEqual([{ image: 'data:image/png;base64,iVBORw==' }, { text: 'Russian folk illustration' }])
    } else {
      expect(body.input.messages[0].content).toEqual([{ text: 'Russian folk illustration' }])
    }
    expect(init?.method).toBe('POST')
  })

  it('does not download an inline image response through a second network request', async () => {
    const fetchMock = vi.fn(async () => Response.json({ output: { choices: [{ message: { content: [{ image: `data:image/png;base64,${png.toString('base64')}` }] } }] } }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(generateDashScopeImage({ apiKey: 'plan-key', endpoint: DEFAULT_QWEN_TOKEN_PLAN_ENDPOINT, model: 'wan2.7-image-pro', prompt: 'fish', maxBytes: 1024, signal, tokenPlanCatalog: true }))
      .resolves.toEqual({ data: new Uint8Array(png), mediaType: 'image/png' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('decodes an inline image with an uppercase BASE64 header', async () => {
    const fetchMock = vi.fn(async () => Response.json({ output: { choices: [{ message: { content: [{ image: `data:image/png;BASE64,${png.toString('base64')}` }] } }] } }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(generateDashScopeImage({ apiKey: 'plan-key', endpoint: DEFAULT_QWEN_TOKEN_PLAN_ENDPOINT, model: 'wan2.7-image-pro', prompt: 'fish', maxBytes: 1024, signal, tokenPlanCatalog: true }))
      .resolves.toEqual({ data: new Uint8Array(png), mediaType: 'image/png' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('rejects an unsupported plan model before the network', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(generateDashScopeImage({ apiKey: 'plan-key', endpoint: DEFAULT_QWEN_TOKEN_PLAN_ENDPOINT, model: 'qwen-image-3.0', prompt: 'fish', maxBytes: 1024, signal, tokenPlanCatalog: true }))
      .rejects.toThrow('Unsupported Qwen Token Plan image model qwen-image-3.0')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
