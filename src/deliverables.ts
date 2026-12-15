import type { Context } from '@deepseek-ai/cordis'

interface PresentedFile {
  path: string
  description?: string
}

interface GeneratedValueLike {
  savedTo?: unknown
}

interface DeliverableSession {
  append(type: 'deliverables/presented', data: { turn: number; callId: unknown; files: PresentedFile[] }): unknown
}

interface DeliverableExecution {
  callId?: unknown
  agent?: {
    session: object
  } | undefined
}

interface TurnBoundary {
  openTurnStartSeq: number | null
  lastTurn: number
}

interface AgentsFace {
  turnBoundaryOf(session: DeliverableSession): TurnBoundary | undefined
}

interface Logger {
  warn(message: string): void
}

function deliveryText(prompt: string | undefined): string | undefined {
  if (prompt === undefined) return undefined
  const collapsed = prompt.replace(/\s+/g, ' ').trim()
  if (collapsed.length === 0) return undefined
  return collapsed.length <= 80 ? collapsed : `${collapsed.slice(0, 79)}…`
}

export type ImageDeliverableNote = (exec: DeliverableExecution, values: readonly GeneratedValueLike[], prompts: readonly (string | undefined)[]) => void

/** Register successful image files in the host's optional turn-deliverables feed. */
export function registerImageDeliverables(ctx: Context, logger: Logger): {
  note(exec: DeliverableExecution, values: readonly GeneratedValueLike[], prompts: readonly (string | undefined)[]): void
} {
  const pending = new WeakMap<DeliverableExecution, { session: DeliverableSession; turn: number; callId: unknown; files: PresentedFile[] }>()

  const note = (exec: DeliverableExecution, values: readonly GeneratedValueLike[], prompts: readonly (string | undefined)[]): void => {
    const files = values.flatMap((value, index) => {
      if (typeof value.savedTo !== 'string' || value.savedTo.length === 0) return []
      const description = deliveryText(prompts[index])
      return [{ path: value.savedTo, ...(description === undefined ? {} : { description }) }]
    })
    if (files.length === 0 || exec.agent === undefined || typeof ctx.get !== 'function') return
    const agents = ctx.get('agents') as AgentsFace | undefined
    if (typeof agents?.turnBoundaryOf !== 'function') return
    if (typeof (exec.agent.session as { append?: unknown }).append !== 'function') return
    const session = exec.agent.session as DeliverableSession
    const boundary = agents.turnBoundaryOf(session)
    if (boundary === undefined || boundary.openTurnStartSeq === null) return
    const current = pending.get(exec)
    if (current === undefined) {
      pending.set(exec, { session, turn: boundary.lastTurn, callId: exec.callId, files })
      return
    }
    for (const file of files) {
      if (!current.files.some(existing => existing.path === file.path)) current.files.push(file)
    }
  }

  if (typeof ctx.on !== 'function') return { note }

  ctx.on('tools/result', (exec, result) => {
    const delivery = pending.get(exec as DeliverableExecution)
    pending.delete(exec as DeliverableExecution)
    if (delivery === undefined || result.isError) return
    try {
      delivery.session.append('deliverables/presented', { turn: delivery.turn, callId: delivery.callId, files: delivery.files })
    } catch (error) {
      logger.warn(`dsh-image-gen: failed to register image deliverables: ${error instanceof Error ? error.message : String(error)}`)
    }
  })

  return { note }
}
