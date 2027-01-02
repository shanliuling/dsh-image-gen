import { createHash, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { z } from 'zod'
import { atomicJson, atomicText, controlledDir, home, optionalText, parseJson } from './files.js'
import { projectId, projectScope } from './project.js'
import { exclusive } from './vault.js'

type Asset = { assetId?: string; galleryId?: string; path?: string; index?: number; svgId?: string; warning?: string }
type Task = {
  taskId: string
  scope: string
  fingerprint: string
  started: number
  pid: number
  state: 'running' | 'completed' | 'partial' | 'cancelled' | 'unknown' | 'failed'
  interrupted?: boolean
  assets?: Asset[]
  failures?: number
  origin?: string
}
const hash = (s: string) => createHash('sha256').update(s).digest('hex')
const scope = () => hash(JSON.stringify(projectScope.getStore()?.thread ?? null))
const uncertain = '上游可能已收到请求，请先核对素材库和服务商记录，勿自动重试。'

// Store only recovery metadata, never prompts, raw errors, credentials or image data.
// The same short file lock covers reservation and commit across local MCP processes.
async function journal<T>(root: string, fn: (rows: Task[]) => T, write = false) {
  const id = projectId(root)
  return exclusive(id + '-images', async () => {
    const file = join(await controlledDir(home, 'projects', id), 'image-tasks.json')
    const rows = parseJson(await optionalText(file) ?? '[]') as Task[]
    const result = fn(rows)
    if (write) await atomicJson(file, rows)
    return result
  })
}

function state(row: Task): Task['state'] {
  if (row.state !== 'running') return row.state
  if (Date.now() - row.started > 60 * 60_000) return 'unknown'
  try { process.kill(row.pid, 0) }
  catch (e) { if ((e as NodeJS.ErrnoException).code === 'ESRCH') return 'unknown' }
  return 'running'
}

function summary(row: Task) {
  const status = state(row)
  const message = status === 'running' ? '正在处理，请用原任务编号查询，勿重复提交。'
    : status === 'completed' ? '图片已生成，请查看返回的素材编号或保存路径。'
    : status === 'partial' ? '部分图片已生成，请检查成功项和失败数，勿整批重试。'
    : status === 'cancelled' ? '已停止本地请求。' + uncertain : uncertain
  return { taskId: row.taskId, status, startedAt: row.started, assets: row.assets ?? [], failures: row.failures, message }
}
export const imageQuery = z.strictObject({ taskId: z.uuid().optional() })

// The raster attachment store cannot represent SVG. Keep the original in the
// project's private media directory, independent of optional workspace exports.
async function vectorFile(root: string, id: string) {
  if (!/^[0-9a-f]{64}$/.test(id)) throw new Error('Invalid SVG ID')
  return join(await controlledDir(home, 'projects', projectId(root), 'media'), id + '.svg')
}

export async function saveVector(root: string, svg: string) {
  const id = hash(svg)
  await atomicText(await vectorFile(root, id), svg)
  return id
}

export async function imageResult({ taskId }: z.infer<typeof imageQuery>, root: string) {
  const result = await journal(root, rows => {
    const current = scope()
    const own = rows.filter(row => row.scope === current)
    if (!taskId) return { tasks: own.slice(0, 10).map(summary), scope: projectScope.getStore()?.thread ? 'conversation' : 'project' }
    const row = own.find(row => row.taskId === taskId)
    if (!row) throw new Error('当前项目或对话未找到图片任务，请检查任务编号或素材库。')
    return summary(row)
  })
  // A list query returns metadata only. Resolve originals only for the selected
  // task, after checking project and conversation, outside the journal lock.
  if (!('assets' in result) || !result.assets.some(a => a.svgId)) return result
  const assets = await Promise.all(result.assets.map(async asset => {
    if (!asset.svgId) return asset
    const svg = await vectorFile(root, asset.svgId).then(optionalText).catch(() => undefined)
    if (svg && hash(svg) === asset.svgId) return { ...asset, svg }
    return { ...asset, warning: 'SVG 原件不可用，请查看原回复或导出文件，勿重复生成。' }
  }))
  return { ...result, assets }
}

type Output = Record<string, unknown>
// History stores only gallery identities and inherits the task's conversation.
export function imageVersions(root: string) {
  return journal(root, rows => {
    const current = scope()
    const versions = new Map<string, string[]>()
    for (const row of rows) {
      if (row.scope !== current || !row.origin || row.state !== 'completed') continue
      const id = row.assets?.[0]?.galleryId
      const list = versions.get(row.origin) ?? []
      if (id && list.length < 20) versions.set(row.origin, [id, ...list])
    }
    return versions
  })
}
function items(out: Output): Output[] {
  return Array.isArray(out.images) ? out.images : Array.isArray(out.results) ? out.results.filter(r => r.ok) : [out]
}
export function allFailed(out: Output) {
  return (Array.isArray(out.results) || Array.isArray(out.images)) && items(out).length === 0
}

// Both batch adapters turn exceptions into per-item strings. Preserve transport
// interruptions (fetch-diagnostics.ts) without treating a normal 401/429 as a lost receipt.
function lostBatchReceipt(out: Output) {
  const failures = Array.isArray(out.failures) ? out.failures :
    Array.isArray(out.results) ? out.results.filter(r => !r.ok) : []
  return failures.some(f => typeof f.error === 'string' &&
    /failed after \d+(?:\.\d+)?s:|fetch failed|UND_ERR_|ECONNRESET|ETIMEDOUT|TimeoutError|AbortError/i.test(f.error))
}

export async function trackImage(root: string, name: string, data: Output, signal: AbortSignal,
  run: (signal: AbortSignal) => Promise<unknown>, origin?: string) {
  const { requestId, ...args } = data
  const fingerprint = hash(JSON.stringify([name, args]))
  const taskId = typeof requestId === 'string' ? requestId : randomUUID()
  const row: Task = { taskId, scope: scope(), fingerprint, started: Date.now(), pid: process.pid, state: 'running' }
  if (origin) row.origin = origin
  await journal(root, rows => {
    signal.throwIfAborted()
    const same = rows.find(t => t.taskId === taskId)
    if (same) throw new Error('此请求编号已使用，请用 image_result 查询，未重复提交。')
    // A fresh explicit request ID allows an intentional new variation.
    const prior = !requestId && rows.find(t => t.scope === row.scope && t.fingerprint === fingerprint &&
      (state(t) === 'running' || (row.started - t.started < 600_000 && (t.interrupted || state(t) === 'unknown'))))
    if (prior) throw new Error('相同请求可能已提交，本次未重复提交。请用 image_result 查询 ' + prior.taskId + '，确认需要另生成一张时使用新的 requestId。')
    rows.unshift(row)
  }, true)
  const controller = new AbortController()
  const stop = () => {
    row.interrupted = true
    // MCP encodes both user stops and client deadlines as notifications/cancelled.
    // Only a recognizable deadline lets the existing operation finish.
    if (!/timed?\s*out|deadline exceeded|超时/i.test(String(signal.reason))) controller.abort()
  }
  signal.addEventListener('abort', stop, { once: true })
  let output: Output | undefined
  try {
    signal.throwIfAborted()
    output = await run(controller.signal) as Output
    const successful = items(output)
    const gaps = new Set(Array.isArray(output.failures) ? output.failures.map(f => f.index) : [])
    let position = 0
    row.assets = successful.map(item => {
      while (gaps.has(position)) position++
      const index = item.index ?? position++
      return {
        ...(Array.isArray(args.prompts) && typeof index === 'number' ? { index } : {}),
        ...(typeof item.assetId === 'string' ? { assetId: item.assetId } : {}),
        ...(typeof item.galleryId === 'string' ? { galleryId: item.galleryId } : {}),
        ...(typeof item.svgId === 'string' ? { svgId: item.svgId }
          : typeof item.svg === 'string' ? { warning: 'SVG 原件未能保存，请查看原回复或导出文件。' } : {}),
        ...(typeof item.path === 'string' ? { path: item.path } : {}),
      }
    })
    row.failures = Array.isArray(args.prompts) ? args.prompts.length - successful.length : 0
    const lost = name === 'generate_images' && lostBatchReceipt(output)
    if (lost) {
      row.interrupted = true
      output.message = '部分请求未收到回执。' + uncertain
    }
    row.state = !successful.length ? controller.signal.aborted ? 'cancelled' : lost ? 'unknown' : 'failed'
      : row.failures ? 'partial' : 'completed'
  } catch (e) {
    row.state = signal.aborted && (controller.signal.aborted || !row.interrupted) ? 'cancelled' : 'unknown'
    if (!signal.aborted && e instanceof Error)
      throw new Error('图片任务 ' + taskId + ' 未完成。请用 image_result 核对，勿自动重试。' + e.message)
    throw e
  } finally {
    signal.removeEventListener('abort', stop)
    try {
      await journal(root, rows => {
        const index = rows.findIndex(r => r.taskId === taskId)
        if (index >= 0) rows[index] = row
        let finished = 0
        const kept = rows.filter(r => state(r) === 'running' || ++finished <= 128)
        if (kept.length < rows.length) rows.splice(0, rows.length, ...kept)
      }, true)
    } catch {
      if (output) output.taskWarning = '任务记录更新失败，请保留本次结果，勿重复提交。'
    }
  }
  return { ...output, taskId }
}
