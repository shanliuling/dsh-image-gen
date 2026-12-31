import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { apply } from '../src/index.js'
import { imageToolContext } from '../src/image-tool-context.js'
import { DEFAULT_QWEN_TOKEN_PLAN_ENDPOINT, QWEN_TOKEN_PLAN_API_KEY_ENV } from '../src/shared.js'

const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const endpoint = `${DEFAULT_QWEN_TOKEN_PLAN_ENDPOINT}/services/aigc/multimodal-generation/generation`
const resultUrl = 'https://result.example/qwen.png'
const ref: ImageAttachmentRef = { attachmentId: 'sha256:test' as ImageAttachmentRef['attachmentId'], mediaType: 'image/png', bytes: 8, width: 8, height: 8, name: 'reference.png' }

function harness(resolve: (name: string) => { value?: string } | undefined) {
  const tools: ToolDefinition[] = []
  const resolveCredential = vi.fn(async (name: string) => resolve(name))
  const saveImage = vi.fn(async () => ({ ...ref, attachmentId: 'sha256:output' as ImageAttachmentRef['attachmentId'] }))
  const ctx = {
    tools: { register: (tool: ToolDefinition) => { tools.push(tool) } },
    effect: (setup: () => unknown) => setup(),
    inject: () => {},
    get: () => undefined,
    on: () => () => {},
    credentials: { resolve: resolveCredential },
    attachments: { imageLimits: { maxImageBytes: 1024 * 1024, mediaTypes: ['image/png'] }, readImage: vi.fn(async () => ({ ref, data: png })), saveImage },
    logger: { warn: vi.fn() },
  } as unknown as Context
  return { ctx, tools, resolveCredential, saveImage }
}

function calls() {
  const fetchMock = vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
    if (String(url) === endpoint) return Response.json({ output: { choices: [{ message: { content: [{ image: resultUrl }] } }] } })
    if (String(url) === resultUrl) return new Response(png, { headers: { 'content-type': 'image/png' } })
    throw new Error(`Unexpected host: ${new URL(String(url)).origin}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function execFor(cwd?: string) {
  const workspace = cwd === undefined ? {} : { cwd }
  return {
    signal: new AbortController().signal,
    agent: { session: { header: workspace, deriveMessages: () => [{ source: { kind: 'user' }, content: [{ type: 'image', attachment: ref }] }] } },
  } as never
}

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

describe('Qwen Token Plan image tools', () => {
  it('reuses the plan credential and exposes generation and editing as separate supported operations', async () => {
    const credentials = calls()
    const { ctx, tools, resolveCredential } = harness(name => ({ value: name === QWEN_TOKEN_PLAN_API_KEY_ENV ? 'sk-sp-test' : 'do-not-use-other-key' }))
    apply(ctx, { provider: 'qwen-token-plan', saveToWorkspace: false })
    for (const name of ['generate_image', 'generate_images', 'edit_image']) {
      expect(toolByName(tools, name).parameters.properties.provider.enum).toContain('qwen-token-plan')
    }
    await toolByName(tools, 'generate_image').execute({ prompt: 'акварельный кот', aspect_ratio: '3:4' }, execFor())
    await toolByName(tools, 'generate_images').execute({ prompts: ['рыба', 'птица'], size: '1536x1024' }, execFor())
    await toolByName(tools, 'edit_image').execute({ prompt: 'сделай небо синим' }, execFor())

    const requests = credentials.mock.calls.filter(([url]) => String(url) === endpoint)
    expect(requests).toHaveLength(4)
    expect(requests.every(([, init]) => init?.headers && (init.headers as { authorization: string }).authorization === 'Bearer sk-sp-test')).toBe(true)
    expect(JSON.parse(String(requests[0]![1]?.body))).toMatchObject({ model: 'qwen-image-3.0-pro', input: { messages: [{ content: [{ text: 'акварельный кот' }] }] }, parameters: { size: '864*1152' } })
    expect(JSON.parse(String(requests[3]![1]?.body)).input.messages[0].content).toEqual([{ image: `data:image/png;base64,${png.toString('base64')}` }, { text: 'сделай небо синим' }])
    expect(resolveCredential.mock.calls.every(([name]) => name === QWEN_TOKEN_PLAN_API_KEY_ENV)).toBe(true)
  })

  it('switches to the plan host on a tool call and never uses the fallback OpenAI-style route', async () => {
    const credentials = calls()
    const { ctx, tools, resolveCredential } = harness(name => ({ value: name === QWEN_TOKEN_PLAN_API_KEY_ENV ? 'sk-sp-test' : 'separate-dashscope-key' }))
    apply(ctx, { provider: 'dashscope', saveToWorkspace: false })
    await toolByName(tools, 'generate_image').execute({ prompt: 'рыба', provider: 'qwen-token-plan', model: 'wan2.7-image-pro' }, execFor())
    const [url, init] = credentials.mock.calls[0]!
    expect(url).toBe(endpoint)
    expect(JSON.parse(String(init?.body)).model).toBe('wan2.7-image-pro')
    expect(resolveCredential).toHaveBeenCalledWith(QWEN_TOKEN_PLAN_API_KEY_ENV)
  })

  it('does not claim success without the plan key or with an unrelated provider key', async () => {
    vi.stubEnv(QWEN_TOKEN_PLAN_API_KEY_ENV, '')
    const fetchMock = calls()
    const { ctx, tools } = harness(name => name === 'DASHSCOPE_API_KEY' ? { value: 'separate-dashscope-key' } : undefined)
    apply(ctx, { provider: 'qwen-token-plan', saveToWorkspace: false })
    try {
      await expect(toolByName(tools, 'generate_image').execute({ prompt: 'рыба' }, execFor())).rejects.toThrow('QWEN_TOKEN_PLAN_API_KEY')
      await expect(toolByName(tools, 'edit_image').execute({ prompt: 'рыба' }, execFor())).rejects.toThrow('QWEN_TOKEN_PLAN_API_KEY')
    } finally {
      vi.unstubAllEnvs()
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('saves a generated plan image in the selected workspace', async () => {
    calls()
    const directory = await mkdtemp(join(tmpdir(), 'qwen-token-plan-test-'))
    try {
      const { ctx, tools } = harness(name => ({ value: name === QWEN_TOKEN_PLAN_API_KEY_ENV ? 'sk-sp-test' : undefined }))
      apply(ctx, { provider: 'qwen-token-plan' })
      const value = await toolByName(tools, 'generate_image').execute({ prompt: 'рыба' }, execFor(directory)) as { savedTo?: string; provider: string; model: string }
      expect(value.provider).toBe('qwen-token-plan')
      expect(value.model).toBe('qwen-image-3.0-pro')
      expect(value.savedTo).toMatch(/[\\/]dsh-image-gen[\\/]images[\\/].*\.png$/)
      expect(await readFile(value.savedTo!)).toEqual(png)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('reports no provider host or credential in the model prompt context', () => {
    const line = imageToolContext({ provider: 'qwen-token-plan', qwenTokenPlanModel: 'qwen-image-3.0-pro' } as never)
    expect(line).toContain('generation model: "qwen-image-3.0-pro"')
    expect(line).toContain('Qwen Token Plan uses size for an exact output')
    expect(line).not.toContain('qianwenaiapi')
    expect(line).not.toContain('qwencloudapi')
    expect(line).not.toContain('sk-sp-')
  })
})

function toolByName(tools: ToolDefinition[], name: string): ToolDefinition {
  const tool = tools.find(tool => tool.name === name)
  if (!tool) throw new Error(`missing ${name}`)
  return tool
}
