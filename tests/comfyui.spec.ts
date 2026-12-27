import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { editComfyUIImage, generateComfyUIImage } from '../src/comfyui.js'
import { COMFYUI_ASPECT_RATIOS, comfyUIRequestedSize, comfyUIWorkflowSlots, inspectVideoWorkflow, prepareComfyUIWorkflow, validateComfyUIWorkflowJson, videoWorkflowStatus } from '../src/comfyui-workflow.js'

const WORKFLOW = JSON.stringify({
  6: {
    class_type: 'CLIPTextEncode',
    inputs: { text: '{{prompt}}', seed: '{{seed}}' },
  },
})

const LEGACY_WORKFLOW = JSON.stringify({
  6: {
    class_type: 'CLIPTextEncode',
    inputs: { text: 'masterpiece, %prompt%', seed: '%seed%' },
  },
})

const EDIT_WORKFLOW = JSON.stringify({
  1: { class_type: 'LoadImage', inputs: { image: '{{image}}', upload: 'image' } },
  6: { class_type: 'CLIPTextEncode', inputs: { text: '{{prompt}}' } },
})

function options(overrides: Partial<Parameters<typeof generateComfyUIImage>[0]> = {}): Parameters<typeof generateComfyUIImage>[0] {
  return {
    baseURL: 'http://127.0.0.1:8188',
    workflowJson: WORKFLOW,
    prompt: 'rainy neon street',
    timeoutMs: 5_000,
    maxBytes: 1024,
    signal: new AbortController().signal,
    ...overrides,
  }
}

function editOptions(overrides: Partial<Parameters<typeof editComfyUIImage>[0]> = {}): Parameters<typeof editComfyUIImage>[0] {
  return {
    baseURL: 'http://127.0.0.1:8188',
    workflowJson: EDIT_WORKFLOW,
    prompt: 'cyberpunk restyle',
    sourceImages: [{ data: new Uint8Array([1, 2, 3]), mediaType: 'image/png' }],
    timeoutMs: 5_000,
    maxBytes: 1024,
    signal: new AbortController().signal,
    ...overrides,
  }
}

describe('ComfyUI video outputs', () => {
  it.each([
    ['SaveVideo', { format: 'auto' }, 'video'],
    ['SaveVideo', { format: 'mp4' }, 'video'],
    ['VHS_VideoCombine', { format: 'video/h264-mp4', save_output: true }, 'video'],
    ['VideoCombine', { format: 'video/h264-mp4', save_output: false }, 'no-video'],
    ['VHS_VideoCombine', { format: 'image/gif' }, 'no-video'],
    ['SaveVideo', { format: 'webm' }, 'no-video'],
    ['SaveImage', { filename_prefix: 'SaveVideo' }, 'no-video'],
    ['PreviewImage', {}, 'no-video'],
    ['MyMovieWriter', {}, 'custom'],
  ] as const)('classifies %s with %j', (class_type, inputs, result) => {
    expect(inspectVideoWorkflow(JSON.stringify({ ...JSON.parse(WORKFLOW), 7: { class_type, inputs } }))).toBe(result)
  })

  it('requires an output node and permits a preview alongside an MP4', () => {
    expect(inspectVideoWorkflow(WORKFLOW)).toBe('no-video')
    expect(inspectVideoWorkflow(EDIT_WORKFLOW)).toBe('image-input')
    const entry = { name: 'x', json: 'invalid' }
    expect(videoWorkflowStatus(entry)).toBe('invalid')
    entry.json = JSON.stringify({ ...JSON.parse(WORKFLOW), 7: { class_type: 'PreviewImage', inputs: {} }, 8: { class_type: 'SaveVideo', inputs: {} } })
    expect(videoWorkflowStatus(entry)).toBe('video')
  })

  it('keeps an unknown saver eligible when a preview node is also present', () => {
    const workflow = {
      ...JSON.parse(WORKFLOW),
      7: { class_type: 'PreviewImage', inputs: {} },
      8: { class_type: 'MyMovieWriter', inputs: {} },
    }
    expect(inspectVideoWorkflow(JSON.stringify(workflow))).toBe('custom')
  })
})

describe('ComfyUI workflow preparation', () => {
  it('injects prompt text and a numeric seed without mutating the imported JSON', () => {
    const prepared = prepareComfyUIWorkflow(WORKFLOW, 'a red panda', 42)
    expect(prepared).toEqual({
      6: {
        class_type: 'CLIPTextEncode',
        inputs: { text: 'a red panda', seed: 42 },
      },
    })
    expect(WORKFLOW).toContain('{{prompt}}')
  })

  it('rejects UI or API workflows that do not expose the prompt placeholder', () => {
    expect(() => validateComfyUIWorkflowJson(JSON.stringify({ 1: { inputs: { text: 'fixed' } } })))
      .toThrow('must contain {{prompt}}')
    expect(() => validateComfyUIWorkflowJson(JSON.stringify({ nodes: [{ widgets_values: ['{{prompt}}'] }] })))
      .toThrow('must contain {{prompt}}')
  })

  it('accepts legacy %prompt% and %seed% placeholders embedded in longer text', () => {
    const prepared = prepareComfyUIWorkflow(LEGACY_WORKFLOW, 'a red panda', 7)
    expect(prepared).toEqual({
      6: {
        class_type: 'CLIPTextEncode',
        inputs: { text: 'masterpiece, a red panda', seed: 7 },
      },
    })
  })

  it('injects the uploaded image name into the single image input when editing', () => {
    const prepared = prepareComfyUIWorkflow(EDIT_WORKFLOW, 'cyberpunk restyle', 7, 'stored/source.png')
    expect(prepared).toEqual({
      1: { class_type: 'LoadImage', inputs: { image: 'stored/source.png', upload: 'image' } },
      6: { class_type: 'CLIPTextEncode', inputs: { text: 'cyberpunk restyle' } },
    })
  })

  it('accepts the legacy %image% placeholder for editing', () => {
    const workflow = JSON.stringify({
      1: { class_type: 'LoadImage', inputs: { image: '%image%' } },
      6: { class_type: 'CLIPTextEncode', inputs: { text: '{{prompt}}' } },
    })
    expect(prepareComfyUIWorkflow(workflow, 'p', 1, 'up.png')).toMatchObject({
      1: { inputs: { image: 'up.png' } },
    })
  })

  it('treats {{image}} inside a text input as plain text during generation', () => {
    const workflow = JSON.stringify({
      6: { class_type: 'CLIPTextEncode', inputs: { text: '{{prompt}} with {{image}} inside' } },
    })
    const prepared = prepareComfyUIWorkflow(workflow, 'p', 1) as { 6: { inputs: { text: string } } }
    expect(prepared[6].inputs.text).toBe('p with {{image}} inside')
  })

  it('fails an edit when the workflow has no image placeholder', () => {
    expect(() => prepareComfyUIWorkflow(WORKFLOW, 'p', 1, 'up.png'))
      .toThrow('must contain a {{image}} image input')
  })

  it('fills several image placeholders in node order (#117)', () => {
    const workflow = JSON.stringify({
      1: { class_type: 'LoadImage', inputs: { image: '{{image}}' } },
      2: { class_type: 'LoadImageMask', inputs: { image: '%image%' } },
      6: { class_type: 'CLIPTextEncode', inputs: { text: '{{prompt}}' } },
    })
    expect(() => validateComfyUIWorkflowJson(workflow)).not.toThrow()
    expect(comfyUIWorkflowSlots(workflow)).toEqual({ images: 2, size: false, seed: false })
    const prepared = prepareComfyUIWorkflow(workflow, 'p', 1, ['first.png', 'second.png']) as Record<string, { inputs: { image: string } }>
    expect(prepared[1]?.inputs.image).toBe('first.png')
    expect(prepared[2]?.inputs.image).toBe('second.png')
  })

  it('fails an edit whose image count does not match the placeholders', () => {
    const workflow = JSON.stringify({
      1: { class_type: 'LoadImage', inputs: { image: '{{image}}' } },
      2: { class_type: 'LoadImage', inputs: { image: '{{image}}' } },
      6: { class_type: 'CLIPTextEncode', inputs: { text: '{{prompt}}' } },
    })
    expect(() => prepareComfyUIWorkflow(workflow, 'p', 1, 'up.png'))
      .toThrow('has 2 {{image}} image input(s) but this call has 1 source image(s)')
    expect(() => prepareComfyUIWorkflow(EDIT_WORKFLOW, 'p', 1, ['a.png', 'b.png']))
      .toThrow('pass exactly 1')
  })

  it('fails a generation whose workflow still contains an image placeholder', () => {
    expect(() => prepareComfyUIWorkflow(EDIT_WORKFLOW, 'p', 1))
      .toThrow('require edit_image')
  })

  it('reports whether a workflow takes a seed, legacy %seed% included', () => {
    const withSeed = JSON.stringify({ 3: { class_type: 'KSampler', inputs: { seed: '{{seed}}' } }, 6: { class_type: 'CLIPTextEncode', inputs: { text: '{{prompt}}' } } })
    const legacy = JSON.stringify({ 3: { class_type: 'KSampler', inputs: { noise_seed: '%seed%' } }, 6: { class_type: 'CLIPTextEncode', inputs: { text: '{{prompt}}' } } })
    const embedded = JSON.stringify({ 6: { class_type: 'CLIPTextEncode', inputs: { text: '{{prompt}} seed={{seed}}' } } })
    const none = JSON.stringify({ 3: { class_type: 'KSampler', inputs: { seed: 42 } }, 6: { class_type: 'CLIPTextEncode', inputs: { text: '{{prompt}}' } } })
    expect(comfyUIWorkflowSlots(withSeed).seed).toBe(true)
    expect(comfyUIWorkflowSlots(legacy).seed).toBe(true)
    expect(comfyUIWorkflowSlots(embedded).seed).toBe(true)
    expect(comfyUIWorkflowSlots(none).seed).toBe(false)
  })

  it('injects width and height as numbers, defaulting to 1024 (#97)', () => {
    const workflow = JSON.stringify({
      5: { class_type: 'EmptyLatentImage', inputs: { width: '{{width}}', height: '{{height}}', batch_size: 1 } },
      6: { class_type: 'CLIPTextEncode', inputs: { text: '{{prompt}} at {{width}}x{{height}}' } },
    })
    expect(comfyUIWorkflowSlots(workflow)).toEqual({ images: 0, size: true, seed: false })
    const sized = prepareComfyUIWorkflow(workflow, 'p', 1, undefined, { width: 1344, height: 768 }) as Record<string, { inputs: Record<string, unknown> }>
    expect(sized[5]?.inputs).toEqual({ width: 1344, height: 768, batch_size: 1 })
    expect(sized[6]?.inputs.text).toBe('p at 1344x768')
    const fallback = prepareComfyUIWorkflow(workflow, 'p', 1) as Record<string, { inputs: Record<string, unknown> }>
    expect(fallback[5]?.inputs).toMatchObject({ width: 1024, height: 1024 })
  })

  it('maps a size or an aspect ratio to a frame', () => {
    expect(comfyUIRequestedSize('1536x640', undefined)).toEqual({ width: 1536, height: 640 })
    expect(comfyUIRequestedSize(' 800 × 600 ', undefined)).toEqual({ width: 800, height: 600 })
    expect(comfyUIRequestedSize(undefined, '16:9')).toEqual({ width: 1344, height: 768 })
    expect(comfyUIRequestedSize(undefined, undefined)).toBeUndefined()
    expect(() => comfyUIRequestedSize('2K', undefined)).toThrow('must be WIDTHxHEIGHT')
    expect(() => comfyUIRequestedSize('10x10', undefined)).toThrow('between 64 and 8192')
    expect(() => comfyUIRequestedSize(undefined, '7:3')).toThrow('not supported')
  })
})

describe('ComfyUI image generation', () => {
  beforeEach(() => { vi.restoreAllMocks() })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('submits, polls, downloads, and returns the first final output image', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ prompt_id: 'job-1' }), { status: 200, headers: { 'content-type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        'job-1': {
          status: { status_str: 'success', completed: true },
          outputs: {
            preview: { images: [{ filename: 'preview.png', subfolder: '', type: 'temp' }] },
            save: { images: [{ filename: 'final.png', subfolder: 'images', type: 'output' }] },
          },
        },
      }), { status: 200, headers: { 'content-type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-type': 'image/png' } }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await generateComfyUIImage(options())

    expect(result).toMatchObject({ data: new Uint8Array([1, 2, 3]), mediaType: 'image/png' })
    expect(result.seed).toBeTypeOf('number')
    const submitted = JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit | undefined)?.body)) as { prompt: { 6: { inputs: { text: string } } } }
    expect(submitted.prompt[6].inputs.text).toBe('rainy neon street')
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe('http://127.0.0.1:8188/history/job-1')
    expect(String(fetchMock.mock.calls[2]?.[0])).toContain('/view?filename=final.png&subfolder=images&type=output')
  })

  it('reports workflow validation errors returned by ComfyUI', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'bad node' }), { status: 400 })))
    await expect(generateComfyUIImage(options())).rejects.toThrow('ComfyUI rejected the workflow (400)')
  })

  it('reports when the configured ComfyUI server cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    await expect(generateComfyUIImage(options())).rejects.toThrow('Could not connect to ComfyUI at http://127.0.0.1:8188')
  })

  it('surfaces a failed ComfyUI job instead of waiting until timeout', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ prompt_id: 'job-failed' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        'job-failed': { status: { status_str: 'error', completed: true, messages: ['node execution failed'] } },
      }), { status: 200 })))
    await expect(generateComfyUIImage(options())).rejects.toThrow('ComfyUI workflow failed')
  })

  it('reports a completed job that has no image output', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ prompt_id: 'job-empty' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        'job-empty': { status: { status_str: 'success', completed: true }, outputs: {} },
      }), { status: 200 })))
    await expect(generateComfyUIImage(options())).rejects.toThrow('completed without an output image')
  })

  it('honours cancellation before making a request', async () => {
    const controller = new AbortController()
    controller.abort(new Error('cancelled'))
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(generateComfyUIImage(options({ signal: controller.signal }))).rejects.toThrow('cancelled')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('enforces one timeout across submission, polling, and download', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ prompt_id: 'job-slow' }), { status: 200 }))
      .mockImplementation(async () => new Response('{}', { status: 200 })))

    const pending = generateComfyUIImage(options({ timeoutMs: 1_000 }))
    const assertion = expect(pending).rejects.toThrow('timed out after 1000 ms')
    await vi.advanceTimersByTimeAsync(1_001)
    await assertion
  })
})

describe('ComfyUI image editing', () => {
  beforeEach(() => { vi.restoreAllMocks() })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  function editFetchMock(uploadResponse: Response): ReturnType<typeof vi.fn> {
    return vi.fn()
      .mockResolvedValueOnce(uploadResponse)
      .mockResolvedValueOnce(new Response(JSON.stringify({ prompt_id: 'job-1' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        'job-1': {
          status: { status_str: 'success', completed: true },
          outputs: { save: { images: [{ filename: 'final.png', subfolder: '', type: 'output' }] } },
        },
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(new Uint8Array([7, 8, 9]), { status: 200, headers: { 'content-type': 'image/png' } }))
  }

  it('uploads the source image, injects its stored name, and returns the edited image', async () => {
    const fetchMock = editFetchMock(new Response(JSON.stringify({ name: 'source.png', subfolder: '', type: 'input' }), { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await editComfyUIImage(editOptions())

    expect(result).toMatchObject({ data: new Uint8Array([7, 8, 9]), mediaType: 'image/png' })
    expect(result.seed).toBeTypeOf('number')
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe('http://127.0.0.1:8188/upload/image')
    const uploadInit = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined
    expect(uploadInit?.method).toBe('POST')
    expect(uploadInit?.body).toBeInstanceOf(FormData)
    const submitted = JSON.parse(String((fetchMock.mock.calls[1]?.[1] as RequestInit | undefined)?.body)) as {
      prompt: { 1: { inputs: { image: string } }, 6: { inputs: { text: string } } }
    }
    expect(submitted.prompt[1].inputs.image).toBe('source.png')
    expect(submitted.prompt[6].inputs.text).toBe('cyberpunk restyle')
    expect(String(fetchMock.mock.calls[2]?.[0])).toBe('http://127.0.0.1:8188/history/job-1')
    expect(String(fetchMock.mock.calls[3]?.[0])).toContain('/view?filename=final.png')
  })

  it('joins the subfolder ComfyUI stored the upload under', async () => {
    const fetchMock = editFetchMock(new Response(JSON.stringify({ name: 'source.png', subfolder: 'uploads' }), { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)

    await editComfyUIImage(editOptions())

    const submitted = JSON.parse(String((fetchMock.mock.calls[1]?.[1] as RequestInit | undefined)?.body)) as {
      prompt: { 1: { inputs: { image: string } } }
    }
    expect(submitted.prompt[1].inputs.image).toBe('uploads/source.png')
  })

  it('rejects unsupported source media types before uploading', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(editComfyUIImage(editOptions({
      sourceImages: [{ data: new Uint8Array([1]), mediaType: 'image/gif' }],
    }))).rejects.toThrow('ComfyUI edit_image accepts PNG, JPEG, or WebP source images; got image/gif')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reports a failed upload with the ComfyUI error body', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('folder missing', { status: 404 })))

    await expect(editComfyUIImage(editOptions())).rejects.toThrow('ComfyUI image upload failed (404): folder missing')
  })

  it('uploads several source images in order and fills each image input', async () => {
    const twoInputs = JSON.stringify({
      1: { class_type: 'LoadImage', inputs: { image: '{{image}}' } },
      2: { class_type: 'LoadImage', inputs: { image: '{{image}}' } },
      6: { class_type: 'CLIPTextEncode', inputs: { text: '{{prompt}}' } },
    })
    const uploaded = (name: string): Response => new Response(JSON.stringify({ name, subfolder: '' }), { status: 200, headers: { 'content-type': 'application/json' } })
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(uploaded('face.png'))
      .mockResolvedValueOnce(uploaded('scene.png'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ prompt_id: 'job-1' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        'job-1': { status: { status_str: 'success', completed: true }, outputs: { save: { images: [{ filename: 'final.png', subfolder: '', type: 'output' }] } } },
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(new Uint8Array([7]), { status: 200, headers: { 'content-type': 'image/png' } }))
    vi.stubGlobal('fetch', fetchMock)

    await editComfyUIImage(editOptions({
      workflowJson: twoInputs,
      sourceImages: [{ data: new Uint8Array([1]), mediaType: 'image/png' }, { data: new Uint8Array([2]), mediaType: 'image/jpeg' }],
    }))

    const submitted = JSON.parse(String((fetchMock.mock.calls[2]?.[1] as RequestInit | undefined)?.body)) as {
      prompt: Record<string, { inputs: { image?: string } }>
    }
    expect(submitted.prompt[1]?.inputs.image).toBe('face.png')
    expect(submitted.prompt[2]?.inputs.image).toBe('scene.png')
  })

  it('reports an upload response without a stored name', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })))

    await expect(editComfyUIImage(editOptions())).rejects.toThrow('returned no name')
  })
})

describe('ComfyUI fixed seeds and ratio buckets', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  function seedFetchMock(): ReturnType<typeof vi.fn> {
    return vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ prompt_id: 'job-seed' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        'job-seed': {
          status: { status_str: 'success', completed: true },
          outputs: { save: { images: [{ filename: 'seed.png', subfolder: '', type: 'output' }] } },
        },
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(new Uint8Array([7, 8, 9]), { status: 200, headers: { 'content-type': 'image/png' } }))
  }

  it('injects a caller-supplied seed so a result can be re-run', async () => {
    const fetchMock = seedFetchMock()
    vi.stubGlobal('fetch', fetchMock)
    const result = await generateComfyUIImage(options({ seed: 987654321 }))
    expect(result.seed).toBe(987654321)
    const submitted = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)).prompt
    expect(submitted[6].inputs.seed).toBe(987654321)
  })

  it('lists every ratio that has a pixel bucket', () => {
    expect(COMFYUI_ASPECT_RATIOS).toEqual(['1:1', '4:3', '3:4', '3:2', '2:3', '5:4', '4:5', '16:9', '9:16', '21:9'])
    for (const ratio of COMFYUI_ASPECT_RATIOS) expect(comfyUIRequestedSize(undefined, ratio)).toBeDefined()
  })
})
