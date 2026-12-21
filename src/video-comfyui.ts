import { comfyUIRequestedSize, prepareComfyUIWorkflow, type ComfyUISize } from './comfyui-workflow.js'
import { record, videoHttp, videoId, VideoTaskFailed, type Json, type VideoApi, type VideoApiOptions } from './video-api.js'

export const COMFYUI_SECONDS_PLACEHOLDER = '{{seconds}}'
const DEFAULT_SECONDS = 5
const HISTORY_BYTES = 16 * 1024 * 1024

const FRAMES: Record<string, ComfyUISize> = {
  '16:9': { width: 1280, height: 720 }, '9:16': { width: 720, height: 1280 }, '1:1': { width: 960, height: 960 },
  '4:3': { width: 1088, height: 832 }, '3:4': { width: 832, height: 1088 },
}

export function comfyVideoFrame(size?: string): ComfyUISize {
  const text = size?.trim()
  if (!text) return FRAMES['16:9']!
  if (!text.includes(':')) return comfyUIRequestedSize(text, undefined)!
  const frame = FRAMES[text]
  if (!frame) throw new Error(`ComfyUI video size "${text}" is not supported; use one of ${Object.keys(FRAMES).join(', ')} or WIDTHxHEIGHT`)
  return frame
}

function withSeconds(value: unknown, seconds: number): unknown {
  if (typeof value === 'string') return value === COMFYUI_SECONDS_PLACEHOLDER ? seconds : value.replaceAll(COMFYUI_SECONDS_PLACEHOLDER, String(seconds))
  if (Array.isArray(value)) return value.map(item => withSeconds(item, seconds))
  const fields = record(value)
  return fields ? Object.fromEntries(Object.entries(fields).map(([key, item]) => [key, withSeconds(item, seconds)])) : value
}

// SaveVideo lists files under images, Video Combine under gifs.
function savedVideo(outputs: unknown): { file?: Json; other?: string } {
  let other: string | undefined
  for (const node of Object.values(record(outputs) ?? {})) {
    for (const key of ['images', 'gifs', 'videos']) {
      const files: unknown = record(node)?.[key]
      for (const file of Array.isArray(files) ? files.map(record) : []) {
        if (typeof file?.filename !== 'string' || (file.type ?? 'output') !== 'output') continue
        if (/\.mp4$/i.test(file.filename)) return { file }
        other ??= file.filename
      }
    }
  }
  return other ? { other } : {}
}

/** Run an imported API workflow that saves one MP4. */
export function comfyVideoApi(options: Omit<VideoApiOptions, 'key'> & { workflowJson: string }): VideoApi {
  const http = videoHttp({ ...options, key: '' })
  return {
    async submit({ prompt, size, seconds }, signal) {
      const workflow = withSeconds(prepareComfyUIWorkflow(options.workflowJson, prompt, undefined, undefined, comfyVideoFrame(size)), Number(seconds) || DEFAULT_SECONDS)
      const data = await http.json('Submit ComfyUI workflow', http.base + '/prompt', signal, { body: { prompt: workflow } })
      return { id: videoId(data.prompt_id), status: 'queued', warnings: [] }
    },
    async poll(id, signal) {
      const history = await http.json('Poll ComfyUI history', http.base + '/history/' + encodeURIComponent(id), signal, {}, HISTORY_BYTES)
      const entry = record(history[id])
      if (!entry) return { status: 'queued', warnings: [] }
      const status = record(entry.status)
      if (status?.status_str === 'error') throw new VideoTaskFailed('ComfyUI workflow failed: ' + http.clean(JSON.stringify(status.messages ?? status)))
      const { file, other } = savedVideo(entry.outputs)
      if (!file) {
        if (status?.completed !== true) return { status: 'processing', warnings: [] }
        throw new Error('ComfyUI workflow finished without an MP4 output' + (other ? ` (found ${http.clean(other)})` : '') + '. Save H.264 MP4 with SaveVideo or Video Combine.')
      }
      const query = new URLSearchParams({ filename: String(file.filename), subfolder: typeof file.subfolder === 'string' ? file.subfolder : '', type: 'output' })
      return { status: 'completed', warnings: [], url: http.base + '/view?' + query.toString() }
    },
    download: (_id, signal, url) => http.fetchUrl(url, signal),
  }
}
