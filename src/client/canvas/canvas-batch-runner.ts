/**
 * Pure topological batch planner and concurrency-bounded runner for draft
 * canvas image keyframes and video shots.
 *
 * Zero React or DOM dependencies so every wave-ordering, readiness, and
 * cancellation invariant can be deterministically unit-tested in Vitest.
 */
import type { Edge } from '@xyflow/react'
import type { CanvasImageNode, CanvasNode, CanvasVideoNode } from './canvas-types.js'
import {
  composeEffectivePrompt,
  getEdgeRole,
  resolveUpstreamInputs,
  sortByReadingOrder,
} from './canvas-video-workflow.js'

export interface DraftImageWavePlan {
  /** Ordered execution waves; wave N completes before wave N+1 starts. */
  waves: CanvasImageNode[][]
  /** Flattened reading/wave order across all runnable draft images. */
  ordered: CanvasImageNode[]
  /** Empty draft images skipped because neither local nor upstream prompt is present. */
  skippedMissingPrompt: CanvasImageNode[]
}

export interface DraftVideoQueuePlan {
  /** Video nodes ready to generate right now in reading order. */
  ready: CanvasVideoNode[]
  /** Video nodes waiting for an empty draft first/last keyframe to be generated first. */
  waitingOnDraftFrames: CanvasVideoNode[]
  /** Video nodes skipped because neither local nor upstream prompt is present. */
  skippedMissingPrompt: CanvasVideoNode[]
  /** Estimated total duration (seconds) across `ready` videos. */
  totalSeconds: number
}

/** Mixed image + video rework plan targeting specific Agent-modified node IDs. */
export interface TargetedReworkPlan {
  images: DraftImageWavePlan
  videos: DraftVideoQueuePlan
  totalCount: number
}

export interface BatchRunProgress {
  total: number
  completed: number
  failed: number
  cancelled: number
  running: number
  activeLabel?: string | undefined
}

export interface BatchRunSummary {
  total: number
  completedIds: string[]
  failedIds: string[]
  cancelledIds: string[]
  aborted: boolean
}

function imageHasMedia(node: CanvasImageNode): boolean {
  return node.data.src.length > 0 || node.data.attachment !== undefined
}

function isRunnableDraftImage(node: CanvasNode): node is CanvasImageNode {
  if (node.type !== 'image') return false
  if (imageHasMedia(node)) return false
  if (node.data.pending !== undefined) return false
  if (node.data.generating !== undefined && node.data.generating.error === undefined) return false
  return true
}

function isRunnableVideoNode(node: CanvasNode): node is CanvasVideoNode {
  if (node.type !== 'video') return false
  if (node.data.isFilm === true) return false
  const { status, stale } = node.data
  if (status === 'idle' || status === 'failed' || status === 'timeout') return true
  return status === 'completed' && stale === true
}

/**
 * 将待生成的图片草稿按 `reference` 边做 Kahn 拓扑分层（Wave）。
 * 原因：Agent 铺设的分镜常存在 `首帧1 --reference--> 首帧2 --reference--> 首帧3` 的视觉连贯链，
 * 若全量并发会让下游拿不到刚生成的上游参考图；按波次推进既提速又能锁住画面一致性。
 */
export function planDraftImageWaves(
  nodes: readonly CanvasNode[],
  edges: readonly Edge[],
  selectedIds?: ReadonlySet<string>,
): DraftImageWavePlan {
  const candidates: CanvasImageNode[] = []
  const skippedMissingPrompt: CanvasImageNode[] = []

  for (const node of nodes) {
    if (selectedIds !== undefined && !selectedIds.has(node.id)) continue
    if (!isRunnableDraftImage(node)) continue
    const upstream = resolveUpstreamInputs(node.id, nodes, edges)
    const effectivePrompt = composeEffectivePrompt(upstream.combinedStylePrefix, node.data.prompt ?? '')
    if (effectivePrompt.length === 0) {
      skippedMissingPrompt.push(node)
    } else {
      candidates.push(node)
    }
  }

  if (candidates.length === 0) {
    return { waves: [], ordered: [], skippedMissingPrompt }
  }

  const candidateById = new Map<string, CanvasImageNode>()
  for (const node of candidates) candidateById.set(node.id, node)

  const inDegree = new Map<string, number>()
  const outgoing = new Map<string, string[]>()
  for (const node of candidates) {
    inDegree.set(node.id, 0)
    outgoing.set(node.id, [])
  }

  // Track unique dependency pairs inside the candidate set so duplicate edges don't inflate inDegree.
  const seenPairs = new Set<string>()
  for (const edge of edges) {
    if (edge.source === edge.target) continue
    const role = getEdgeRole(edge)
    if (role !== undefined && role !== 'reference' && role !== 'derive') continue
    if (!candidateById.has(edge.source) || !candidateById.has(edge.target)) continue
    const pairKey = `${edge.source}->${edge.target}`
    if (seenPairs.has(pairKey)) continue
    seenPairs.add(pairKey)
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1)
    outgoing.get(edge.source)?.push(edge.target)
  }

  const waves: CanvasImageNode[][] = []
  const placed = new Set<string>()

  while (placed.size < candidates.length) {
    const frontier: CanvasImageNode[] = []
    for (const node of candidates) {
      if (placed.has(node.id)) continue
      if ((inDegree.get(node.id) ?? 0) === 0) frontier.push(node)
    }

    // Cycle safety valve: drain remaining nodes in reading order so scheduling never loops forever.
    if (frontier.length === 0) {
      const remaining = sortByReadingOrder(candidates.filter(n => !placed.has(n.id)))
      waves.push(remaining)
      for (const node of remaining) placed.add(node.id)
      break
    }

    const sortedWave = sortByReadingOrder(frontier)
    waves.push(sortedWave)
    for (const node of sortedWave) {
      placed.add(node.id)
      for (const nextId of outgoing.get(node.id) ?? []) {
        inDegree.set(nextId, Math.max(0, (inDegree.get(nextId) ?? 0) - 1))
      }
    }
  }

  return {
    waves,
    ordered: waves.flat(),
    skippedMissingPrompt,
  }
}

/**
 * 筛选并排序可批量执行的视频草稿节点。
 * 原因：若视频绑定了尚未生成的首帧/尾帧草稿，直接提交会产生无参考图或失败请求，
 * 因此自动归入 `waitingOnDraftFrames` 并在确认弹窗里明确提示先生成首帧。
 */
export function planDraftVideoQueue(
  nodes: readonly CanvasNode[],
  edges: readonly Edge[],
  selectedIds?: ReadonlySet<string>,
): DraftVideoQueuePlan {
  const readyRaw: CanvasVideoNode[] = []
  const waitingOnDraftFrames: CanvasVideoNode[] = []
  const skippedMissingPrompt: CanvasVideoNode[] = []

  for (const node of nodes) {
    if (selectedIds !== undefined && !selectedIds.has(node.id)) continue
    if (!isRunnableVideoNode(node)) continue
    const upstream = resolveUpstreamInputs(node.id, nodes, edges)
    const effectivePrompt = composeEffectivePrompt(upstream.combinedStylePrefix, node.data.prompt)
    if (effectivePrompt.length === 0) {
      skippedMissingPrompt.push(node)
      continue
    }
    const missingFirst = upstream.firstFrame !== undefined && !imageHasMedia(upstream.firstFrame.node)
    const missingLast = upstream.lastFrame !== undefined && !imageHasMedia(upstream.lastFrame.node)
    if (missingFirst || missingLast) {
      waitingOnDraftFrames.push(node)
      continue
    }
    readyRaw.push(node)
  }

  const ready = sortByReadingOrder(readyRaw)
  const totalSeconds = ready.reduce((sum, node) => {
    const parsed = Number(node.data.seconds)
    const secs = Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 5
    return sum + secs
  }, 0)

  return {
    ready,
    waitingOnDraftFrames: sortByReadingOrder(waitingOnDraftFrames),
    skippedMissingPrompt,
    totalSeconds,
  }
}

function isRunnableImageForRework(node: CanvasNode): node is CanvasImageNode {
  if (node.type !== 'image') return false
  if (node.data.pending !== undefined) return false
  if (node.data.generating !== undefined && node.data.generating.error === undefined) return false
  return true
}

function isRunnableVideoForRework(node: CanvasNode): node is CanvasVideoNode {
  if (node.type !== 'video') return false
  const { status } = node.data
  return status !== 'submitting' && status !== 'processing' && status !== 'downloading'
}

function buildImageWaves(
  candidates: readonly CanvasImageNode[],
  edges: readonly Edge[],
): CanvasImageNode[][] {
  if (candidates.length === 0) return []
  const candidateById = new Map<string, CanvasImageNode>()
  for (const node of candidates) candidateById.set(node.id, node)

  const inDegree = new Map<string, number>()
  const outgoing = new Map<string, string[]>()
  for (const node of candidates) {
    inDegree.set(node.id, 0)
    outgoing.set(node.id, [])
  }

  const seenPairs = new Set<string>()
  for (const edge of edges) {
    if (edge.source === edge.target) continue
    const role = getEdgeRole(edge)
    if (role !== undefined && role !== 'reference' && role !== 'derive') continue
    if (!candidateById.has(edge.source) || !candidateById.has(edge.target)) continue
    const pairKey = `${edge.source}->${edge.target}`
    if (seenPairs.has(pairKey)) continue
    seenPairs.add(pairKey)
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1)
    outgoing.get(edge.source)?.push(edge.target)
  }

  const waves: CanvasImageNode[][] = []
  const placed = new Set<string>()
  while (placed.size < candidates.length) {
    const frontier: CanvasImageNode[] = []
    for (const node of candidates) {
      if (placed.has(node.id)) continue
      if ((inDegree.get(node.id) ?? 0) === 0) frontier.push(node)
    }
    if (frontier.length === 0) {
      const remaining = sortByReadingOrder(candidates.filter(n => !placed.has(n.id)))
      waves.push(remaining)
      for (const node of remaining) placed.add(node.id)
      break
    }
    const sortedWave = sortByReadingOrder(frontier)
    waves.push(sortedWave)
    for (const node of sortedWave) {
      placed.add(node.id)
      for (const nextId of outgoing.get(node.id) ?? []) {
        inDegree.set(nextId, Math.max(0, (inDegree.get(nextId) ?? 0) - 1))
      }
    }
  }
  return waves
}

/**
 * 为 Agent 审片改写的目标节点集合制定定向返工计划：
 * 1. 允许重跑已生成过的图片节点（保留原版本栈 `versions[]`），仍按 `reference` 边做波次分层；
 * 2. 若改写的视频依赖同批次将要重跑的首/尾帧图片，视为本轮就绪（执行顺序严格先图后视频）。
 */
export function planTargetedRework(
  nodes: readonly CanvasNode[],
  edges: readonly Edge[],
  targetIds: ReadonlySet<string>,
): TargetedReworkPlan {
  const imageCandidates: CanvasImageNode[] = []
  const skippedImages: CanvasImageNode[] = []

  for (const node of nodes) {
    if (!targetIds.has(node.id)) continue
    if (!isRunnableImageForRework(node)) continue
    const upstream = resolveUpstreamInputs(node.id, nodes, edges)
    const effectivePrompt = composeEffectivePrompt(upstream.combinedStylePrefix, node.data.prompt ?? '')
    if (effectivePrompt.length === 0) skippedImages.push(node)
    else imageCandidates.push(node)
  }

  const imageWaves = buildImageWaves(imageCandidates, edges)
  const orderedImages = imageWaves.flat()
  const scheduledImageIds = new Set(orderedImages.map(n => n.id))

  const readyVideosRaw: CanvasVideoNode[] = []
  const waitingVideosRaw: CanvasVideoNode[] = []
  const skippedVideos: CanvasVideoNode[] = []

  for (const node of nodes) {
    if (!targetIds.has(node.id)) continue
    if (!isRunnableVideoForRework(node)) continue
    const upstream = resolveUpstreamInputs(node.id, nodes, edges)
    const effectivePrompt = composeEffectivePrompt(upstream.combinedStylePrefix, node.data.prompt)
    if (effectivePrompt.length === 0) {
      skippedVideos.push(node)
      continue
    }
    const missingFirst = upstream.firstFrame !== undefined
      && !imageHasMedia(upstream.firstFrame.node)
      && !scheduledImageIds.has(upstream.firstFrame.node.id)
    const missingLast = upstream.lastFrame !== undefined
      && !imageHasMedia(upstream.lastFrame.node)
      && !scheduledImageIds.has(upstream.lastFrame.node.id)
    if (missingFirst || missingLast) {
      waitingVideosRaw.push(node)
    } else {
      readyVideosRaw.push(node)
    }
  }

  const readyVideos = sortByReadingOrder(readyVideosRaw)
  const totalSeconds = readyVideos.reduce((sum, node) => {
    const parsed = Number(node.data.seconds)
    const secs = Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 5
    return sum + secs
  }, 0)

  return {
    images: {
      waves: imageWaves,
      ordered: orderedImages,
      skippedMissingPrompt: skippedImages,
    },
    videos: {
      ready: readyVideos,
      waitingOnDraftFrames: sortByReadingOrder(waitingVideosRaw),
      skippedMissingPrompt: skippedVideos,
      totalSeconds,
    },
    totalCount: orderedImages.length + readyVideos.length,
  }
}

/**
 * 按波次执行受控并发队列：波次间严格屏障等待，波次内最多 `concurrency` 路并发。
 * 中止信号（`signal.abort()`）不会强杀已发出的付费任务，而是阻止所有未开始的节点继续扣费。
 */
export async function runWavesWithConcurrency<T extends { id: string }>(
  waves: readonly (readonly T[])[],
  concurrency: number,
  worker: (item: T, signal: AbortSignal) => Promise<boolean>,
  options: {
    signal?: AbortSignal | undefined
    labelOf?: ((item: T) => string) | undefined
    onProgress?: ((progress: BatchRunProgress) => void) | undefined
  } = {},
): Promise<BatchRunSummary> {
  const signal = options.signal ?? new AbortController().signal
  const limit = Math.max(1, Math.floor(concurrency))
  const total = waves.reduce((sum, wave) => sum + wave.length, 0)
  const completedIds: string[] = []
  const failedIds: string[] = []
  const cancelledIds: string[] = []
  const activeLabels: string[] = []
  let running = 0

  const emitProgress = (): void => {
    const activeLabel = activeLabels[0]
    options.onProgress?.({
      total,
      completed: completedIds.length,
      failed: failedIds.length,
      cancelled: cancelledIds.length,
      running,
      ...(activeLabel === undefined ? {} : { activeLabel }),
    })
  }

  emitProgress()

  for (let waveIndex = 0; waveIndex < waves.length; waveIndex++) {
    const wave = waves[waveIndex]!
    if (signal.aborted) {
      for (const item of wave) cancelledIds.push(item.id)
      emitProgress()
      continue
    }

    let cursor = 0
    const runNext = async (): Promise<void> => {
      while (cursor < wave.length) {
        const myIdx = cursor
        cursor += 1
        const item = wave[myIdx]!
        if (signal.aborted) {
          cancelledIds.push(item.id)
          emitProgress()
          continue
        }
        const label = options.labelOf?.(item)
        running += 1
        if (label !== undefined) activeLabels.push(label)
        emitProgress()
        try {
          const ok = await worker(item, signal)
          if (ok) completedIds.push(item.id)
          else if (signal.aborted) cancelledIds.push(item.id)
          else failedIds.push(item.id)
        } catch {
          if (signal.aborted) cancelledIds.push(item.id)
          else failedIds.push(item.id)
        } finally {
          running -= 1
          if (label !== undefined) {
            const idx = activeLabels.indexOf(label)
            if (idx >= 0) activeLabels.splice(idx, 1)
          }
          emitProgress()
        }
      }
    }

    const slots = Math.min(limit, wave.length)
    await Promise.all(Array.from({ length: slots }, () => runNext()))
  }

  return {
    total,
    completedIds,
    failedIds,
    cancelledIds,
    aborted: signal.aborted,
  }
}
