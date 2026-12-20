import { MAX_VIDEO_BYTES, record, videoHttp, videoRatio, videoStatus, type VideoApi, type VideoApiOptions } from './video-api.js'

export function omniEndpoint(base: string): URL {
  const endpoint = new URL(base.trim())
  if (!/\/interactions\/?$/.test(endpoint.pathname)) endpoint.pathname = '/v1beta/interactions'
  endpoint.search = ''
  return endpoint
}

/**
 * Gemini Omni on the Interactions API. The documented call is synchronous and
 * returns the MP4 inline, so one request spans the whole task.
 */
export function omniApi(options: VideoApiOptions & { signal: AbortSignal }): VideoApi {
  const http = videoHttp({ ...options, base: omniEndpoint(options.base).href })
  let run: Promise<Buffer> | undefined
  let settled: { error?: unknown } | undefined
  return {
    async submit({ prompt, model, size, seconds, extra, reference }) {
      const ratio = videoRatio(size)
      const format: Record<string, unknown> = { type: 'video', ...(ratio ? { aspect_ratio: ratio } : {}), ...(seconds ? { duration: seconds + 's' } : {}), ...extra }
      const requestedRatio = format.aspect_ratio
      if (requestedRatio !== undefined && requestedRatio !== '16:9' && requestedRatio !== '9:16') {
        throw new Error('Gemini Omni video supports aspect_ratio 16:9 or 9:16.')
      }
      const resolution = format.resolution
      if (typeof resolution === 'string') {
        const normalized = resolution.toLowerCase()
        format.resolution = normalized
        if (!['360p', '720p', '1080p', '4k'].includes(normalized)) {
          throw new Error('Gemini Omni video resolution must be 360p, 720p, 1080p or 4k.')
        }
      }
      if (format.delivery !== undefined) {
        throw new Error('Gemini Omni video currently uses inline delivery. Omit response_format.delivery.')
      }
      const input = reference ? [
        { type: 'text', text: prompt },
        { type: 'image', data: reference.data, mime_type: reference.mediaType },
      ] : prompt
      const task = reference ? 'image_to_video' : 'text_to_video'
      run = http.json('Generate video', http.base, options.signal, {
        headers: { 'x-goog-api-key': options.key }, body: {
          model,
          input,
          generation_config: { video_config: { task } },
          response_format: format,
        },
      }, Math.ceil(MAX_VIDEO_BYTES * 1.4)).then(data => {
        if (videoStatus(data.status) !== 'completed') throw new Error('Video generation failed: ' + http.clean(data.error ? http.detail(data) : 'status ' + String(data.status)))
        const steps = Array.isArray(data.steps) ? data.steps : []
        const parts = steps.flatMap(step => { const content = record(step)?.content; return Array.isArray(content) ? content.map(record) : [] })
        const video = parts.find(part => part?.type === 'video' && typeof part.data === 'string' && part.data.length > 0)
        if (!video) throw new Error('Gemini returned no inline video')
        return Buffer.from(video.data as string, 'base64')
      })
      run.then(() => { settled = {} }, (error: unknown) => { settled = { error } })
      return { id: 'interaction', status: 'processing', warnings: [] }
    },
    async poll() {
      if (settled?.error) throw settled.error
      return { status: settled ? 'completed' : 'processing', warnings: [] }
    },
    async download() {
      if (!run) throw new Error('Video task was not submitted')
      const data = await run
      return (async function* () { yield data })()
    },
  }
}
