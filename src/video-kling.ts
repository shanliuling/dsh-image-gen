import { imageDataUrl, record, videoHttp, videoId, videoRatio, type Json, type VideoApi, type VideoApiOptions } from './video-api.js'

/** Kling API with the model version in the request path. */
export function klingApi(options: VideoApiOptions): VideoApi {
  const http = videoHttp(options)
  const headers = { authorization: 'Bearer ' + options.key }
  const unwrap = (body: Json): unknown => {
    if (body.code !== 0) throw new Error(`Kling API error ${http.clean(String(body.code))}: ${http.clean(http.detail(body))}`)
    return body.data
  }
  const start = async (model: string, path: string, body: Json, signal: AbortSignal) => {
    const data = record(unwrap(await http.json('Submit video', http.base + path + model, signal, { headers, body })))
    return { id: videoId(data?.id), status: 'queued' as const, warnings: [] }
  }
  return {
    async submit({ prompt, model, size, seconds, extra, firstFrame, lastFrame }, signal) {
      if (!/^[\w.-]+$/.test(model)) throw new Error('Invalid Kling model. Use the version from the API path, e.g. kling-4.0.')
      const { settings: custom, ...rest } = extra ?? {}
      const duration = seconds ? { duration: Number(seconds) } : {}
      if (firstFrame) {
        // Image-to-video takes its frame size from the image and rejects aspect_ratio.
        const contents: Json[] = [{ type: 'prompt', text: prompt }, { type: 'first_frame', url: imageDataUrl(firstFrame) }]
        if (lastFrame) contents.push({ type: 'last_frame', url: imageDataUrl(lastFrame) })
        const settings = { ...duration, ...record(custom) }
        return start(model, '/image-to-video/', { ...rest, contents, ...(Object.keys(settings).length ? { settings } : {}) }, signal)
      }
      const ratio = videoRatio(size)
      const settings = { ...(ratio ? { aspect_ratio: ratio } : {}), ...duration, ...record(custom) }
      return start(model, '/text-to-video/', { prompt, ...rest, ...(Object.keys(settings).length ? { settings } : {}) }, signal)
    },
    async poll(id, signal) {
      const list = unwrap(await http.json('Poll video', http.base + '/tasks?task_ids=' + encodeURIComponent(id), signal, { headers }))
      const task = record(Array.isArray(list) ? list[0] : undefined)
      if (!task) throw new Error('Kling API did not return the video task')
      const outputs = Array.isArray(task.outputs) ? task.outputs.map(record) : []
      return http.state(task.status, task.message, outputs.find(output => output?.type === 'video')?.url)
    },
    download: (_id, signal, url) => http.fetchUrl(url, signal),
  }
}
