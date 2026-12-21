import { record, videoHttp, videoId, videoRatio, type VideoApi, type VideoApiOptions } from './video-api.js'

/** Volcengine Ark content generation tasks (Seedance). */
export function seedanceApi(options: VideoApiOptions): VideoApi {
  const http = videoHttp(options)
  const tasks = http.base + '/contents/generations/tasks'
  const headers = { authorization: 'Bearer ' + options.key }
  return {
    async submit({ prompt, model, size, seconds, extra }, signal) {
      const ratio = videoRatio(size)
      const data = await http.json('Submit video', tasks, signal, { headers, body: {
        model, content: [{ type: 'text', text: prompt }],
        ...(ratio ? { ratio } : {}), ...(seconds ? { duration: Number(seconds) } : {}), ...extra,
      } })
      return { id: videoId(data.id), status: 'queued', warnings: [] }
    },
    async poll(id, signal) {
      const data = await http.json('Poll video', tasks + '/' + encodeURIComponent(id), signal, { headers })
      return http.state(data.status, data.error, record(data.content)?.video_url)
    },
    download: (_id, signal, url) => http.fetchUrl(url, signal),
  }
}
