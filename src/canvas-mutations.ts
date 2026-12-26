/**
 * In-memory host-to-browser mutation queue for Agent canvas orchestration.
 *
 * Connected browser canvases long-poll `waitForMutations` using the same
 * `clientInstance` they push state under, apply each batch atomically with
 * undo support, and post an ACK via `acknowledge`. Nothing is persisted to
 * disk: if a canvas disconnects or the host restarts, pending batches expire
 * cleanly with no phantom writes.
 */
import { randomUUID } from 'node:crypto'
import type { CanvasMutationAck, CanvasMutationBatch, CanvasMutationOp } from './shared.js'

export const CANVAS_MUTATION_MAX_PENDING = 50
export const CANVAS_MUTATION_TTL_MS = 5 * 60_000
export const CANVAS_MUTATION_DEFAULT_WAIT_MS = 20_000
export const CANVAS_MUTATION_MAX_WAIT_MS = 25_000
export const CANVAS_MUTATION_DEFAULT_ACK_TIMEOUT_MS = 5_000

export interface EnqueueMutationOptions {
  summary?: string
  timeoutMs?: number
  signal?: AbortSignal
}

export interface EnqueueMutationResult {
  batch: CanvasMutationBatch
  ack?: CanvasMutationAck
  timedOut: boolean
}

interface AckWaiter {
  clientInstance: string
  resolve: (ack: CanvasMutationAck | undefined) => void
  timer: ReturnType<typeof setTimeout>
  cleanupAbort: () => void
}

export class CanvasMutationQueue {
  private readonly pending = new Map<string, CanvasMutationBatch[]>()
  private readonly pollWaiters = new Map<string, Set<() => void>>()
  private readonly ackWaiters = new Map<string, AckWaiter>()
  private nextSeq = 0

  /**
   * Queue one ordered batch for a specific connected `clientInstance`, wake
   * any active long-poll immediately, and await its browser ACK up to
   * `timeoutMs` (default 5 s).
   */
  async enqueueAndWait(
    clientInstance: string,
    ops: readonly CanvasMutationOp[],
    options: EnqueueMutationOptions = {},
  ): Promise<EnqueueMutationResult> {
    const now = Date.now()
    this.pruneExpired(now)

    const existing = this.pending.get(clientInstance) ?? []
    if (existing.length >= CANVAS_MUTATION_MAX_PENDING) {
      throw new Error(`Canvas mutation queue is full for this client (${CANVAS_MUTATION_MAX_PENDING} pending batches). Wait for the browser canvas to finish applying pending updates.`)
    }

    const batch: CanvasMutationBatch = {
      mutationId: randomUUID(),
      seq: ++this.nextSeq,
      createdAt: now,
      ...(options.summary === undefined ? {} : { summary: options.summary }),
      ops: [...ops],
    }

    existing.push(batch)
    this.pending.set(clientInstance, existing)
    this.wakePollers(clientInstance)

    const timeoutMs = Math.max(50, Math.min(options.timeoutMs ?? CANVAS_MUTATION_DEFAULT_ACK_TIMEOUT_MS, 30_000))
    const ack = await this.waitForAck(clientInstance, batch.mutationId, timeoutMs, options.signal)
    if (ack === undefined) {
      return { batch, timedOut: true }
    }
    return { batch, ack, timedOut: false }
  }

  /**
   * Return pending batches for `clientInstance` with `seq > afterSeq`. When
   * none are ready, suspends until a new batch arrives, `waitMs` elapses, or
   * `signal` aborts.
   */
  async waitForMutations(
    clientInstance: string,
    afterSeq: number,
    waitMs: number,
    signal?: AbortSignal,
  ): Promise<CanvasMutationBatch[]> {
    const immediate = this.readPending(clientInstance, afterSeq)
    if (immediate.length > 0 || waitMs <= 0 || signal?.aborted === true) {
      return immediate
    }

    const clampedWait = Math.max(0, Math.min(waitMs, CANVAS_MUTATION_MAX_WAIT_MS))
    await new Promise<void>(resolve => {
      let settled = false
      const finish = (): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        signal?.removeEventListener('abort', finish)
        const set = this.pollWaiters.get(clientInstance)
        if (set !== undefined) {
          set.delete(finish)
          if (set.size === 0) this.pollWaiters.delete(clientInstance)
        }
        resolve()
      }
      const timer = setTimeout(finish, clampedWait)
      if (typeof timer.unref === 'function') timer.unref()
      let set = this.pollWaiters.get(clientInstance)
      if (set === undefined) {
        set = new Set()
        this.pollWaiters.set(clientInstance, set)
      }
      set.add(finish)
      signal?.addEventListener('abort', finish, { once: true })
    })

    return this.readPending(clientInstance, afterSeq)
  }

  /**
   * Record a browser ACK, drop the acknowledged batch from the pending queue,
   * and immediately resolve any waiting Agent tool call.
   */
  acknowledge(ack: CanvasMutationAck): boolean {
    const list = this.pending.get(ack.clientInstance)
    let matched = false
    if (list !== undefined) {
      const next = list.filter(batch => {
        if (batch.mutationId === ack.mutationId) {
          matched = true
          return false
        }
        return true
      })
      if (next.length === 0) this.pending.delete(ack.clientInstance)
      else this.pending.set(ack.clientInstance, next)
    }

    const waiter = this.ackWaiters.get(ack.mutationId)
    if (waiter !== undefined && waiter.clientInstance === ack.clientInstance) {
      this.ackWaiters.delete(ack.mutationId)
      clearTimeout(waiter.timer)
      waiter.cleanupAbort()
      waiter.resolve(ack)
      return true
    }
    return matched
  }

  /** Drop all pending batches and release waiters for a disconnected client. */
  dropClient(clientInstance: string): void {
    this.pending.delete(clientInstance)
    this.wakePollers(clientInstance)
    for (const [mutationId, waiter] of this.ackWaiters) {
      if (waiter.clientInstance !== clientInstance) continue
      this.ackWaiters.delete(mutationId)
      clearTimeout(waiter.timer)
      waiter.cleanupAbort()
      waiter.resolve(undefined)
    }
  }

  /** Current pending batch count for one client (exposed for tests/diagnostics). */
  pendingCount(clientInstance: string): number {
    this.pruneExpired(Date.now())
    return this.pending.get(clientInstance)?.length ?? 0
  }

  private readPending(clientInstance: string, afterSeq: number): CanvasMutationBatch[] {
    this.pruneExpired(Date.now())
    const list = this.pending.get(clientInstance)
    if (list === undefined || list.length === 0) return []
    return list.filter(batch => batch.seq > afterSeq)
  }

  private pruneExpired(now: number): void {
    for (const [clientInstance, list] of this.pending) {
      const fresh = list.filter(batch => now - batch.createdAt <= CANVAS_MUTATION_TTL_MS)
      if (fresh.length === 0) this.pending.delete(clientInstance)
      else if (fresh.length !== list.length) this.pending.set(clientInstance, fresh)
    }
  }

  private wakePollers(clientInstance: string): void {
    const waiters = this.pollWaiters.get(clientInstance)
    if (waiters === undefined) return
    for (const wake of [...waiters]) wake()
  }

  private waitForAck(
    clientInstance: string,
    mutationId: string,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<CanvasMutationAck | undefined> {
    if (signal?.aborted === true) return Promise.resolve(undefined)
    return new Promise(resolve => {
      const finish = (value: CanvasMutationAck | undefined): void => {
        if (!this.ackWaiters.delete(mutationId)) return
        clearTimeout(timer)
        cleanupAbort()
        resolve(value)
      }
      const onAbort = (): void => finish(undefined)
      const cleanupAbort = (): void => {
        signal?.removeEventListener('abort', onAbort)
      }
      const timer = setTimeout(() => finish(undefined), timeoutMs)
      if (typeof timer.unref === 'function') timer.unref()
      this.ackWaiters.set(mutationId, { clientInstance, resolve, timer, cleanupAbort })
      signal?.addEventListener('abort', onAbort, { once: true })
    })
  }
}
