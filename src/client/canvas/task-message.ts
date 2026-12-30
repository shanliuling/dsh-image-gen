import { videoQuotaExhausted } from '../../shared.js'

export function taskStatusCode(error: string) {
  return /\bHTTP(?:\/[\d.]+)?\s*[:=]?\s*([45]\d\d)\b/i.exec(error)?.[1]
}

/** Only display the diagnosis. Historical provider messages may contain local paths and request credentials. */
export function taskMessage(error: string, zh: boolean) {
  const status = taskStatusCode(error)
  if (status === '402' || videoQuotaExhausted(error) || /spending (limit|cap)|billing[_ ]hard[_ ]limit|payment required/i.test(error)) {
    return zh ? '当时的渠道额度不足，请检查余额或改用其他渠道。' : 'The channel was out of credit. Check the balance or switch channels.'
  }
  if (status === '401' || status === '403' || /invalid[_ ]api[_ ]key|unauthorized/i.test(error)) {
    return zh ? '当时的渠道授权失败，请检查渠道设置或切换渠道。' : 'Authorization failed. Check the channel settings or switch channels.'
  }
  if (status === '429' || /rate[_ ]limit|too many requests/i.test(error)) {
    return zh ? '当时请求过于频繁，请稍后再试。' : 'Too many requests. Try again later.'
  }
  if (status === '408' || status === '504' || /timed? ?out|超时/i.test(error)) {
    return zh ? '等待结果超时，请先刷新任务，避免重复生成。' : 'Timed out. Refresh tasks before submitting again.'
  }
  if (/failed to fetch|network error|ECONN|ENOTFOUND/i.test(error)) {
    return zh ? '网络连接失败，请检查网络并刷新任务。' : 'Connection failed. Check your network and refresh tasks.'
  }
  if (/ENOENT|attachment.*not found|missing (file|image)/i.test(error)) {
    return zh ? '找不到原图，请重新上传或选择其他图片。' : 'Source file missing. Upload it again or choose another image.'
  }
  if (status?.startsWith('5')) return zh ? '当时渠道服务异常，请稍后再试或切换渠道。' : 'Channel unavailable. Try later or switch channels.'
  if (/requires the dedicated|model.*(not found|not supported)|unsupported model/i.test(error)) {
    return zh ? '模型与所选渠道不匹配，请切换到支持该模型的渠道。' : 'Choose a channel that supports this model.'
  }
  if (status === '404') return zh ? '当时未找到所请求的资源，请检查渠道和素材。' : 'Resource not found. Check the channel and inputs.'
  if (status === '400' || status === '422') return zh ? '渠道未接受这次请求，请检查素材和生成设置。' : 'Request rejected. Check your images and settings.'
  if (zh && /^(请|需要|不支持|无法|当前|请选择|最多|至少|图片|首帧|尾帧|参考图)[\u3400-\u9fff，。、：！？ 0-9]{1,70}$/.test(error)) return error
  return zh ? '任务未完成，请检查素材和渠道设置，刷新任务后再试。' : 'Task incomplete. Check inputs and channel settings, then refresh tasks.'
}
