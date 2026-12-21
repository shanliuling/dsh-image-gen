import { record, videoHttp, videoId, videoRatio, type Json, type VideoApi, type VideoApiOptions } from './video-api.js'

/** Kling API with the model version in the request path. */
export function klingApi(options: VideoApiOptions): VideoApi {
  const http = videoHttp(options)
  const headers = { authorization: 'Bearer ' + options.key }
  const unwrap = (body: Json): unknown => {
    if (body.code !== 0) throw new Error(`Kling API error ${http.clean(String(body.code))}: ${http.clean(http.detail(body))}`)
    return body.data
  }
  return {
    async submit({ prompt, model, size, seconds, extra }, signal) {
      if (!/^[\w.-]+$/.test(model)) throw new Error('Invalid Kling model. Use the version from the API path, e.g. kling-4.0.')
      const ratio = videoRatio(size)
      const { settings: custom, ...rest } = extra ?? {}
      const settings = { ...(ratio ? { aspect_ratio: ratio } : {}), ...(seconds ? { duration: Number(seconds) } : {}), ...record(custom) }
      const body = { prompt, ...rest, ...(Object.keys(settings).length ? { settings } : {}) }
      const data = record(unwrap(await http.json('Submit video', http.base + '/text-to-video/' + model, signal, { headers, body })))
      return { id: videoId(data?.id), status: 'queued', warnings: [] }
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
