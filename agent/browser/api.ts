export async function local<T>(path: string, data: object = {}): Promise<T> {
  const response = await fetch('./api/local/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data), keepalive: ['access', 'canvas', 'favorites', 'release'].includes(path) && JSON.stringify(data).length < 16000,
  }).catch(() => { throw new Error('本机服务连接中断。请重新连接 MCP，在原项目重开工作台，从素材库找回已保存结果，勿重复生成。') })
  if (response.status === 403) throw new Error('页面已失效。请在原对话重新打开工作台，从素材库找回已保存结果，勿重复生成。')
  const result = await response.json()
  if (!response.ok) throw new Error(result.error ?? '操作失败，请重新连接。')
  return result
}
export function notifyError(error: unknown) {
  window.dispatchEvent(new CustomEvent('workbench-error', { detail: error instanceof Error ? error.message : '操作失败。' }))
}
export function storage<T>(name: 'canvas' | 'favorites') {
  let revision: number | undefined
  let writes = Promise.resolve()
  return {
    async load() {
      await writes
      const saved = await local<{ revision: number; value: T | null }>(name)
      revision = saved.revision
      return saved.value
    },
    save(value: T | null) {
      const task = writes.then(async () => {
        if (revision === undefined) throw new Error('文档未能读取，已暂停写入。')
        const saved = await local<{ revision: number }>(name, { revision, value })
        revision = saved.revision
      })
      writes = task.catch(notifyError)
      return task.then(() => true, () => false)
    },
  }
}
