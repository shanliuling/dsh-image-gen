import { MAX_VIDEO_BYTES, record, videoHttp, videoId, videoRatio, videoStatus, VideoTaskFailed, type Json, type VideoApi, type VideoApiOptions, type VideoState } from './video-api.js'

export function omniEndpoint(base: string): URL {
  const endpoint = new URL(base.trim())
  if (!/\/interactions\/?$/.test(endpoint.pathname)) endpoint.pathname = '/v1beta/interactions'
  endpoint.search = ''
  return endpoint
}

/** A 400 that refuses only the `background` field. The request was not processed. */
function rejectsBackground(cause: unknown): boolean {
  const { status, message } = cause as { status?: number; message?: string }
  return status === 400 && /background/i.test(message ?? '')
}

/**
 * Gemini Omni on the Interactions API. The request runs as a background
 * interaction: the create call returns an interaction ID at once and the video
 * is read from that interaction when it completes, so tracking can stop and
 * continue later without a new paid request. An endpoint that refuses
 * `background` falls back to one synchronous request that returns the MP4
 * inline, which only this process can follow.
 */
export function omniApi(options: VideoApiOptions & { signal: AbortSignal }): VideoApi {
  const http = videoHttp({ ...options, base: omniEndpoint(options.base).href })
  const headers = { 'x-goog-api-key': options.key }
  const limit = Math.ceil(MAX_VIDEO_BYTES * 1.4)
  // The finished interaction carries the whole MP4. Keep it from the poll that
  // saw completion so the download does not transfer it a second time.
  const finished = new Map<string, Buffer>()
  let sync: Promise<Buffer> | undefined
  let settled: { error?: unknown } | undefined

  function video(data: Json): Buffer {
    const steps = Array.isArray(data.steps) ? data.steps : []
    const parts = steps.flatMap(step => { const content = record(step)?.content; return Array.isArray(content) ? content.map(record) : [] })
    const found = parts.find(part => part?.type === 'video' && typeof part.data === 'string' && part.data.length > 0)
    if (!found) throw new VideoTaskFailed('Gemini returned no inline video')
    return Buffer.from(found.data as string, 'base64')
  }

  function failure(data: Json): VideoTaskFailed {
    const errors = Array.isArray(data.errors) ? data.errors.map(entry => record(entry)?.message ?? record(entry)?.code).filter(Boolean).join('; ') : ''
    return new VideoTaskFailed('Video generation failed: ' + http.clean(errors || (data.error ? http.detail(data) : 'status ' + String(data.status))))
  }

  /** Read one interaction. A finished one is cached for the download. */
  function state(id: string, data: Json): VideoState {
    const status = videoStatus(data.status)
    if (status === 'completed') {
      finished.set(id, video(data))
      return { status, warnings: [] }
    }
    // `requires_action`, `incomplete` and other terminal states cannot produce a video.
    if (status === 'queued' || status === 'processing') return { status, warnings: [] }
    throw failure(data)
  }

  const interaction = (id: string, signal: AbortSignal) => http.json('Poll video', http.base + '/' + encodeURIComponent(id), signal, { headers }, limit)

  return {
    async submit({ prompt, model, size, seconds, extra, reference }, signal) {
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
      const body = { model, input, generation_config: { video_config: { task } }, response_format: format }
      let created: Json | undefined
      try {
        created = await http.json('Generate video', http.base, signal, { headers, body: { ...body, background: true } }, limit)
      } catch (cause) {
        if (!rejectsBackground(cause)) throw cause
      }
      if (created) {
        // A relay may ignore `background` and answer with the finished
        // interaction. Without an ID that answer is the only copy of the video.
        const inline = !created.id && videoStatus(created.status) === 'completed'
        const id = inline ? 'interaction' : videoId(created.id)
        return { id, ...state(id, created), ...(inline ? { ephemeral: true } : {}) }
      }
      // The endpoint has no background mode. One request spans the whole task.
      sync = http.json('Generate video', http.base, options.signal, { headers, body }, limit).then(data => {
        if (videoStatus(data.status) !== 'completed') throw failure(data)
        return video(data)
      })
      sync.then(() => { settled = {} }, (error: unknown) => { settled = { error } })
      return { id: 'interaction', status: 'processing', warnings: [], ephemeral: true }
    },
    async poll(id, signal) {
      if (sync) {
        if (settled?.error) throw settled.error
        return { status: settled ? 'completed' : 'processing', warnings: [] }
      }
      return state(id, await interaction(id, signal))
    },
    async download(id, signal) {
      if (sync) {
        const data = await sync
        return (async function* () { yield data })()
      }
      let data = finished.get(id)
      if (!data) {
        state(id, await interaction(id, signal))
        data = finished.get(id)
        if (!data) throw new Error('Gemini interaction has not finished')
      }
      return (async function* (bytes: Buffer) { yield bytes })(data)
    },
  }
}
