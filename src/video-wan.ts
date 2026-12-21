import { record, videoHttp, videoId, videoRatio, type VideoApi, type VideoApiOptions } from './video-api.js'

/** DashScope asynchronous video synthesis (Wan 2.7 and later). */
export function wanApi(options: VideoApiOptions): VideoApi {
  const http = videoHttp(options)
  const headers = { authorization: 'Bearer ' + options.key }
  return {
    async submit({ prompt, model, size, seconds, extra }, signal) {
      const ratio = videoRatio(size)
      const data = await http.json('Submit video', http.base + '/services/aigc/video-generation/video-synthesis', signal, {
        headers: { ...headers, 'x-dashscope-async': 'enable' },
        body: { model, input: { prompt }, parameters: { ...(ratio ? { ratio } : {}), ...(seconds ? { duration: Number(seconds) } : {}), ...extra } },
      })
      return { id: videoId(record(data.output)?.task_id), status: 'queued', warnings: [] }
    },
    async poll(id, signal) {
      const data = await http.json('Poll video', http.base + '/tasks/' + encodeURIComponent(id), signal, { headers })
      const output = record(data.output) ?? {}
      return http.state(output.task_status, output.message ?? output.code ?? data.message, output.video_url)
    },
    download: (_id, signal, url) => http.fetchUrl(url, signal),
  }
}
