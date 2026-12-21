/** Dual-path image attachment resolution for legacy rc.2 and modern DSH runtime blocks. */
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'

export interface RunningToolCall {
  callId?: string
  name?: string
  argsRaw?: string
  turn?: number
  step?: number
  time?: number
}

export interface ToolResultNode {
  kind?: string
  callId?: string
  isError?: boolean
  error?: { reason?: string }
  resultView?: {
    card?: string
    content?: Array<{ type: string; text?: string; attachment?: ImageAttachmentRef }>
  } | null
  content?: Array<{ type: string; text?: string; attachment?: ImageAttachmentRef }>
}

export type ToolCallBlock = RunningToolCall | ToolResultNode

/** Return the terminal error text carried by a settled tool result, if any. */
export function toolResultError(block: ToolCallBlock): string | undefined {
  if (!('kind' in block)) return undefined
  const error = block.error
  if (error && typeof error.reason === 'string' && error.reason.trim().length > 0) return error.reason
  const text = Array.isArray(block.content)
    ? block.content.find(item => item.type === 'text' && typeof item.text === 'string')?.text
    : undefined
  if (block.isError === true) return typeof text === 'string' && text.trim().length > 0 ? text : '图片生成失败'
  // Legacy batch results can omit isError while reporting failed items in the
  // only text block. Treat that terminal summary as a failure, never as an
  // in-progress image card.
  if (typeof text === 'string' && /\bfailed\s*:/iu.test(text)) return text
  return undefined
}

/**
 * Extract the verified durable image attachment from a completed tool result block.
 * Supports legacy rc.2 `resultView.content` and modern DSH `block.content`.
 */
export function imageRef(block: ToolCallBlock): ImageAttachmentRef | undefined {
  if (!('kind' in block)) return undefined
  const fromResultView = block.resultView?.card === 'generic'
    ? block.resultView.content?.find(item => item.type === 'image')
    : undefined
  if (fromResultView?.type === 'image') return fromResultView.attachment

  const fromBlockContent = Array.isArray(block.content)
    ? block.content.find(item => item.type === 'image')
    : undefined
  if (fromBlockContent?.type === 'image') return fromBlockContent.attachment

  return undefined
}
