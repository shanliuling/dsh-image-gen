import { imageDataUrl, record, videoHttp, videoId, videoRatio, type Json, type VideoApi, type VideoApiOptions } from './video-api.js'

/** DashScope asynchronous video synthesis (Wan 2.7 and later). */
export function wanApi(options: VideoApiOptions): VideoApi {
  const http = videoHttp(options)
  const headers = { authorization: 'Bearer ' + options.key }
  return {
    async submit({ prompt, model, size, seconds, extra, firstFrame, lastFrame }, signal) {
      const media: Json[] = []
      if (firstFrame) media.push({ type: 'first_frame', url: imageDataUrl(firstFrame) })
      if (lastFrame) media.push({ type: 'last_frame', url: imageDataUrl(lastFrame) })
      // wan2.7 image-to-video takes its frame size from the image and rejects ratio.
      const ratio = videoRatio(size)
      const withRatio = media.length === 0 || /^wan3\.0-video/.test(model.trim().toLowerCase())
      const data = await http.json('Submit video', http.base + '/services/aigc/video-generation/video-synthesis', signal, {
        headers: { ...headers, 'x-dashscope-async': 'enable' },
        body: { model, input: { prompt, ...(media.length ? { media } : {}) },
          parameters: { ...(ratio && withRatio ? { ratio } : {}), ...(seconds ? { duration: Number(seconds) } : {}), ...extra } },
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
