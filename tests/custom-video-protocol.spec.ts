import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  customVideoEndpoint,
  customVideoProtocolCapabilities,
  renderCustomVideoBody,
  renderCustomVideoPollBody,
  validateCustomVideoProtocol,
} from '../src/custom-video-protocol.js'
import { customVideoApi, VideoTaskFailed } from '../src/video-api.js'
import { validateCustomChannelProposalInput } from '../src/custom-channel-tool.js'
import { frameProblem, videoCapability } from '../src/video-capabilities.js'
import { checkVideoFrames } from '../src/video-reference.js'

afterEach(() => {
  vi.restoreAllMocks()
})

const siliconFlowVideoProtocol = {
  submitPath: 'video/submit',
  submitBody: {
    model: '{{model}}',
    prompt: '{{prompt}}',
    image_size: '{{size}}',
    duration: '{{seconds}}',
    image: '{{firstFrame}}',
  },
  taskIdPath: 'requestId',
  pollMethod: 'POST' as const,
  pollPath: 'video/status',
  pollBody: { requestId: '{{id}}' },
  statusPath: 'status',
  errorPath: 'reason',
  videoUrlPath: 'results.videos.0.url',
}

describe('custom-video-protocol', () => {
  it('validates GET/POST async video templates and rejects unsafe values', () => {
    expect(validateCustomVideoProtocol(siliconFlowVideoProtocol)).toEqual(siliconFlowVideoProtocol)
    expect(validateCustomVideoProtocol({ pollPath: '/tasks/{{id}}', pollMethod: 'get' as 'GET' }))
      .toEqual({ pollPath: 'tasks/{{id}}', pollMethod: 'GET' })
    expect(validateCustomVideoProtocol({})).toBeUndefined()
    expect(validateCustomVideoProtocol(undefined)).toBeUndefined()

    expect(() => validateCustomVideoProtocol({ submitPath: '../evil' })).toThrow()
    expect(() => validateCustomVideoProtocol({ submitPath: 'videos/{{id}}' })).toThrow()
    expect(() => validateCustomVideoProtocol({ pollPath: 'videos/{{other}}' })).toThrow()
    expect(() => validateCustomVideoProtocol({ pollPath: 'https://evil.example/status' })).toThrow()
    expect(() => validateCustomVideoProtocol({ pollMethod: 'DELETE' })).toThrow()
    expect(() => validateCustomVideoProtocol({ unknown: 1 })).toThrow()
    expect(() => validateCustomVideoProtocol(JSON.parse('{"submitBody":{"__proto__":{"a":1}}}'))).toThrow()
    expect(() => validateCustomVideoProtocol({ videoUrlPath: 'a.__proto__.b' })).toThrow()
  })

  it('enforces HTTPS and same origin for video endpoints', () => {
    expect(customVideoEndpoint('https://api.example.com/v1', 'video/submit'))
      .toBe('https://api.example.com/v1/video/submit')
    expect(customVideoEndpoint('https://api.example.com/v1', 'tasks/{{id}}', 'a/b'))
      .toBe('https://api.example.com/v1/tasks/a%2Fb')
    expect(() => customVideoEndpoint('http://api.example.com/v1', 'video/submit')).toThrow()
    expect(() => customVideoEndpoint('https://api.example.com/v1', 'tasks/{{id}}', '')).toThrow()
  })

  it('renders typed submit and poll templates and omits missing optional fields', () => {
    expect(renderCustomVideoBody(siliconFlowVideoProtocol.submitBody, {
      model: 'Wan-AI/Wan2.2-T2V-A14B',
      prompt: 'waves on a beach',
      size: '16:9',
      ratio: '16:9',
      seconds: 5,
      secondsText: '5',
    })).toEqual({
      model: 'Wan-AI/Wan2.2-T2V-A14B',
      prompt: 'waves on a beach',
      image_size: '16:9',
      duration: 5,
    })

    expect(renderCustomVideoPollBody(siliconFlowVideoProtocol.pollBody, 'req-123'))
      .toEqual({ requestId: 'req-123' })
  })

  it('executes POST-poll SiliconFlow-style submit -> InProgress -> Succeed -> download', async () => {
    const mp4Bytes = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])
    let pollCount = 0
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const href = String(url)
      if (href === 'https://api.relay.example/v1/video/submit') {
        expect(init?.method).toBe('POST')
        return Response.json({ requestId: 'req-1' })
      }
      if (href === 'https://api.relay.example/v1/video/status') {
        expect(init?.method).toBe('POST')
        expect(JSON.parse(String(init?.body))).toEqual({ requestId: 'req-1' })
        pollCount++
        if (pollCount === 1) return Response.json({ status: 'InProgress' })
        return Response.json({
          status: 'Succeed',
          results: { videos: [{ url: 'https://cdn.example/out.mp4' }] },
        })
      }
      if (href === 'https://cdn.example/out.mp4') {
        return new Response(mp4Bytes, { headers: { 'content-type': 'video/mp4' } })
      }
      throw new Error(`Unexpected URL: ${href}`)
    })

    const api = customVideoApi({
      base: 'https://api.relay.example/v1',
      key: 'secret-key',
      protocol: siliconFlowVideoProtocol,
    })
    const signal = new AbortController().signal
    const submitted = await api.submit({
      model: 'Wan-AI/Wan2.2-T2V-A14B',
      prompt: 'a cat',
      size: '16:9',
      seconds: '5',
    }, signal)
    expect(submitted).toEqual({ id: 'req-1', status: 'queued', warnings: [] })

    const firstPoll = await api.poll('req-1', signal)
    expect(firstPoll).toEqual({ status: 'processing', warnings: [] })

    const done = await api.poll('req-1', signal)
    expect(done).toEqual({ status: 'completed', warnings: [], url: 'https://cdn.example/out.mp4' })

    const received: Uint8Array[] = []
    for await (const chunk of await api.download('req-1', signal, done.url)) received.push(chunk)
    expect(Buffer.concat(received)).toEqual(Buffer.from(mp4Bytes))
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('executes GET-poll and throws VideoTaskFailed with custom errorPath', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const href = String(url)
      if (href === 'https://api.relay.example/v1/videos/generations') {
        return Response.json({ data: { id: 'task-2', state: 'pending' } })
      }
      if (href === 'https://api.relay.example/v1/tasks/task-2') {
        return Response.json({ state: 'FAILED', detail: { reason: 'content policy' } })
      }
      throw new Error(`Unexpected URL: ${href}`)
    })

    const api = customVideoApi({
      base: 'https://api.relay.example/v1',
      key: 'secret-key',
      protocol: {
        submitPath: 'videos/generations',
        taskIdPath: 'data.id',
        pollMethod: 'GET',
        pollPath: 'tasks/{{id}}',
        statusPath: 'state',
        errorPath: 'detail.reason',
      },
    })
    const signal = new AbortController().signal
    const submitted = await api.submit({ model: 'm1', prompt: 'p' }, signal)
    expect(submitted.id).toBe('task-2')
    await expect(api.poll('task-2', signal)).rejects.toThrow(VideoTaskFailed)
    await expect(api.poll('task-2', signal)).rejects.toThrow('content policy')
  })

  it('accepts video-only and combined image+video proposals and rejects empty proposals', () => {
    const videoOnly = validateCustomChannelProposalInput({
      channel_id: 'sf-video',
      label: 'SF Video',
      base_url: 'https://api.siliconflow.cn/v1',
      video_model: 'Wan-AI/Wan2.2-T2V-A14B',
      video_protocol: siliconFlowVideoProtocol,
    })
    expect(videoOnly.model).toBeUndefined()
    expect(videoOnly.videoModel).toBe('Wan-AI/Wan2.2-T2V-A14B')
    expect(videoOnly.videoProtocol).toEqual(siliconFlowVideoProtocol)

    const combined = validateCustomChannelProposalInput({
      channel_id: 'agnes-ai',
      label: 'Agnes AI',
      base_url: 'https://api.agnes-ai.cn/v1',
      model: 'agnes-image-2.5-flash',
      video_model: 'agnes-video-2.5',
      video_base_url: 'https://video.agnes-ai.cn/v1/',
      video_protocol: { submitPath: 'videos', pollPath: 'videos/{{id}}' },
    })
    expect(combined.model).toBe('agnes-image-2.5-flash')
    expect(combined.videoModel).toBe('agnes-video-2.5')
    expect(combined.videoBaseURL).toBe('https://video.agnes-ai.cn/v1')

    expect(() => validateCustomChannelProposalInput({
      channel_id: 'empty',
      label: 'Empty',
      base_url: 'https://api.example.com/v1',
    })).toThrow()
  })

  it('derives video frame and reference capabilities from custom submitBody placeholders', () => {
    expect(customVideoProtocolCapabilities(undefined)).toBeUndefined()
    expect(customVideoProtocolCapabilities({
      submitBody: { model: '{{model}}', prompt: '{{prompt}}' },
    })).toBeUndefined()
    expect(customVideoProtocolCapabilities(siliconFlowVideoProtocol)).toEqual({
      frames: 'first',
      reference: false,
    })
    expect(customVideoProtocolCapabilities({
      submitBody: { first: '{{first_frame}}', last: '{{last_frame}}' },
    })).toEqual({
      frames: 'first-last',
      reference: false,
    })
    expect(customVideoProtocolCapabilities({
      submitBody: { ref: '{{reference}}' },
    })).toEqual({
      frames: 'none',
      reference: true,
    })
    expect(customVideoProtocolCapabilities({
      submitBody: { images: '{{images}}' },
    })).toEqual({
      frames: 'first-last',
      reference: true,
    })
    // Image placeholders are only substituted when they occupy the entire string value.
    expect(customVideoProtocolCapabilities({
      submitBody: { image: 'prefix {{firstFrame}}' },
    })).toBeUndefined()
    expect(customVideoProtocolCapabilities({
      submitBody: { end: 'prefix {{last_frame}}' },
    })).toBeUndefined()
    expect(customVideoProtocolCapabilities({
      submitBody: { ref: 'data:{{reference}}' },
    })).toBeUndefined()
    expect(customVideoProtocolCapabilities({
      submitBody: { imgs: 'wrap {{images}}' },
    })).toBeUndefined()

    // Without customProtocol, openai-compat keeps frames/reference disabled.
    expect(videoCapability('openai-compat', 'any-model')).toBeUndefined()
    expect(frameProblem('openai-compat', 'any-model', { first: true })).toBeDefined()

    // With customProtocol, capability check and checkVideoFrames allow declared slots.
    const cap = videoCapability('openai-compat', 'any-model', siliconFlowVideoProtocol)
    expect(cap?.frames).toBe('first')
    expect(cap?.reference).toBe(false)
    expect(frameProblem('openai-compat', 'any-model', { first: true }, siliconFlowVideoProtocol)).toBeUndefined()
    expect(frameProblem('openai-compat', 'any-model', { first: true, last: true }, siliconFlowVideoProtocol)).toBeDefined()
    expect(frameProblem('openai-compat', 'any-model', { reference: true }, siliconFlowVideoProtocol)).toBeDefined()

    const ref = { attachmentId: 'att-1', mediaType: 'image/png' as const, bytes: 128, width: 512, height: 512 }
    expect(() => checkVideoFrames({ firstFrame: ref }, 'openai-compat', 'any-model', siliconFlowVideoProtocol)).not.toThrow()
    expect(() => checkVideoFrames({ firstFrame: ref }, 'openai-compat', 'any-model')).toThrow()
  })

  it('validates sizeMap, resolves mapped pixel dimensions on submit, and accepts InQueue status', async () => {
    const protocol = validateCustomVideoProtocol({
      submitPath: 'video/submit',
      sizeMap: {
        '16:9': '1280X720',
        '9:16': '720x1280',
        '1:1': '960x960',
      },
      submitBody: {
        model: '{{model}}',
        prompt: '{{prompt}}',
        image_size: '{{size}}',
        ratio: '{{ratio}}',
        width: '{{width}}',
        height: '{{height}}',
      },
      taskIdPath: 'requestId',
      pollMethod: 'POST',
      pollPath: 'video/status',
      pollBody: { requestId: '{{id}}' },
      statusPath: 'status',
      errorPath: 'reason',
      videoUrlPath: 'results.videos.0.url',
    })
    expect(protocol?.sizeMap).toEqual({
      '16:9': '1280x720',
      '9:16': '720x1280',
      '1:1': '960x960',
    })
    expect(() => validateCustomVideoProtocol({ sizeMap: { wide: '1280x720' } })).toThrow()
    expect(() => validateCustomVideoProtocol({ sizeMap: { '16:9': '{{size}}' } })).toThrow()

    let pollCount = 0
    const recorded: Array<{ url: string; body: Record<string, unknown> }> = []
    const api = customVideoApi({
      base: 'https://api.siliconflow.cn/v1',
      key: 'sk-test',
      protocol: protocol!,
      transport: {
        fetch: async (input, init) => {
          const url = String(input)
          const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
          recorded.push({ url, body })
          if (url.endsWith('/video/submit')) {
            return new Response(JSON.stringify({ requestId: 'req-1', status: 'InQueue' }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            })
          }
          pollCount += 1
          if (pollCount === 1) {
            return new Response(JSON.stringify({ status: 'InProgress' }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            })
          }
          return new Response(JSON.stringify({
            status: 'Succeed',
            results: { videos: [{ url: 'https://cdn.example.com/out.mp4' }] },
          }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        },
      },
    })

    const signal = new AbortController().signal
    const submitted = await api.submit({ model: 'Wan-AI/Wan2.2-I2V-A14B', prompt: 'hello', size: '16:9' }, signal)
    expect(submitted).toEqual({ id: 'req-1', status: 'queued', warnings: [] })
    expect(recorded[0]).toEqual({
      url: 'https://api.siliconflow.cn/v1/video/submit',
      body: {
        model: 'Wan-AI/Wan2.2-I2V-A14B',
        prompt: 'hello',
        image_size: '1280x720',
        ratio: '16:9',
        width: 1280,
        height: 720,
      },
    })

    expect(await api.poll('req-1', signal)).toEqual({ status: 'processing', warnings: [] })
    expect(await api.poll('req-1', signal)).toEqual({
      status: 'completed',
      warnings: [],
      url: 'https://cdn.example.com/out.mp4',
    })
    expect(recorded[1]).toEqual({
      url: 'https://api.siliconflow.cn/v1/video/status',
      body: { requestId: 'req-1' },
    })
  })
})
